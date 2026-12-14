import "server-only";
import { count, eq, isNotNull, sql } from "drizzle-orm";
import { alerts, publicPools, users, watchedPools, workerHeartbeat } from "@afterbuy/core/db";
import { unionAll } from "drizzle-orm/pg-core";
import { db } from "./db";

export type PublicStats = {
  users: number;
  pools: number;
  alerts: number;
  exits: number;
  workerSeenAt: Date | null;
};

/** Real counts from the production database, for the public roadmap. Null when the DB is unreachable: never a made-up number. */
export async function publicStats(): Promise<PublicStats | null> {
  try {
    const d = db();
    const [[u], [p], [a], [e], [hb]] = await Promise.all([
      d.select({ n: count() }).from(users),
      d.select({ n: sql<number>`count(distinct pool_address)::int` }).from(
        unionAll(
          d.select({ pool: watchedPools.poolAddress }).from(watchedPools).where(eq(watchedPools.active, true)),
          d.select({ pool: publicPools.poolAddress }).from(publicPools).where(eq(publicPools.active, true)),
        ).as("p"),
      ),
      d.select({ n: count() }).from(alerts),
      d.select({ n: count() }).from(alerts).where(isNotNull(alerts.exitSignature)),
      d.select({ at: workerHeartbeat.at }).from(workerHeartbeat).limit(1),
    ]);
    return { users: u?.n ?? 0, pools: Number(p?.n ?? 0), alerts: a?.n ?? 0, exits: e?.n ?? 0, workerSeenAt: hb?.at ?? null };
  } catch {
    return null;
  }
}
