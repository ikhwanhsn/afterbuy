import type { DetectorResult, EvidenceRef, Thresholds } from "../types";
import { result, skipped } from "./util";

export interface ReservePoint {
  t: number;
  reserveUsd: number;
  ref: EvidenceRef;
}
export interface RemoveEvent {
  t: number;
  volumeUsd: number;
  ref: EvidenceRef;
}

/**
 * Liquidity leaving: either the pool reserve (REST reserve_in_usd) falls ≥ dropPct from its highest
 * value in the last windowMin minutes, or remove-liquidity events (REST liquidity_events) in that window
 * add up to ≥ removeMinPctOfReserve of the current reserve. `warning`, `exit-now` at twice either threshold.
 */
export function liquidityLeaving(
  input: { reserves: ReservePoint[]; removes: RemoveEvent[]; now: number },
  th: Thresholds["liquidityLeaving"],
): DetectorResult {
  const t = { dropPct: th.dropPct, windowMin: th.windowMin, removeMinPctOfReserve: th.removeMinPctOfReserve };
  const from = input.now - th.windowMin * 60_000;
  const rs = input.reserves.filter((r) => r.t >= from && r.t <= input.now && r.reserveUsd >= 0).sort((a, b) => a.t - b.t);
  if (!rs.length) return skipped("liquidityLeaving", t, "no reserve data in window");
  let peak = rs[0]!;
  for (const r of rs) if (r.reserveUsd > peak.reserveUsd) peak = r;
  const last = rs[rs.length - 1]!;
  const reserveDropPct = peak.reserveUsd > 0 && last.t >= peak.t ? ((peak.reserveUsd - last.reserveUsd) / peak.reserveUsd) * 100 : 0;

  const removes = input.removes.filter((e) => e.t >= from && e.t <= input.now);
  const removedUsd = removes.reduce((s, e) => s + e.volumeUsd, 0);
  const removedPctOfReserve = last.reserveUsd > 0 ? (removedUsd / last.reserveUsd) * 100 : removedUsd > 0 ? 100 : 0;

  const byReserve = reserveDropPct >= th.dropPct;
  const byEvents = removes.length > 0 && removedPctOfReserve >= th.removeMinPctOfReserve;
  const fired = byReserve || byEvents;
  const severe = reserveDropPct >= th.dropPct * 2 || removedPctOfReserve >= th.removeMinPctOfReserve * 2;
  const refs: EvidenceRef[] = [];
  if (byReserve) refs.push(peak.ref, last.ref);
  else refs.push(last.ref);
  for (const e of removes.slice(0, 5)) refs.push(e.ref);
  return result(
    "liquidityLeaving",
    fired,
    severe ? "exit-now" : "warning",
    {
      peakReserveUsd: peak.reserveUsd,
      lastReserveUsd: last.reserveUsd,
      reserveDropPct,
      removeEvents: removes.length,
      removedUsd,
      removedPctOfReserve,
    },
    t,
    dedupe(refs),
  );
}

function dedupe(refs: EvidenceRef[]): EvidenceRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}
