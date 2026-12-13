// Entry point for running the worker as a child process of another Node server ("guest" mode).
// - Reads only AFTERBUY_* variables and drops everything else, so host settings never leak in.
// - Opens no HTTP port; the host supervises, restarts and stops the process.
// - Holds a Postgres advisory lock, so overlapping instances during a rolling deploy never alert twice.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { sslFor } from "@afterbuy/core/db";
import { guestEnv } from "./guestEnv";
import { log } from "./log";

const LOCK_KEY = 4_205_112;
const LOCK_RETRY_MS = 5_000;

async function start() {
  const env = guestEnv(process.env);
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("AFTERBUY_DATABASE_URL is not set");

  // One dedicated, never-recycled connection: the lock lives exactly as long as it does.
  let held = false;
  const lock = postgres(url, {
    max: 1,
    idle_timeout: 0,
    max_lifetime: null,
    ssl: sslFor(url),
    onnotice: () => {},
    onclose: () => {
      if (!held) return;
      log.error("lost the worker lock connection; exiting so the host restarts us");
      process.exit(1);
    },
  });
  for (let waited = false; ; waited = true) {
    const [row] = await lock<{ ok: boolean }[]>`select pg_try_advisory_lock(${LOCK_KEY}) as ok`;
    if (row?.ok) break;
    if (!waited) log.info("another worker is active; waiting for it to stop");
    await new Promise((r) => setTimeout(r, LOCK_RETRY_MS));
  }
  held = true;

  // The build copies the SQL migrations next to the bundle.
  await migrate(drizzle(lock), { migrationsFolder: fileURLToPath(new URL("./drizzle", import.meta.url)) });
  log.info("worker lock acquired, migrations up to date");
  await import("./index");
}

start().catch((e) => {
  log.error("guest start failed", e);
  process.exit(1);
});
