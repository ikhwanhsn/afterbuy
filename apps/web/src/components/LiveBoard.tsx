"use client";
import Link from "next/link";
import { useState } from "react";
import { DETECTOR_LABEL, PUBLIC_BOARD_RULE as RULE, fmtPct, fmtUsd, fmtUtc, truncateAddress } from "@afterbuy/core";
import type { LiveAlert, LiveData } from "@/lib/live";
import { Attribution } from "./Attribution";
import { StatusBadge, StreamBadge } from "./Badges";
import { LiveFlowBar } from "./LiveFlowBar";
import { PoolField } from "./PoolField";
import { Scorecard } from "./Scorecard";
import { TokenIcon } from "./TokenIcon";
import { useLive } from "./useLive";

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}

export function WatchStatus({ data, stale }: { data: LiveData; stale: boolean }) {
  const ok = data.workerOnline && !stale;
  const live = data.pools.filter((p) => p.streamState === "live").length;
  return (
    <p className={`inline-flex items-center gap-2 text-sm ${ok ? "text-muted" : "text-warn"}`}>
      <span className={`h-2 w-2 rounded-full ${ok ? "animate-pulse bg-ok" : "bg-warn"}`} />
      {stale ? "Reconnecting" : data.workerOnline ? `${live} of ${data.pools.length} pools streaming from CoinGecko now` : "Watcher offline, showing the last known state"}
    </p>
  );
}

export function AlertRow({ a, now }: { a: LiveAlert; now: number }) {
  return (
    <li>
      <Link href={`/incident/${a.id}`} className="flex h-full flex-col gap-2 px-5 py-4 transition-colors hover:bg-raised/60">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <TokenIcon src={a.imageUrl} label={a.symbol} />
          <span className="text-lg font-medium leading-tight">{a.symbol ?? a.poolName}</span>
          <StatusBadge status={a.severity} />
          <time className="ml-auto text-xs text-faint" dateTime={a.detectedAt} title={fmtUtc(a.detectedAt)}>{ago(a.detectedAt, now)}</time>
        </div>
        <p className="text-sm text-muted">{a.fired.map((f) => DETECTOR_LABEL.en[f]).join(" + ")}</p>
        <p className="text-[15px] leading-relaxed">{a.message}</p>
        <p className="mt-auto pt-1 text-sm text-muted">
          {a.outcome ? (
            <>
              Next hour: lowest <span className={`tabular ${a.outcome.worst60Pct <= -10 ? "text-sell" : "text-fg"}`}>{fmtPct(a.outcome.worst60Pct)}</span>, ended{" "}
              <span className={`tabular ${a.outcome.change60Pct <= -10 ? "text-sell" : "text-fg"}`}>{a.outcome.change60Pct > 0 ? "+" : ""}{fmtPct(a.outcome.change60Pct)}</span>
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
  const { data, stale } = useLive(initial);
  const [showAll, setShowAll] = useState(false);
  const now = Date.parse(data.serverTime);
  const pools = showAll ? data.pools : data.pools.slice(0, 12);
  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="max-w-2xl space-y-3">
          <h1 className="display text-4xl md:text-5xl">Live watch</h1>
          <p className="lede">
            {data.pools.length} real long-tail Solana pools, watched the way Afterbuy watches your wallet. Same streams, same detectors, default thresholds. No wallet needed.
          </p>
        </div>
        <WatchStatus data={data} stale={stale} />
      </div>

      <PoolField pools={data.pools} height={220} />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel min-w-0">
          <header className="bar">
            <h2>Alerts <span className="font-normal text-muted">{data.alertsTotal.toLocaleString("en-US")} so far</span></h2>
            <Attribution />
          </header>
          {data.alerts.length ? (
            <ul className="max-h-[720px] divide-y divide-line overflow-y-auto">{data.alerts.map((a) => <AlertRow key={a.id} a={a} now={now} />)}</ul>
          ) : (
            <p className="p-5 text-muted">No alerts yet. The pools are being watched.</p>
          )}
        </section>

        <section className="panel min-w-0">
          <header className="bar">
            <h2>Busiest pools, last 5 minutes</h2>
            <span className="text-xs text-muted">bought / sold</span>
          </header>
          <ul className="divide-y divide-line">
            {pools.map((p) => (
              <li key={p.address} className="flex items-center gap-3 px-5 py-2.5">
                <TokenIcon src={p.imageUrl} label={p.symbol} />
                <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 hover:underline">
                  <div className="truncate font-medium leading-snug">{p.symbol ?? truncateAddress(p.address)}</div>
                  <div className="truncate text-xs text-muted">{fmtUsd(p.reserveUsd)} liquidity on {p.dex}</div>
                </a>
                <LiveFlowBar buyUsd={p.m5?.bvo ?? null} sellUsd={p.m5?.svo ?? null} buys={p.m5?.b} sells={p.m5?.s} />
                <div className="hidden w-20 shrink-0 text-right sm:block">{p.status === "ok" ? <StreamBadge state={p.streamState} /> : <StatusBadge status={p.status} />}</div>
              </li>
            ))}
          </ul>
          {data.pools.length > 12 && (
            <button className="w-full cursor-pointer border-t border-line py-3 text-sm text-muted hover:bg-raised/60 hover:text-fg" onClick={() => setShowAll((v) => !v)}>
              {showAll ? "Show the busiest 12" : `Show all ${data.pools.length}`}
            </button>
          )}
        </section>
      </div>

      <Scorecard data={data.scorecard} />

      <section className="flex flex-col items-start justify-between gap-6 border-t border-line pt-8 md:flex-row md:items-center md:gap-12">
        <div className="max-w-3xl space-y-2">
          <h2 className="title text-xl">How pools get on the board</h2>
          <p className="text-sm leading-relaxed text-muted">
            By rule, not by hand: the highest 24h volume pools from CoinGecko&apos;s megafilter with {fmtUsd(RULE.reserveMin)} to {fmtUsd(RULE.reserveMax)} liquidity, FDV under {fmtUsd(RULE.fdvMax)}, at least {fmtUsd(RULE.volume24hMin)} volume and {RULE.txCountMin} trades, and {RULE.minAgeHours}h of age. One pool per token.
            A pool stays {RULE.holdHours} hours whatever its price does, so tokens that die are counted too.
          </p>
        </div>
        <Link href="/check" className="btn btn-primary shrink-0">Check your own wallet</Link>
      </section>
    </div>
  );
}
