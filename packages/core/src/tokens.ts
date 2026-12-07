// Tokens skipped by default: stablecoins, SOL/wSOL and liquid staking tokens. Afterbuy is for the long tail.
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export const DEFAULT_SKIP_MINTS: Record<string, string> = {
  [WSOL_MINT]: "SOL / wSOL",
  [USDC_MINT]: "stablecoin",
  [USDT_MINT]: "stablecoin",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "stablecoin", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA": "stablecoin", // USDS
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So": "liquid staking SOL",
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn": "liquid staking SOL",
  "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v": "liquid staking SOL",
  "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1": "liquid staking SOL",
};

/** Tokens above this market cap count as large caps and are skipped unless the user opts in. */
export const LARGE_CAP_USD = 1_000_000_000;

export function skipReason(mint: string, marketCapUsd: number | null, includeLargeCaps: boolean): string | null {
  if (DEFAULT_SKIP_MINTS[mint]) return DEFAULT_SKIP_MINTS[mint]!;
  if (!includeLargeCaps && marketCapUsd != null && marketCapUsd >= LARGE_CAP_USD) return "large cap";
  return null;
}
