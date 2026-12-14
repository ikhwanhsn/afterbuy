import { describe, expect, it } from "vitest";
import { matchedScore, outcomeAt, quarterHours, score, type Candle } from "../outcomes";

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
/** A candle that opens `min` minutes after T0 and closes at `close`. */
const c = (min: number, close: number): Candle => [(T0 + min * 60_000) / 1000, close, close, close, close, 1];

describe("outcomeAt", () => {
  it("does not count a crash that happened before the alert in the same minute", () => {
    // 100 until T0, the crash to 75 prints in the next minute, and the alert fires 41 seconds into it.
    const o = outcomeAt([c(-1, 100), c(0, 75), c(1, 74), c(30, 78)], T0 + 41_000)!;
    expect(o.priceUsd).toBe(75);
    expect(o.worst60Pct).toBeCloseTo(-1.33, 1);
    expect(o.change60Pct).toBeCloseTo(4);
  });
  it("starts an exact-minute moment from the candle that just closed", () => {
    // The candle that opens at T0 closes a minute later, so it must not set the starting price.
    const o = outcomeAt([c(-2, 10), c(-1, 8), c(0, 4)], T0)!;
    expect(o.priceUsd).toBe(8);
    expect(o.worst60Pct).toBe(-50);
  });
  it("measures 15m, 60m and the lowest close in between", () => {
    const o = outcomeAt([c(-1, 100), c(10, 90), c(30, 60), c(50, 80), c(61, 1)], T0)!;
    expect(o.change15Pct).toBeCloseTo(-10);
    expect(o.worst60Pct).toBeCloseTo(-40);
    expect(o.change60Pct).toBeCloseTo(-20); // the candle after the window is ignored
  });
  it("carries the last price through minutes with no trades", () => {
    expect(outcomeAt([c(-30, 5)], T0)).toEqual({ priceUsd: 5, change15Pct: 0, change60Pct: 0, worst60Pct: 0 });
  });
  it("is null when there is no earlier price", () => expect(outcomeAt([c(1, 5)], T0)).toBeNull());
});

describe("quarterHours", () => {
  it("lists marks after `from` up to `to`", () => {
    expect(quarterHours(T0, T0 + 31 * 60_000)).toEqual([T0 + 15 * 60_000, T0 + 30 * 60_000]);
  });
});

describe("score", () => {
  it("counts falls of 10% or more and takes medians", () => {
    const s = score([{ worst60Pct: -10, change60Pct: 5 }, { worst60Pct: -2, change60Pct: 1 }, { worst60Pct: -30, change60Pct: -20 }])!;
    expect(s).toEqual({ n: 3, fell10Pct: (2 / 3) * 100, medianWorst60Pct: -10, medianChange60Pct: 1 });
  });
  it("has no score without data", () => expect(score([])).toBeNull());
});

describe("matchedScore", () => {
  it("compares each alert with its own pool, not with the whole board", () => {
    const row = (pool: string, worst60Pct: number) => ({ pool, worst60Pct, change60Pct: 0 });
    const calm = Array.from({ length: 98 }, () => row("calm", 0));
    const wild = [row("wild", -20), row("wild", -5)];
    const s = matchedScore([row("wild", -20), row("wild", -30)], [...calm, ...wild])!;
    expect(s.fell10Pct).toBe(100);
    expect(s.baselineFell10Pct).toBe(50); // the calm pool never alerted, so it does not dilute the baseline
  });
  it("says so when a pool has no baseline yet", () => {
    expect(matchedScore([{ pool: "a", worst60Pct: -1, change60Pct: 0 }], [])!.baselineFell10Pct).toBeNull();
  });
});
