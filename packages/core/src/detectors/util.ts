import type { DetectorId, DetectorResult, EvidenceRef, Severity } from "../types";

export function result(
  detector: DetectorId,
  fired: boolean,
  severity: Severity | null,
  metrics: Record<string, number>,
  thresholds: Record<string, number>,
  evidenceRefs: EvidenceRef[],
  skippedReason?: string,
): DetectorResult {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(metrics)) if (Number.isFinite(v)) clean[k] = round(v);
  return { detector, fired, severity: fired ? severity : null, metrics: clean, thresholds, evidenceRefs, ...(skippedReason ? { skippedReason } : {}) };
}

export function skipped(detector: DetectorId, thresholds: Record<string, number>, reason: string): DetectorResult {
  return result(detector, false, null, {}, thresholds, [], reason);
}

/** Round to a sensible precision so alerts and the validator see the same numbers. */
export function round(v: number): number {
  const a = Math.abs(v);
  if (a >= 100) return Math.round(v * 100) / 100;
  if (a >= 1) return Math.round(v * 10000) / 10000;
  if (a === 0) return 0;
  return Number(v.toPrecision(6));
}

/**
 * Net selling against the size of the pool. Heavy selling that buyers absorb, or that is tiny next to the pool, does
 * not hurt a holder. Until the pool's liquidity is known, only the direction can be checked.
 */
export function netSelling(
  sellUsd: number,
  buyUsd: number | null | undefined,
  reserveUsd: number | null | undefined,
  minPct: number,
): { ok: boolean; metrics: Record<string, number> } {
  if (buyUsd == null) return { ok: true, metrics: {} };
  const net = sellUsd - buyUsd;
  if (!reserveUsd || reserveUsd <= 0) return { ok: net > 0, metrics: { netSellUsd: net } };
  const pct = (net / reserveUsd) * 100;
  return { ok: net > 0 && pct >= minPct, metrics: { netSellUsd: net, poolReserveUsd: reserveUsd, netSellPctOfPool: pct } };
}

/** One level up, capped at exit-now. */
export function escalate(s: Severity): Severity {
  return s === "watch" ? "warning" : "exit-now";
}
