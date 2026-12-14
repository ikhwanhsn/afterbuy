// Integration test against a real Postgres (DATABASE_URL). Skipped when no database is reachable.
// All market data here is synthetic test input and is deleted afterwards.
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { alertEvidence, alerts, closeDb, getDb, holdings, poolState, users, wallets, watchedPools, type Db } from "@afterbuy/core/db";
import type { CoinGeckoRest } from "@afterbuy/core/server";
import { loadRegistry } from "../poolRegistry";
import { Recorder } from "../recorder";
import { Engine } from "../runDetectors";

config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });

let db: Db | null = null;
let userId = "";
const POOL = `TestPool${Date.now()}`;
const MINT = `TestMint${Date.now()}`;

beforeAll(async () => {
  try {
    db = getDb();
    await db.select().from(users).limit(1);
  } catch {
    db = null;
  }
});

afterAll(async () => {
  if (db && userId) {
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(poolState).where(eq(poolState.poolAddress, POOL));
  }
  await closeDb();
});

describe.skipIf(!process.env.DATABASE_URL)("Engine + Postgres", () => {
  it("turns a pool stats message into an alert with evidence", async () => {
    if (!db) return;
    const [u] = await db.insert(users).values({}).returning();
    userId = u!.id;
    const [w] = await db.insert(wallets).values({ userId, address: `TestWallet${Date.now()}` }).returning();
    await db.insert(holdings).values({ walletId: w!.id, mint: MINT, symbol: "TST", decimals: 6, amount: 1000, rawAmount: "1000000000", tokenProgram: "x", priceUsd: 0.5, valueUsd: 500 });
    await db.insert(watchedPools).values({ userId, walletId: w!.id, poolAddress: POOL, mint: MINT, side: "base", name: "TST / SOL", dex: "test", reserveUsd: 50_000 });

    const fakeCg = {
      poolsMulti: async () => ({ endpoint: "GET /onchain/networks/solana/pools/multi/{addresses}", receivedAt: new Date().toISOString(), data: [] }),
      liquidityEvents: async () => null,
      topHolders: async () => ({ endpoint: "x", receivedAt: new Date().toISOString(), data: { lastUpdatedAt: null, holders: [] } }),
      callCount: 0,
    } as unknown as CoinGeckoRest;
    const engine = new Engine({ db, cg: fakeCg, recorder: new Recorder("/tmp/none", false), telegram: null, appUrl: "http://localhost:3000", llm: { apiKey: "", model: "" } });
    const reg = await loadRegistry(db, 50);
    expect(reg.get(POOL)?.watchers[0]?.symbol).toBe("TST");
    engine.setRegistry(reg);

    const t = Math.floor(Date.now() / 1000);
    engine.ingest({
      receivedAt: new Date().toISOString(),
      src: "ws",
      source: "OnchainPoolStats",
      pool: POOL,
      data: { c: "G5", n: "solana", pa: POOL, m5: { b: 2, s: 30, by: 2, sl: 12, bvo: 1000, svo: 9000 }, h1: { b: 50, s: 60, by: 30, sl: 40, bvo: 20000, svo: 24000 }, t },
    });
    await engine.evaluate(false);

    const rows = await db.select().from(alerts).where(eq(alerts.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.severity).toBe("warning"); // 9× sell/buy is twice the 3× ratio
    expect(rows[0]!.narrator).toBe("template");
    expect(rows[0]!.messageEn).toContain("$9,000");
    const ev = await db.select().from(alertEvidence).where(eq(alertEvidence.alertId, rows[0]!.id));
    expect(ev).toHaveLength(1);
    expect(ev[0]!.source).toBe("OnchainPoolStats");
    const [st] = await db.select().from(poolState).where(eq(poolState.poolAddress, POOL));
    expect(st?.status).toBe("warning");

    // Debounce: same data again does not create a second alert.
    engine.ingest({ receivedAt: new Date().toISOString(), src: "ws", source: "OnchainPoolStats", pool: POOL, data: { c: "G5", n: "solana", pa: POOL, m5: { b: 2, s: 31, by: 2, sl: 12, bvo: 1000, svo: 9100 }, h1: { svo: 24000, bvo: 20000 }, t: t + 7 } });
    await engine.evaluate(false);
    expect(await db.select().from(alerts).where(eq(alerts.userId, userId))).toHaveLength(1);
  });

  it("alerts once per holder exit, not once per debounce window", async () => {
    if (!db || !userId) return;
    const engine = new Engine({ db, cg: { liquidityEvents: async () => null } as unknown as CoinGeckoRest, recorder: new Recorder("/tmp/none", false), telegram: null, appUrl: "http://localhost:3000", llm: { apiKey: "", model: "" } });
    engine.setRegistry(await loadRegistry(db, 50));
    const holderAlerts = async () => (await db!.select().from(alerts).where(eq(alerts.userId, userId))).filter((a) => a.messageEn.includes("Top holder"));
    const snapshot = (amount: number) =>
      engine.ingest({
        receivedAt: new Date().toISOString(), src: "rest", source: "GET /onchain/networks/solana/tokens/{address}/top_holders", pool: POOL,
        data: { lastUpdatedAt: null, holders: [{ rank: 1, address: "HolderA", label: null, amount, percentage: 5, valueUsd: null }] },
      });
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: t0 });
    try {
      snapshot(1000);
      vi.setSystemTime(t0 + 60 * 60_000);
      snapshot(100);
      for (const min of [60, 76, 92, 108]) {
        vi.setSystemTime(t0 + min * 60_000);
        await engine.evaluate(true);
      }
      expect(await holderAlerts()).toHaveLength(1);
      // The same holder sells again before the next snapshot: a new event, so a new alert.
      vi.setSystemTime(t0 + 120 * 60_000);
      snapshot(10);
      await engine.evaluate(true);
      expect(await holderAlerts()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
