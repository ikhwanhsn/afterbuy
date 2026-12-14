// Integration tests for the public board against a real Postgres, inside a transaction that is always rolled back.
// All market data here is synthetic test input.
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PUBLIC_BOARD_RULE, WSOL_MINT, type Candle, type PoolSummary } from "@afterbuy/core";
import { alerts, closeDb, getDb, priceOutcomes, publicPools, type Db } from "@afterbuy/core/db";
import { measureOutcomes } from "../outcomes";
import { loadRegistry } from "../poolRegistry";
import { refreshPublicPools } from "../publicWatch";

config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });
afterAll(() => closeDb());

const ROLLBACK = new Error("rollback");
async function isolated(fn: (db: Db) => Promise<void>) {
  await getDb()
    .transaction(async (tx) => {
      await tx.delete(publicPools);
      await fn(tx as unknown as Db);
      throw ROLLBACK;
    })
    .catch((e) => {
      if (e !== ROLLBACK) throw e;
    });
}

const pool = (n: number, mint = `mint${n}`): PoolSummary => ({
  address: `pool${n}`, name: `T${n} / SOL`, dex: "test", baseTokenAddress: mint, quoteTokenAddress: WSOL_MINT, baseTokenSymbol: `T${n}`, quoteTokenSymbol: "SOL",
  baseTokenPriceUsd: 1, quoteTokenPriceUsd: 100, reserveUsd: 50_000, fdvUsd: 1e6, marketCapUsd: null, volumeH24Usd: 2e5, transactionsM5: null, volumeM5Usd: null, priceChangeH1Pct: null,
});
const cgWith = (...pages: PoolSummary[][]) => ({ longTailPools: async (_: unknown, page = 1) => ({ endpoint: "x", receivedAt: "", data: { pools: pages[page - 1] ?? [], tokens: [] } }) });

describe.skipIf(!process.env.DATABASE_URL)("public board + Postgres", () => {
  it("fills to the target with one pool per token and never SOL", () =>
    isolated(async (db) => {
      await refreshPublicPools(db, cgWith([pool(1), pool(2, "mint1"), pool(3, WSOL_MINT)], [pool(4), pool(5)]), 2);
      const reg = await loadRegistry(db, 50);
      const board = [...reg.values()].filter((p) => p.isPublic).map((p) => p.pool);
      expect(board.sort()).toEqual(["pool1", "pool4"]);
    }));

  it("keeps a pool that left the filter, and replaces it only after the hold time", () =>
    isolated(async (db) => {
      const t0 = new Date("2026-01-01T00:00:00Z");
      const later = (h: number) => new Date(t0.getTime() + h * 3600_000);
      await refreshPublicPools(db, cgWith([pool(1)]), 1, t0);
      await refreshPublicPools(db, cgWith([pool(2)]), 1, later(PUBLIC_BOARD_RULE.holdHours - 1));
      expect((await db.select().from(publicPools).where(eq(publicPools.active, true))).map((p) => p.poolAddress)).toEqual(["pool1"]);
      await refreshPublicPools(db, cgWith([pool(2)]), 1, later(PUBLIC_BOARD_RULE.holdHours + 1));
      expect((await db.select().from(publicPools).where(eq(publicPools.active, true))).map((p) => p.poolAddress)).toEqual(["pool2"]);
    }));

  it("measures an alert only after its hour is over, along with ordinary moments", () =>
    isolated(async (db) => {
      const at = Date.UTC(2026, 0, 1, 12, 0, 0);
      await db.insert(publicPools).values({ poolAddress: "pool1", mint: "mint1", side: "base", addedAt: new Date(at - 2 * 3600_000) });
      const [a] = await db
        .insert(alerts)
        .values({ mint: "mint1", poolAddress: "pool1", severity: "watch", bundle: {}, messageEn: "", messageId: "", narrator: "template", detectedAt: new Date(at) })
        .returning();
      // $1 until the alert, then $0.50.
      const candles: Candle[] = Array.from({ length: 240 }, (_, i) => {
        const t = at - 3 * 3600_000 + i * 60_000;
        const p = t < at ? 1 : 0.5;
        return [t / 1000, p, p, p, p, 1];
      });
      const cg = { poolOhlcv: async () => ({ endpoint: "x", receivedAt: "", data: candles }) };
      const mine = () => db.select().from(priceOutcomes).where(eq(priceOutcomes.alertId, a!.id));
      await measureOutcomes(db, cg, at + 59 * 60_000);
      expect(await mine()).toHaveLength(0);
      await measureOutcomes(db, cg, at + 64 * 60_000);
      const [o] = await mine();
      expect(o).toMatchObject({ kind: "alert", priceUsd: 1, change60Pct: -50, worst60Pct: -50 });
      const base = await db.select().from(priceOutcomes).where(eq(priceOutcomes.poolAddress, "pool1"));
      // A new pool gets its first ordinary moments right away: the first call took 10:15 … 11:45.
      expect(base.filter((b) => b.kind === "baseline").length).toBe(7);
      // Running again adds nothing.
      await measureOutcomes(db, cg, at + 65 * 60_000);
      expect(await db.select().from(priceOutcomes).where(eq(priceOutcomes.poolAddress, "pool1"))).toHaveLength(base.length);
      // Later marks come in the next two-hour batch, none skipped: 12:00 … 13:45.
      await measureOutcomes(db, cg, at + 169 * 60_000);
      const all = await db.select().from(priceOutcomes).where(eq(priceOutcomes.poolAddress, "pool1"));
      expect(all.filter((b) => b.kind === "baseline").length).toBe(15);
    }));
});
