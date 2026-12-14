// CoinGecko Pro REST client for the on-chain (GeckoTerminal) endpoints Afterbuy uses.
// Paths, params and response fields follow https://docs.coingecko.com/reference/endpoint-overview.
// Server-side only: it needs COINGECKO_API_KEY. Never import this from client components.

export const NETWORK = "solana";

export interface CgConfig {
  apiKey: string;
  baseUrl?: string;
  /** Cache TTL in ms (30–120s per the brief). */
  ttlMs?: number;
  fetchImpl?: typeof fetch;
}

export class CoinGeckoError extends Error {
  constructor(
    public status: number,
    public endpoint: string,
    message: string,
  ) {
    super(message);
  }
}

/** A REST response kept for evidence: the endpoint template, when we got it, and the parsed body. */
export interface RestEvidence<T> {
  endpoint: string;
  receivedAt: string;
  data: T;
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface PoolSummary {
  address: string;
  name: string | null;
  dex: string | null;
  baseTokenAddress: string | null;
  quoteTokenAddress: string | null;
  baseTokenSymbol: string | null;
  quoteTokenSymbol: string | null;
  baseTokenPriceUsd: number | null;
  quoteTokenPriceUsd: number | null;
  reserveUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volumeH24Usd: number | null;
  transactionsM5: { buys: number | null; sells: number | null; buyers: number | null; sellers: number | null } | null;
  volumeM5Usd: number | null;
  priceChangeH1Pct: number | null;
}

export interface TokenMeta {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
}

export interface TopHolder {
  rank: number;
  address: string;
  label: string | null;
  amount: number;
  percentage: number | null;
  valueUsd: number | null;
}

export interface LiquidityEvent {
  txHash: string;
  txFrom: string | null;
  blockTimestamp: string;
  kind: "add" | "remove";
  volumeUsd: number | null;
  baseTokenAmount: number | null;
  quoteTokenAmount: number | null;
}

type Json = Record<string, unknown>;

function idToAddress(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const i = id.indexOf("_");
  return i >= 0 ? id.slice(i + 1) : id;
}

function parsePool(item: Json, included: Json[] = []): PoolSummary {
  const a = (item.attributes ?? {}) as Json;
  const rel = (item.relationships ?? {}) as Json;
  const relId = (k: string) => ((rel[k] as Json | undefined)?.data as Json | undefined)?.id as string | undefined;
  const baseId = relId("base_token");
  const quoteId = relId("quote_token");
  const dexId = relId("dex");
  const sym = (id?: string) => {
    const inc = included.find((x) => x.id === id);
    const s = (inc?.attributes as Json | undefined)?.symbol;
    return typeof s === "string" ? s : null;
  };
  const tx = ((a.transactions ?? {}) as Json).m5 as Json | undefined;
  return {
    address: String(a.address ?? idToAddress(item.id) ?? ""),
    name: typeof a.name === "string" ? a.name : null,
    dex: dexId ?? null,
    baseTokenAddress: idToAddress(baseId),
    quoteTokenAddress: idToAddress(quoteId),
    baseTokenSymbol: sym(baseId),
    quoteTokenSymbol: sym(quoteId),
    baseTokenPriceUsd: num(a.base_token_price_usd),
    quoteTokenPriceUsd: num(a.quote_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    volumeH24Usd: num((a.volume_usd as Json | undefined)?.h24),
    volumeM5Usd: num((a.volume_usd as Json | undefined)?.m5),
    transactionsM5: tx
      ? { buys: num(tx.buys), sells: num(tx.sells), buyers: num(tx.buyers), sellers: num(tx.sellers) }
      : null,
    priceChangeH1Pct: num((a.price_change_percentage as Json | undefined)?.h1),
  };
}

function parseTokens(included: Json[]): TokenMeta[] {
  return included.filter((x) => x.type === "token").map((x) => {
    const a = (x.attributes ?? {}) as Json;
    return {
      address: String(a.address ?? idToAddress(x.id) ?? ""),
      name: typeof a.name === "string" ? a.name : null,
      symbol: typeof a.symbol === "string" ? a.symbol : null,
      decimals: num(a.decimals),
      // Tokens without a logo come back as "missing.png" or "missing_large.png".
      imageUrl:
        typeof a.image_url === "string" && a.image_url.startsWith("https://") ? a.image_url : null,
      coingeckoCoinId: typeof a.coingecko_coin_id === "string" ? a.coingecko_coin_id : null,
    };
  });
}

export class CoinGeckoRest {
  private base: string;
  private ttl: number;
  private f: typeof fetch;
  private cache = new Map<string, { at: number; value: unknown }>();
  /** Calls made by this process (for budget logging). */
  public callCount = 0;

  constructor(private cfg: CgConfig) {
    if (!cfg.apiKey) throw new Error("COINGECKO_API_KEY is not set");
    this.base = (cfg.baseUrl ?? "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
    this.ttl = cfg.ttlMs ?? 60_000;
    this.f = cfg.fetchImpl ?? fetch;
  }

  private async get<T = Json>(path: string, query: Record<string, string | number | boolean | undefined>, ttlMs = this.ttl): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.set(k, String(v));
    const url = `${this.base}${path}${qs.size ? `?${qs}` : ""}`;
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
    this.callCount++;
    const res = await this.f(url, { headers: { accept: "application/json", "x-cg-pro-api-key": this.cfg.apiKey } });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      // Never include the URL query or headers in errors: the key could be in either.
      throw new CoinGeckoError(res.status, path, `CoinGecko ${res.status} on ${path}: ${text.slice(0, 200)}`);
    }
    const value = (await res.json()) as T;
    this.cache.set(url, { at: Date.now(), value });
    if (this.cache.size > 2000) {
      const first = this.cache.keys().next().value;
      if (first) this.cache.delete(first);
    }
    return value;
  }

  /** GET /onchain/simple/networks/{network}/token_price/{addresses} — up to 100 addresses on Analyst+. */
  async tokenPrices(
    mints: string[],
    opts: { includeMarketCap?: boolean; includeReserve?: boolean } = {},
  ): Promise<RestEvidence<Record<string, { priceUsd: number | null; marketCapUsd: number | null; reserveUsd: number | null }>>> {
    const out: Record<string, { priceUsd: number | null; marketCapUsd: number | null; reserveUsd: number | null }> = {};
    for (let i = 0; i < mints.length; i += 100) {
      const chunk = mints.slice(i, i + 100);
      if (!chunk.length) continue;
      const body = await this.get<{ data?: { attributes?: Json } }>(
        `/onchain/simple/networks/${NETWORK}/token_price/${chunk.join(",")}`,
        {
          include_market_cap: opts.includeMarketCap ? true : undefined,
          mcap_fdv_fallback: opts.includeMarketCap ? true : undefined,
          include_total_reserve_in_usd: opts.includeReserve ? true : undefined,
        },
      );
      const attrs = body.data?.attributes ?? {};
      const prices = (attrs.token_prices ?? {}) as Json;
      const mcaps = (attrs.market_cap_usd ?? {}) as Json;
      const reserves = (attrs.total_reserve_in_usd ?? {}) as Json;
      for (const m of chunk) {
        out[m] = { priceUsd: num(prices[m]), marketCapUsd: num(mcaps[m]), reserveUsd: num(reserves[m]) };
      }
    }
    return { endpoint: "GET /onchain/simple/networks/solana/token_price/{addresses}", receivedAt: new Date().toISOString(), data: out };
  }

  /** GET /onchain/networks/{network}/tokens/{token_address}/pools — sorted by liquidity desc on our side. */
  async tokenPools(mint: string): Promise<RestEvidence<{ pools: PoolSummary[]; tokens: TokenMeta[] }>> {
    const body = await this.get<{ data?: Json[]; included?: Json[] }>(
      `/onchain/networks/${NETWORK}/tokens/${mint}/pools`,
      { include: "base_token,quote_token,dex", page: 1 },
      120_000,
    );
    const included = body.included ?? [];
    const pools = (body.data ?? []).map((p) => parsePool(p, included));
    pools.sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
    const tokens = parseTokens(included);
    return { endpoint: "GET /onchain/networks/solana/tokens/{address}/pools", receivedAt: new Date().toISOString(), data: { pools, tokens } };
  }

  /**
   * GET /onchain/pools/megafilter (Analyst+): live long-tail pools by volume, filtered on liquidity, FDV, age and activity.
   */
  async longTailPools(
    f: { reserveMin: number; reserveMax: number; fdvMax: number; volume24hMin: number; txCountMin: number; minAgeHours: number },
    page = 1,
  ): Promise<RestEvidence<{ pools: PoolSummary[]; tokens: TokenMeta[] }>> {
    const body = await this.get<{ data?: Json[]; included?: Json[] }>(
      "/onchain/pools/megafilter",
      {
        networks: NETWORK,
        reserve_in_usd_min: f.reserveMin,
        reserve_in_usd_max: f.reserveMax,
        fdv_usd_max: f.fdvMax,
        h24_volume_usd_min: f.volume24hMin,
        tx_count_min: f.txCountMin,
        pool_created_hour_min: f.minAgeHours,
        sort: "h24_volume_usd_desc",
        include: "base_token,quote_token,dex",
        page,
      },
    );
    const included = body.included ?? [];
    return {
      endpoint: "GET /onchain/pools/megafilter",
      receivedAt: new Date().toISOString(),
      data: { pools: (body.data ?? []).map((p) => parsePool(p, included)), tokens: parseTokens(included) },
    };
  }

  /** GET /onchain/networks/{network}/pools/multi/{addresses} — up to 50 pools per call on Analyst+. */
  async poolsMulti(addresses: string[], ttlMs = 30_000): Promise<RestEvidence<PoolSummary[]>> {
    const out: PoolSummary[] = [];
    for (let i = 0; i < addresses.length; i += 50) {
      const chunk = addresses.slice(i, i + 50);
      if (!chunk.length) continue;
      const body = await this.get<{ data?: Json[]; included?: Json[] }>(
        `/onchain/networks/${NETWORK}/pools/multi/${chunk.join(",")}`,
        { include: "base_token,quote_token" },
        ttlMs,
      );
      for (const p of body.data ?? []) out.push(parsePool(p, body.included ?? []));
    }
    return { endpoint: "GET /onchain/networks/solana/pools/multi/{addresses}", receivedAt: new Date().toISOString(), data: out };
  }

  /** GET /onchain/networks/{network}/tokens/{address}/info */
  async tokenInfo(mint: string): Promise<RestEvidence<Json>> {
    const body = await this.get<{ data?: { attributes?: Json } }>(`/onchain/networks/${NETWORK}/tokens/${mint}/info`, {}, 600_000);
    return { endpoint: "GET /onchain/networks/solana/tokens/{address}/info", receivedAt: new Date().toISOString(), data: body.data?.attributes ?? {} };
  }

  /** GET /onchain/networks/{network}/tokens/{address}/top_holders (Analyst+, Beta). */
  async topHolders(mint: string, holders = 20): Promise<RestEvidence<{ lastUpdatedAt: string | null; holders: TopHolder[] }>> {
    const body = await this.get<{ data?: { attributes?: Json } }>(
      `/onchain/networks/${NETWORK}/tokens/${mint}/top_holders`,
      { holders },
      300_000,
    );
    const a = body.data?.attributes ?? {};
    const list = Array.isArray(a.holders) ? (a.holders as Json[]) : [];
    return {
      endpoint: "GET /onchain/networks/solana/tokens/{address}/top_holders",
      receivedAt: new Date().toISOString(),
      data: {
        lastUpdatedAt: typeof a.last_updated_at === "string" ? a.last_updated_at : null,
        holders: list.map((h) => ({
          rank: num(h.rank) ?? 0,
          address: String(h.address ?? ""),
          label: typeof h.label === "string" ? h.label : null,
          amount: num(h.amount) ?? 0,
          percentage: num(h.percentage),
          valueUsd: num(h.value),
        })),
      },
    };
  }

  /**
   * GET /onchain/networks/{network}/pools/{pool_address}/liquidity_events (Analyst+).
   * Solana only; PumpSwap and Meteora DAMM v2 pools. Other DEXes return 400 → we return null.
   */
  async liquidityEvents(pool: string, kind?: "add" | "remove"): Promise<RestEvidence<LiquidityEvent[]> | null> {
    try {
      const body = await this.get<{ data?: Json[] }>(
        `/onchain/networks/${NETWORK}/pools/${pool}/liquidity_events`,
        { kind, per_page: 50 },
        60_000,
      );
      return {
        endpoint: "GET /onchain/networks/solana/pools/{pool_address}/liquidity_events",
        receivedAt: new Date().toISOString(),
        data: (body.data ?? []).map((e) => {
          const a = (e.attributes ?? {}) as Json;
          return {
            txHash: String(a.tx_hash ?? ""),
            txFrom: typeof a.tx_from_address === "string" ? a.tx_from_address : null,
            blockTimestamp: String(a.block_timestamp ?? ""),
            kind: a.kind === "add" ? "add" : "remove",
            volumeUsd: num(a.volume_in_usd),
            baseTokenAmount: num(a.base_token_amount),
            quoteTokenAmount: num(a.quote_token_amount),
          };
        }),
      };
    } catch (e) {
      if (e instanceof CoinGeckoError && (e.status === 400 || e.status === 404)) return null;
      throw e;
    }
  }

  /** GET /onchain/networks/{network}/pools/{pool_address}/ohlcv/{timeframe} — rows are [t, o, h, l, c, v]. */
  async poolOhlcv(
    pool: string,
    timeframe: "day" | "hour" | "minute",
    opts: { aggregate?: number; beforeTimestamp?: number; limit?: number; token?: "base" | "quote" } = {},
  ): Promise<RestEvidence<Array<[number, number, number, number, number, number]>>> {
    const body = await this.get<{ data?: { attributes?: { ohlcv_list?: unknown[] } } }>(
      `/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/${timeframe}`,
      { aggregate: opts.aggregate, before_timestamp: opts.beforeTimestamp, limit: opts.limit ?? 100, currency: "usd", token: opts.token ?? "base" },
      60_000,
    );
    const rows = (body.data?.attributes?.ohlcv_list ?? [])
      .filter((r): r is unknown[] => Array.isArray(r) && r.length >= 6)
      .map((r) => r.slice(0, 6).map((x) => Number(x)) as [number, number, number, number, number, number]);
    return { endpoint: `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/${timeframe}`, receivedAt: new Date().toISOString(), data: rows };
  }
}
