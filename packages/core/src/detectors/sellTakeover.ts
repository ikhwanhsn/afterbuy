import type { PoolStatsWindow } from "../coingecko/ws-types";
import type { DetectorResult, EvidenceRef, Thresholds } from "../types";
import { result, skipped } from "./util";

/**
 * Sell takeover: in the m5 window, sell volume / buy volume ≥ ratio, sellers ≥ minSellers,
 * and sell volume USD ≥ minSellUsd. Escalates to `warning` at twice the ratio.
 * Buy volume of 0 with sells above the floor counts as an infinite ratio (reported as sellBuyRatio = -1 is avoided;
 * we report buyUsd = 0 and leave the ratio out).
 */
export function sellTakeover(
  input: { m5: PoolStatsWindow | null | undefined; ref: EvidenceRef | null },
  th: Thresholds["sellTakeover"],
): DetectorResult {
  const t = { ratio: th.ratio, minSellers: th.minSellers, minSellUsd: th.minSellUsd };
  const m5 = input.m5;
  if (!m5 || m5.svo == null || m5.bvo == null || m5.sl == null) return skipped("sellTakeover", t, "no m5 pool stats yet");
  const sellUsd = m5.svo;
  const buyUsd = m5.bvo;
  const sellers = m5.sl;
  const ratio = buyUsd > 0 ? sellUsd / buyUsd : sellUsd > 0 ? Infinity : 0;
  const fired = ratio >= th.ratio && sellers >= th.minSellers && sellUsd >= th.minSellUsd;
  const severity = fired && ratio >= th.ratio * 2 ? "warning" : "watch";
  const metrics: Record<string, number> = {
    m5SellUsd: sellUsd,
    m5BuyUsd: buyUsd,
    m5Sellers: sellers,
    m5Buyers: m5.by ?? NaN,
    m5Sells: m5.s ?? NaN,
    m5Buys: m5.b ?? NaN,
  };
  if (Number.isFinite(ratio)) metrics.sellBuyRatio = ratio;
  return result("sellTakeover", fired, severity, metrics, t, input.ref ? [input.ref] : []);
}
