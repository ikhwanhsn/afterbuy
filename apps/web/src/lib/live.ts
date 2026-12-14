import "server-only";
import { and, count, desc, eq, getTableColumns, gt, isNull, sql } from "drizzle-orm";
import { matchedScore, score, type DetectorId, type MatchedScore, type ScoreRow, type Severity, type Status } from "@afterbuy/core";
import { alerts, poolState, priceOutcomes, publicPools, workerHeartbeat } from "@afterbuy/core/db";
import { db } from "./db";

export interface LivePool {
  address: string;
  symbol: string | null;
  imageUrl: string | null;
  name: string | null;
  dex: string | null;
  reserveUsd: number | null;
  priceUsd: number | null;
  streamState: string;
  status: Status;
  m5: { b: number | null; s: number | null; bvo: number | null; svo: number | null } | null;
  statsAt: string | null;
  addedAt: string;
}

export interface LiveAlert {
  id: string;
  symbol: string | null;
  imageUrl: string | null;
  poolName: string | null;
  severity: Severity;
  message: string;
  detectedAt: string;
  fired: DetectorId[];
  outcome: { change60Pct: number; worst60Pct: number } | null;
}

export interface Scorecard {
  /** First measured alert and last measured alert. */
  from: string;
  to: string;
  all: MatchedScore;
  bySeverity: Array<{ key: Severity } & MatchedScore>;
  byDetector: Array<{ key: DetectorId } & MatchedScore>;
  baseline: ScoreRow;
}

/** Picks the detector names in Postgres: the full bundles are large and this page needs nothing else from them. */
const firedIds = sql<DetectorId[]>`jsonb_path_query_array(${alerts.bundle}, '$.detectors[*] ? (@.fired == true).detector')`;
const { bundle: _bundle, ...alertColumns } = getTableColumns(alerts);

async function computeScorecard(): Promise<Scorecard | null> {
  const d = db();
  const [measured, baseline] = await Promise.all([
    d
      .select({ pool: priceOutcomes.poolAddress, at: priceOutcomes.at, change60Pct: priceOutcomes.change60Pct, worst60Pct: priceOutcomes.worst60Pct, severity: alerts.severity, fired: firedIds })
      .from(priceOutcomes)
      .innerJoin(alerts, eq(alerts.id, priceOutcomes.alertId))
      .where(isNull(alerts.userId))
      .orderBy(priceOutcomes.at),
    d
      .select({ pool: priceOutcomes.poolAddress, change60Pct: priceOutcomes.change60Pct, worst60Pct: priceOutcomes.worst60Pct })
      .from(priceOutcomes)
      .where(eq(priceOutcomes.kind, "baseline")),
  ]);
  const all = matchedScore(measured, baseline);
  const base = score(baseline);
  if (!all || !base) return null;
  const group = <K extends string>(keys: readonly K[], has: (r: (typeof measured)[number], k: K) => boolean) =>
    keys.flatMap((key) => {
      const s = matchedScore(measured.filter((r) => has(r, key)), baseline);
      return s ? [{ key, ...s }] : [];
    });
  return {
    from: measured[0]!.at.toISOString(),
    to: measured.at(-1)!.at.toISOString(),
    all,
    baseline: base,
    bySeverity: group(["exit-now", "warning", "watch"] as const, (r, k) => r.severity === k),
    byDetector: group(["sellTakeover", "sellWave", "priceBreakdown", "liquidityLeaving", "holderExit"] as const, (r, k) => r.fired.includes(k)),
  };
}

const c = globalThis as unknown as { __card?: { at: number; data: Promise<Scorecard | null> } };
/** Reads every baseline row, and outcomes only change every few minutes, so it is cached much longer than the board. */
function scorecard(): Promise<Scorecard | null> {
  if (!c.__card || Date.now() - c.__card.at > 3 * 60_000) {
    const data = computeScorecard();
    c.__card = { at: Date.now(), data };
    data.catch(() => (c.__card = undefined));
  }
  return c.__card.data;
}

async function load() {
  const d = db();
  const [board, feed, [hb], [total], card] = await Promise.all([
    d.select().from(publicPools).leftJoin(poolState, eq(poolState.poolAddress, publicPools.poolAddress)).where(eq(publicPools.active, true)),
    d
      .select({ a: alertColumns, fired: firedIds, outcome: priceOutcomes, imageUrl: publicPools.imageUrl })
      .from(alerts)
      .leftJoin(priceOutcomes, eq(priceOutcomes.alertId, alerts.id))
      .leftJoin(publicPools, eq(publicPools.poolAddress, alerts.poolAddress))
      .where(and(isNull(alerts.userId), gt(alerts.detectedAt, new Date(Date.now() - 7 * 24 * 3600_000))))
      .orderBy(desc(alerts.detectedAt))
      .limit(40),
    d.select().from(workerHeartbeat).where(eq(workerHeartbeat.id, "main")).limit(1),
    d.select({ n: count() }).from(alerts).where(isNull(alerts.userId)),
    scorecard(),
  ]);
  const pools: LivePool[] = board
    .map(({ public_pools: p, pool_state: s }) => ({
      address: p.poolAddress,
      symbol: p.symbol,
      imageUrl: p.imageUrl,
      name: p.name,
      dex: p.dex,
      reserveUsd: s?.reserveUsd ?? p.reserveUsd,
      priceUsd: s?.priceUsd ?? null,
      streamState: s?.streamState ?? "connecting",
      status: (s?.status as Status) ?? "ok",
      m5: (s?.m5 as LivePool["m5"]) ?? null,
      statsAt: s?.statsAt?.toISOString() ?? null,
      addedAt: p.addedAt.toISOString(),
    }))
    .sort((a, b) => (b.m5?.svo ?? 0) + (b.m5?.bvo ?? 0) - (a.m5?.svo ?? 0) - (a.m5?.bvo ?? 0));
  return {
    pools,
    alerts: feed.map(
      ({ a, fired, outcome, imageUrl }): LiveAlert => ({
        id: a.id,
        symbol: a.symbol,
        imageUrl,
        poolName: a.poolName,
        severity: a.severity as Severity,
        message: a.messageEn,
        detectedAt: a.detectedAt.toISOString(),
        fired,
        outcome: outcome ? { change60Pct: outcome.change60Pct, worst60Pct: outcome.worst60Pct } : null,
      }),
    ),
    alertsTotal: total?.n ?? 0,
    scorecard: card,
    workerOnline: !!hb && Date.now() - hb.at.getTime() < 60_000,
    serverTime: new Date().toISOString(),
  };
}
export type LiveData = Awaited<ReturnType<typeof load>>;

const g = globalThis as unknown as { __live?: { at: number; data: Promise<LiveData> } };
/** Shared by every visitor and cached for a few seconds, so a busy page costs the database one read. */
export function loadLive(): Promise<LiveData> {
  if (!g.__live || Date.now() - g.__live.at > 4000) {
    const data = load();
    g.__live = { at: Date.now(), data };
    data.catch(() => (g.__live = undefined));
  }
  return g.__live.data;
}
