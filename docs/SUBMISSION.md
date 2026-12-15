# Submission notes (for the team; you submit yourself)

Listing: Long Tail: Trading & Financial Markets with Coingecko Data. Deadline 15 Dec 2026, 23:59:59 UTC. One track only.

## Earn form drafts

**Project name:** Afterbuy

**One-line pitch:** A real-time guardian for the long-tail Solana tokens you already hold: know what is happening to them now, and what you would really get if you left now.

**What role does Coingecko API play?**
CoinGecko is the data core. The worker subscribes each holding's main pools to the OnchainPoolStats WebSocket channel; its m5 and h1 buy/sell volumes and seller counts drive the sell-takeover and sell-wave detectors and the live buy/sell bars. Pools in alert state also get OnchainTrade for evidence trades and price points. REST endpoints price holdings (onchain token_price), find each token's main pools (tokens/{address}/pools), poll price and reserve_in_usd for the price-breakdown and liquidity-leaving detectors (pools/multi), confirm remove-liquidity events (liquidity_events), diff top holders (top_holders), and chart incidents (pool OHLCV). The Analyst megafilter picks 40 live long-tail pools for a public board by a fixed rule, and 1-minute OHLCV measures what the price did in the hour after every alert, compared with ordinary moments in the same pools. That scorecard is public, good or bad. Every number in an alert is linked to the CoinGecko message or response it came from, with its UTC time, and the exit dialog compares the Jupiter quote against the CoinGecko reference price.

**How does your project use Solana?**
Sign-In With Solana (ed25519 message signature, single-use nonce), on-chain holdings via RPC for SPL Token and Token-2022, and a read-only check of any wallet against live exit quotes, and a real user-signed Jupiter swap: the server builds an unsigned v0 transaction, the user signs it in their wallet, and the signature is shown with a Solscan link. The same exit is exposed as a Solana Action (Blink). Telegram delivery is built but not switched on in the hosted demo. Afterbuy never holds keys and never trades automatically.

**Team X handles:** @Ikhwanhsn

**API feedback (optional):** `[placeholder]`

## Checklist

- [ ] Analyst key claimed at https://tally.so/r/4arjxO before 12 Dec 23:59 UTC
- [ ] Public GitHub repo; `git log -p | grep -i key` shows no secrets; `.env` never committed
- [ ] Web on Vercel, worker on Render (guest process on an existing server), DB on Render Postgres; migrations run on worker start
- [ ] Worker running with `RECORD_STREAM=true` for a few days to capture real data
- [ ] At least one real incident exported to `recordings/incidents/` and committed (for /replay)
- [ ] Live URL and video URL in README; 2–4 real screenshots in `docs/screenshots/`
- [ ] Attribution visible in UI and Telegram (built in)
- [ ] Optional: build-in-public posts tagging @coingecko_api and @superteam

## 3-minute demo script

Record on the live site. Keep keys and the Render/Vercel dashboards off screen.

1. **0:00** Home page. "Most tools check a token before you buy. Afterbuy watches it after, when your money is already in."
2. **0:12** `/live`. "These are 40 real long-tail pools, streaming from CoinGecko right now. No wallet, no mock data." Point at the moving buy/sell bars, then at an alert.
3. **0:40** Open an alert. Detector numbers next to thresholds, the raw CoinGecko message with its UTC time, the chart, what the price did next.
4. **1:10** Back to the scorecard. "We check every alert an hour later and publish the result, next to what those pools usually do." Read the real numbers on screen, whatever they are.
5. **1:35** `/check`. Paste your own wallet. "On paper this much. Sold now, this much."
6. **1:55** Sign in, dashboard, **Exit** at 10%. Walk the review: minimum out, price impact, quote against CoinGecko price. Sign in the wallet. Show Solscan.
7. **2:40** "CoinGecko streams drive every alert. Solana sign-in, holdings and a swap you sign yourself. It never holds keys and never trades for you."
