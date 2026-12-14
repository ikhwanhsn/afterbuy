import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  lang: text("lang").notNull().default("en"),
  /** Partial Thresholds override (see core/types.ts). */
  thresholds: jsonb("thresholds").notNull().default(sql`'{}'::jsonb`),
  includeLargeCaps: boolean("include_large_caps").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wallets = pgTable("wallets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  address: text("address").notNull().unique(),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }).notNull().defaultNow(),
});

export const holdings = pgTable(
  "holdings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    walletId: uuid("wallet_id").notNull().references(() => wallets.id, { onDelete: "cascade" }),
    mint: text("mint").notNull(),
    symbol: text("symbol"),
    name: text("name"),
    imageUrl: text("image_url"),
    decimals: integer("decimals").notNull(),
    /** UI amount (raw / 10^decimals) from Solana RPC. */
    amount: doublePrecision("amount").notNull(),
    rawAmount: text("raw_amount").notNull(),
    tokenProgram: text("token_program").notNull(),
    priceUsd: doublePrecision("price_usd"),
    valueUsd: doublePrecision("value_usd"),
    marketCapUsd: doublePrecision("market_cap_usd"),
    skippedReason: text("skipped_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("holdings_wallet_mint").on(t.walletId, t.mint)],
);

export const watchedPools = pgTable(
  "watched_pools",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    walletId: uuid("wallet_id").notNull().references(() => wallets.id, { onDelete: "cascade" }),
    poolAddress: text("pool_address").notNull(),
    mint: text("mint").notNull(),
    side: text("side").notNull().$type<"base" | "quote">(),
    name: text("name"),
    dex: text("dex"),
    reserveUsd: doublePrecision("reserve_usd"),
    rank: integer("rank").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("watched_user_pool").on(t.userId, t.poolAddress), index("watched_pool").on(t.poolAddress)],
);

/** Latest live state per pool, written by the worker; the dashboard polls it. */
export const poolState = pgTable("pool_state", {
  poolAddress: text("pool_address").primaryKey(),
  mint: text("mint").notNull(),
  /** live | degraded | connecting */
  streamState: text("stream_state").notNull().default("connecting"),
  status: text("status").notNull().default("ok"),
  m5: jsonb("m5"),
  h1: jsonb("h1"),
  statsAt: timestamp("stats_at", { withTimezone: true }),
  priceUsd: doublePrecision("price_usd"),
  reserveUsd: doublePrecision("reserve_usd"),
  restAt: timestamp("rest_at", { withTimezone: true }),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Throttled history (one row per pool per ~15s) for incident charts. */
export const poolSnapshots = pgTable(
  "pool_snapshots",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    poolAddress: text("pool_address").notNull(),
    source: text("source").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    m5: jsonb("m5"),
    priceUsd: doublePrecision("price_usd"),
    reserveUsd: doublePrecision("reserve_usd"),
  },
  (t) => [index("snap_pool_at").on(t.poolAddress, t.at)],
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for alerts from the public watch board, which belong to no user or wallet. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    walletAddress: text("wallet_address"),
    mint: text("mint").notNull(),
    symbol: text("symbol"),
    poolAddress: text("pool_address").notNull(),
    poolName: text("pool_name"),
    severity: text("severity").notNull(),
    /** AlertBundle (detectors, metrics, thresholds, exposure). */
    bundle: jsonb("bundle").notNull(),
    messageEn: text("message_en").notNull(),
    messageId: text("message_id").notNull(),
    narrator: text("narrator").notNull(),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    exitSignature: text("exit_signature"),
    telegramSentAt: timestamp("telegram_sent_at", { withTimezone: true }),
  },
  (t) => [index("alerts_user_time").on(t.userId, t.detectedAt), index("alerts_pool_time").on(t.poolAddress, t.detectedAt)],
);

export const alertEvidence = pgTable(
  "alert_evidence",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    alertId: uuid("alert_id").notNull().references(() => alerts.id, { onDelete: "cascade" }),
    refId: text("ref_id").notNull(),
    kind: text("kind").notNull(),
    source: text("source").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    payload: jsonb("payload").notNull(),
  },
  (t) => [index("evidence_alert").on(t.alertId)],
);

export const telegramLinks = pgTable("telegram_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  code: text("code").unique(),
  codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
  chatId: text("chat_id"),
  /** mint → ISO time until which alerts are muted */
  mutes: jsonb("mutes").notNull().default(sql`'{}'::jsonb`),
  active: boolean("active").notNull().default(true),
  linkedAt: timestamp("linked_at", { withTimezone: true }),
});

/**
 * Pools the worker watches in public, for everyone, with no wallet involved. Picked by a fixed rule (see
 * worker/publicWatch.ts) and kept for a fixed time even if the token dies, so the scorecard has no survivorship bias.
 */
export const publicPools = pgTable("public_pools", {
  poolAddress: text("pool_address").primaryKey(),
  mint: text("mint").notNull(),
  side: text("side").notNull().$type<"base" | "quote">(),
  symbol: text("symbol"),
  tokenName: text("token_name"),
  imageUrl: text("image_url"),
  name: text("name"),
  dex: text("dex"),
  fdvUsd: doublePrecision("fdv_usd"),
  reserveUsd: doublePrecision("reserve_usd"),
  active: boolean("active").notNull().default(true),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  baselineUntil: timestamp("baseline_until", { withTimezone: true }),
});

/**
 * What the price did in the hour after a moment, from CoinGecko 1-minute candles. One row per alert, plus
 * "baseline" rows at every 15-minute mark of the same pools, measured by the same function.
 */
export const priceOutcomes = pgTable(
  "price_outcomes",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: text("kind").notNull().$type<"alert" | "baseline">(),
    alertId: uuid("alert_id").references(() => alerts.id, { onDelete: "cascade" }).unique(),
    poolAddress: text("pool_address").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    priceUsd: doublePrecision("price_usd").notNull(),
    change15Pct: doublePrecision("change_15_pct").notNull(),
    change60Pct: doublePrecision("change_60_pct").notNull(),
    /** Lowest 1-minute close in the next 60 minutes, vs the price at the moment. */
    worst60Pct: doublePrecision("worst_60_pct").notNull(),
  },
  (t) => [uniqueIndex("outcome_baseline").on(t.poolAddress, t.at).where(sql`kind = 'baseline'`), index("outcome_at").on(t.at)],
);

/** Worker → web liveness, one row per worker instance. */
export const workerHeartbeat = pgTable("worker_heartbeat", {
  id: text("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull(),
  info: jsonb("info").notNull(),
});

/** Single-use sign-in nonces. Deleted when consumed, so a signed message cannot be replayed. */
export const authNonces = pgTable("auth_nonces", {
  nonce: text("nonce").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
