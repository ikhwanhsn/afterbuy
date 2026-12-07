import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { RecordedLine } from "@afterbuy/core";

// Curated real incidents live in <repo>/recordings/incidents/*.jsonl (exported by the worker).
// In local dev we also list raw recordings so you can replay what your worker captured today.
function roots(): string[] {
  const candidates = [path.join(/*turbopackIgnore: true*/ process.cwd(), "recordings"), path.join(/*turbopackIgnore: true*/ process.cwd(), "../../recordings")];
  return candidates;
}

export interface RecordingMeta {
  id: string;
  file: string;
  title: string;
  pool: string;
  mint: string | null;
  side: "base" | "quote";
  symbol: string | null;
  firstAt: string | null;
  lastAt: string | null;
  lines: number;
  sizeKb: number;
  kind: "incident" | "raw";
}

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries: import("node:fs").Dirent[] = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(/*turbopackIgnore: true*/ dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

const MAX_BYTES = 8 * 1024 * 1024;

export async function listRecordings(): Promise<RecordingMeta[]> {
  const out: RecordingMeta[] = [];
  const seen = new Set<string>();
  for (const root of roots()) {
    const files = await walk(root);
    for (const f of files) {
      const rel = path.relative(root, f);
      if (seen.has(rel)) continue;
      seen.add(rel);
      const kind = rel.startsWith("incidents") ? "incident" : "raw";
      if (kind === "raw" && process.env.NODE_ENV === "production") continue;
      const st = await stat(f);
      if (st.size > MAX_BYTES) continue;
      const meta = await readMeta(f);
      const lines = (await readFile(f, "utf8")).split("\n").filter(Boolean);
      const first = safeParse(lines[0]);
      const last = safeParse(lines[lines.length - 1]);
      out.push({
        id: Buffer.from(rel).toString("base64url"),
        file: rel,
        title: meta?.title ?? path.basename(f, ".jsonl"),
        pool: meta?.pool ?? first?.pool ?? "",
        mint: meta?.mint ?? null,
        side: meta?.side === "quote" ? "quote" : "base",
        symbol: meta?.symbol ?? null,
        firstAt: first?.receivedAt ?? null,
        lastAt: last?.receivedAt ?? null,
        lines: lines.length,
        sizeKb: Math.round(st.size / 1024),
        kind,
      });
    }
  }
  return out.sort((a, b) => (a.kind === b.kind ? (b.firstAt ?? "").localeCompare(a.firstAt ?? "") : a.kind === "incident" ? -1 : 1));
}

function safeParse(s: string | undefined): RecordedLine | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as RecordedLine;
  } catch {
    return null;
  }
}

async function readMeta(file: string): Promise<{ title?: string; pool?: string; mint?: string; side?: string; symbol?: string } | null> {
  try {
    return JSON.parse(await readFile(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
  } catch {
    return null;
  }
}

export async function readRecording(id: string): Promise<{ meta: RecordingMeta; lines: RecordedLine[] } | null> {
  const list = await listRecordings();
  const meta = list.find((r) => r.id === id);
  if (!meta) return null;
  for (const root of roots()) {
    const f = path.join(/*turbopackIgnore: true*/ root, meta.file);
    if (!f.startsWith(root)) continue;
    try {
      const text = await readFile(f, "utf8");
      const lines = text
        .split("\n")
        .map((l) => safeParse(l))
        .filter((l): l is RecordedLine => !!l);
      return { meta, lines };
    } catch {
      continue;
    }
  }
  return null;
}
