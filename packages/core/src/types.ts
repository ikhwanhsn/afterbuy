// Shared domain types. Field names of CoinGecko payloads live in coingecko/ws-types.ts.

export type Severity = "watch" | "warning" | "exit-now";
export type Status = "ok" | Severity;
export type Lang = "en" | "id";

export const SEVERITY_RANK: Record<Status, number> = {
  ok: 0,
  watch: 1,
  warning: 2,
  "exit-now": 3,
};

export function maxSeverity(a: Status, b: Status): Status {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

export type DetectorId =
  | "sellTakeover"
  | "sellWave"
  | "priceBreakdown"
  | "liquidityLeaving"
  | "holderExit";

/** A pointer to one raw input (a stream message or a REST response) that a number came from. */
export interface EvidenceRef {
  id: string;
  kind: "ws" | "rest";
  /** e.g. "OnchainPoolStats (G5)" or "GET /onchain/networks/solana/pools/multi/{addresses}" */
  source: string;
  /** ISO-8601 UTC time of the data point (from the payload where available). */
  at: string;
}

export interface DetectorResult {
  detector: DetectorId;
  fired: boolean;
  severity: Severity | null;
  /** Every number the detector used, by name. These are the only numbers an alert may quote. */
  metrics: Record<string, number>;
  /** Thresholds in force when it ran. */
  thresholds: Record<string, number>;
  evidenceRefs: EvidenceRef[];
  /** Why it did not run, e.g. "no h1 baseline". */
  skippedReason?: string;
}

export interface Thresholds {
  /** minNetSellPct: sells minus buys in 5 minutes, as a percent of the pool's liquidity. */
  sellTakeover: { ratio: number; minSellers: number; minSellUsd: number; minNetSellPct: number };
  sellWave: { multiple: number; minSellUsd: number; minNetSellPct: number };
  priceBreakdown: { dropPct: number; windowMin: number };
  liquidityLeaving: { dropPct: number; windowMin: number; removeMinPctOfReserve: number };
  holderExit: { dropPct: number; topN: number };
  debounceMin: number;
  /** Warn that the exit will move the price when position / pool liquidity is at least this. */
  exposureWarnPct: number;
}

// Net selling of 1% of liquidity moves a standard constant-product pool by roughly 4%. Less than that is noise to a holder.
export const DEFAULT_THRESHOLDS: Thresholds = {
  sellTakeover: { ratio: 3, minSellers: 5, minSellUsd: 2000, minNetSellPct: 1 },
  sellWave: { multiple: 4, minSellUsd: 1000, minNetSellPct: 1 },
  priceBreakdown: { dropPct: 20, windowMin: 15 },
  liquidityLeaving: { dropPct: 30, windowMin: 30, removeMinPctOfReserve: 10 },
  holderExit: { dropPct: 50, topN: 10 },
  debounceMin: 15,
  exposureWarnPct: 2,
};

/** Merge a partial user override onto defaults, ignoring non-finite or negative values. */
export function resolveThresholds(override?: unknown): Thresholds {
  const out = structuredClone(DEFAULT_THRESHOLDS) as unknown as Record<string, unknown>;
  if (!override || typeof override !== "object") return out as unknown as Thresholds;
  for (const [k, v] of Object.entries(override as Record<string, unknown>)) {
    if (!(k in out)) continue;
    const base = out[k];
    if (typeof base === "number") {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
    } else if (base && typeof base === "object" && v && typeof v === "object") {
      const b = base as Record<string, number>;
      for (const [kk, vv] of Object.entries(v as Record<string, unknown>)) {
        if (kk in b && typeof vv === "number" && Number.isFinite(vv) && vv >= 0) b[kk] = vv;
      }
    }
  }
  return out as unknown as Thresholds;
}

export interface Exposure {
  positionUsd: number;
  poolReserveUsd: number;
  /** Percent of the pool's liquidity the position represents. */
  shareOfLiquidityPct: number;
  largeVsLiquidity: boolean;
}

export interface AlertBundle {
  token: { mint: string; symbol: string | null; name: string | null };
  /** `side`: which side of the pool the held token is (missing on alerts from before 14 Dec 2026). */
  pool: { address: string; name: string | null; dex: string | null; side?: "base" | "quote" };
  severity: Severity;
  detectedAt: string;
  detectors: DetectorResult[];
  exposure: Exposure | null;
  /** True when no data source explains a cause (CoinGecko shows no remove-liquidity event etc.). */
  causeKnown: boolean;
}
