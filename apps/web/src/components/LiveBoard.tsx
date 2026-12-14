"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DETECTOR_LABEL, PUBLIC_BOARD_RULE as RULE, fmtPct, fmtUsd, fmtUtc, truncateAddress } from "@afterbuy/core";
import type { LiveAlert, LiveData } from "@/lib/live";
import { Attribution } from "./Attribution";
import { StatusBadge, StreamBadge } from "./Badges";
import { LiveFlowBar } from "./LiveFlowBar";
import { Scorecard } from "./Scorecard";
import { TokenIcon } from "./TokenIcon";

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}

export function AlertRow({ a, now }: { a: LiveAlert; now: number }) {
  return (
    <li className="border-b border-line/60 last:border-0">
      <Link href={`/incident/${a.id}`} className="block space-y-1.5 px-4 py-3 hover:bg-white/[.02]">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={a.severity} />
          <TokenIcon src={a.imageUrl} />
          <span className="font-semibold">{a.symbol ?? a.poolName}</span>
          <span className="text-xs text-muted">{a.fired.map((f) => DETECTOR_LABEL.en[f]).join(" + ")}</span>
          <time className="tabular ml-auto text-xs text-muted" dateTime={a.detectedAt} title={fmtUtc(a.detectedAt)}>{ago(a.detectedAt, now)}</time>
        </div>
        <p className="text-sm leading-relaxed text-slate-300">{a.message}</p>
        <p className="tabular text-xs text-muted">
          {a.outcome ? (
            <>
              Next hour: lowest <span className={a.outcome.worst60Pct <= -10 ? "text-sell" : "text-white"}>{fmtPct(a.outcome.worst60Pct)}</span>, ended{" "}
              <span className={a.outcome.change60Pct < 0 ? "text-sell" : "text-buy"}>{a.outcome.change60Pct > 0 ? "+" : ""}{fmtPct(a.outcome.change60Pct)}</span>
            </>
          ) : (
            "Next hour: not measured yet"
          )}
        </p>
      </Link>
    </li>
  );
}

export function LiveBoard({ initial }: { initial: LiveData }) {
  const [data, setData] = useState(initial);
  const [stale, setStale] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/live");
        if (!res.ok) throw new Error(String(res.status));
        setData(await res.json());
        setStale(false);
      } catch {
        setStale(true);
      }
    }, 5000);
    return () => clearInterval(id);
  }, []);

  const now = Date.parse(data.serverTime);
  const live = data.pools.filter((p) => p.streamState === "live").length;
  const pools = showAll ? data.pools : data.pools.slice(0, 12);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <h1 className="text-3xl font-bold">Live watch</h1>
          <p className="text-muted">
            {data.pools.length} real long-tail Solana pools, watched the way Afterbuy watches your wallet. Same streams, same detectors, default thresholds. No wallet needed.
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className={`inline-flex items-center gap-2 ${data.workerOnline && !stale ? "text-buy" : "text-warn"}`}>
            <span className={`h-2 w-2 rounded-full ${data.workerOnline && !stale ? "animate-pulse bg-emerald-400" : "bg-amber-400"}`} />
            {stale ? "Reconnecting" : data.workerOnline ? `${live} of ${data.pools.length} pools streaming` : "Watcher offline, last known state"}
          </span>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel min-w-0">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Alerts <span className="tabular font-normal text-muted">({data.alertsTotal.toLocaleString("en-US")} so far)</span></h2>
            <Attribution />
          </header>
          {data.alerts.length ? (
            <ul className="max-h-[640px] overflow-y-auto">{data.alerts.map((a) => <AlertRow key={a.id} a={a} now={now} />)}</ul>
          ) : (
            <p className="p-4 text-sm text-muted">No alerts yet. The pools are being watched.</p>
          )}
        </section>

        <section className="panel min-w-0">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Pools, by last 5 minutes of volume</h2>
            <span className="text-xs text-muted">buy / sell</span>
          </header>
          <ul>
            {pools.map((p) => (
              <li key={p.address} className="flex items-center gap-3 border-b border-line/60 px-4 py-2.5 last:border-0">
                <TokenIcon src={p.imageUrl} />
                <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 hover:underline">
                  <div className="truncate text-sm font-semibold">{p.symbol ?? truncateAddress(p.address)}</div>
                  <div className="tabular truncate text-xs text-muted">{fmtUsd(p.reserveUsd)} liquidity · {p.dex}</div>
                </a>
                <LiveFlowBar buyUsd={p.m5?.bvo ?? null} sellUsd={p.m5?.svo ?? null} buys={p.m5?.b} sells={p.m5?.s} />
                <div className="hidden w-24 shrink-0 text-right sm:block">{p.status === "ok" ? <StreamBadge state={p.streamState} /> : <StatusBadge status={p.status} />}</div>
              </li>
            ))}
          </ul>
          {data.pools.length > 12 && (
            <button className="w-full border-t border-line py-2.5 text-sm text-muted hover:text-white" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show the busiest 12" : `Show all ${data.pools.length}`}
            </button>
          )}
        </section>
      </div>

      <Scorecard data={data.scorecard} />

      <section className="flex flex-col items-start justify-between gap-4 border-t border-line pt-6 md:flex-row md:items-center">
        <div className="max-w-3xl space-y-1 text-sm text-muted">
          <p className="font-semibold text-white">How pools get on the board</p>
          <p>
            By rule, not by hand: the highest 24h volume pools from CoinGecko&apos;s megafilter with {fmtUsd(RULE.reserveMin)} to {fmtUsd(RULE.reserveMax)} liquidity, FDV under {fmtUsd(RULE.fdvMax)}, at least {fmtUsd(RULE.volume24hMin)} volume and {RULE.txCountMin} trades, and {RULE.minAgeHours}h of age. One pool per token.
            A pool stays {RULE.holdHours} hours whatever its price does, so tokens that die are counted too.
          </p>
        </div>
        <Link href="/check" className="btn btn-primary shrink-0">Check your own wallet</Link>
      </section>
    </div>
  );
}
