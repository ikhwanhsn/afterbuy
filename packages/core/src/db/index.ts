import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export * from "./schema";
export { schema };
export type Db = PostgresJsDatabase<typeof schema>;

/**
 * Local and private-network hosts (localhost, Render internal hostnames without a dot) connect without TLS;
 * any public host (Neon, Render external URL) requires TLS. An explicit sslmode in the URL wins.
 */
export function sslFor(url: string): false | "require" | undefined {
  if (/[?&]sslmode=/.test(url)) return undefined;
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  if (!host || host === "localhost" || host === "127.0.0.1" || !host.includes(".")) return false;
  return "require";
}

const g = globalThis as unknown as { __afterbuyDb?: { db: Db; sql: postgres.Sql } };

/** One pooled connection per process (reused across Next.js hot reloads). */
export function getDb(url = process.env.DATABASE_URL): Db {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!g.__afterbuyDb) {
    const client = postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 5), prepare: false, idle_timeout: 20, ssl: sslFor(url) });
    g.__afterbuyDb = { db: drizzle(client, { schema }), sql: client };
  }
  return g.__afterbuyDb.db;
}

export async function closeDb() {
  await g.__afterbuyDb?.sql.end({ timeout: 5 });
  g.__afterbuyDb = undefined;
}
