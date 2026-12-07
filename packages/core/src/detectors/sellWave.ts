import type { PoolStatsWindow } from "../coingecko/ws-types";
import type { DetectorResult, EvidenceRef, Thresholds } from "../types";
import { result, skipped } from "./util";

/**
 * Sell wave vs baseline: m5 sell volume ≥ multiple × (h1 sell volume / 12), i.e. the average
 * 5-minute sell volume implied by the last hour. Also requires m5 sell volume ≥ minSellUsd so dust
 * pools do not fire. Note h1 includes the current m5, which makes this conservative.
 */
export function sellWave(
  input: { m5: PoolStatsWindow | null | undefined; h1: PoolStatsWindow | null | undefined; ref: EvidenceRef | null },
  th: Thresholds["sellWave"],
): DetectorResult {
  const t = { multiple: th.multiple, minSellUsd: th.minSellUsd };
  const { m5, h1 } = input;
  if (!m5 || m5.svo == null) return skipped("sellWave", t, "no m5 pool stats yet");
  if (!h1 || h1.svo == null) return skipped("sellWave", t, "no h1 baseline");
  const baseline = h1.svo / 12;
  const m5Sell = m5.svo;
  const multipleOfBaseline = baseline > 0 ? m5Sell / baseline : m5Sell > 0 ? Infinity : 0;
  const fired = multipleOfBaseline >= th.multiple && m5Sell >= th.minSellUsd;
  const severity = fired && multipleOfBaseline >= th.multiple * 2 ? "warning" : "watch";
  const metrics: Record<string, number> = { m5SellUsd: m5Sell, h1SellUsd: h1.svo, baselineM5SellUsd: baseline };
  if (Number.isFinite(multipleOfBaseline)) metrics.multipleOfBaseline = multipleOfBaseline;
  return result("sellWave", fired, severity, metrics, t, input.ref ? [input.ref] : []);
}
