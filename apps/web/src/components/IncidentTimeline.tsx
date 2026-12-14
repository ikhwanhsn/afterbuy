import { fmtUsd, fmtUtc } from "@afterbuy/core";

export interface SeriesPoint {
  t: number; // ms
  v: number;
}

/** Small dependency-free SVG chart: one or two series on independent scales, with an alert marker. */
export function IncidentTimeline({
  price,
  reserve,
  markers,
  range,
  title,
  source,
}: {
  price: SeriesPoint[];
  reserve: SeriesPoint[];
  markers: number[];
  /** Fixed time span, so a chart that fills up over time does not rescale sideways. */
  range?: [number, number];
  title: string;
  source: string;
}) {
  const W = 760;
  const H = 250;
  const pad = { l: 72, r: 56, t: 20, b: 24 };
  const all = [...price, ...reserve];
  if (!all.length) return <p className="text-sm text-muted">No chart data recorded around this alert.</p>;
  const t0 = range?.[0] ?? Math.min(...all.map((p) => p.t), ...markers);
  const t1 = range?.[1] ?? Math.max(...all.map((p) => p.t), ...markers);
  const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
  const scale = (s: SeriesPoint[]) => {
    const hi = Math.max(...s.map((p) => p.v));
    // Never zoom in past a 10% range: a 1% wobble must not look like a crash.
    const lo = Math.min(...s.map((p) => p.v), hi * 0.9);
    const span = hi - lo || 1;
    return { lo, hi, y: (v: number) => pad.t + (1 - (v - lo) / span) * (H - pad.t - pad.b) };
  };
  const path = (s: SeriesPoint[], y: (v: number) => number) => s.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const ps = price.length ? scale(price) : null;
  const rs = reserve.length ? scale(reserve) : null;
  return (
    <figure className="space-y-3">
      <div className="overflow-x-auto"><svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[640px] font-mono" role="img" aria-label={title}>
        <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} fill="#0e0d0c" stroke="#2a2824" />
        {ps && (
          <>
            <path d={path(price, ps.y)} fill="none" stroke="#ece8e0" strokeWidth={1.6} />
            <text x={0} y={pad.t + 10} fontSize={9} fill="#ece8e0">{fmtUsd(ps.hi)}</text>
            <text x={0} y={H - pad.b} fontSize={9} fill="#ece8e0">{fmtUsd(ps.lo)}</text>
          </>
        )}
        {rs && (
          <>
            <path d={path(reserve, rs.y)} fill="none" stroke="#8fb8d6" strokeWidth={1.4} strokeDasharray="4 3" />
            <text x={W - pad.r + 8} y={pad.t + 10} fontSize={9} fill="#8fb8d6">{fmtUsd(rs.hi)}</text>
            <text x={W - pad.r + 8} y={H - pad.b} fontSize={9} fill="#8fb8d6">{fmtUsd(rs.lo)}</text>
          </>
        )}
        {markers.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={pad.t} y2={H - pad.b} stroke="#ff6127" strokeDasharray="3 3" />
            <text x={x(m)} textAnchor="middle" y={pad.t - 6} fontSize={9} fill="#ff6127">alert</text>
          </g>
        ))}
        <text x={pad.l} y={H - 8} fontSize={9} fill="#a8a196">{fmtUtc(t0)}</text>
        <text x={W - pad.r} y={H - 8} fontSize={9} fill="#a8a196" textAnchor="end">{fmtUtc(t1)}</text>
      </svg></div>
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted">
        <span><span className="mr-1 text-fg">━</span> Price, USD</span>
        {rs && <span><span className="mr-1 text-info">┅</span> Pool liquidity, USD</span>}
        <span className="min-w-0 break-words">{source}</span>
      </figcaption>
    </figure>
  );
}
