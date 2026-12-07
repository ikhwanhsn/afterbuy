# Recordings

Real CoinGecko stream data captured by the worker, used by `/replay`.

- `raw/` (gitignored): everything the worker receives when `RECORD_STREAM=true`, one file per pool per UTC day:
  `raw/<YYYY-MM-DD>/<pool>.jsonl` plus `<pool>.meta.json` (mint, which side of the pool the held token is).
- `incidents/` (committed): windows around real alerts, exported with
  `pnpm --filter @afterbuy/worker export-incident <alertId> [minutesBefore=45] [minutesAfter=15]`.

Each line is `{ receivedAt, src: "ws" | "rest", source, pool, data }`. `data` is the CoinGecko payload as received
(WebSocket messages verbatim; REST responses parsed to the fields Afterbuy uses). Timestamps are original UTC.
Nothing in this folder is synthetic. Files contain no keys.
