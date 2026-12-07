import type { DetectorResult, EvidenceRef, Thresholds } from "../types";
import { result, skipped } from "./util";

export interface PricePoint {
  /** UNIX ms of the data point (from the payload). */
  t: number;
  priceUsd: number;
  ref: EvidenceRef;
}

/**
 * Price breakdown: the latest price is ≥ dropPct below the highest price seen in the last windowMin
 * minutes. Points come from OnchainTrade `pu`, OnchainOHLCV close, or REST pool prices.
 * `warning` by default, `exit-now` at twice the drop.
 */
export function priceBreakdown(input: { points: PricePoint[]; now: number }, th: Thresholds["priceBreakdown"]): DetectorResult {
  const t = { dropPct: th.dropPct, windowMin: th.windowMin };
  const from = input.now - th.windowMin * 60_000;
  const pts = input.points.filter((p) => p.t >= from && p.t <= input.now && p.priceUsd > 0).sort((a, b) => a.t - b.t);
  if (pts.length < 2) return skipped("priceBreakdown", t, "fewer than 2 price points in window");
  let peak = pts[0]!;
  for (const p of pts) if (p.priceUsd > peak.priceUsd) peak = p;
  const last = pts[pts.length - 1]!;
  if (last.t < peak.t) return skipped("priceBreakdown", t, "no price after peak");
  const dropPct = ((peak.priceUsd - last.priceUsd) / peak.priceUsd) * 100;
  const fired = dropPct >= th.dropPct;
  const severity = fired && dropPct >= th.dropPct * 2 ? "exit-now" : "warning";
  return result(
    "priceBreakdown",
    fired,
    severity,
    { peakPriceUsd: peak.priceUsd, lastPriceUsd: last.priceUsd, priceDropPct: dropPct, minutesSincePeak: (last.t - peak.t) / 60_000 },
    t,
    peak.ref.id === last.ref.id ? [last.ref] : [peak.ref, last.ref],
  );
}
