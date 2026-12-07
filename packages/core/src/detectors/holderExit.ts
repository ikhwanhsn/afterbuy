import type { TopHolder } from "../coingecko/rest";
import type { DetectorResult, EvidenceRef, Thresholds } from "../types";
import { result, skipped } from "./util";

export interface HolderSnapshot {
  at: number;
  holders: TopHolder[];
  ref: EvidenceRef;
}

const LP_LABEL = /(pool|amm|raydium|orca|meteora|pump|lp\b|liquidity|vault|authority|program|bonding)/i;

/**
 * Top-holder exit: a top-N holder (by the previous snapshot) whose balance fell ≥ dropPct.
 * Excludes the pool address, known program/LP accounts passed in, and holders labelled like LP/program accounts.
 * If a holder dropped out of the current list, we only know their balance is ≤ the smallest listed balance,
 * so the drop is a lower bound (holderDropIsLowerBound = 1).
 */
export function holderExit(
  input: { prev: HolderSnapshot | null; curr: HolderSnapshot | null; exclude: string[] },
  th: Thresholds["holderExit"],
): DetectorResult {
  const t = { dropPct: th.dropPct, topN: th.topN };
  if (!input.prev || !input.curr) return skipped("holderExit", t, "need two top_holders snapshots");
  const exclude = new Set(input.exclude);
  const eligible = (h: TopHolder) => !exclude.has(h.address) && !(h.label && LP_LABEL.test(h.label));
  const prevTop = input.prev.holders.filter(eligible).sort((a, b) => a.rank - b.rank).slice(0, th.topN);
  const currByAddr = new Map(input.curr.holders.map((h) => [h.address, h]));
  const minCurr = input.curr.holders.length ? Math.min(...input.curr.holders.map((h) => h.amount)) : 0;

  let worst: { holder: TopHolder; drop: number; lowerBound: boolean; now: number } | null = null;
  for (const h of prevTop) {
    if (h.amount <= 0) continue;
    const c = currByAddr.get(h.address);
    const now = c ? c.amount : minCurr;
    const drop = ((h.amount - now) / h.amount) * 100;
    if (!worst || drop > worst.drop) worst = { holder: h, drop, lowerBound: !c, now };
  }
  if (!worst) return skipped("holderExit", t, "no eligible top holders");
  const fired = worst.drop >= th.dropPct;
  return result(
    "holderExit",
    fired,
    "warning",
    {
      holderRank: worst.holder.rank,
      holderPrevAmount: worst.holder.amount,
      holderNowAmount: worst.now,
      holderDropPct: worst.drop,
      holderPrevPct: worst.holder.percentage ?? NaN,
      holderDropIsLowerBound: worst.lowerBound ? 1 : 0,
      minutesBetweenSnapshots: (input.curr.at - input.prev.at) / 60_000,
    },
    t,
    [input.prev.ref, input.curr.ref],
  );
}
