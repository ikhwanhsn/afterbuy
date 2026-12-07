import "server-only";
import { and, eq, notInArray } from "drizzle-orm";
import { skipReason } from "@afterbuy/core";
import { holdings, users, wallets, watchedPools } from "@afterbuy/core/db";
import type { PoolSummary, TokenMeta } from "@afterbuy/core";
import { cg } from "./cg";
import { db } from "./db";
import { env } from "./env";
import { getWalletTokens } from "./solana";

const DUST_USD = 1;

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]!);
      }
    }),
  );
  return out;
}

export interface SyncSummary {
  tokens: number;
  watchedTokens: number;
  watchedPools: number;
  skipped: Record<string, number>;
  priceEndpoint: string;
  pricedAt: string;
}

/**
 * Holdings from Solana RPC (SPL Token + Token-2022), priced by CoinGecko on-chain token_price,
 * then the top pools per token from CoinGecko tokens/{address}/pools become the watch list.
 */
export async function syncHoldings(userId: string, walletAddress: string): Promise<SyncSummary> {
  const d = db();
  const e = env();
  const [wallet] = await d.select().from(wallets).where(eq(wallets.address, walletAddress)).limit(1);
  const [user] = await d.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!wallet || !user) throw new Error("wallet not found");

  const tokens = (await getWalletTokens(walletAddress)).slice(0, 300);
  const prices = await cg().tokenPrices(tokens.map((t) => t.mint), { includeMarketCap: true });

  const enriched = tokens.map((t) => {
    const p = prices.data[t.mint];
    const priceUsd = p?.priceUsd ?? null;
    const valueUsd = priceUsd != null ? priceUsd * t.amount : null;
    let skipped = skipReason(t.mint, p?.marketCapUsd ?? null, user.includeLargeCaps);
    if (!skipped && priceUsd == null) skipped = "no CoinGecko price";
    if (!skipped && valueUsd != null && valueUsd < DUST_USD) skipped = "dust (< $1)";
    return { ...t, priceUsd, valueUsd, marketCapUsd: p?.marketCapUsd ?? null, skipped };
  });

  // Watch the biggest positions first, within the per-user pool cap.
  const eligible = enriched.filter((t) => !t.skipped).sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const maxTokens = Math.max(1, Math.floor(e.MAX_POOLS_PER_USER / e.POOLS_PER_TOKEN));
  for (const t of eligible.slice(maxTokens)) t.skipped = `over the ${e.MAX_POOLS_PER_USER}-pool cap`;
  const toWatch = eligible.slice(0, maxTokens);

  const poolResults = await mapLimit(toWatch, 4, async (t) => {
    try {
      const r = await cg().tokenPools(t.mint);
      return { mint: t.mint, pools: r.data.pools, tokens: r.data.tokens };
    } catch {
      return { mint: t.mint, pools: [] as PoolSummary[], tokens: [] as TokenMeta[] };
    }
  });

  const meta = new Map<string, TokenMeta>();
  for (const r of poolResults) for (const tk of r.tokens) meta.set(tk.address, tk);

  const now = new Date();
  for (const t of enriched) {
    const m = meta.get(t.mint);
    const noPools = !t.skipped && !(poolResults.find((r) => r.mint === t.mint)?.pools.length);
    const row = {
      walletId: wallet.id,
      mint: t.mint,
      symbol: m?.symbol ?? null,
      name: m?.name ?? null,
      imageUrl: m?.imageUrl ?? null,
      decimals: t.decimals,
      amount: t.amount,
      rawAmount: t.rawAmount.toString(),
      tokenProgram: t.tokenProgram,
      priceUsd: t.priceUsd,
      valueUsd: t.valueUsd,
      marketCapUsd: t.marketCapUsd,
      skippedReason: noPools ? "no pools on CoinGecko" : t.skipped,
      updatedAt: now,
    };
    await d.insert(holdings).values(row).onConflictDoUpdate({ target: [holdings.walletId, holdings.mint], set: row });
  }
  const mints = enriched.map((t) => t.mint);
  await d.delete(holdings).where(mints.length ? and(eq(holdings.walletId, wallet.id), notInArray(holdings.mint, mints)) : eq(holdings.walletId, wallet.id));

  // Watch list: top POOLS_PER_TOKEN pools by reserve for each watched token.
  const poolRows: Array<typeof watchedPools.$inferInsert> = [];
  let rank = 0;
  for (const r of poolResults) {
    for (const p of r.pools.filter((x) => (x.reserveUsd ?? 0) > 0).slice(0, e.POOLS_PER_TOKEN)) {
      poolRows.push({
        userId,
        walletId: wallet.id,
        poolAddress: p.address,
        mint: r.mint,
        side: p.baseTokenAddress === r.mint ? "base" : "quote",
        name: p.name,
        dex: p.dex,
        reserveUsd: p.reserveUsd,
        rank: rank++,
        active: true,
      });
    }
  }
  await d.update(watchedPools).set({ active: false }).where(eq(watchedPools.walletId, wallet.id));
  for (const row of poolRows.slice(0, e.MAX_POOLS_PER_USER)) {
    await d
      .insert(watchedPools)
      .values(row)
      .onConflictDoUpdate({
        target: [watchedPools.userId, watchedPools.poolAddress],
        set: { walletId: row.walletId, mint: row.mint, side: row.side, name: row.name, dex: row.dex, reserveUsd: row.reserveUsd, rank: row.rank, active: true },
      });
  }

  const skipped: Record<string, number> = {};
  for (const t of enriched) if (t.skipped) skipped[t.skipped] = (skipped[t.skipped] ?? 0) + 1;
  return {
    tokens: enriched.length,
    watchedTokens: new Set(poolRows.map((p) => p.mint)).size,
    watchedPools: Math.min(poolRows.length, e.MAX_POOLS_PER_USER),
    skipped,
    priceEndpoint: prices.endpoint,
    pricedAt: prices.receivedAt,
  };
}
