import { and, asc, eq, gte, lte } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DETECTOR_LABEL, DISCLAIMER, fmtPct, fmtUsd, fmtUtc, truncateAddress, type AlertBundle, type Status } from "@afterbuy/core";
import { alertEvidence, alerts, poolSnapshots, priceOutcomes } from "@afterbuy/core/db";
import { MetricsTable } from "@/components/AlertCard";
import { Attribution } from "@/components/Attribution";
import { StatusBadge } from "@/components/Badges";
import { IncidentTimeline, type SeriesPoint } from "@/components/IncidentTimeline";
import { cg } from "@/lib/cg";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;

async function load(id: string) {
  if (!UUID.test(id)) return null;
  const [a] = await db().select().from(alerts).where(eq(alerts.id, id)).limit(1);
  return a ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const a = await load((await params).id);
  return { title: a ? `Afterbuy incident: ${a.symbol ?? "token"} ${a.severity} at ${fmtUtc(a.detectedAt)}` : "Incident not found" };
}

export default async function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const a = await load((await params).id);
  if (!a) notFound();
  const bundle = a.bundle as AlertBundle;
  const at = a.detectedAt.getTime();
  const [evidence, snaps, [outcome]] = await Promise.all([

    db().select().from(alertEvidence).where(eq(alertEvidence.alertId, a.id)).orderBy(asc(alertEvidence.at)),
    db()
      .select()
      .from(poolSnapshots)
      .where(and(eq(poolSnapshots.poolAddress, a.poolAddress), gte(poolSnapshots.at, new Date(at - 60 * 60_000)), lte(poolSnapshots.at, new Date(at + 60 * 60_000))))
      .orderBy(asc(poolSnapshots.at)),
    db().select().from(priceOutcomes).where(eq(priceOutcomes.alertId, a.id)).limit(1),
  ]);

  // Price history: CoinGecko pool OHLCV (1-minute candles) around the alert; fall back to our own snapshots.
  let price: SeriesPoint[] = [];
  let chartSource = "Afterbuy pool snapshots (CoinGecko stream + REST)";
  try {
    const before = Math.min(Math.floor(Date.now() / 1000), Math.floor(at / 1000) + 60 * 60);
    const o = await cg().poolOhlcv(a.poolAddress, "minute", { aggregate: 1, beforeTimestamp: before, limit: 120, token: bundle.pool.side ?? "base" });
    price = o.data.map((r) => ({ t: r[0] * 1000, v: r[4] })).sort((x, y) => x.t - y.t);
    if (price.length) chartSource = `Price: ${o.endpoint} (1m close). Liquidity: Afterbuy snapshots of reserve_in_usd.`;
  } catch {
    /* no key or plan: use snapshots */
  }
  if (!price.length) price = snaps.filter((s) => s.priceUsd != null).map((s) => ({ t: s.at.getTime(), v: s.priceUsd! }));
  const reserve = snaps.filter((s) => s.reserveUsd != null).map((s) => ({ t: s.at.getTime(), v: s.reserveUsd! }));
  const fired = bundle.detectors.filter((d) => d.fired);

  return (
    <article className="space-y-6">
      <header className="space-y-4 pb-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <h1 className="display text-4xl md:text-6xl">{a.symbol ?? truncateAddress(a.mint)}</h1>
          <StatusBadge status={a.severity as Status} />
        </div>
        <p className="text-sm text-muted">
          Detected {fmtUtc(a.detectedAt)} · {a.poolName ? `${a.poolName} · ` : ""}{a.walletAddress ? `wallet ${truncateAddress(a.walletAddress)}` : "public watch board"} · pool{" "}
          <a className="underline" href={`https://www.geckoterminal.com/solana/pools/${a.poolAddress}`} target="_blank" rel="noreferrer">{truncateAddress(a.poolAddress, 6)}</a>
        </p>
      </header>

      <section className="panel space-y-3 p-6 md:p-8">
        <p className="title max-w-4xl text-xl md:text-2xl !leading-snug">{a.messageEn}</p>
        <p className="max-w-4xl leading-relaxed text-muted">{a.messageId}</p>
        <p className="text-xs text-muted">Narrated by {a.narrator}. Every number is checked against the detector output below.</p>
      </section>

      <section className="panel p-6">
        <IncidentTimeline price={price} reserve={reserve} markers={[at]} title="Price and liquidity around the alert" source={chartSource} />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {fired.map((r) => (
          <div key={r.detector} className="panel p-6">
            <h3 className="mb-2 font-medium">{DETECTOR_LABEL.en[r.detector]} <span className="text-xs font-normal text-muted">({r.severity})</span></h3>
            <MetricsTable r={r} />
          </div>
        ))}
        {bundle.exposure && (
          <div className="panel p-6 text-sm">
            <h3 className="mb-2 font-medium">Position at alert time</h3>
            <p>Value {fmtUsd(bundle.exposure.positionUsd)} vs pool liquidity {fmtUsd(bundle.exposure.poolReserveUsd)} = {fmtPct(bundle.exposure.shareOfLiquidityPct, 2)}{bundle.exposure.largeVsLiquidity ? " (large: an exit moves the price)" : ""}.</p>
          </div>
        )}
      </section>

      <section className="panel p-6">
        <h2 className="mb-3 font-medium">Evidence ({evidence.length})</h2>
        <ol className="space-y-2">
          {evidence.map((e) => (
            <li key={e.id} className="border-t border-line pt-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 break-all font-mono text-xs">{e.kind === "ws" ? `WebSocket · ${e.source}` : e.source}</span>
                <span className="text-xs text-muted tabular">data {fmtUtc(e.at)} · received {fmtUtc(e.receivedAt)}</span>
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-muted">payload</summary>
                <pre className="mt-1 max-h-64 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-[11px]">{JSON.stringify(e.payload, null, 2)}</pre>
              </details>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel p-6 text-sm">
        <h2 className="mb-2 font-medium">What the price did next</h2>
        {outcome ? (
          <p className="tabular">
            From {fmtUsd(outcome.priceUsd)} at the alert: {fmtPct(outcome.change15Pct)} after 15 minutes, {fmtPct(outcome.change60Pct)} after an hour, lowest {fmtPct(outcome.worst60Pct)} in between.{" "}
            <span className="text-muted">CoinGecko 1-minute closes. All results, good or bad, are in the <a className="underline" href="/live#scorecard">scorecard</a>.</span>
          </p>
        ) : (
          <p className="text-muted">{a.walletAddress ? "Measured for public-board alerts only." : "Measured one hour after the alert."}</p>
        )}
      </section>

      {a.walletAddress && <section className="panel p-6 text-sm">
        <h2 className="mb-2 font-medium">What the holder did</h2>
        {a.exitSignature ? (
          <p>
            Exited at {a.resolvedAt ? fmtUtc(a.resolvedAt) : "–"} with a self-signed Jupiter swap:{" "}
            <a className="text-ok underline" href={`https://solscan.io/tx/${a.exitSignature}`} target="_blank" rel="noreferrer">{truncateAddress(a.exitSignature, 8)}</a>
          </p>
        ) : (
          <p className="text-muted">No exit recorded.</p>
        )}
      </section>}

      <footer className="flex flex-wrap justify-between gap-2 text-xs text-muted">
        <Attribution />
        <span>Detectors: {fired.map((r) => r.detector).join(", ") || "–"} · {DISCLAIMER}</span>
      </footer>
    </article>
  );
}
