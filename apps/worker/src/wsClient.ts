// CoinGecko WebSocket client: connect, subscribe, set_pools, answer pings, reconnect with backoff + jitter,
// and shard pools across sockets (100 subscriptions per channel per socket; 10 sockets on Analyst).
import WebSocket from "ws";
import { setPoolsCommand, subscribeCommand, type RecordedLine, type WsChannel } from "@afterbuy/core";
import { log } from "./log";

const NETWORK = "solana";
const STALE_MS = 30_000;

export type ShardState = "connecting" | "live" | "down";

export class StreamShard {
  private ws: WebSocket | null = null;
  private want = new Map<WsChannel, Set<string>>();
  private sent = new Map<WsChannel, Set<string>>();
  private confirmed = new Set<WsChannel>();
  private failures = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private watchdog: NodeJS.Timeout | null = null;
  private closed = false;
  lastMessageAt = 0;
  downSince: number | null = Date.now();
  state: ShardState = "connecting";
  messages = 0;

  constructor(
    public readonly index: number,
    private url: string,
    private apiKey: string,
    private onData: (line: RecordedLine) => void,
    private onState: () => void,
  ) {}

  pools(channel: WsChannel): Set<string> {
    return this.want.get(channel) ?? new Set();
  }

  get size(): number {
    return this.pools("OnchainPoolStats").size;
  }

  /** Desired pool set for a channel. Diffs are sent when connected. */
  setPools(channel: WsChannel, pools: Iterable<string>) {
    this.want.set(channel, new Set(pools));
    if (this.totalWanted() > 0 && !this.ws && !this.reconnectTimer) this.connect();
    else this.sync();
  }

  private totalWanted() {
    let n = 0;
    for (const s of this.want.values()) n += s.size;
    return n;
  }

  connect() {
    if (this.closed) return;
    this.state = "connecting";
    this.onState();
    // Key goes in a header so it never appears in a URL that could be logged.
    const ws = new WebSocket(this.url, { headers: { "x-cg-pro-api-key": this.apiKey }, handshakeTimeout: 15_000 });
    this.ws = ws;
    ws.on("open", () => {
      this.lastMessageAt = Date.now();
      this.sent.clear();
      this.confirmed.clear();
      for (const [ch, set] of this.want)
        if (set.size) {
          ws.send(subscribeCommand(ch));
          this.sent.set(ch, new Set());
        }
      this.startWatchdog();
    });
    ws.on("ping", () => {
      // `ws` answers protocol pings with a pong automatically; we only track liveness.
      this.lastMessageAt = Date.now();
    });
    ws.on("message", (buf) => this.handle(buf.toString()));
    ws.on("error", (err) => log.warn(`ws[${this.index}] error`, err));
    ws.on("close", (code) => {
      if (this.ws === ws) this.ws = null;
      this.stopWatchdog();
      if (this.state === "live") this.downSince = Date.now();
      this.state = "down";
      this.onState();
      if (!this.closed) this.scheduleReconnect(code);
    });
  }

  private scheduleReconnect(code: number) {
    this.failures++;
    const base = Math.min(60_000, 1000 * 2 ** Math.min(this.failures, 6));
    const delay = base / 2 + Math.random() * (base / 2) + Math.random() * 1000;
    log.warn(`ws[${this.index}] closed (${code}); reconnect #${this.failures} in ${Math.round(delay)}ms`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startWatchdog() {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      if (this.ws && Date.now() - this.lastMessageAt > STALE_MS) {
        log.warn(`ws[${this.index}] no traffic for ${STALE_MS / 1000}s, terminating`);
        this.ws.terminate();
      }
    }, 10_000);
  }

  private stopWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  private handle(text: string) {
    this.lastMessageAt = Date.now();
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (msg.type === "ping" || msg.type === "welcome") return;
    if (msg.type === "disconnect") {
      // CoinGecko sends {"type":"disconnect","reason":"unauthorized"} for a bad key; back off hard instead of hammering.
      log.error(`ws[${this.index}] server disconnect: ${String(msg.reason)}`);
      if (msg.reason === "unauthorized") this.failures = Math.max(this.failures, 6);
      return;
    }
    if (msg.type === "confirm_subscription") {
      const ch = parseChannel(msg.identifier);
      if (ch) {
        this.confirmed.add(ch);
        this.sync();
      }
      return;
    }
    if (msg.type === "reject_subscription") {
      log.error(`ws[${this.index}] subscription rejected`, msg.identifier);
      return;
    }
    if (typeof msg.code === "number") {
      if (msg.code === 3000) return; // connection established
      if (msg.code === 2000) {
        if (this.state !== "live") {
          this.state = "live";
          this.failures = 0;
          this.downSince = null;
          this.onState();
        }
        return;
      }
      log.warn(`ws[${this.index}] server code ${msg.code}`, msg.message);
      return;
    }
    // Data. Some servers wrap payloads as {identifier, message}; accept both shapes.
    const data = (msg.message && typeof msg.message === "object" ? msg.message : msg) as Record<string, unknown>;
    const channel = data.c === "G5" ? "OnchainPoolStats" : data.c === "G2" ? "OnchainTrade" : data.ch === "G3" ? "OnchainOHLCV" : null;
    if (!channel || typeof data.pa !== "string") {
      // e.g. an auth or plan error; log a short sample so a bad key is easy to spot (never the key itself).
      if (this.messages < 5) log.warn(`ws[${this.index}] unrecognised message`, text.slice(0, 200));
      return;
    }
    if (this.state !== "live") {
      this.state = "live";
      this.failures = 0;
      this.downSince = null;
      this.onState();
    }
    this.messages++;
    this.onData({ receivedAt: new Date().toISOString(), src: "ws", source: channel, pool: data.pa, data });
  }

  private sync() {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const [ch, want] of this.want) {
      if (!this.confirmed.has(ch)) {
        if (want.size && !this.sent.has(ch)) {
          ws.send(subscribeCommand(ch));
          this.sent.set(ch, new Set());
        }
        continue;
      }
      const sent = this.sent.get(ch) ?? new Set<string>();
      const add = [...want].filter((p) => !sent.has(p));
      const remove = [...sent].filter((p) => !want.has(p));
      const ids = (ps: string[]) => ps.map((p) => `${NETWORK}:${p}`);
      const extra: Record<string, string> = ch === "OnchainOHLCV" ? { interval: "1m", token: "base" } : {};
      for (let i = 0; i < add.length; i += 50) ws.send(setPoolsCommand(ch, ids(add.slice(i, i + 50)), "set_pools", extra));
      for (let i = 0; i < remove.length; i += 50) ws.send(setPoolsCommand(ch, ids(remove.slice(i, i + 50)), "unset_pools", extra));
      this.sent.set(ch, new Set(want));
    }
  }

  close() {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopWatchdog();
    this.ws?.close();
  }
}

function parseChannel(identifier: unknown): WsChannel | null {
  if (typeof identifier !== "string") return null;
  try {
    const ch = JSON.parse(identifier).channel;
    return ch === "OnchainPoolStats" || ch === "OnchainTrade" || ch === "OnchainOHLCV" ? ch : null;
  } catch {
    return null;
  }
}

/** Assigns pools to shards, keeping each pool on the same socket for all its channels. */
export class StreamManager {
  shards: StreamShard[] = [];
  private home = new Map<string, number>();

  constructor(
    private cfg: { url: string; apiKey: string; maxSockets: number; poolsPerSocket: number },
    private onData: (line: RecordedLine) => void,
    private onState: () => void,
  ) {}

  /** `stats`: every watched pool. `trades`: pools currently in alert state. */
  update(stats: string[], trades: string[]) {
    const wanted = new Set(stats);
    for (const p of [...this.home.keys()]) if (!wanted.has(p)) this.home.delete(p);
    const load = new Map<number, number>();
    for (const i of this.home.values()) load.set(i, (load.get(i) ?? 0) + 1);
    const overflow: string[] = [];
    for (const p of stats) {
      if (this.home.has(p)) continue;
      let idx = -1;
      for (let i = 0; i < this.cfg.maxSockets; i++) {
        if ((load.get(i) ?? 0) < this.cfg.poolsPerSocket) {
          idx = i;
          break;
        }
      }
      if (idx < 0) {
        overflow.push(p);
        continue;
      }
      this.home.set(p, idx);
      load.set(idx, (load.get(idx) ?? 0) + 1);
    }
    if (overflow.length) log.warn(`stream capacity full; ${overflow.length} pools fall back to REST polling`);

    const tradeSet = new Set(trades);
    const needed = Math.max(0, ...[...this.home.values()].map((i) => i + 1));
    while (this.shards.length < needed) {
      this.shards.push(new StreamShard(this.shards.length, this.cfg.url, this.cfg.apiKey, this.onData, this.onState));
    }
    this.shards.forEach((shard, i) => {
      const mine = [...this.home.entries()].filter(([, s]) => s === i).map(([p]) => p);
      shard.setPools("OnchainPoolStats", mine);
      shard.setPools("OnchainTrade", mine.filter((p) => tradeSet.has(p)));
    });
    return { overflow };
  }

  /** live: socket up. degraded: socket down > 60s or pool not on any socket. */
  poolState(pool: string): "live" | "degraded" | "connecting" {
    const i = this.home.get(pool);
    if (i === undefined) return "degraded";
    const s = this.shards[i];
    if (!s) return "degraded";
    if (s.state === "live") return "live";
    if (s.downSince && Date.now() - s.downSince > 60_000) return "degraded";
    return "connecting";
  }

  stats() {
    return this.shards.map((s) => ({ i: s.index, state: s.state, pools: s.size, messages: s.messages }));
  }

  close() {
    for (const s of this.shards) s.close();
  }
}
