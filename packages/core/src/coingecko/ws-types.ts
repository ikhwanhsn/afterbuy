// CoinGecko WebSocket payloads, as documented at https://docs.coingecko.com/websocket/
// Field names are copied from the docs; values may be null when data is unavailable.

export const WS_CHANNELS = {
  OnchainTrade: "G2",
  OnchainOHLCV: "G3",
  OnchainPoolStats: "G5",
} as const;
export type WsChannel = keyof typeof WS_CHANNELS;

/** One rolling window of OnchainPoolStats (G5). */
export interface PoolStatsWindow {
  /** buys */
  b: number | null;
  /** sells */
  s: number | null;
  /** unique buyers */
  by: number | null;
  /** unique sellers */
  sl: number | null;
  /** buy volume USD */
  bvo: number | null;
  /** sell volume USD */
  svo: number | null;
}

export const POOL_STATS_WINDOWS = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;
export type PoolStatsWindowKey = (typeof POOL_STATS_WINDOWS)[number];

/** OnchainPoolStats (G5). `t` is UNIX seconds. */
export interface PoolStatsMsg {
  c: "G5";
  n: string;
  pa: string;
  m5?: PoolStatsWindow | null;
  m15?: PoolStatsWindow | null;
  m30?: PoolStatsWindow | null;
  h1?: PoolStatsWindow | null;
  h6?: PoolStatsWindow | null;
  h24?: PoolStatsWindow | null;
  t: number;
}

/** OnchainTrade (G2). `t` is UNIX milliseconds. */
export interface TradeMsg {
  c: "G2";
  n: string;
  pa: string;
  tx: string;
  txf: string;
  bn?: number | null;
  ty: "b" | "s";
  to: number | null;
  toq?: number | null;
  vo: number | null;
  pc?: number | null;
  pu: number | null;
  t: number;
}

/** OnchainOHLCV (G3). Channel id is `ch`; `c` is the close. `t` is candle open time in UNIX seconds. */
export interface OhlcvMsg {
  ch: "G3";
  n: string;
  pa: string;
  to: "base" | "quote";
  i: string;
  o: number | null;
  h: number | null;
  l: number | null;
  c: number | null;
  v: number | null;
  t: number;
}

export type StreamMsg = PoolStatsMsg | TradeMsg | OhlcvMsg;

export function isPoolStats(m: unknown): m is PoolStatsMsg {
  return !!m && typeof m === "object" && (m as { c?: unknown }).c === "G5";
}
export function isTrade(m: unknown): m is TradeMsg {
  return !!m && typeof m === "object" && (m as { c?: unknown }).c === "G2";
}
export function isOhlcv(m: unknown): m is OhlcvMsg {
  return !!m && typeof m === "object" && (m as { ch?: unknown }).ch === "G3";
}

export function subscribeCommand(channel: WsChannel): string {
  return JSON.stringify({ command: "subscribe", identifier: JSON.stringify({ channel }) });
}

export function setPoolsCommand(
  channel: WsChannel,
  poolIds: string[],
  action: "set_pools" | "unset_pools" = "set_pools",
  extra: Record<string, string> = {},
): string {
  return JSON.stringify({
    command: "message",
    identifier: JSON.stringify({ channel }),
    data: JSON.stringify({ "network_id:pool_addresses": poolIds, ...extra, action }),
  });
}

/** A recorded line in recordings/*.jsonl. */
export interface RecordedLine {
  /** ISO UTC time Afterbuy received the message. */
  receivedAt: string;
  src: "ws" | "rest";
  /** channel name for ws, endpoint template for rest */
  source: string;
  pool: string;
  data: unknown;
}
