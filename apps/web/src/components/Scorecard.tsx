import { DETECTOR_LABEL, STATUS_LABEL, fmtPct, fmtUtc, type MatchedScore } from "@afterbuy/core";
import type { Scorecard as Data } from "@/lib/live";

/** Below this many alerts a percentage says little; the row is dimmed and marked. */
const SMALL = 20;

function Row({ label, s }: { label: string; s: MatchedScore }) {
  const small = s.n < SMALL;
  return (
    <tr className={`border-b border-line/60 ${small ? "text-muted" : ""}`}>
      <td className="px-4 py-2">{label}</td>
      <td className="px-4 py-2 text-right">{s.n}{small && <span title="Too few alerts to read much into"> *</span>}</td>
      <td className="px-4 py-2 text-right font-semibold">{fmtPct(s.fell10Pct, 0)}</td>
      <td className="px-4 py-2 text-right text-muted">{fmtPct(s.baselineFell10Pct, 0)}</td>
      <td className="px-4 py-2 text-right">{fmtPct(s.medianWorst60Pct)}</td>
      <td className="px-4 py-2 text-right text-muted">{fmtPct(s.baselineMedianWorst60Pct)}</td>
    </tr>
  );
}

export function Scorecard({ data }: { data: Data | null }) {
  return (
    <section className="panel" id="scorecard">
      <header className="border-b border-line px-4 py-3">
        <h2 className="font-semibold">Do the alerts mean anything?</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Every alert on this board is checked an hour later against CoinGecko 1-minute candles, then compared with ordinary moments in the same pools. Good or bad, the result goes here.
        </p>
      </header>
      {data ? (
        <>
          <div className="overflow-x-auto">
            <table className="tabular w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="px-4 pt-3" colSpan={2} />
                  <th className="px-4 pt-3 text-right" colSpan={2}>Fell 10%+ within the hour</th>
                  <th className="px-4 pt-3 text-right" colSpan={2}>Median worst drop in the hour</th>
                </tr>
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-normal">Alerts</th>
                  <th className="px-4 py-2 text-right font-normal">Measured</th>
                  <th className="px-4 py-2 text-right font-normal">After alert</th>
                  <th className="px-4 py-2 text-right font-normal">Usual</th>
                  <th className="px-4 py-2 text-right font-normal">After alert</th>
                  <th className="px-4 py-2 text-right font-normal">Usual</th>
                </tr>
              </thead>
              <tbody>
                <Row label="All alerts" s={data.all} />
                {data.bySeverity.map((s) => <Row key={s.key} label={STATUS_LABEL.en[s.key]} s={s} />)}
                {data.byDetector.map((s) => <Row key={s.key} label={DETECTOR_LABEL.en[s.key]} s={s} />)}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-xs leading-relaxed text-muted">
            Alerts from {fmtUtc(data.from)} to {fmtUtc(data.to)}. “Usual” is the same measure at {data.baseline.n.toLocaleString("en-US")} ordinary 15-minute marks, weighted so each alert is compared with its own pool.
            Drops use 1-minute closes, not wicks. An alert can appear under more than one detector. Alerts in the same pool are not independent, and rows marked * have fewer than {SMALL} alerts. Past behaviour does not predict the next hour.
          </p>
        </>
      ) : (
        <p className="p-4 text-sm text-muted">The first alerts are still inside their one-hour window. Results appear here as soon as they can be measured.</p>
      )}
    </section>
  );
}
