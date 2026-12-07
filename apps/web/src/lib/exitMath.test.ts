import { describe, expect, it } from "vitest";
import { amountForPct, reviewQuote } from "./exitMath";

describe("amountForPct", () => {
  it("uses integer math", () => {
    expect(amountForPct(1000n, 50)).toBe(500n);
    expect(amountForPct(1001n, 33.33)).toBe(333n);
    expect(amountForPct(123456789012345678901n, 100)).toBe(123456789012345678901n);
  });
});

describe("reviewQuote", () => {
  it("computes deviation from the CoinGecko price and warnings", () => {
    const r = reviewQuote({
      inAmountRaw: "1000000000", // 1000 tokens with 6 decimals
      inDecimals: 6,
      outAmountRaw: "90000000", // 90 USDC
      otherAmountThresholdRaw: "87300000",
      outDecimals: 6,
      priceImpactPct: "0.06",
      slippageBps: 300,
      cgInPriceUsd: 0.1,
      cgOutPriceUsd: 1,
    });
    expect(r.inAmountUi).toBe(1000);
    expect(r.expectedOutUi).toBe(90);
    expect(r.minOutUi).toBe(87.3);
    expect(r.cgInValueUsd).toBeCloseTo(100);
    expect(r.deviationPct).toBeCloseTo(-10);
    expect(r.priceImpactPct).toBeCloseTo(6);
    expect(r.impliedPriceUsd).toBeCloseTo(0.09);
    expect(r.warnings.length).toBe(2);
  });
  it("handles a missing reference price", () => {
    const r = reviewQuote({ inAmountRaw: "1", inDecimals: 0, outAmountRaw: "1", otherAmountThresholdRaw: "1", outDecimals: 0, priceImpactPct: "0", slippageBps: 50, cgInPriceUsd: null, cgOutPriceUsd: 1 });
    expect(r.deviationPct).toBeNull();
    expect(r.warnings).toContain("No CoinGecko reference price for this token.");
  });
});
