import { describe, expect, it } from "vitest";
import type { RecordedLine } from "../coingecko/ws-types";
import { allowedNumbers, extractNumbers, templateNarration, validateNarration } from "../format";
import { PoolMonitor } from "../monitor";
import { DEFAULT_THRESHOLDS, type AlertBundle } from "../types";

// Synthetic lines to exercise the pipeline. Not real market data.
const POOL = "PoolTest1111111111111111111111111111111111";
const at = (s: number) => new Date(s * 1000).toISOString();
const g5 = (t: number, m5: object, h1: object): RecordedLine => ({
  receivedAt: at(t),
  src: "ws",
  source: "OnchainPoolStats",
  pool: POOL,
  data: { c: "G5", n: "solana", pa: POOL, m5, h1, t },
});

describe("PoolMonitor", () => {
  it("runs detectors from G5 and keeps evidence", () => {
    const m = new PoolMonitor({ pool: POOL, mint: "MINT", side: "base" });
    m.ingest(g5(1000, { b: 2, s: 20, by: 2, sl: 9, bvo: 1000, svo: 8000 }, { b: 30, s: 40, by: 20, sl: 25, bvo: 10000, svo: 12000 }));
    const ev = m.evaluate(1000_000 + 5000, DEFAULT_THRESHOLDS);
    const names = ev.fired.map((r) => r.detector).sort();
    expect(names).toEqual(["sellTakeover", "sellWave"]);
    expect(ev.status).toBe("warning");
    const evidence = m.evidenceFor(ev.fired);
    expect(evidence).toHaveLength(1);
    expect(evidence[0]!.line.source).toBe("OnchainPoolStats");
  });

  it("flips buy/sell when the held token is the quote side", () => {
    const m = new PoolMonitor({ pool: POOL, mint: "MINT", side: "quote" });
    m.ingest(g5(1000, { b: 20, s: 2, by: 9, sl: 2, bvo: 8000, svo: 1000 }, { svo: 10000, bvo: 12000 }));
    expect(m.latestStats!.m5!.svo).toBe(8000);
    expect(m.evaluate(1000_000, DEFAULT_THRESHOLDS).fired.map((r) => r.detector)).toContain("sellTakeover");
  });

  it("ignores stale pool stats", () => {
    const m = new PoolMonitor({ pool: POOL, mint: "MINT", side: "base" });
    m.ingest(g5(1000, { b: 2, s: 20, by: 2, sl: 9, bvo: 1000, svo: 8000 }, { svo: 12000 }));
    expect(m.evaluate(1000_000 + 11 * 60_000, DEFAULT_THRESHOLDS).status).toBe("ok");
  });

  it("reads REST pool snapshots for price and reserve", () => {
    const m = new PoolMonitor({ pool: POOL, mint: "MINT", side: "base" });
    const rest = (t: number, price: number, reserve: number): RecordedLine => ({
      receivedAt: at(t),
      src: "rest",
      source: "GET /onchain/networks/solana/pools/multi/{addresses}",
      pool: POOL,
      data: { address: POOL, baseTokenPriceUsd: price, quoteTokenPriceUsd: 150, reserveUsd: reserve },
    });
    m.ingest(rest(1000, 1, 100_000));
    m.ingest(rest(1600, 0.7, 60_000));
    const ev = m.evaluate(1600_000, DEFAULT_THRESHOLDS);
    expect(ev.fired.map((r) => r.detector).sort()).toEqual(["liquidityLeaving", "priceBreakdown"]);
    expect(ev.status).toBe("exit-now");
  });
});

describe("narration validator", () => {
  const bundle: AlertBundle = {
    token: { mint: "M", symbol: "PEPE2", name: "Pepe 2" },
    pool: { address: "P", name: "PEPE2 / SOL", dex: "raydium" },
    severity: "warning",
    detectedAt: "2026-12-08T00:00:00.000Z",
    causeKnown: false,
    exposure: { positionUsd: 1234.56, poolReserveUsd: 50000, shareOfLiquidityPct: 2.469, largeVsLiquidity: true },
    detectors: [
      {
        detector: "sellTakeover",
        fired: true,
        severity: "watch",
        metrics: { m5SellUsd: 12345.67, m5BuyUsd: 2000, m5Sellers: 11, sellBuyRatio: 6.1728 },
        thresholds: { ratio: 3, minSellers: 5, minSellUsd: 2000 },
        evidenceRefs: [],
      },
    ],
  };
  it("template output always validates, in both languages", () => {
    for (const lang of ["en", "id"] as const) {
      const text = templateNarration(bundle, lang);
      expect(validateNarration(text, bundle)).toEqual({ ok: true, offending: [] });
    }
  });
  it("rejects invented numbers and predictions", () => {
    expect(validateNarration("Sellers dumped $99,000 of PEPE2.", bundle).ok).toBe(false);
    expect(validateNarration("PEPE2 will fall further.", bundle).ok).toBe(false);
    expect(validateNarration("11 sellers sold $12.3K of PEPE2 in 5 minutes.", bundle).ok).toBe(true);
  });
  it("parses K/M and separators", () => {
    expect(extractNumbers("$12.3K and $1.5M, 1,234 and 2,5%")).toEqual([12300, 1_500_000, 1234, 2.5]);
    expect(allowedNumbers(bundle)).toContain(12345.67);
  });
});
