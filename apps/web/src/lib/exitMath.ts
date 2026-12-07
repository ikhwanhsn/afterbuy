// Pure math for the exit review screen. Unit-tested in exitMath.test.ts.

export const OUTPUTS = {
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, symbol: "USDC" },
  SOL: { mint: "So11111111111111111111111111111111111111112", decimals: 9, symbol: "SOL" },
} as const;
export type OutputSymbol = keyof typeof OUTPUTS;

/** raw × pct / 100 with integer math; 100% returns the whole balance. */
export function amountForPct(raw: bigint, pct: number): bigint {
  if (pct >= 100) return raw;
  const bp = BigInt(Math.round(pct * 100));
  return (raw * bp) / 10_000n;
}

export function toUi(raw: string | bigint, decimals: number): number {
  return Number(BigInt(raw)) / 10 ** decimals;
}

export interface ExitReview {
  inAmountUi: number;
  expectedOutUi: number;
  minOutUi: number;
  priceImpactPct: number;
  slippageBps: number;
  cgInPriceUsd: number | null;
  cgOutPriceUsd: number | null;
  /** Value of what you sell at the CoinGecko price. */
  cgInValueUsd: number | null;
  /** Value of what Jupiter says you get, at the CoinGecko price of the output token. */
  quoteOutValueUsd: number | null;
  /** (quote out value − CoinGecko in value) / CoinGecko in value × 100. Negative = you get less than CoinGecko's price implies. */
  deviationPct: number | null;
  /** The per-token exit price the quote implies, in USD. */
  impliedPriceUsd: number | null;
  warnings: string[];
}

export function reviewQuote(p: {
  inAmountRaw: string;
  inDecimals: number;
  outAmountRaw: string;
  otherAmountThresholdRaw: string;
  outDecimals: number;
  priceImpactPct: string | number;
  slippageBps: number;
  cgInPriceUsd: number | null;
  cgOutPriceUsd: number | null;
}): ExitReview {
  const inUi = toUi(p.inAmountRaw, p.inDecimals);
  const outUi = toUi(p.outAmountRaw, p.outDecimals);
  const minUi = toUi(p.otherAmountThresholdRaw, p.outDecimals);
  // Jupiter v1 returns priceImpactPct as a fraction string ("0.0123" = 1.23%).
  const impact = Math.abs(Number(p.priceImpactPct) || 0) * 100;
  const inUsd = p.cgInPriceUsd != null ? inUi * p.cgInPriceUsd : null;
  const outUsd = p.cgOutPriceUsd != null ? outUi * p.cgOutPriceUsd : null;
  const deviation = inUsd && outUsd != null && inUsd > 0 ? ((outUsd - inUsd) / inUsd) * 100 : null;
  const implied = outUsd != null && inUi > 0 ? outUsd / inUi : null;
  const warnings: string[] = [];
  if (impact >= 5) warnings.push(`High price impact: ${impact.toFixed(2)}%.`);
  if (deviation != null && deviation <= -5) warnings.push(`The quote is ${Math.abs(deviation).toFixed(2)}% below the CoinGecko price.`);
  if (p.slippageBps >= 1000) warnings.push(`Slippage tolerance is ${(p.slippageBps / 100).toFixed(1)}%.`);
  if (p.cgInPriceUsd == null) warnings.push("No CoinGecko reference price for this token.");
  return {
    inAmountUi: inUi,
    expectedOutUi: outUi,
    minOutUi: minUi,
    priceImpactPct: impact,
    slippageBps: p.slippageBps,
    cgInPriceUsd: p.cgInPriceUsd,
    cgOutPriceUsd: p.cgOutPriceUsd,
    cgInValueUsd: inUsd,
    quoteOutValueUsd: outUsd,
    deviationPct: deviation,
    impliedPriceUsd: implied,
    warnings,
  };
}
