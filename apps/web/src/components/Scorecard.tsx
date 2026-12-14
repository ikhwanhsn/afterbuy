import { DETECTOR_LABEL, STATUS_LABEL, fmtPct, fmtUtc, type MatchedScore } from "@afterbuy/core";
import type { Scorecard as Data } from "@/lib/live";

/** Below this many alerts a percentage says little; the row is dimmed and marked. */
const SMALL = 20;

function Row({ label, s }: { label: string; s: MatchedScore }) {
  const small = s.n < SMALL;
  return (
    <tr className={small ? "text-muted" : ""}>
      <td>{label}</td>
      <td className="tabular !text-right">{s.n}{small && <span title="Too few alerts to read much into"> *</span>}</td>
      <td className="tabular !text-right font-medium">{fmtPct(s.fell10Pct, 0)}</td>
      <td className="tabular !text-right text-muted">{fmtPct(s.baselineFell10Pct, 0)}</td>
      <td className="tabular !text-right">{fmtPct(s.medianWorst60Pct)}</td>
      <td className="tabular !text-right text-muted">{fmtPct(s.baselineMedianWorst60Pct)}</td>
    </tr>
  );
}

export function Scorecard({ data }: { data: Data | null }) {
  return (
    <section className="panel" id="scorecard">
      <header className="space-y-2 border-b border-line p-5 md:p-6">
        <h2 className="title text-2xl">Do the alerts mean anything?</h2>
        <p className="max-w-3xl text-muted">
          Every alert on this board is checked an hour later against CoinGecko 1-minute candles, then compared with ordinary moments in the same pools. Good or bad, the result goes here.
        </p>
      </header>
      {data ? (
        <>
          <div className="overflow-x-auto">
            <table className="data min-w-[720px]">
              <thead>
                <tr>
                  <th className="!pb-0" colSpan={2} />
                  <th className="!pb-0 !text-right" colSpan={2}>Fell 10%+ within the hour</th>
                  <th className="!pb-0 !text-right" colSpan={2}>Median worst drop in the hour</th>
                </tr>
                <tr>
                  <th>Alerts</th>
                  <th className="!text-right">Measured</th>
                  <th className="!text-right">After alert</th>
                  <th className="!text-right">Usual</th>
                  <th className="!text-right">After alert</th>
                  <th className="!text-right">Usual</th>
                </tr>
              </thead>
              <tbody>
                <Row label="All alerts" s={data.all} />
                {data.bySeverity.map((s) => <Row key={s.key} label={STATUS_LABEL.en[s.key]} s={s} />)}
                {data.byDetector.map((s) => <Row key={s.key} label={DETECTOR_LABEL.en[s.key]} s={s} />)}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-4 text-xs md:px-6 leading-relaxed text-muted">
            Alerts from {fmtUtc(data.from)} to {fmtUtc(data.to)}. “Usual” is the same measure at {data.baseline.n.toLocaleString("en-US")} ordinary 15-minute marks, weighted so each alert is compared with its own pool.
            Drops use 1-minute closes, not wicks. An alert can appear under more than one detector. Alerts in the same pool are not independent, and rows marked * have fewer than {SMALL} alerts. Past behaviour does not predict the next hour.
          </p>
        </>
      ) : (
        <p className="p-5 text-muted md:px-6">The first alerts are still inside their one-hour window. Results appear here as soon as they can be measured.</p>
      )}
    </section>
  );
}
