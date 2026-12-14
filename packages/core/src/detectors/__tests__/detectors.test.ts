import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS as T, resolveThresholds, type DetectorResult } from "../../types";
import { combineSeverity, isRepeatedHolderExit, shouldAlert } from "../severity";
import { holderExit } from "../holderExit";
import { liquidityLeaving } from "../liquidityLeaving";
import { priceBreakdown } from "../priceBreakdown";
import { sellTakeover } from "../sellTakeover";
import { sellWave } from "../sellWave";
import { ref, win } from "./helpers";

describe("sellTakeover", () => {
  it("fires when ratio, sellers and USD all clear the bar", () => {
    const r = sellTakeover({ m5: win({ svo: 9000, bvo: 3000, sl: 6, by: 2, s: 10, b: 3 }), ref: ref("a") }, T.sellTakeover);
    expect(r.fired).toBe(true);
    expect(r.severity).toBe("watch");
    expect(r.metrics.sellBuyRatio).toBe(3);
    expect(r.evidenceRefs[0]!.id).toBe("a");
  });
  it("needs enough sellers", () => {
    expect(sellTakeover({ m5: win({ svo: 9000, bvo: 1000, sl: 4 }), ref: null }, T.sellTakeover).fired).toBe(false);
  });
  it("needs enough sell USD", () => {
    expect(sellTakeover({ m5: win({ svo: 1999, bvo: 100, sl: 10 }), ref: null }, T.sellTakeover).fired).toBe(false);
  });
  it("escalates to warning at twice the ratio, and handles zero buys", () => {
    const r = sellTakeover({ m5: win({ svo: 5000, bvo: 0, sl: 8 }), ref: null }, T.sellTakeover);
    expect(r.fired).toBe(true);
    expect(r.severity).toBe("warning");
    expect(r.metrics.sellBuyRatio).toBeUndefined();
  });
  it("needs net selling that matters to the pool", () => {
    const m5 = win({ svo: 4000, bvo: 1000, sl: 8 });
    const reserve = (reserveUsd: number) => ({ t: 0, reserveUsd, ref: ref("r") });
    const big = sellTakeover({ m5, ref: ref("a"), reserve: reserve(400_000) }, T.sellTakeover);
    expect(big.fired).toBe(false);
    const small = sellTakeover({ m5, ref: ref("a"), reserve: reserve(100_000) }, T.sellTakeover);
    expect(small.fired).toBe(true);
    expect(small.metrics.netSellPctOfPool).toBe(3);
    expect(small.evidenceRefs.map((x) => x.id)).toEqual(["a", "r"]);
  });
  it("skips without data", () => {
    const r = sellTakeover({ m5: null, ref: null }, T.sellTakeover);
    expect(r.fired).toBe(false);
    expect(r.skippedReason).toBeDefined();
  });
});

describe("sellWave", () => {
  it("compares m5 sells with h1/12", () => {
    const r = sellWave({ m5: win({ svo: 4000 }), h1: win({ svo: 12000 }), ref: null }, T.sellWave);
    expect(r.metrics.baselineM5SellUsd).toBe(1000);
    expect(r.metrics.multipleOfBaseline).toBe(4);
    expect(r.fired).toBe(true);
  });
  it("does not fire below the multiple", () => {
    expect(sellWave({ m5: win({ svo: 3900 }), h1: win({ svo: 12000 }), ref: null }, T.sellWave).fired).toBe(false);
  });
  it("does not fire when buyers absorb the wave", () => {
    expect(sellWave({ m5: win({ svo: 7000, bvo: 42000 }), h1: win({ svo: 12000 }), ref: null }, T.sellWave).fired).toBe(false);
  });
  it("ignores dust pools", () => {
    expect(sellWave({ m5: win({ svo: 500 }), h1: win({ svo: 600 }), ref: null }, T.sellWave).fired).toBe(false);
  });
});

describe("priceBreakdown", () => {
  const now = 1_000_000_000;
  const pt = (minAgo: number, p: number) => ({ t: now - minAgo * 60_000, priceUsd: p, ref: ref(`p${minAgo}`) });
  it("fires on a 20% drop from the window peak", () => {
    const r = priceBreakdown({ points: [pt(14, 1), pt(10, 1.25), pt(1, 1)], now }, T.priceBreakdown);
    expect(r.metrics.priceDropPct).toBe(20);
    expect(r.metrics.peakPriceUsd).toBe(1.25);
    expect(r.fired).toBe(true);
    expect(r.severity).toBe("warning");
  });
  it("ignores points outside the window", () => {
    expect(priceBreakdown({ points: [pt(20, 2), pt(5, 1), pt(1, 0.95)], now }, T.priceBreakdown).fired).toBe(false);
  });
  it("goes exit-now at twice the drop", () => {
    expect(priceBreakdown({ points: [pt(10, 1), pt(1, 0.55)], now }, T.priceBreakdown).severity).toBe("exit-now");
  });
  it("needs two points", () => {
    expect(priceBreakdown({ points: [pt(1, 1)], now }, T.priceBreakdown).skippedReason).toBeDefined();
  });
});

describe("liquidityLeaving", () => {
  const now = 5_000_000_000;
  const rp = (minAgo: number, v: number) => ({ t: now - minAgo * 60_000, reserveUsd: v, ref: ref(`r${minAgo}`) });
  it("fires on a reserve drop", () => {
    const r = liquidityLeaving({ reserves: [rp(25, 100_000), rp(2, 65_000)], removes: [], now }, T.liquidityLeaving);
    expect(r.metrics.reserveDropPct).toBe(35);
    expect(r.fired).toBe(true);
  });
  it("fires on remove events sized against reserve", () => {
    const r = liquidityLeaving(
      { reserves: [rp(2, 50_000)], removes: [{ t: now - 60_000, volumeUsd: 6000, ref: ref("e1") }], now },
      T.liquidityLeaving,
    );
    expect(r.metrics.removedPctOfReserve).toBe(12);
    expect(r.fired).toBe(true);
    expect(r.evidenceRefs.map((x) => x.id)).toContain("e1");
  });
  it("ignores small removes", () => {
    const r = liquidityLeaving({ reserves: [rp(2, 50_000)], removes: [{ t: now - 60_000, volumeUsd: 100, ref: ref("e") }], now }, T.liquidityLeaving);
    expect(r.fired).toBe(false);
  });
  it("does not count a rise as a drop", () => {
    expect(liquidityLeaving({ reserves: [rp(25, 50_000), rp(2, 100_000)], removes: [], now }, T.liquidityLeaving).fired).toBe(false);
  });
});

describe("holderExit", () => {
  const h = (rank: number, address: string, amount: number, label: string | null = null) => ({ rank, address, amount, label, percentage: null, valueUsd: null });
  const snap = (at: number, holders: ReturnType<typeof h>[]) => ({ at, holders, ref: ref(`h${at}`) });
  it("fires when a top holder halves", () => {
    const r = holderExit({ prev: snap(0, [h(1, "A", 1000), h(2, "B", 500)]), curr: snap(3_600_000, [h(1, "A", 400), h(2, "B", 500)]), exclude: [] }, T.holderExit);
    expect(r.fired).toBe(true);
    expect(r.metrics.holderDropPct).toBe(60);
    expect(r.metrics.minutesBetweenSnapshots).toBe(60);
  });
  it("excludes the pool and LP-labelled accounts", () => {
    const r = holderExit(
      { prev: snap(0, [h(1, "POOL", 1000), h(2, "V", 800, "Raydium Vault"), h(3, "C", 100)]), curr: snap(1, [h(1, "POOL", 1), h(2, "V", 1), h(3, "C", 100)]), exclude: ["POOL"] },
      T.holderExit,
    );
    expect(r.fired).toBe(false);
  });
  it("treats a holder who left the list as a lower bound", () => {
    const r = holderExit({ prev: snap(0, [h(1, "A", 1000), h(2, "B", 300)]), curr: snap(1, [h(1, "B", 300), h(2, "D", 200)]), exclude: [] }, T.holderExit);
    expect(r.metrics.holderDropIsLowerBound).toBe(1);
    expect(r.metrics.holderDropPct).toBe(80);
  });
});

describe("severity", () => {
  type D = "sellTakeover" | "sellWave" | "priceBreakdown" | "liquidityLeaving" | "holderExit";
  const f = (detector: D, severity: "watch" | "warning" | "exit-now") => ({ detector, fired: true, severity, metrics: {}, thresholds: {}, evidenceRefs: [] });
  it("combines by independent families", () => {
    expect(combineSeverity([])).toBe("ok");
    expect(combineSeverity([f("sellTakeover", "watch")])).toBe("watch");
    expect(combineSeverity([f("sellTakeover", "watch"), f("sellWave", "watch")])).toBe("warning");
    expect(combineSeverity([f("sellTakeover", "warning"), f("sellWave", "warning")])).toBe("warning");
    expect(combineSeverity([f("priceBreakdown", "warning"), f("sellWave", "watch")])).toBe("exit-now");
    expect(combineSeverity([f("sellTakeover", "watch"), f("holderExit", "warning")])).toBe("exit-now");
    expect(combineSeverity([f("priceBreakdown", "warning")])).toBe("warning");
  });
  it("debounces for 15 minutes unless severity rises", () => {
    const last = { at: 0, severity: "warning" as const };
    expect(shouldAlert("warning", last, 14 * 60_000, 15)).toBe(false);
    expect(shouldAlert("exit-now", last, 60_000, 15)).toBe(true);
    expect(shouldAlert("warning", last, 15 * 60_000, 15)).toBe(true);
    expect(shouldAlert("ok", null, 0, 15)).toBe(false);
  });
  it("treats one holder-snapshot pair as one event", () => {
    const f = (detector: DetectorResult["detector"]): DetectorResult => ({ detector, fired: true, severity: "warning", metrics: {}, thresholds: {}, evidenceRefs: [] });
    expect(isRepeatedHolderExit([f("holderExit")], 100, 100)).toBe(true);
    expect(isRepeatedHolderExit([f("holderExit")], 100, null)).toBe(false);
    expect(isRepeatedHolderExit([f("holderExit")], 200, 100)).toBe(false); // new snapshot, new event
    expect(isRepeatedHolderExit([f("holderExit"), f("sellWave")], 100, 100)).toBe(false); // new information
  });
});

describe("resolveThresholds", () => {
  it("merges valid overrides and ignores junk", () => {
    const t = resolveThresholds({ sellTakeover: { ratio: 5, minSellers: -1 }, debounceMin: "x", nope: 1 });
    expect(t.sellTakeover.ratio).toBe(5);
    expect(t.sellTakeover.minSellers).toBe(5);
    expect(t.debounceMin).toBe(15);
  });
});
