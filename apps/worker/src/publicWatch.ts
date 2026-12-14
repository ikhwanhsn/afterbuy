// The public watch board: real long-tail pools watched for everyone, with no wallet involved.
// The rule is fixed and printed on the page. A pool stays for HOLD_HOURS whatever its price does, so tokens that die
// stay on the board and in the scorecard.
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { PUBLIC_BOARD_RULE, skipReason } from "@afterbuy/core";
import { poolSnapshots, publicPools, type Db } from "@afterbuy/core/db";
import type { CoinGeckoRest } from "@afterbuy/core/server";
import { log } from "./log";

const MAX_PAGES = 6;

export async function refreshPublicPools(db: Db, cg: Pick<CoinGeckoRest, "longTailPools">, target: number, now = new Date()) {
  const cutoff = new Date(now.getTime() - PUBLIC_BOARD_RULE.holdHours * 3600_000);
  await db.update(publicPools).set({ active: false, removedAt: now }).where(and(eq(publicPools.active, true), lt(publicPools.addedAt, cutoff)));
  const current = await db.select().from(publicPools).where(eq(publicPools.active, true)).orderBy(desc(publicPools.addedAt));
  // A smaller target (or 0) drops the newest pools first.
  const extra = current.slice(0, Math.max(0, current.length - target)).map((p) => p.poolAddress);
  if (extra.length) await db.update(publicPools).set({ active: false, removedAt: now }).where(inArray(publicPools.poolAddress, extra));
  let missing = target - current.length;
  if (missing <= 0) return;

  const mints = new Set(current.map((p) => p.mint));
  let added = 0;
  for (let page = 1; page <= MAX_PAGES && missing > 0; page++) {
    const { data } = await cg.longTailPools(PUBLIC_BOARD_RULE, page);
    if (!data.pools.length) break;
    const meta = new Map(data.tokens.map((t) => [t.address, t]));
    for (const p of data.pools) {
      if (missing <= 0) break;
      const mint = p.baseTokenAddress;
      // One pool per token, and never SOL, stablecoins or large caps.
      if (!mint || mints.has(mint) || skipReason(mint, p.marketCapUsd, false)) continue;
      mints.add(mint);
      const t = meta.get(mint);
      const row = {
        poolAddress: p.address,
        mint,
        side: "base" as const,
        symbol: t?.symbol ?? p.baseTokenSymbol,
        tokenName: t?.name ?? null,
        imageUrl: t?.imageUrl ?? null,
        name: p.name,
        dex: p.dex,
        fdvUsd: p.fdvUsd,
        reserveUsd: p.reserveUsd,
        active: true,
        addedAt: now,
        removedAt: null,
        baselineUntil: null,
      };
      await db.insert(publicPools).values(row).onConflictDoUpdate({ target: publicPools.poolAddress, set: row });
      missing--;
      added++;
    }
  }
  log.info(`public board: ${target - missing} pools (${added} new)`);
}

/** Snapshots only feed charts around alerts; candles cover older history. Keeps the small database small. */
export async function pruneSnapshots(db: Db, now = Date.now()) {
  await db.delete(poolSnapshots).where(lt(poolSnapshots.at, new Date(now - 4 * 24 * 3600_000)));
}
