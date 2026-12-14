// Which pools to watch, and who watches each one. Reloaded from the DB every 30s.
import { and, asc, eq } from "drizzle-orm";
import { resolveThresholds, type Lang, type Thresholds } from "@afterbuy/core";
import { holdings, publicPools, users, wallets, watchedPools, type Db } from "@afterbuy/core/db";

export interface Watcher {
  userId: string;
  walletId: string;
  walletAddress: string;
  lang: Lang;
  thresholds: Thresholds;
  balance: number;
  symbol: string | null;
  name: string | null;
}

export interface WatchedPool {
  pool: string;
  mint: string;
  side: "base" | "quote";
  name: string | null;
  dex: string | null;
  watchers: Watcher[];
  symbol: string | null;
  tokenName: string | null;
  /** On the public board: alerts also fire with default thresholds and no user attached. */
  isPublic: boolean;
}

export async function loadRegistry(db: Db, maxPoolsPerUser: number): Promise<Map<string, WatchedPool>> {
  const rows = await db
    .select({
      pool: watchedPools.poolAddress,
      mint: watchedPools.mint,
      side: watchedPools.side,
      name: watchedPools.name,
      dex: watchedPools.dex,
      userId: watchedPools.userId,
      walletId: watchedPools.walletId,
      walletAddress: wallets.address,
      lang: users.lang,
      thresholds: users.thresholds,
      balance: holdings.amount,
      symbol: holdings.symbol,
      tokenName: holdings.name,
    })
    .from(watchedPools)
    .innerJoin(wallets, eq(wallets.id, watchedPools.walletId))
    .innerJoin(users, eq(users.id, watchedPools.userId))
    .innerJoin(holdings, and(eq(holdings.walletId, watchedPools.walletId), eq(holdings.mint, watchedPools.mint)))
    .where(eq(watchedPools.active, true))
    .orderBy(asc(watchedPools.userId), asc(watchedPools.rank));

  const perUser = new Map<string, number>();
  const out = new Map<string, WatchedPool>();
  for (const r of rows) {
    if (r.balance <= 0) continue;
    const n = perUser.get(r.userId) ?? 0;
    if (n >= maxPoolsPerUser) continue;
    perUser.set(r.userId, n + 1);
    let wp = out.get(r.pool);
    if (!wp) {
      wp = { pool: r.pool, mint: r.mint, side: r.side === "quote" ? "quote" : "base", name: r.name, dex: r.dex, symbol: r.symbol, tokenName: r.tokenName, isPublic: false, watchers: [] };
      out.set(r.pool, wp);
    }
    wp.watchers.push({
      userId: r.userId,
      walletId: r.walletId,
      walletAddress: r.walletAddress,
      lang: r.lang === "id" ? "id" : "en",
      thresholds: resolveThresholds(r.thresholds),
      balance: r.balance,
      symbol: r.symbol,
      name: r.tokenName,
    });
  }
  for (const p of await db.select().from(publicPools).where(eq(publicPools.active, true))) {
    const wp = out.get(p.poolAddress);
    // Same pool watched by a holder of the other side: the holder's perspective wins, the public alert is skipped.
    if (wp) wp.isPublic = wp.mint === p.mint;
    else out.set(p.poolAddress, { pool: p.poolAddress, mint: p.mint, side: p.side, name: p.name, dex: p.dex, watchers: [], symbol: p.symbol, tokenName: p.tokenName, isPublic: true });
  }
  return out;
}
