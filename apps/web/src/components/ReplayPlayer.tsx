"use client";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_THRESHOLDS,
  DETECTOR_LABEL,
  PoolMonitor,
  fmtUsd,
  fmtUtc,
  shouldAlert,
  templateNarration,
  truncateAddress,
  type DetectorResult,
  type RecordedLine,
  type Status,
} from "@afterbuy/core";
import type { RecordingMeta } from "@/lib/recordings";
import { MetricsTable } from "./AlertCard";
import { StatusBadge } from "./Badges";
import { IncidentTimeline, type SeriesPoint } from "./IncidentTimeline";
import { LiveFlowBar } from "./LiveFlowBar";

interface ReplayAlert {
  at: number;
  status: Status;
  fired: DetectorResult[];
  text: string;
}

export function ReplayPlayer({ recordings }: { recordings: RecordingMeta[] }) {
  const [sel, setSel] = useState<RecordingMeta | null>(recordings[0] ?? null);
  const [lines, setLines] = useState<RecordedLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(60);
  const [clock, setClock] = useState(0);
  const [view, setView] = useState<{ status: Status; m5: { bvo: number | null; svo: number | null; b: number | null; s: number | null } | null; price: number | null; reserve: number | null; idx: number }>({ status: "ok", m5: null, price: null, reserve: null, idx: 0 });
  const [alerts, setAlerts] = useState<ReplayAlert[]>([]);
  const mon = useRef<PoolMonitor | null>(null);
  const idx = useRef(0);
  const last = useRef<{ at: number; severity: Status } | null>(null);
  const time = useRef(0);
  const [series, setSeries] = useState<{ price: SeriesPoint[]; reserve: SeriesPoint[] }>({ price: [], reserve: [] });

  function reset(ls = lines, meta = sel) {
    if (!meta) return;
    mon.current = new PoolMonitor({ pool: meta.pool, mint: meta.mint ?? "", side: meta.side });
    idx.current = 0;
    last.current = null;
    setAlerts([]);
    time.current = ls.length ? Date.parse(ls[0]!.receivedAt) : 0;
    setClock(time.current);
    setSeries({ price: [], reserve: [] });
    setView({ status: "ok", m5: null, price: null, reserve: null, idx: 0 });
  }

  useEffect(() => {
    if (!sel) return;
    setLoading(true);
    setPlaying(false);
    fetch(`/api/replay/${sel.id}`)
      .then((r) => r.json())
      .then((b: { lines: RecordedLine[] }) => {
        const ls = (b.lines ?? []).sort((x, y) => x.receivedAt.localeCompare(y.receivedAt));
        setLines(ls);
        reset(ls, sel);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  useEffect(() => {
    if (!playing || !mon.current) return;
    const step = 200;
    const id = setInterval(() => {
      const next = time.current + step * speed;
      time.current = next;
      const m = mon.current!;
      while (idx.current < lines.length && Date.parse(lines[idx.current]!.receivedAt) <= next) {
        m.ingest(lines[idx.current]!);
        idx.current++;
      }
      const ev = m.evaluate(next, DEFAULT_THRESHOLDS);
      if (shouldAlert(ev.status, last.current, next, DEFAULT_THRESHOLDS.debounceMin)) {
        last.current = { at: next, severity: ev.status };
        const bundle = {
          token: { mint: sel?.mint ?? "", symbol: sel?.symbol ?? null, name: null },
          pool: { address: sel?.pool ?? "", name: null, dex: null },
          severity: ev.status as Exclude<Status, "ok">,
          detectedAt: new Date(next).toISOString(),
          detectors: ev.results,
          exposure: null,
          causeKnown: ev.fired.some((r) => r.detector === "holderExit" || (r.detector === "liquidityLeaving" && (r.metrics.removeEvents ?? 0) > 0)),
        };
        setAlerts((a) => [{ at: next, status: ev.status, fired: ev.fired, text: templateNarration(bundle, "en") }, ...a]);
      }
      setView({
        status: ev.status,
        m5: m.latestStats?.m5 ?? null,
        price: m.prices.at(-1)?.priceUsd ?? null,
        reserve: m.reserves.at(-1)?.reserveUsd ?? null,
        idx: idx.current,
      });
      const newer = <T extends { t: number }>(old: SeriesPoint[], pts: T[], v: (p: T) => number) => {
        const from = old.at(-1)?.t ?? 0;
        const add = pts.filter((p) => p.t > from).sort((x, y) => x.t - y.t).map((p) => ({ t: p.t, v: v(p) }));
        return add.length ? [...old, ...add] : old;
      };
      const { prices, reserves } = m;
      setSeries((s) => ({ price: newer(s.price, prices, (p) => p.priceUsd), reserve: newer(s.reserve, reserves, (p) => p.reserveUsd) }));
      if (idx.current >= lines.length) setPlaying(false);
      setClock(next);
    }, step);
    return () => clearInterval(id);
  }, [playing, speed, lines, sel]);

  if (!recordings.length) {
    return (
      <div className="panel space-y-2 p-6 text-sm text-muted">
        <p>No recordings in this deployment yet.</p>
        <p>
          Run the worker with <code className="text-fg">RECORD_STREAM=true</code>; it writes every CoinGecko stream message to{" "}
          <code className="text-fg">recordings/raw/&lt;UTC-date&gt;/&lt;pool&gt;.jsonl</code>. Export a real incident with{" "}
          <code className="text-fg">pnpm --filter @afterbuy/worker export-incident &lt;alertId&gt;</code> and commit it under <code className="text-fg">recordings/incidents/</code>.
        </p>
      </div>
    );
  }

  const first = lines[0]?.receivedAt;
  const lastAt = lines.at(-1)?.receivedAt;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Recording" className="input !w-auto max-w-full" value={sel?.id} onChange={(e) => setSel(recordings.find((r) => r.id === e.target.value) ?? null)}>
          {recordings.map((r) => (
            <option key={r.id} value={r.id}>
              {r.symbol ?? r.title}, {r.firstAt ? fmtUtc(r.firstAt) : "time unknown"}, {r.lines} messages
            </option>
          ))}
        </select>
        <button className="btn btn-primary" disabled={loading || !lines.length} onClick={() => setPlaying((p) => !p)}>
          {playing ? "Pause" : view.idx >= lines.length && lines.length ? "Done" : "Play"}
        </button>
        <button className="btn btn-ghost" disabled={loading} onClick={() => { setPlaying(false); reset(); }}>Restart</button>
        <select aria-label="Replay speed" className="input !w-auto max-w-full" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          {[10, 30, 60, 300].map((s) => (
            <option key={s} value={s}>{s}×</option>
          ))}
        </select>
      </div>

      {first && (
        <p className="max-w-4xl text-sm text-muted">
          Replay of recorded CoinGecko stream data from {fmtUtc(first)} to {lastAt ? fmtUtc(lastAt) : "?"}. Pool {truncateAddress(sel?.pool ?? "", 6)}. Same detectors and default thresholds as live.
        </p>
      )}

      <div className="panel grid gap-x-8 gap-y-5 p-6 sm:grid-cols-2 lg:grid-cols-[1.3fr_.7fr_1.2fr_1.2fr_1fr]">
        <div>
          <div className="mb-1.5 text-xs text-muted">Replay clock (UTC)</div>
          <div className="tabular">{clock ? fmtUtc(clock) : "–"}</div>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-muted">Status</div>
          <StatusBadge status={view.status} />
        </div>
        <div>
          <div className="mb-1.5 text-xs text-muted">Bought / sold, 5 min</div>
          <LiveFlowBar buyUsd={view.m5?.bvo ?? null} sellUsd={view.m5?.svo ?? null} buys={view.m5?.b} sells={view.m5?.s} />
        </div>
        <div>
          <div className="mb-1.5 text-xs text-muted">Price / liquidity</div>
          <div className="tabular">{fmtUsd(view.price)} · {fmtUsd(view.reserve)}</div>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-muted">Messages</div>
          <div className="tabular">{view.idx} / {lines.length}</div>
        </div>
      </div>

      {series.price.length > 1 ? (
        <div className="panel p-6">
          <IncidentTimeline
            price={series.price}
            reserve={series.reserve}
            markers={alerts.map((a) => a.at)}
            range={first && lastAt ? [Date.parse(first), Date.parse(lastAt)] : undefined}
            title="Replayed price and liquidity"
            source="Recorded CoinGecko stream and REST data"
          />
        </div>
      ) : (
        <p className="text-sm text-muted">{loading ? "Loading the recording…" : "Press Play. The detectors run in your browser on the recorded messages."}</p>
      )}

      <div className="space-y-3">
        {alerts.map((a) => (
          <div key={a.at} className="panel space-y-4 p-6">
            <div className="flex items-center justify-between">
              <StatusBadge status={a.status} />
              <span className="text-xs text-muted tabular">{fmtUtc(a.at)}</span>
            </div>
            <p className="text-lg leading-relaxed">{a.text}</p>
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted">Numbers and thresholds</summary>
              <div className="mt-3 grid gap-x-12 gap-y-4 md:grid-cols-2">
              {a.fired.map((r) => (
                <div key={r.detector}>
                  <div className="mb-1 text-xs font-semibold">{DETECTOR_LABEL.en[r.detector]}</div>
                  <MetricsTable r={r} />
                </div>
              ))}
              </div>
            </details>
          </div>
        ))}
      </div>
    </div>
  );
}
