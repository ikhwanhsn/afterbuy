// The engine: routes stream + REST data into PoolMonitors, runs detectors, writes state and alerts.
import { and, desc, eq, gt, sql } from "drizzle-orm";
import {
  DEFAULT_THRESHOLDS,
  DETECTOR_LABEL,
  PoolMonitor,
  SEVERITY_RANK,
  computeExposure,
  fmtPct,
  fmtUsd,
  fmtNum,
  isRepeatedHolderExit,
  shouldAlert,
  type AlertBundle,
  type DetectorResult,
  type Lang,
  type RecordedLine,
  type Status,
  type Thresholds,
} from "@afterbuy/core";
import { CoinGeckoError, type CoinGeckoRest } from "@afterbuy/core/server";
import { alertEvidence, alerts, poolSnapshots, poolState, telegramLinks, type Db } from "@afterbuy/core/db";
import { narrate } from "./alertWriter";
import { log } from "./log";
import type { Watcher, WatchedPool } from "./poolRegistry";
import type { Recorder } from "./recorder";
import { renderAlert, type TelegramBot } from "./telegram";
import type { StreamManager } from "./wsClient";

const ALERT_STATE_MS = 30 * 60_000;
/** Stands in for a user id in debounce keys of public-board alerts. */
const PUBLIC = "public";

export interface EngineDeps {
  db: Db;
  cg: CoinGeckoRest;
  recorder: Recorder;
  telegram: TelegramBot | null;
  appUrl: string;
  llm: { apiKey: string; model: string };
}

export function keyNumbers(results: DetectorResult[], lang: Lang): string[] {
  const out: string[] = [];
  for (const r of results.filter((x) => x.fired)) {
    const m = r.metrics;
    const label = DETECTOR_LABEL[lang][r.detector];
    switch (r.detector) {
      case "sellTakeover":
        out.push(`${label}: m5 sells ${fmtUsd(m.m5SellUsd)} vs buys ${fmtUsd(m.m5BuyUsd)}, ${fmtNum(m.m5Sellers, 0)} sellers`);
        break;
      case "sellWave":
        out.push(`${label}: m5 sells ${fmtUsd(m.m5SellUsd)} vs 1h avg ${fmtUsd(m.baselineM5SellUsd)}`);
        break;
      case "priceBreakdown":
        out.push(`${label}: −${fmtPct(m.priceDropPct)} (${fmtUsd(m.peakPriceUsd)} → ${fmtUsd(m.lastPriceUsd)})`);
        break;
      case "liquidityLeaving":
        out.push(`${label}: ${fmtUsd(m.peakReserveUsd)} → ${fmtUsd(m.lastReserveUsd)}, removed ${fmtUsd(m.removedUsd)}`);
        break;
      case "holderExit":
        out.push(`${label}: #${fmtNum(m.holderRank, 0)} −${fmtPct(m.holderDropPct)}`);
        break;
    }
  }
  return out;
}

export class Engine {
  monitors = new Map<string, PoolMonitor>();
  registry = new Map<string, WatchedPool>();
  private lastAlert = new Map<string, { at: number; severity: Status }>();
  /** Latest top-holder snapshot already alerted on, per audience and token (a token can have several watched pools). */
  private alertedHolderSnapshot = new Map<string, number>();
  private alertStateUntil = new Map<string, number>();
  private dirty = new Set<string>();
  private lastSnapshotAt = new Map<string, number>();
  private poolStatus = new Map<string, Status>();
  private liqUnsupported = new Set<string>();
  private lastLiqFetch = new Map<string, number>();
  private holdersDisabled = false;
  private evaluating = false;
  stream: StreamManager | null = null;
  alertsFired = 0;

  constructor(private d: EngineDeps) {}

  /** Seed debounce state from the DB so a restart does not re-send alerts. */
  async seedDebounce() {
    const since = new Date(Date.now() - 60 * 60_000);
    const rows = await this.d.db
      .select({ userId: alerts.userId, pool: alerts.poolAddress, severity: alerts.severity, at: alerts.detectedAt })
      .from(alerts)
      .where(gt(alerts.detectedAt, since))
      .orderBy(desc(alerts.detectedAt));
    for (const r of rows) {
      const k = `${r.userId ?? PUBLIC}:${r.pool}`;
      if (!this.lastAlert.has(k)) this.lastAlert.set(k, { at: r.at.getTime(), severity: r.severity as Status });
    }
  }

  setRegistry(reg: Map<string, WatchedPool>) {
    this.registry = reg;
    for (const [pool, wp] of reg) {
      if (!this.monitors.has(pool)) this.monitors.set(pool, new PoolMonitor({ pool, mint: wp.mint, side: wp.side }));
      const sym = wp.symbol;
      void this.d.recorder.writeMeta(pool, { mint: wp.mint, side: wp.side, symbol: sym, title: `${sym ?? wp.mint.slice(0, 6)} · ${wp.name ?? pool.slice(0, 6)}` }).catch(() => {});
    }
    for (const pool of [...this.monitors.keys()]) if (!reg.has(pool)) this.monitors.delete(pool);
    // A snapshot pair is replaced every hour, so anything older than two can never repeat.
    for (const [k, at] of this.alertedHolderSnapshot) if (Date.now() - at > 2 * 60 * 60_000) this.alertedHolderSnapshot.delete(k);
  }

  alertStatePools(now = Date.now()): string[] {
    return [...this.alertStateUntil.entries()].filter(([p, until]) => until > now && this.registry.has(p)).map(([p]) => p);
  }

  ingest(line: RecordedLine) {
    this.d.recorder.write(line);
    const m = this.monitors.get(line.pool);
    if (!m) return;
    if (m.ingest(line)) this.dirty.add(line.pool);
  }

  /** REST poll: price + reserve for every watched pool (one call per 50 pools). */
  async pollPools() {
    const pools = [...this.registry.keys()];
    if (!pools.length) return;
    try {
      const ev = await this.d.cg.poolsMulti(pools, 15_000);
      for (const p of ev.data) {
        this.ingest({ receivedAt: ev.receivedAt, src: "rest", source: ev.endpoint, pool: p.address, data: p });
      }
    } catch (e) {
      log.warn("pool poll failed", e);
    }
  }

  /** Liquidity events for pools in alert state, at most every 3 minutes per pool. */
  async pollLiquidity(pools = this.alertStatePools(), force = false) {
    for (const pool of pools) {
      if (this.liqUnsupported.has(pool)) continue;
      const last = this.lastLiqFetch.get(pool) ?? 0;
      if (!force && Date.now() - last < 3 * 60_000) continue;
      this.lastLiqFetch.set(pool, Date.now());
      try {
        const ev = await this.d.cg.liquidityEvents(pool, "remove");
        if (!ev) {
          this.liqUnsupported.add(pool); // DEX not covered by liquidity_events (PumpSwap / Meteora DAMM v2 only)
          continue;
        }
        this.ingest({ receivedAt: ev.receivedAt, src: "rest", source: ev.endpoint, pool, data: ev.data });
      } catch (e) {
        log.warn(`liquidity events failed for ${pool}`, e);
      }
    }
  }

  /** Hourly top-holder snapshots per watched token (Analyst+). */
  async pollHolders() {
    if (this.holdersDisabled) return;
    const byMint = new Map<string, string[]>();
    for (const wp of this.registry.values()) byMint.set(wp.mint, [...(byMint.get(wp.mint) ?? []), wp.pool]);
    for (const [mint, pools] of byMint) {
      try {
        const ev = await this.d.cg.topHolders(mint, 40);
        for (const pool of pools) this.ingest({ receivedAt: ev.receivedAt, src: "rest", source: ev.endpoint, pool, data: ev.data });
      } catch (e) {
        if (e instanceof CoinGeckoError && (e.status === 401 || e.status === 403)) {
          log.warn("top_holders not available on this plan; holder-exit detector disabled");
          this.holdersDisabled = true;
          return;
        }
        log.warn(`top holders failed for ${mint}`, e);
      }
    }
  }

  /** Evaluate dirty pools (or all, for time-based windows). */
  async evaluate(all = false) {
    if (this.evaluating) return;
    this.evaluating = true;
    try {
      const pools = all ? [...this.monitors.keys()] : [...this.dirty];
      this.dirty.clear();
      const now = Date.now();
      for (const pool of pools) await this.evaluatePool(pool, now);
    } finally {
      this.evaluating = false;
    }
  }

  private async evaluatePool(pool: string, now: number) {
    const m = this.monitors.get(pool);
    const wp = this.registry.get(pool);
    if (!m || !wp) return;
    const display = m.evaluate(now, DEFAULT_THRESHOLDS);
    this.poolStatus.set(pool, display.status);
    await this.writeState(pool, wp, m, display.status, now);

    let anyFired = display.status !== "ok";
    const audience: Array<{ id: string; watcher: Watcher | null; thresholds: Thresholds }> = wp.watchers.map((w) => ({ id: w.userId, watcher: w, thresholds: w.thresholds }));
    if (wp.isPublic) audience.push({ id: PUBLIC, watcher: null, thresholds: DEFAULT_THRESHOLDS });
    for (const a of audience) {
      let ev = m.evaluate(now, a.thresholds);
      if (ev.status === "ok") continue;
      anyFired = true;
      const key = `${a.id}:${pool}`;
      const holderKey = `${a.id}:${wp.mint}`;
      const repeated = () => isRepeatedHolderExit(ev.fired, m.holders.at(-1)?.at ?? null, this.alertedHolderSnapshot.get(holderKey) ?? null);
      if (repeated()) continue;
      if (!shouldAlert(ev.status, this.lastAlert.get(key) ?? null, now, a.thresholds.debounceMin)) continue;
      // Before alerting, look for remove-liquidity events so the alert can name a cause if there is one.
      if (!this.liqUnsupported.has(pool)) {
        await this.pollLiquidity([pool], true);
        ev = m.evaluate(now, a.thresholds);
        if (ev.status === "ok" || repeated()) continue;
      }
      this.lastAlert.set(key, { at: now, severity: ev.status });
      if (ev.fired.some((r) => r.detector === "holderExit")) this.alertedHolderSnapshot.set(holderKey, m.holders.at(-1)!.at);
      await this.createAlert(wp, a.watcher, m, ev.results, ev.status as Exclude<Status, "ok">, now).catch((e) => log.error("create alert failed", e));
    }
    if (anyFired) {
      const was = this.alertStateUntil.get(pool) ?? 0;
      this.alertStateUntil.set(pool, now + ALERT_STATE_MS);
      if (was < now) this.syncStream();
    }
  }

  syncStream() {
    this.stream?.update([...this.registry.keys()], this.alertStatePools());
  }

  private async writeState(pool: string, wp: WatchedPool, m: PoolMonitor, status: Status, now: number) {
    const stats = m.latestStats;
    const lastPrice = m.prices.at(-1);
    const lastReserve = m.reserves.at(-1);
    const streamState = this.stream?.poolState(pool) ?? "degraded";
    const values = {
      poolAddress: pool,
      mint: wp.mint,
      streamState,
      status,
      m5: stats?.m5 ?? null,
      h1: stats?.h1 ?? null,
      statsAt: stats ? new Date(stats.msg.t * 1000) : null,
      priceUsd: lastPrice?.priceUsd ?? null,
      reserveUsd: lastReserve?.reserveUsd ?? null,
      restAt: lastReserve ? new Date(lastReserve.t) : null,
      lastMessageAt: stats ? new Date(stats.msg.t * 1000) : null,
      updatedAt: new Date(now),
    };
    await this.d.db.insert(poolState).values(values).onConflictDoUpdate({ target: poolState.poolAddress, set: values });
    const lastSnap = this.lastSnapshotAt.get(pool) ?? 0;
    if (now - lastSnap >= 15_000 && (stats || lastPrice)) {
      this.lastSnapshotAt.set(pool, now);
      await this.d.db.insert(poolSnapshots).values({
        poolAddress: pool,
        source: stats && now - stats.msg.t * 1000 < 60_000 ? "ws" : "rest",
        at: new Date(now),
        m5: stats?.m5 ?? null,
        priceUsd: lastPrice?.priceUsd ?? null,
        reserveUsd: lastReserve?.reserveUsd ?? null,
      });
    }
  }

  /** Mark stream state on all pools (called when sockets change state). */
  async refreshStreamStates() {
    if (!this.stream) return;
    for (const pool of this.registry.keys()) {
      await this.d.db
        .update(poolState)
        .set({ streamState: this.stream.poolState(pool), updatedAt: new Date() })
        .where(eq(poolState.poolAddress, pool));
    }
  }

  private async createAlert(wp: WatchedPool, w: Watcher | null, m: PoolMonitor, results: DetectorResult[], severity: Exclude<Status, "ok">, now: number) {
    const fired = results.filter((r) => r.fired);
    const price = m.prices.at(-1)?.priceUsd ?? null;
    const reserve = m.reserves.at(-1)?.reserveUsd ?? null;
    const exposure = w ? computeExposure(w.balance, price, reserve, w.thresholds.exposureWarnPct) : null;
    const symbol = w?.symbol ?? wp.symbol;
    const liq = fired.find((r) => r.detector === "liquidityLeaving");
    const causeKnown = (liq?.metrics.removeEvents ?? 0) > 0 || fired.some((r) => r.detector === "holderExit");
    const bundle: AlertBundle = {
      token: { mint: wp.mint, symbol, name: w?.name ?? wp.tokenName },
      pool: { address: wp.pool, name: wp.name, dex: wp.dex, side: wp.side },
      severity,
      detectedAt: new Date(now).toISOString(),
      detectors: results,
      exposure,
      causeKnown,
    };
    const text = await narrate(bundle, this.d.llm);
    const [row] = await this.d.db
      .insert(alerts)
      .values({
        userId: w?.userId ?? null,
        walletAddress: w?.walletAddress ?? null,
        mint: wp.mint,
        symbol,
        poolAddress: wp.pool,
        poolName: wp.name,
        severity,
        bundle,
        messageEn: text.en,
        messageId: text.id,
        narrator: text.narrator,
        detectedAt: new Date(now),
      })
      .returning({ id: alerts.id });
    if (!row) return;
    this.alertsFired++;
    const evidence = m.evidenceFor(fired);
    if (evidence.length) {
      await this.d.db.insert(alertEvidence).values(
        evidence.map(({ ref, line }) => ({
          alertId: row.id,
          refId: ref.id,
          kind: ref.kind,
          source: ref.source,
          at: new Date(ref.at),
          receivedAt: new Date(line.receivedAt),
          payload: line.data as object,
        })),
      );
    }
    log.info(`ALERT ${severity} ${symbol ?? wp.mint} pool=${wp.pool} user=${w?.userId.slice(0, 8) ?? PUBLIC} detectors=${fired.map((r) => r.detector).join(",")}`);
    if (w) await this.notify(row.id, wp, w, bundle, text.en, text.id).catch((e) => log.warn("telegram send failed", e));
  }

  private async notify(alertId: string, wp: WatchedPool, w: Watcher, bundle: AlertBundle, en: string, id: string) {
    if (!this.d.telegram) return;
    const [link] = await this.d.db
      .select()
      .from(telegramLinks)
      .where(and(eq(telegramLinks.userId, w.userId), eq(telegramLinks.active, true), sql`${telegramLinks.chatId} is not null`))
      .limit(1);
    if (!link?.chatId) return;
    const mutedUntil = (link.mutes as Record<string, string>)[wp.mint];
    if (mutedUntil && Date.parse(mutedUntil) > Date.now()) return;
    const actionUrl = `${this.d.appUrl}/api/actions/exit?alert=${alertId}`;
    const msg = renderAlert({
      severity: bundle.severity,
      symbol: w.symbol ?? wp.mint.slice(0, 6),
      text: w.lang === "id" ? id : en,
      keyNumbers: keyNumbers(bundle.detectors, w.lang),
      detectedAt: bundle.detectedAt,
      incidentUrl: `${this.d.appUrl}/incident/${alertId}`,
      exitUrl: `${this.d.appUrl}/dashboard?exit=${alertId}`,
      blinkUrl: actionUrl.startsWith("https://") ? `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}` : null,
      lang: w.lang,
    });
    await this.d.telegram.send(link.chatId, msg.text, msg.buttons);
    await this.d.db.update(alerts).set({ telegramSentAt: new Date() }).where(eq(alerts.id, alertId));
  }

  summary() {
    const counts: Record<string, number> = {};
    for (const s of this.poolStatus.values()) counts[s] = (counts[s] ?? 0) + 1;
    return { pools: this.registry.size, statuses: counts, alertsFired: this.alertsFired, alertState: this.alertStatePools().length, worstRank: Math.max(0, ...[...this.poolStatus.values()].map((s) => SEVERITY_RANK[s])) };
  }
}
