import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { SEVERITY_RANK, computeExposure, resolveThresholds, type AlertBundle, type Status, type Thresholds } from "@afterbuy/core";
import { alerts, holdings, poolState, telegramLinks, users, wallets, watchedPools, workerHeartbeat } from "@afterbuy/core/db";
import { db } from "./db";
import type { Session } from "./session";

export interface DashPool {
  address: string;
  name: string | null;
  dex: string | null;
  side: string;
  reserveUsd: number | null;
  streamState: string;
  m5: { b: number | null; s: number | null; by: number | null; sl: number | null; bvo: number | null; svo: number | null } | null;
  statsAt: string | null;
  livePriceUsd: number | null;
  restAt: string | null;
}

export interface DashHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  skippedReason: string | null;
  updatedAt: string;
  status: Status;
  pools: DashPool[];
  exposure: ReturnType<typeof computeExposure>;
}

export interface DashAlert {
  id: string;
  mint: string;
  symbol: string | null;
  poolAddress: string;
  poolName: string | null;
  severity: Status;
  messageEn: string;
  messageId: string;
  narrator: string;
  detectedAt: string;
  resolvedAt: string | null;
  exitSignature: string | null;
  bundle: AlertBundle;
}

export async function loadDashboard(s: Session) {
  const d = db();
  const [user] = await d.select().from(users).where(eq(users.id, s.uid)).limit(1);
  const [wallet] = await d.select().from(wallets).where(eq(wallets.address, s.wallet)).limit(1);
  if (!user || !wallet) throw new Error("account not found");
  const th: Thresholds = resolveThresholds(user.thresholds);

  const [hRows, pRows, aRows, [link], [hb]] = await Promise.all([
    d.select().from(holdings).where(eq(holdings.walletId, wallet.id)),
    d.select().from(watchedPools).where(and(eq(watchedPools.walletId, wallet.id), eq(watchedPools.active, true))),
    d.select().from(alerts).where(eq(alerts.userId, s.uid)).orderBy(desc(alerts.detectedAt)).limit(50),
    d.select().from(telegramLinks).where(eq(telegramLinks.userId, s.uid)).limit(1),
    d.select().from(workerHeartbeat).where(eq(workerHeartbeat.id, "main")).limit(1),
  ]);
  const poolAddrs = pRows.map((p) => p.poolAddress);
  const states = poolAddrs.length ? await d.select().from(poolState).where(inArray(poolState.poolAddress, poolAddrs)) : [];
  const stateBy = new Map(states.map((x) => [x.poolAddress, x]));

  const since = Date.now() - 30 * 60_000;
  const statusBy = new Map<string, Status>();
  for (const a of aRows) {
    if (a.resolvedAt || a.detectedAt.getTime() < since) continue;
    const cur = statusBy.get(a.mint) ?? "ok";
    if (SEVERITY_RANK[a.severity as Status] > SEVERITY_RANK[cur]) statusBy.set(a.mint, a.severity as Status);
  }

  const list: DashHolding[] = hRows
    .map((h) => {
      const pools = pRows
        .filter((p) => p.mint === h.mint)
        .sort((a, b) => a.rank - b.rank)
        .map((p): DashPool => {
          const st = stateBy.get(p.poolAddress);
          return {
            address: p.poolAddress,
            name: p.name,
            dex: p.dex,
            side: p.side,
            reserveUsd: st?.reserveUsd ?? p.reserveUsd,
            streamState: st?.streamState ?? "connecting",
            m5: (st?.m5 as DashPool["m5"]) ?? null,
            statsAt: st?.statsAt?.toISOString() ?? null,
            livePriceUsd: st?.priceUsd ?? null,
            restAt: st?.restAt?.toISOString() ?? null,
          };
        });
      const main = pools[0];
      const price = main?.livePriceUsd ?? h.priceUsd;
      return {
        mint: h.mint,
        symbol: h.symbol,
        name: h.name,
        imageUrl: h.imageUrl,
        amount: h.amount,
        priceUsd: price,
        valueUsd: price != null ? price * h.amount : h.valueUsd,
        skippedReason: h.skippedReason,
        updatedAt: h.updatedAt.toISOString(),
        status: statusBy.get(h.mint) ?? "ok",
        pools,
        exposure: computeExposure(h.amount, price, main?.reserveUsd ?? null, th.exposureWarnPct),
      };
    })
    .sort((a, b) => (a.skippedReason ? 1 : 0) - (b.skippedReason ? 1 : 0) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

  return {
    wallet: s.wallet,
    settings: { lang: user.lang as "en" | "id", includeLargeCaps: user.includeLargeCaps, thresholds: th },
    holdings: list,
    alerts: aRows.map(
      (a): DashAlert => ({
        id: a.id,
        mint: a.mint,
        symbol: a.symbol,
        poolAddress: a.poolAddress,
        poolName: a.poolName,
        severity: a.severity as Status,
        messageEn: a.messageEn,
        messageId: a.messageId,
        narrator: a.narrator,
        detectedAt: a.detectedAt.toISOString(),
        resolvedAt: a.resolvedAt?.toISOString() ?? null,
        exitSignature: a.exitSignature,
        bundle: a.bundle as AlertBundle,
      }),
    ),
    telegram: { linked: !!link?.chatId, active: link?.active ?? false },
    worker: hb ? { online: Date.now() - hb.at.getTime() < 60_000, at: hb.at.toISOString(), info: hb.info } : { online: false, at: null, info: null },
    lastSyncedAt: hRows.reduce<string | null>((m, h) => (!m || h.updatedAt.toISOString() > m ? h.updatedAt.toISOString() : m), null),
    serverTime: new Date().toISOString(),
  };
}
export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
