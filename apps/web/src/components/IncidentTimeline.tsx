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
  const H = 220;
  const pad = { l: 64, r: 56, t: 14, b: 26 };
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
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title}>
        <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} fill="none" stroke="#1f2732" />
        {ps && (
          <>
            <path d={path(price, ps.y)} fill="none" stroke="#e6edf3" strokeWidth={1.6} />
            <text x={4} y={pad.t + 10} fontSize={10} fill="#e6edf3">{fmtUsd(ps.hi)}</text>
            <text x={4} y={H - pad.b} fontSize={10} fill="#e6edf3">{fmtUsd(ps.lo)}</text>
          </>
        )}
        {rs && (
          <>
            <path d={path(reserve, rs.y)} fill="none" stroke="#38bdf8" strokeWidth={1.4} strokeDasharray="4 3" />
            <text x={W - pad.r + 4} y={pad.t + 10} fontSize={10} fill="#38bdf8">{fmtUsd(rs.hi)}</text>
            <text x={W - pad.r + 4} y={H - pad.b} fontSize={10} fill="#38bdf8">{fmtUsd(rs.lo)}</text>
          </>
        )}
        {markers.map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={pad.t} y2={H - pad.b} stroke="#f87171" strokeDasharray="3 3" />
            <text x={x(m) + 4} y={pad.t + 22} fontSize={10} fill="#f87171">alert</text>
          </g>
        ))}
        <text x={pad.l} y={H - 8} fontSize={10} fill="#8b98a8">{fmtUtc(t0)}</text>
        <text x={W - pad.r} y={H - 8} fontSize={10} fill="#8b98a8" textAnchor="end">{fmtUtc(t1)}</text>
      </svg>
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted">
        <span><span className="text-white">━</span> price USD</span>
        {rs && <span><span className="text-sky-400">┅</span> pool liquidity USD</span>}
        <span>{source}</span>
      </figcaption>
    </figure>
  );
}
