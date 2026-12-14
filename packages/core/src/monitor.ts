// PoolMonitor: the one pipeline that turns raw CoinGecko inputs into detector results.
// The worker feeds it live; the replay page feeds it recorded lines. Same code, same numbers.

import type { LiquidityEvent, PoolSummary, TopHolder } from "./coingecko/rest";
import {
  isOhlcv,
  isPoolStats,
  isTrade,
  type PoolStatsMsg,
  type PoolStatsWindow,
  type RecordedLine,
} from "./coingecko/ws-types";
import { holderExit, type HolderSnapshot } from "./detectors/holderExit";
import { liquidityLeaving, type RemoveEvent, type ReservePoint } from "./detectors/liquidityLeaving";
import { priceBreakdown, type PricePoint } from "./detectors/priceBreakdown";
import { combineSeverity } from "./detectors/severity";
import { sellTakeover } from "./detectors/sellTakeover";
import { sellWave } from "./detectors/sellWave";
import type { DetectorResult, EvidenceRef, Status, Thresholds } from "./types";

export interface PoolIdentity {
  pool: string;
  mint: string;
  /** Which side of the pool the held token is. G5 stats and G2 trades are from the base token's perspective. */
  side: "base" | "quote";
}

export interface Evaluation {
  at: number;
  results: DetectorResult[];
  status: Status;
  fired: DetectorResult[];
}

/** Swap the buy/sell sides of a window: a sell of the base token is a buy of the quote token. */
export function flipWindow(w: PoolStatsWindow | null | undefined): PoolStatsWindow | null {
  if (!w) return null;
  return { b: w.s, s: w.b, by: w.sl, sl: w.by, bvo: w.svo, svo: w.bvo };
}

const KEEP_MS = 2 * 60 * 60_000;
/** Bounds memory per pool; thinPrices keeps a busy pool inside it without losing a window's high or latest price. */
const MAX_PRICE_POINTS = 1500;

export class PoolMonitor {
  latestStats: { msg: PoolStatsMsg; m5: PoolStatsWindow | null; h1: PoolStatsWindow | null; ref: EvidenceRef } | null = null;
  prices: PricePoint[] = [];
  reserves: ReservePoint[] = [];
  removes: RemoveEvent[] = [];
  holders: HolderSnapshot[] = [];
  /** Raw inputs by evidence id, so an alert can store exactly what it used. */
  raw = new Map<string, RecordedLine>();
  private seq = 0;
  private seenRemoveTx = new Set<string>();

  constructor(
    public id: PoolIdentity,
    public excludeHolders: string[] = [],
  ) {}

  private ref(line: RecordedLine, at: number): EvidenceRef {
    const id = `${line.src}:${this.id.pool.slice(0, 6)}:${at}:${this.seq++}`;
    this.raw.set(id, line);
    return { id, kind: line.src, source: line.source, at: new Date(at).toISOString() };
  }

  /** Feed one recorded or live line. Returns true if it changed state. */
  ingest(line: RecordedLine): boolean {
    const d = line.data;
    if (line.src === "ws") {
      if (isPoolStats(d) && d.pa === this.id.pool) {
        const at = d.t * 1000;
        const ref = this.ref(line, at);
        const flip = this.id.side === "quote";
        this.latestStats = {
          msg: d,
          m5: flip ? flipWindow(d.m5) : (d.m5 ?? null),
          h1: flip ? flipWindow(d.h1) : (d.h1 ?? null),
          ref,
        };
        return true;
      }
      if (isTrade(d) && d.pa === this.id.pool && d.pu != null) {
        let price = d.pu;
        if (this.id.side === "quote") {
          // pc is the base price in quote-token units, so quote USD = base USD / pc.
          if (!d.pc || d.pc <= 0) return false;
          price = d.pu / d.pc;
        }
        this.prices.push({ t: d.t, priceUsd: price, ref: this.ref(line, d.t) });
        this.thinPrices();
        return true;
      }
      if (isOhlcv(d) && d.pa === this.id.pool && d.c != null && d.to === this.id.side) {
        // The close of a live candle is the latest price; time it at receipt so the window stays current.
        const at = Date.parse(line.receivedAt);
        this.prices.push({ t: at, priceUsd: d.c, ref: this.ref(line, at) });
        return true;
      }
      return false;
    }
    // REST
    if (line.source.includes("/pools/multi/")) {
      const p = line.data as PoolSummary;
      if (p.address !== this.id.pool) return false;
      const at = Date.parse(line.receivedAt);
      const ref = this.ref(line, at);
      const price = this.id.side === "base" ? p.baseTokenPriceUsd : p.quoteTokenPriceUsd;
      if (price != null && price > 0) this.prices.push({ t: at, priceUsd: price, ref });
      if (p.reserveUsd != null) this.reserves.push({ t: at, reserveUsd: p.reserveUsd, ref });
      return true;
    }
    if (line.source.includes("/liquidity_events")) {
      const evs = line.data as LiquidityEvent[];
      let changed = false;
      for (const e of evs) {
        if (e.kind !== "remove" || this.seenRemoveTx.has(e.txHash)) continue;
        const t = Date.parse(e.blockTimestamp);
        if (!Number.isFinite(t)) continue;
        this.seenRemoveTx.add(e.txHash);
        this.removes.push({ t, volumeUsd: e.volumeUsd ?? 0, ref: this.ref({ ...line, data: e }, t) });
        changed = true;
      }
      return changed;
    }
    if (line.source.includes("/top_holders")) {
      const h = line.data as { holders: TopHolder[] };
      const at = Date.parse(line.receivedAt);
      this.holders.push({ at, holders: h.holders, ref: this.ref(line, at) });
      if (this.holders.length > 2) this.holders.shift();
      return true;
    }
    return false;
  }

  evaluate(now: number, th: Thresholds): Evaluation {
    this.prune(now);
    const s = this.latestStats;
    // Pool stats older than 10 minutes describe a window that has moved on; don't fire on them.
    const fresh = s && now - s.msg.t * 1000 <= 10 * 60_000 ? s : null;
    const reserve = this.reserves.at(-1) ?? null;
    const results: DetectorResult[] = [
      sellTakeover({ m5: fresh?.m5, ref: fresh?.ref ?? null, reserve }, th.sellTakeover),
      sellWave({ m5: fresh?.m5, h1: fresh?.h1, ref: fresh?.ref ?? null, reserve }, th.sellWave),
      priceBreakdown({ points: this.prices, now }, th.priceBreakdown),
      liquidityLeaving({ reserves: this.reserves, removes: this.removes, now }, th.liquidityLeaving),
      holderExit(
        { prev: this.holders.length >= 2 ? this.holders[0]! : null, curr: this.holders.length >= 2 ? this.holders[1]! : null, exclude: [this.id.pool, ...this.excludeHolders] },
        th.holderExit,
      ),
    ];
    return { at: now, results, status: combineSeverity(results), fired: results.filter((r) => r.fired) };
  }

  /** The raw lines behind a set of detector results. */
  evidenceFor(results: DetectorResult[]): Array<{ ref: EvidenceRef; line: RecordedLine }> {
    const out: Array<{ ref: EvidenceRef; line: RecordedLine }> = [];
    const seen = new Set<string>();
    for (const r of results)
      for (const ref of r.evidenceRefs) {
        if (seen.has(ref.id)) continue;
        seen.add(ref.id);
        const line = this.raw.get(ref.id);
        if (line) out.push({ ref, line });
      }
    return out;
  }

  /** Within each 5-second bucket keep only the highest and the latest trade: the detector needs nothing else. */
  private thinPrices() {
    const n = this.prices.length;
    if (n < 3) return;
    const [a, b, c] = [this.prices[n - 3]!, this.prices[n - 2]!, this.prices[n - 1]!];
    const bucket = (p: PricePoint) => Math.floor(p.t / 5000);
    if (bucket(a) !== bucket(c) || bucket(b) !== bucket(c)) return;
    const drop = b.priceUsd >= a.priceUsd ? a : b;
    this.prices.splice(drop === a ? n - 3 : n - 2, 1);
    this.raw.delete(drop.ref.id);
  }

  private prune(now: number) {
    const cut = now - KEEP_MS;
    const keep = new Set<string>();
    this.prices = this.prices.filter((p) => p.t >= cut).slice(-MAX_PRICE_POINTS);
    this.reserves = this.reserves.filter((p) => p.t >= cut);
    this.removes = this.removes.filter((p) => p.t >= cut);
    for (const p of this.prices) keep.add(p.ref.id);
    for (const p of this.reserves) keep.add(p.ref.id);
    for (const p of this.removes) keep.add(p.ref.id);
    for (const h of this.holders) keep.add(h.ref.id);
    if (this.latestStats) keep.add(this.latestStats.ref.id);
    for (const k of this.raw.keys()) if (!keep.has(k)) this.raw.delete(k);
  }
}
