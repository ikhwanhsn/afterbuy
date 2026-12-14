// Measures what the price did after every public alert, and after every ordinary 15-minute mark of the same pools.
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { OUTCOME_WINDOW_MS, outcomeAt, quarterHours } from "@afterbuy/core";
import { alerts, priceOutcomes, publicPools, type Db } from "@afterbuy/core/db";
import type { CoinGeckoRest } from "@afterbuy/core/server";
import { log } from "./log";

/** Candles settle a little after the minute closes. */
const SETTLE_MS = 3 * 60_000;
/** 1,000 one-minute candles per call reach back about 16 hours; older moments cannot be measured in one call. */
const REACH_MS = 14 * 3600_000;
const BASELINE_EVERY_MS = 2 * 3600_000;
/** A new pool gets its first ordinary moments sooner, so its first alerts have something to be compared with. */
const FIRST_BASELINE_MS = 15 * 60_000;

export async function measureOutcomes(db: Db, cg: Pick<CoinGeckoRest, "poolOhlcv">, now = Date.now()) {
  const ready = now - OUTCOME_WINDOW_MS - SETTLE_MS;
  const due = await db
    .select({ id: alerts.id, pool: alerts.poolAddress, at: alerts.detectedAt })
    .from(alerts)
    .leftJoin(priceOutcomes, eq(priceOutcomes.alertId, alerts.id))
    .where(and(isNull(priceOutcomes.id), isNull(alerts.userId), lt(alerts.detectedAt, new Date(ready)), gt(alerts.detectedAt, new Date(now - REACH_MS))));
  const board = await db.select().from(publicPools);
  const byPool = new Map(board.map((p) => [p.poolAddress, p]));

  const pools = new Set(due.map((d) => d.pool));
  const baseline = new Map<string, number[]>();
  for (const p of board) {
    const from = Math.max((p.baselineUntil ?? p.addedAt).getTime(), now - REACH_MS);
    const to = Math.min(ready, p.removedAt?.getTime() ?? ready);
    if (to - from < (!p.active ? 1 : p.baselineUntil ? BASELINE_EVERY_MS : FIRST_BASELINE_MS)) continue;
    baseline.set(p.poolAddress, quarterHours(from, to));
    pools.add(p.poolAddress);
  }

  let measured = 0;
  for (const pool of pools) {
    const info = byPool.get(pool);
    if (!info) continue;
    try {
      const { data } = await cg.poolOhlcv(pool, "minute", { limit: 1000, token: info.side });
      for (const a of due.filter((d) => d.pool === pool)) {
        const o = outcomeAt(data, a.at.getTime());
        if (!o) continue;
        await db.insert(priceOutcomes).values({ kind: "alert", alertId: a.id, poolAddress: pool, at: a.at, ...o }).onConflictDoNothing();
        measured++;
      }
      const marks = baseline.get(pool);
      if (marks) {
        const rows = marks.flatMap((t) => {
          const o = outcomeAt(data, t);
          return o ? [{ kind: "baseline" as const, poolAddress: pool, at: new Date(t), ...o }] : [];
        });
        if (rows.length) await db.insert(priceOutcomes).values(rows).onConflictDoNothing();
        const finished = info.removedAt && info.removedAt.getTime() <= ready;
        const until = finished ? info.removedAt!.getTime() : (marks.at(-1) ?? ready);
        await db.update(publicPools).set({ baselineUntil: new Date(until) }).where(eq(publicPools.poolAddress, pool));
      }
    } catch (e) {
      log.warn(`outcomes failed for ${pool}`, e);
    }
  }
  if (measured) log.info(`measured outcomes of ${measured} alerts`);
}
