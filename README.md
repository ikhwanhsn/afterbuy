# Afterbuy

**A real-time guardian for the long-tail Solana tokens you already hold.**
Every tool checks a token *before* you buy. Afterbuy watches it *after* you buy: live CoinGecko on-chain streams, deterministic detectors with visible thresholds, plain-language alerts (English or Bahasa Indonesia) on the dashboard and Telegram, and a one-tap Jupiter exit that you review and sign in your own wallet.

Track: **Long Tail: Trading & Financial Markets with Coingecko Data** (Superteam Earn)

- Live demo: https://afterbuy-rust.vercel.app
- Demo video (≤ 3 min): `[placeholder]`

> Data by Coingecko API · Not financial advice. Afterbuy never trades for you and never holds keys or funds.

---

## What it does

1. **Sign in with Solana.** Connect a wallet and sign a nonce message (ed25519, single-use nonce). No funds move.
2. **Find what you hold.** SPL Token + Token-2022 balances via Solana RPC `getParsedTokenAccountsByOwner`, priced with CoinGecko, mapped to each token's top pools by liquidity. Stablecoins, SOL/LSTs, large caps (≥ $1B, toggle) and dust are skipped and shown with the reason.
3. **Watch live.** The worker subscribes every watched pool to CoinGecko **OnchainPoolStats** over WebSocket, and adds **OnchainTrade** for pools in alert state to collect evidence trades.
4. **Detect.** Five pure, unit-tested detectors run on every update. Each returns `{fired, severity, metrics, thresholds, evidenceRefs}` with the exact numbers used.
5. **Alert.** Dashboard + Telegram. 2–4 sentences, every number traced to a stream message or REST response with its UTC time. An LLM may narrate, but a validator rejects any number not in the detector output and falls back to a deterministic template.
6. **Exit.** Jupiter quote → review (expected out, minimum out, price impact, CoinGecko reference price and the quote's deviation from it, route, slippage) → unsigned transaction → you sign in your wallet → Solscan link, alert marked resolved. Also as a Solana Action (Blink) from Telegram.
7. **Share.** Every alert has a public incident page with the chart, detector numbers, raw evidence and what the holder did (truncated wallet).
8. **Replay.** `/replay` runs recorded real CoinGecko stream data through the same detectors, so judges can see detection even when nothing dumps during review.
9. **Roadmap.** `/roadmap` shows what shipped (each item linked to its code), live production counters read from the database, and the post-hackathon plan.

## Judge path

1. Open the live demo, connect any wallet that holds a long-tail SPL token, sign in. Holdings appear with live m5 buy/sell bars and a `live` / `degraded: polling` stream badge.
2. Or open **/replay** and play a recorded real incident at 10×.
3. Try **Exit** with a small amount (10%). Read the review panel before you sign. You can cancel in the wallet.
4. Optional: **Telegram** tab → Link Telegram → send `/start <code>` to the bot.

## Setup (local)

Requirements: Node ≥ 20.11, pnpm 10, Docker (for local Postgres) or a Neon URL.

```bash
git clone <this repo> afterbuy && cd afterbuy
cp .env.example .env          # fill COINGECKO_API_KEY, SESSION_SECRET (openssl rand -base64 32), optional TELEGRAM_BOT_TOKEN
pnpm install
pnpm db:up                     # Postgres 16 on localhost:5434 (or set DATABASE_URL to Neon)
pnpm db:migrate
pnpm dev:web                   # http://localhost:3000
pnpm dev:worker                # WebSocket + detectors + Telegram
```

Tests and checks:

```bash
pnpm test        # core detectors + monitor + validator, worker WS protocol/narrator/DB integration, web SIWS + exit math
pnpm typecheck
pnpm build
```

DB integration tests run against `DATABASE_URL` and clean up after themselves.

### Deploy

- **Web → Vercel.** Root Directory `apps/web`, enable "Include files outside the root directory", framework Next.js, install `pnpm install`. Set the shared + web env vars.
- **Worker, option A: guest process (how the live demo is set up).** `pnpm --filter @afterbuy/worker build:guest <dir>` builds one self-contained file plus the SQL migrations. An existing Node server on the same private network runs it as a supervised child process with its own memory cap. It reads only `AFTERBUY_*` variables (e.g. `AFTERBUY_DATABASE_URL`), opens no port, and holds a Postgres lock so two instances never alert twice.
- **Worker, option B: its own service** via [`render.yaml`](render.yaml). `start:prod` runs migrations, then serves `GET /health`. Use a paid plan for anything always-on: Render's free instance hours are shared by the whole workspace, and all free services are suspended when they run out.
- **DB → Render Postgres** (free). The worker uses the Internal URL; Vercel uses the External URL (allow external access in the database's Access Control).
- Render's filesystem is ephemeral: raw recordings are for local capture. Export real incidents with `pnpm --filter @afterbuy/worker export-incident <alertId>` and commit them under `recordings/incidents/` so `/replay` ships with the web build.

## Architecture

```
apps/web      Next.js 16 App Router (Vercel): UI, SIWS auth, holdings sync, exit quote/tx/send, Solana Action, incident + replay pages
apps/worker   Node + TypeScript (Render): CoinGecko WebSocket shards, REST polling, detectors, alert writer, Telegram bot, recorder
packages/core shared types, CoinGecko REST client, detectors (pure, tested), PoolMonitor pipeline, formatting + number validator, Drizzle schema
Postgres      users, wallets, holdings, watched_pools, pool_state, pool_snapshots, alerts, alert_evidence, telegram_links, auth_nonces, worker_heartbeat
```

The web app cannot hold long-lived sockets, so the worker owns the streams and writes `pool_state` (latest m5/h1 stats, price, reserve, stream state) and alerts; the dashboard polls `/api/dashboard` every 5 s. `PoolMonitor` (in `packages/core`) is the single pipeline from raw input to detector output; the worker feeds it live and `/replay` feeds it recordings in the browser, so both produce the same numbers.

## How the Coingecko API is used

| Source | Endpoint / channel | What it powers |
|---|---|---|
| WebSocket | `OnchainPoolStats` (G5): `m5`/`h1` `b, s, by, sl, bvo, svo`, `t` | Live buy/sell bars; **sell takeover** and **sell wave** detectors |
| WebSocket | `OnchainTrade` (G2): `tx, txf, ty, to, vo, pu, pc, t` (pools in alert state only) | Evidence trades; price points for **price breakdown** |
| REST | `GET /onchain/simple/networks/solana/token_price/{addresses}` (+ `include_market_cap`) | Holding value, large-cap skip, exit reference price |
| REST | `GET /onchain/networks/solana/tokens/{address}/pools` (`include=base_token,quote_token,dex`) | Main pools per token (top by `reserve_in_usd`), symbols, logos |
| REST | `GET /onchain/networks/solana/pools/multi/{addresses}` (≤ 50 per call, every `REST_POLL_SEC`) | Price and `reserve_in_usd` for **price breakdown** and **liquidity leaving**; fallback in degraded mode |
| REST | `GET /onchain/networks/solana/pools/{pool}/liquidity_events?kind=remove` (Analyst+, PumpSwap & Meteora DAMM v2) | Remove-liquidity events → **liquidity leaving** and "cause known" |
| REST | `GET /onchain/networks/solana/tokens/{address}/top_holders` (Analyst+, hourly) | **Top-holder exit** (diff of snapshots) |
| REST | `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` | Incident page price chart around the alert |

Budget: REST responses are cached 15–600 s depending on the endpoint; pool polling is one call per 50 pools per minute. WebSocket: up to `WS_MAX_SOCKETS` (default 8 of the Analyst plan's 10) sockets × 100 pools per channel. The key lives only in server/worker env and is sent as the `x-cg-pro-api-key` header (never in a logged URL); logs scrub key patterns. Afterbuy does not expose a proxy of CoinGecko data.

## How Solana is used

- **Sign-In With Solana:** human-readable message with domain, URI, nonce and issue time; verified server-side with `tweetnacl`; nonce is single-use (DB row deleted on use) and bound to the browser by a signed cookie.
- **On-chain holdings:** `getParsedTokenAccountsByOwner` for SPL Token and Token-2022, summed per mint; exit amounts come from the wallet's associated token account balance (integer math, no float rounding).
- **User-signed swap:** Jupiter Swap API v1 `GET /quote` + `POST /swap` builds an unsigned v0 transaction for the signed-in wallet; the wallet signs; the server only broadcasts (after checking the fee payer is the signed-in wallet) so the RPC key stays private; confirmation updates the alert with the signature.
- **Solana Action / Blink:** `GET/POST /api/actions/exit?alert=<id>` with `actions.json`, `X-Action-Version` / `X-Blockchain-Ids` headers and CORS; only builds for the wallet the alert belongs to.

## Detector thresholds and math

All windows are from the held token's perspective: if the token is the pool's quote side, buy/sell fields are swapped (CoinGecko stats are base-token perspective) and trade prices use `pu / pc`.

| Detector | Fires when (defaults, all configurable per user) | Severity | Data |
|---|---|---|---|
| Sell takeover | `m5.svo / m5.bvo ≥ 3` **and** `m5.sl ≥ 5` **and** `m5.svo ≥ $2,000` | watch; warning at ≥ 6× | G5 |
| Sell wave | `m5.svo ≥ 4 × (h1.svo / 12)` **and** `m5.svo ≥ $1,000` | watch; warning at ≥ 8× | G5 |
| Price breakdown | `(peak − last) / peak ≥ 20%` within 15 min | warning; exit-now at ≥ 40% | G2 `pu`, REST pool price |
| Liquidity leaving | `reserve_in_usd` down ≥ 30% from 30-min peak, **or** remove events in 30 min ≥ 10% of current reserve | warning; exit-now at 2× | REST pools/multi, liquidity_events |
| Top-holder exit | a top-10 holder's balance down ≥ 50% between hourly snapshots (excludes the pool, LP/program-labelled accounts) | warning | REST top_holders |

**Combining:** the highest detector severity, raised one level for each additional *independent* family that agrees (flow, price, liquidity, holders), capped at exit-now. Sell takeover and sell wave share one G5 message, so together they only lift watch → warning. **Debounce:** one alert per user per pool per 15 min unless severity rises. **Stale data:** G5 stats older than 10 min are ignored.

**Exposure:** position USD (balance × latest price) and its share of the main pool's liquidity; at ≥ 2% the alert and exit dialog warn that exiting will move the price.

**Known false positives:**
- One whale sell in a quiet pool can trip sell takeover (mitigated by the seller-count and USD floors).
- Sell wave in pools with almost no h1 history (baseline near zero) → USD floor.
- Liquidity "drops" when a pool rebalances or a LP migrates to a new pool; the event list in evidence shows which.
- Top-holder "exits" that are wallet-to-wallet transfers or CEX hot-wallet movements; a holder leaving the top-40 list is reported as a lower bound.
- Price breakdown from a single anomalous trade print (REST price points dampen this).

## Risk handling

- **Never auto-trades, never custodies.** No server-side signing anywhere. Every exit is built unsigned and signed by the user's wallet.
- **Before signing**, the user sees expected and minimum output, slippage setting, Jupiter price impact, the CoinGecko reference value and the quote's deviation from it, the route, and warnings (impact ≥ 5%, deviation ≤ −5%, slippage ≥ 10%, position large vs liquidity).
- **Degraded mode:** sockets answer pings automatically, a watchdog terminates a socket silent for 30 s, reconnects use exponential backoff with jitter (hard back-off on `unauthorized`). Pools whose socket is down > 60 s, or that exceed socket capacity, show `degraded: polling`; REST polling keeps price and liquidity detectors running.
- **The LLM only narrates.** Numbers are validated against the bundle; predictions and advice phrases are rejected; template fallback is deterministic. If no data source shows a cause, the alert says so.
- **No synthetic incidents.** Test fixtures exist only in unit tests. `/replay` lists only real recordings.

## Real usage

- Testers: `[placeholder]`
- Alerts fired: `[placeholder]`
- Exits signed: `[placeholder]`

## Screenshots

`docs/screenshots/` – `[placeholder: add 2–4 screenshots/GIFs from the live deployment]`

## Built during the hackathon

All code in this repository was written from 1 Dec 2026 onwards for this hackathon. It is not a fork or reskin of any earlier project or kit.

## Attribution

Data by [Coingecko API](https://www.coingecko.com/en/api/). Swaps routed by Jupiter. Not financial advice. Afterbuy never trades for you.

License: MIT.
