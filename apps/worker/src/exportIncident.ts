// Export the real recorded stream window around an alert into recordings/incidents/ for the /replay page.
// Usage: pnpm --filter @afterbuy/worker export-incident <alertId> [minutesBefore=45] [minutesAfter=15]
import { config as loadDotenv } from "dotenv";
import { eq } from "drizzle-orm";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RecordedLine } from "@afterbuy/core";
import { alerts, closeDb, getDb } from "@afterbuy/core/db";

const root = fileURLToPath(new URL("../../../", import.meta.url));
loadDotenv({ path: path.join(root, ".env"), quiet: true });

const [alertId, beforeArg, afterArg] = process.argv.slice(2);
if (!alertId) {
  console.error("usage: export-incident <alertId> [minutesBefore] [minutesAfter]");
  process.exit(1);
}
const db = getDb();
const [a] = await db.select().from(alerts).where(eq(alerts.id, alertId)).limit(1);
if (!a) {
  console.error("alert not found");
  process.exit(1);
}
const at = a.detectedAt.getTime();
const from = at - Number(beforeArg ?? 45) * 60_000;
const to = at + Number(afterArg ?? 15) * 60_000;
const rawDir = path.isAbsolute(process.env.RECORDINGS_DIR ?? "") ? process.env.RECORDINGS_DIR! : path.join(root, process.env.RECORDINGS_DIR ?? "recordings/raw");

const days = new Set([new Date(from).toISOString().slice(0, 10), new Date(to).toISOString().slice(0, 10)]);
const lines: string[] = [];
let meta: Record<string, unknown> | null = null;
for (const day of days) {
  const f = path.join(rawDir, day, `${a.poolAddress}.jsonl`);
  try {
    for (const l of (await readFile(f, "utf8")).split("\n")) {
      if (!l) continue;
      const r = JSON.parse(l) as RecordedLine;
      const t = Date.parse(r.receivedAt);
      if (t >= from && t <= to) lines.push(l);
    }
    meta ??= JSON.parse(await readFile(f.replace(/\.jsonl$/, ".meta.json"), "utf8"));
  } catch {
    /* missing day */
  }
}
if (!lines.length) {
  console.error(`no recorded lines for pool ${a.poolAddress} between ${new Date(from).toISOString()} and ${new Date(to).toISOString()}`);
  process.exit(1);
}
const outDir = path.join(root, "recordings/incidents");
await mkdir(outDir, { recursive: true });
const name = `${a.detectedAt.toISOString().slice(0, 16).replace(/[:T]/g, "-")}-${(a.symbol ?? "token").replace(/[^a-z0-9]/gi, "")}-${a.id.slice(0, 8)}`;
await writeFile(path.join(outDir, `${name}.jsonl`), lines.join("\n") + "\n");
await writeFile(
  path.join(outDir, `${name}.meta.json`),
  JSON.stringify(
    {
      ...(meta ?? {}),
      pool: a.poolAddress,
      mint: a.mint,
      symbol: a.symbol,
      title: `${a.symbol ?? "token"} ${a.severity} · alert ${a.detectedAt.toISOString()}`,
      alertId: a.id,
      note: "Real CoinGecko WebSocket/REST messages as received by the Afterbuy worker. Timestamps are original UTC.",
    },
    null,
    2,
  ),
);
console.log(`wrote ${lines.length} lines to recordings/incidents/${name}.jsonl`);
await closeDb();
