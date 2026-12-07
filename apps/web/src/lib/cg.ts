import "server-only";
import { CoinGeckoRest } from "@afterbuy/core/server";
import { env } from "./env";

const g = globalThis as unknown as { __cg?: CoinGeckoRest };
export function cg(): CoinGeckoRest {
  const e = env();
  if (!e.COINGECKO_API_KEY) throw new HttpError(503, "COINGECKO_API_KEY is not configured on the server");
  g.__cg ??= new CoinGeckoRest({ apiKey: e.COINGECKO_API_KEY, baseUrl: e.COINGECKO_REST_BASE, ttlMs: 60_000 });
  return g.__cg;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
