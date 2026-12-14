// What happened after a moment, from 1-minute candles, and how alerts compare with ordinary moments.
// Pure functions: the worker measures alerts and baseline moments with the same code.

/** [unix seconds, open, high, low, close, volume] */
export type Candle = [number, number, number, number, number, number];

export interface Outcome {
  priceUsd: number;
  change15Pct: number;
  change60Pct: number;
  worst60Pct: number;
}

const MIN = 60_000;
export const OUTCOME_WINDOW_MS = 60 * MIN;

/**
 * Price path after `at`. It starts from the close of the minute that contains `at`: an alert often fires seconds after
 * a crash, and the last candle closed before it would still hold the old price and count that crash as a result of the
 * alert. A minute without trades has no candle: the last close carries forward. "Worst" uses closes, not wicks, so one
 * odd print cannot make an alert look right. Null when there is no price yet.
 */
export function outcomeAt(candles: Candle[], at: number): Outcome | null {
  const cs = [...candles].filter((c) => c[4] > 0).sort((a, b) => a[0] - b[0]);
  const closeBy = (t: number) => {
    let v: number | null = null;
    for (const c of cs) {
      if (c[0] * 1000 + MIN > t) break;
      v = c[4];
    }
    return v;
  };
  const from = Math.ceil(at / MIN) * MIN;
  const start = closeBy(from);
  if (start == null) return null;
  let worst = start;
  for (const c of cs) {
    const closedAt = c[0] * 1000 + MIN;
    if (closedAt > from && closedAt <= from + OUTCOME_WINDOW_MS && c[4] < worst) worst = c[4];
  }
  const pct = (v: number) => ((v - start) / start) * 100;
  return { priceUsd: start, change15Pct: pct(closeBy(from + 15 * MIN)!), change60Pct: pct(closeBy(from + OUTCOME_WINDOW_MS)!), worst60Pct: pct(worst) };
}

/** Every 15-minute UTC mark in (from, to]. */
export function quarterHours(from: number, to: number): number[] {
  const q = 15 * MIN;
  const out: number[] = [];
  for (let t = Math.floor(from / q) * q + q; t <= to; t += q) out.push(t);
  return out;
}

export interface ScoreRow {
  n: number;
  /** Share of moments where the price closed at least 10% lower at some minute in the next hour. */
  fell10Pct: number;
  medianWorst60Pct: number;
  medianChange60Pct: number;
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function score(rows: Array<Pick<Outcome, "change60Pct" | "worst60Pct">>): ScoreRow | null {
  if (!rows.length) return null;
  return {
    n: rows.length,
    fell10Pct: (rows.filter((r) => r.worst60Pct <= -10).length / rows.length) * 100,
    medianWorst60Pct: median(rows.map((r) => r.worst60Pct)),
    medianChange60Pct: median(rows.map((r) => r.change60Pct)),
  };
}

export interface MatchedScore extends ScoreRow {
  /** The same measure at ordinary moments of the same pools, weighted by how often each pool alerted. */
  baselineFell10Pct: number | null;
  baselineMedianWorst60Pct: number | null;
}

type PoolRow = Pick<Outcome, "change60Pct" | "worst60Pct"> & { pool: string };

/**
 * Alerts against ordinary moments. Alerts cluster in volatile pools, so a plain average over all pools would flatter
 * them. Here every alert is compared with the usual behaviour of its own pool.
 */
export function matchedScore(alertRows: PoolRow[], baseline: PoolRow[]): MatchedScore | null {
  const s = score(alertRows);
  if (!s) return null;
  const perPool = new Map<string, number>();
  for (const a of alertRows) perPool.set(a.pool, (perPool.get(a.pool) ?? 0) + 1);
  const size = new Map<string, number>();
  for (const b of baseline) if (perPool.has(b.pool)) size.set(b.pool, (size.get(b.pool) ?? 0) + 1);
  const weighted = baseline
    .filter((b) => perPool.has(b.pool))
    .map((b) => ({ v: b.worst60Pct, w: perPool.get(b.pool)! / size.get(b.pool)! }))
    .sort((a, b) => a.v - b.v);
  const total = weighted.reduce((t, x) => t + x.w, 0);
  if (!total) return { ...s, baselineFell10Pct: null, baselineMedianWorst60Pct: null };
  let acc = 0;
  const mid = weighted.find((x) => (acc += x.w) >= total / 2)!;
  return {
    ...s,
    baselineFell10Pct: (weighted.filter((x) => x.v <= -10).reduce((t, x) => t + x.w, 0) / total) * 100,
    baselineMedianWorst60Pct: mid.v,
  };
}
