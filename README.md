# Afterbuy

**A real-time guardian for the long-tail Solana tokens you already hold.**
Know what is happening to your tokens now, and what you would really get if you left now.
Most tools check a token *before* you buy. Afterbuy watches it *after* you buy: live CoinGecko on-chain streams, deterministic detectors with visible thresholds, plain-language alerts (English or Bahasa Indonesia) on the dashboard, and a one-tap Jupiter exit that you review and sign in your own wallet.

Track: **Long Tail: Trading & Financial Markets with Coingecko Data** (Superteam Earn)

- Live demo, no wallet needed: https://getafterbuy.vercel.app/live
- Demo video (≤ 3 min): https://x.com/Ikhwanhsn/status/2132856748788871579

**For:** someone who holds small Solana tokens and cannot watch pools all day.
**Not another pre-buy scanner:** it starts where those stop, and it publishes how its own alerts turned out.

> Data by Coingecko API · Not financial advice. Afterbuy never trades for you and never holds keys or funds.

## For judges: 60 seconds, no wallet

1. **[/live](https://getafterbuy.vercel.app/live)**: 40 real long-tail pools streaming from CoinGecko right now. Click any alert: you get the chart, each detector number next to its threshold, and the raw CoinGecko message behind it with its UTC time.
2. **[/check](https://getafterbuy.vercel.app/check)**: paste any Solana wallet. See what its long-tail tokens are worth on paper, and what a live Jupiter quote says you would get if you sold now. Read-only, nothing stored.
3. **[/live#scorecard](https://getafterbuy.vercel.app/live#scorecard)**: what the price did in the hour after every alert, next to ordinary moments in the same pools. Good or bad, it is published.

More time? **[/replay](https://getafterbuy.vercel.app/replay)** plays a recorded real incident through the same detectors in your browser. With a wallet, sign in on the home page (a message, no funds move), then **Exit** on a holding with 10%. Read the review before you sign. You can cancel in the wallet.

### Run it locally without Docker or an API key

Needs Node ≥ 20.11 and pnpm 10.

```bash
git clone https://github.com/ikhwanhsn/afterbuy.git && cd afterbuy
pnpm install
pnpm dev:web                   # open http://localhost:3000/replay and press Play
```

`/replay` runs the real detectors on two recorded real incidents that ship with the repo. The live board, wallet check and sign-in need a database and a CoinGecko key: see [full setup](#setup-local).

---

## What it does

1. **Sign in with Solana.** Connect a wallet and sign a nonce message (ed25519, single-use nonce). No funds move.
2. **Find what you hold.** SPL Token + Token-2022 balances via Solana RPC `getParsedTokenAccountsByOwner`, priced with CoinGecko, mapped to each token's top pools by liquidity. Stablecoins, SOL/LSTs, large caps (≥ $1B, toggle) and dust are skipped and shown with the reason.
3. **Watch live.** The worker subscribes every watched pool to CoinGecko **OnchainPoolStats** over WebSocket, and adds **OnchainTrade** for pools in alert state to collect evidence trades.
4. **Detect.** Five pure, unit-tested detectors run on every update. Each returns `{fired, severity, metrics, thresholds, evidenceRefs}` with the exact numbers used.
5. **Alert.** On the dashboard. Telegram delivery is built too, but the hosted demo has no bot connected; set `TELEGRAM_BOT_TOKEN` and `NEXT_PUBLIC_TELEGRAM_BOT` to turn it on. 2–4 sentences, every number traced to a stream message or REST response with its UTC time. An LLM may narrate, but a validator rejects any number not in the detector output and falls back to a deterministic template.
6. **Exit.** Jupiter quote → review (expected out, minimum out, price impact, CoinGecko reference price and the quote's deviation from it, route, slippage) → unsigned transaction → you sign in your wallet → Solscan link, alert marked resolved. Also as a Solana Action (Blink).
7. **Share.** Every alert has a public incident page with the chart, detector numbers, raw evidence and what the holder did (truncated wallet).
8. **Public watch board.** `/live` runs the same streams and detectors on pools picked by a fixed rule, so anyone can see Afterbuy work without a wallet.
9. **Scorecard.** Every public alert is measured an hour later and the result is published, good or bad.
10. **Wallet check.** `/check` compares paper value with real exit quotes for any address, and says when a position has no route out.
11. **Replay.** `/replay` runs recorded real CoinGecko stream data through the same detectors, so judges can see detection even when nothing dumps during review.
12. **Roadmap.** `/roadmap` shows what shipped (each item linked to its code), live production counters read from the database, and the post-hackathon plan.

## Screenshots

| | |
|---|---|
| ![Live board](docs/screenshots/live.png) | ![Replay of a recorded incident](docs/screenshots/replay.png) |
| ![Incident page](docs/screenshots/incident.png) | ![Wallet check](docs/screenshots/check.png) |

![Scorecard](docs/screenshots/scorecard.png)

## Setup (local)

Requirements: Node ≥ 20.11, pnpm 10, Docker (for local Postgres) or a Neon URL.

```bash
git clone https://github.com/ikhwanhsn/afterbuy.git && cd afterbuy
cp .env.example .env          # fill COINGECKO_API_KEY, SESSION_SECRET (openssl rand -base64 32), optional TELEGRAM_BOT_TOKEN
pnpm install
pnpm db:up                     # Postgres 16 on localhost:5434 (or set DATABASE_URL to Neon)
pnpm db:migrate
pnpm dev:web                   # http://localhost:3000/live shows the board once the worker runs
pnpm dev:worker                # WebSocket + detectors + public board; alerts usually start within minutes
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
Postgres      users, wallets, holdings, watched_pools, pool_state, pool_snapshots, alerts, alert_evidence, telegram_links, auth_nonces, worker_heartbeat, public_pools, price_outcomes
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
| REST | `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute` | Incident charts; **scorecard** outcomes and baseline (1-minute closes) |
| REST | `GET /onchain/pools/megafilter` (Analyst+) | Picks the public watch board by liquidity, FDV, volume, trades and age |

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
| Sell takeover | `m5.svo / m5.bvo ≥ 3` **and** `m5.sl ≥ 5` **and** `m5.svo ≥ $2,000` **and** net selling ≥ 1% of liquidity | watch; warning at ≥ 6× | G5, REST reserve |
| Sell wave | `m5.svo ≥ 4 × (h1.svo / 12)` **and** `m5.svo ≥ $1,000` **and** net selling ≥ 1% of liquidity | watch; warning at ≥ 8× | G5, REST reserve |
| Price breakdown | `(peak − last) / peak ≥ 20%` within 15 min | warning; exit-now at ≥ 40% | G2 `pu`, REST pool price |
| Liquidity leaving | `reserve_in_usd` down ≥ 30% from 30-min peak, **or** remove events in 30 min ≥ 10% of current reserve | warning; exit-now at 2× | REST pools/multi, liquidity_events |
| Top-holder exit | a top-10 holder's balance down ≥ 50% between hourly snapshots (excludes the pool, LP/program-labelled accounts) | warning | REST top_holders |

**Net selling** is `(m5.svo − m5.bvo) / reserve_in_usd`. In a constant-product pool, net selling of 1% of liquidity pushes the price down about 4%. This rule was added on 14 Dec 2026 after the first 40 alerts of a local test run, where several sell waves had fired while buyers were buying even more.

**Combining:** the highest detector severity, raised one level for each additional *independent* family that agrees (flow, price, liquidity, holders), capped at exit-now. Sell takeover and sell wave share one G5 message, so together they only lift watch → warning. **Debounce:** one alert per user per pool per 15 min unless severity rises. A top-holder exit alerts once per pair of hourly snapshots, unless another detector fires too. Before 15 Dec 2026 the same exit could alert again every 15 minutes; those repeats stay in the scorecard. **Stale data:** G5 stats older than 10 min are ignored.

**Exposure:** position USD (balance × latest price) and its share of the main pool's liquidity; at ≥ 2% the alert and exit dialog warn that exiting will move the price.

**Known false positives:**
- One whale sell in a quiet pool can trip sell takeover (mitigated by the seller-count, USD and net-selling floors).
- Sell wave in pools with almost no h1 history (baseline near zero) → USD floor.
- Liquidity "drops" when a pool rebalances or a LP migrates to a new pool; the event list in evidence shows which.
- Top-holder "exits" that are wallet-to-wallet transfers or CEX hot-wallet movements; a holder leaving the top-40 list is reported as a lower bound.
- Price breakdown from a single anomalous trade print (REST price points dampen this).

## Scorecard: are the alerts right?

`/live#scorecard` answers this with data, not claims. The math is in [`packages/core/src/outcomes.ts`](packages/core/src/outcomes.ts), tested in [`outcomes.test.ts`](packages/core/src/__tests__/outcomes.test.ts).

**The answer so far is no, not as a forecast.** At 14 Dec, 23:35 UTC, 544 alerts were measured: 16% were followed by a fall of 10% or more within the hour, against 18% at ordinary moments in the same pools. An alert tells you what is happening now, in exact numbers. It does not predict a further fall. The live table has the current figures.

- **What is measured:** change after 15 and 60 minutes, and the lowest 1-minute close in that hour. Closes, not wicks, so one odd print cannot make an alert look right.
- **No credit for the past:** an alert is measured from the close of the minute it fired in, so a fall that had already happened never counts as a hit. Until the morning of 14 Dec (UTC) we started one candle earlier and did count it; the earlier alerts were measured again after the fix.
- **Fair comparison:** the same function measures every ordinary 15-minute mark of the same pools. Each alert is compared with its own pool, because alerts cluster in volatile pools and a plain average would flatter them.
- **No survivorship bias:** pools join the board by a fixed rule (`PUBLIC_BOARD_RULE` in [`tokens.ts`](packages/core/src/tokens.ts)) and stay 72 hours whatever the price does.
- **Limits:** the sample is days, not months. Alerts in one pool are not independent. Rows with fewer than 20 alerts are marked. A minute without trades carries the last price forward, so a pool nobody can trade any more looks flat.

## Risk handling

- **Never auto-trades, never custodies.** No server-side signing anywhere. Every exit is built unsigned and signed by the user's wallet.
- **An exit is proven, not claimed.** An alert is marked exited only after the server reads the transaction from chain and sees the holder signed it and their balance of that token fell.
- **Before signing**, the user sees expected and minimum output, slippage setting, Jupiter price impact, the CoinGecko reference value and the quote's deviation from it, the route, and warnings (impact ≥ 5%, deviation ≤ −5%, slippage ≥ 10%, position large vs liquidity).
- **Degraded mode:** sockets answer pings automatically, a watchdog terminates a socket silent for 30 s, reconnects use exponential backoff with jitter (hard back-off on `unauthorized`). Pools whose socket is down > 60 s, or that exceed socket capacity, show `degraded: polling`; REST polling keeps price and liquidity detectors running.
- **The LLM only narrates.** Numbers are validated against the bundle; predictions and advice phrases are rejected; template fallback is deterministic. If no data source shows a cause, the alert says so.
- **No synthetic incidents.** Test fixtures exist only in unit tests. `/replay` lists only real recordings.

## Real usage

Counters on [/roadmap](https://getafterbuy.vercel.app/roadmap) are read from the production database when the page loads. Public-board alerts and wallet alerts are both counted.

## Built during the hackathon

All code in this repository was written from 1 Dec 2026 onwards for this hackathon. It is not a fork or reskin of any earlier project or kit.

## Attribution

Data by [Coingecko API](https://www.coingecko.com/en/api/). Swaps routed by Jupiter. Not financial advice. Afterbuy never trades for you.

License: MIT.
