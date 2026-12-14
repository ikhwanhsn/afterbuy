// Tokens skipped by default: stablecoins, SOL/wSOL, liquid staking tokens and bridged large caps. Afterbuy is for the long tail.
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export const DEFAULT_SKIP_MINTS: Record<string, string> = {
  [WSOL_MINT]: "SOL / wSOL",
  [USDC_MINT]: "stablecoin",
  [USDT_MINT]: "stablecoin",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "stablecoin", // PYUSD
  "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA": "stablecoin", // USDS
  "Dn4noZ5jgGfkntzcQSUZ8czkreiZ1ForXYoV2H8Dm7S1": "stablecoin", // USDT (Wormhole)
  "A9mUU4qviSctJVPJdBJWkb28deg915LYJKrzQ19ji3FM": "stablecoin", // USDC (Wormhole)
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": "bridged large cap", // WETH (Wormhole)
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": "bridged large cap", // WBTC (Wormhole)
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

/** How pools get on the public watch board. Shown on /live exactly as used. */
export const PUBLIC_BOARD_RULE = {
  reserveMin: 40_000,
  reserveMax: 3_000_000,
  fdvMax: 50_000_000,
  volume24hMin: 100_000,
  txCountMin: 300,
  minAgeHours: 24,
  /** A pool stays this long, whatever happens to its price. */
  holdHours: 72,
} as const;
