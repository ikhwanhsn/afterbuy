# Submission notes (for the team; you submit yourself)

Listing: Long Tail: Trading & Financial Markets with Coingecko Data. Deadline 15 Dec 2026, 23:59:59 UTC. One track only.

## Earn form drafts

**Project name:** Afterbuy

**One-line pitch:** A real-time guardian for the long-tail Solana tokens you already hold: live CoinGecko streams, exact-number alerts, and a one-tap exit you sign yourself.

**What role does Coingecko API play?**
CoinGecko is the data core. The worker subscribes each holding's main pools to the OnchainPoolStats WebSocket channel; its m5 and h1 buy/sell volumes and seller counts drive the sell-takeover and sell-wave detectors and the live buy/sell bars. Pools in alert state also get OnchainTrade for evidence trades and price points. REST endpoints price holdings (onchain token_price), find each token's main pools (tokens/{address}/pools), poll price and reserve_in_usd for the price-breakdown and liquidity-leaving detectors (pools/multi), confirm remove-liquidity events (liquidity_events), diff top holders (top_holders), and chart incidents (pool OHLCV). Every number in an alert is linked to the CoinGecko message or response it came from, with its UTC time, and the exit dialog compares the Jupiter quote against the CoinGecko reference price.

**How does your project use Solana?**
Sign-In With Solana (ed25519 message signature, single-use nonce), on-chain holdings via RPC for SPL Token and Token-2022, and a real user-signed Jupiter swap: the server builds an unsigned v0 transaction, the user signs it in their wallet, and the signature is shown with a Solscan link. The same exit is exposed as a Solana Action (Blink) from Telegram alerts. Afterbuy never holds keys and never trades automatically.

**Team X handles:** `[placeholder]`

**API feedback (optional):** `[placeholder]`

## Checklist

- [ ] Analyst key claimed at https://tally.so/r/4arjxO before 12 Dec 23:59 UTC
- [ ] Public GitHub repo; `git log -p | grep -i key` shows no secrets; `.env` never committed
- [ ] Web on Vercel, worker on Render (guest process on an existing server), DB on Render Postgres; migrations run on worker start
- [ ] Worker running with `RECORD_STREAM=true` for a few days to capture real data
- [ ] At least one real incident exported to `recordings/incidents/` and committed (for /replay)
- [ ] Live URL and video URL in README; 2–4 real screenshots in `docs/screenshots/`
- [ ] Real usage numbers in README (or leave `[placeholder]`)
- [ ] Attribution visible in UI and Telegram (built in)
- [ ] Optional: build-in-public posts tagging @coingecko_api and @superteam

## 3-minute demo script

1. **0:00** "Every tool here checks a token before you buy. Nobody watches it after. Afterbuy does."
2. **0:15** Connect wallet, sign the message (point out: no funds move). Holdings appear with live m5 buy/sell bars and the `live` stream badge. Show a skipped stablecoin with its reason.
3. **0:45** An alert lands on the dashboard and in Telegram (live, or `/replay` of a recorded real incident; the replay banner shows the original UTC times). Open the incident: detector numbers next to thresholds, evidence messages with endpoint names and UTC times, chart.
4. **1:45** Tap Exit at 10%. Walk the review: expected and minimum out, slippage, Jupiter price impact, CoinGecko reference price and deviation, route. Sign in the wallet. Show the Solscan link and the alert marked exited.
5. **2:30** Recap: CoinGecko WebSocket + REST drive every alert; Solana sign-in, holdings and a user-signed swap; never custodial, never auto-trades. Keep keys off screen.
