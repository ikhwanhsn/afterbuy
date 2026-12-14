import { SEVERITY_RANK, type DetectorId, type DetectorResult, type Severity, type Status } from "../types";

/** Sell takeover and sell wave read the same OnchainPoolStats message, so they count as one signal family. */
export const DETECTOR_FAMILY: Record<DetectorId, "flow" | "price" | "liquidity" | "holders"> = {
  sellTakeover: "flow",
  sellWave: "flow",
  priceBreakdown: "price",
  liquidityLeaving: "liquidity",
  holderExit: "holders",
};

/**
 * Combine detector results into one status:
 * - nothing fired → ok
 * - otherwise the highest per-detector severity, escalated one level for each additional
 *   independent family that agrees (flow, price, liquidity, holders), capped at exit-now.
 *   Both flow detectors firing escalates watch → warning but no further.
 */
export function combineSeverity(results: DetectorResult[]): Status {
  const fired = results.filter((r) => r.fired && r.severity);
  if (!fired.length) return "ok";
  let top: Severity = "watch";
  for (const r of fired) if (SEVERITY_RANK[r.severity!] > SEVERITY_RANK[top]) top = r.severity!;
  const families = new Set(fired.map((r) => DETECTOR_FAMILY[r.detector])).size;
  let rank = SEVERITY_RANK[top] + (families - 1);
  if (families === 1 && fired.length >= 2 && top === "watch") rank = SEVERITY_RANK.warning;
  return rank >= 3 ? "exit-now" : rank === 2 ? "warning" : "watch";
}

/**
 * A holder exit is one event: the difference between two hourly snapshots. The same pair stays current until the next
 * snapshot, so without this check one sale would alert again after every debounce window.
 * Only a lone repeat is dropped. If another detector fires too, the alert carries new information and still goes out.
 */
export function isRepeatedHolderExit(fired: DetectorResult[], snapshotAt: number | null, alertedSnapshotAt: number | null): boolean {
  return fired.length === 1 && fired[0]!.detector === "holderExit" && snapshotAt !== null && snapshotAt === alertedSnapshotAt;
}

/** Debounce: suppress a repeat alert for a pool within debounceMin unless severity went up. */
export function shouldAlert(
  next: Status,
  last: { at: number; severity: Status } | null,
  now: number,
  debounceMin: number,
): boolean {
  if (next === "ok") return false;
  if (!last) return true;
  if (SEVERITY_RANK[next] > SEVERITY_RANK[last.severity]) return true;
  return now - last.at >= debounceMin * 60_000;
}
