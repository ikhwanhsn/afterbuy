import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RecordedLine } from "@afterbuy/core";

/** Appends every received message to <dir>/<UTC-date>/<pool>.jsonl, batched every second. */
export class Recorder {
  private buf = new Map<string, string[]>();
  private timer: NodeJS.Timeout | null = null;
  private made = new Set<string>();

  constructor(private dir: string, private enabled: boolean) {
    if (enabled) this.timer = setInterval(() => void this.flush(), 1000);
  }

  private metaWritten = new Set<string>();

  /** Sidecar with the pool's identity so a replay knows which side of the pool the held token is. */
  async writeMeta(pool: string, meta: { mint: string; side: "base" | "quote"; symbol: string | null; title: string }) {
    if (!this.enabled) return;
    const day = new Date().toISOString().slice(0, 10);
    const key = `${day}/${pool}`;
    if (this.metaWritten.has(key)) return;
    this.metaWritten.add(key);
    const d = path.join(this.dir, day);
    await mkdir(d, { recursive: true });
    await writeFile(path.join(d, `${pool}.meta.json`), JSON.stringify({ pool, ...meta }, null, 2));
  }

  write(line: RecordedLine) {
    if (!this.enabled) return;
    const day = line.receivedAt.slice(0, 10);
    const file = path.join(this.dir, day, `${line.pool}.jsonl`);
    const arr = this.buf.get(file) ?? [];
    arr.push(JSON.stringify(line));
    this.buf.set(file, arr);
  }

  async flush() {
    const entries = [...this.buf.entries()];
    this.buf.clear();
    for (const [file, lines] of entries) {
      const d = path.dirname(file);
      if (!this.made.has(d)) {
        await mkdir(d, { recursive: true });
        this.made.add(d);
      }
      await appendFile(file, lines.join("\n") + "\n");
    }
  }

  async close() {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }
}
