import { config as loadDotenv } from "dotenv";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import path from "node:path";
import { CoinGeckoRest } from "@afterbuy/core/server";
import { closeDb, getDb, workerHeartbeat } from "@afterbuy/core/db";
import { loadConfig } from "./config";
import { log } from "./log";
import { measureOutcomes } from "./outcomes";
import { loadRegistry } from "./poolRegistry";
import { pruneSnapshots, refreshPublicPools } from "./publicWatch";
import { Recorder } from "./recorder";
import { Engine } from "./runDetectors";
import { TelegramBot } from "./telegram";
import { StreamManager } from "./wsClient";

const root = fileURLToPath(new URL("../../../", import.meta.url));
// In guest mode the env is already final; a nearby .env would belong to the host.
if (!process.env.WORKER_GUEST) loadDotenv({ path: path.join(root, ".env"), quiet: true });

async function main() {
  const cfg = loadConfig();
  const db = getDb(cfg.DATABASE_URL);
  const cg = new CoinGeckoRest({ apiKey: cfg.COINGECKO_API_KEY, baseUrl: cfg.COINGECKO_REST_BASE, ttlMs: 30_000 });
  const recorder = new Recorder(path.isAbsolute(cfg.RECORDINGS_DIR) ? cfg.RECORDINGS_DIR : path.join(root, cfg.RECORDINGS_DIR), cfg.RECORD_STREAM);
  const telegram = cfg.TELEGRAM_BOT_TOKEN ? new TelegramBot(cfg.TELEGRAM_BOT_TOKEN, db, cfg.NEXT_PUBLIC_APP_URL) : null;
  const engine = new Engine({
    db,
    cg,
    recorder,
    telegram,
    appUrl: cfg.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""),
    llm: { apiKey: cfg.OPENROUTER_API_KEY, model: cfg.LLM_MODEL },
  });
  let stateChanged = false;
  const stream = new StreamManager(
    { url: cfg.COINGECKO_WS_URL, apiKey: cfg.COINGECKO_API_KEY, maxSockets: cfg.WS_MAX_SOCKETS, poolsPerSocket: cfg.WS_POOLS_PER_SOCKET },
    (line) => engine.ingest(line),
    () => {
      stateChanged = true;
    },
  );
  engine.stream = stream;
  await engine.seedDebounce();

  const syncRegistry = async () => {
    const reg = await loadRegistry(db, cfg.MAX_POOLS_PER_USER);
    const before = engine.registry.size;
    engine.setRegistry(reg);
    engine.syncStream();
    if (reg.size !== before) log.info(`watching ${reg.size} pools`);
  };
  // A CoinGecko hiccup here must not stop the worker: holders' pools matter more than the public board.
  await refreshPublicPools(db, cg, cfg.PUBLIC_POOLS).catch((e) => log.warn("public board refresh failed", e));
  await syncRegistry();
  telegram?.start();
  log.info(`worker started: telegram=${telegram ? "on" : "off"} llm=${cfg.OPENROUTER_API_KEY && cfg.LLM_MODEL ? cfg.LLM_MODEL : "template"} record=${cfg.RECORD_STREAM}`);

  const every = (ms: number, fn: () => Promise<void>, name: string) => {
    let busy = false;
    return setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await fn();
      } catch (e) {
        log.error(`${name} failed`, e);
      } finally {
        busy = false;
      }
    }, ms);
  };

  const timers = [
    every(30_000, syncRegistry, "registry"),
    every(2_000, () => engine.evaluate(false), "evaluate"),
    every(30_000, () => engine.evaluate(true), "evaluate-all"),
    every(cfg.REST_POLL_SEC * 1000, () => engine.pollPools(), "poll-pools"),
    every(60_000, () => engine.pollLiquidity(), "poll-liquidity"),
    every(60 * 60_000, () => engine.pollHolders(), "poll-holders"),
    every(30 * 60_000, () => refreshPublicPools(db, cg, cfg.PUBLIC_POOLS), "public-board"),
    every(5 * 60_000, () => measureOutcomes(db, cg), "outcomes"),
    every(60 * 60_000, () => pruneSnapshots(db), "prune"),
    every(5_000, async () => {
      if (!stateChanged) return;
      stateChanged = false;
      await engine.refreshStreamStates();
    }, "stream-state"),
    every(15_000, async () => {
      const info = { ...engine.summary(), sockets: stream.stats(), restCalls: cg.callCount };
      await db
        .insert(workerHeartbeat)
        .values({ id: "main", at: new Date(), info })
        .onConflictDoUpdate({ target: workerHeartbeat.id, set: { at: new Date(), info } });
    }, "heartbeat"),
  ];
  // First REST pass right away so the dashboard has prices before the first stream message.
  void engine.pollPools().then(() => engine.evaluate(true));
  void engine.pollHolders();
  void measureOutcomes(db, cg).catch((e) => log.warn("outcomes failed", e));

  // Optional health endpoint. On hosts that require an HTTP port (e.g. a Render free web service),
  // set PORT. Exposes no data beyond liveness counts.
  const port = Number(process.env.PORT);
  const server = Number.isFinite(port) && port > 0
    ? createServer((req, res) => {
        if (req.url === "/health" || req.url === "/") {
          const s = engine.summary();
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: true, at: new Date().toISOString(), pools: s.pools, sockets: stream.stats().map((x) => x.state) }));
        } else {
          res.writeHead(404).end();
        }
      }).listen(port, () => log.info(`health endpoint on :${port}/health`))
    : null;

  const shutdown = async (sig: string) => {
    log.info(`${sig}: shutting down`);
    server?.close();
    timers.forEach(clearInterval);
    telegram?.stop();
    stream.close();
    await recorder.close();
    await closeDb();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((e) => {
  log.error("worker crashed", e);
  process.exit(1);
});
