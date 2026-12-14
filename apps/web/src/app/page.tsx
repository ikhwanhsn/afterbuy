import Link from "next/link";
import { Attribution } from "@/components/Attribution";
import { AlertRow } from "@/components/LiveBoard";
import { SignInButton } from "@/components/SignInButton";
import { loadLive } from "@/lib/live";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const detectors = [
  { t: "Sellers taking over", d: "5-minute sells are 3 times buys or more, from 5 or more sellers and over $2,000, and the difference is at least 1% of the pool." },
  { t: "Sudden sell wave", d: "5-minute sells are 4 times the last hour's average, and buyers leave at least 1% of the pool unabsorbed." },
  { t: "Price breaking down", d: "Down 20% from its high within 15 minutes." },
  { t: "Liquidity leaving", d: "The pool loses 30% in 30 minutes, or 10% is pulled by liquidity providers." },
  { t: "Top holder exiting", d: "A top-10 holder cuts their balance in half between hourly snapshots." },
];

export default async function Home() {
  // The landing page must render even if the database is briefly unreachable.
  const [s, live] = await Promise.all([getSession(), loadLive().catch(() => null)]);
  const streaming = live?.pools.filter((p) => p.streamState === "live").length ?? 0;
  return (
    <div className="space-y-16">
      <div className="grid items-center gap-10 pt-6 lg:grid-cols-[1fr_1fr]">
        <section className="space-y-6">
          <h1 className="text-4xl font-bold leading-tight md:text-5xl">You checked the token before you bought it. Who is checking it now?</h1>
          <p className="max-w-xl text-lg text-muted">
            Afterbuy watches the long-tail Solana tokens you already hold. When sellers take over or liquidity leaves, you get the exact numbers and an exit you sign in your own wallet.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/live" className="btn btn-primary">See it live, no wallet needed</Link>
            <Link href="/check" className="btn btn-ghost">Check any wallet</Link>
          </div>
          <div className="space-y-2 border-t border-line pt-5">
            <p className="text-sm text-muted">Have tokens to protect? Connect and sign a message. No funds move.</p>
            <SignInButton signedInAs={s?.wallet ?? null} />
          </div>
        </section>

        <section className="panel" aria-label="Latest live alerts">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Latest alerts</h2>
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <span className={`h-2 w-2 rounded-full ${live?.workerOnline ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`} />
              {live?.workerOnline ? `${streaming} pools streaming now` : "watcher offline"}
            </span>
          </header>
          {live?.alerts.length ? (
            <ul>{live.alerts.slice(0, 3).map((a) => <AlertRow key={a.id} a={a} now={Date.parse(live.serverTime)} />)}</ul>
          ) : (
            <p className="p-4 text-sm text-muted">{live ? "No alerts yet. The pools are being watched." : "Live data is unavailable right now."}</p>
          )}
          <footer className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
            <Link className="hover:underline" href="/live">All alerts and how they turned out</Link>
            <Attribution />
          </footer>
        </section>
      </div>

      <section className="grid gap-6 md:grid-cols-[1fr_2fr]">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold">Five things it looks for</h2>
          <p className="text-muted">Plain rules on live CoinGecko data. You can change every number. No AI decides when to warn you.</p>
        </div>
        <dl className="divide-y divide-line border-y border-line">
          {detectors.map((d) => (
            <div key={d.t} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
              <dt className="font-semibold">{d.t}</dt>
              <dd className="text-muted">{d.d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-6 border-t border-line pt-8 md:grid-cols-3">
        <div className="space-y-1">
          <h3 className="font-semibold">It never trades for you</h3>
          <p className="text-sm text-muted">Afterbuy prepares a Jupiter swap. Your wallet shows it and you sign, or you don&apos;t.</p>
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold">Every number has a source</h3>
          <p className="text-sm text-muted">Each alert links to the CoinGecko message behind it, with its UTC time.</p>
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold">Misses are published too</h3>
          <p className="text-sm text-muted">Each public alert is checked an hour later. <Link className="underline hover:text-white" href="/live#scorecard">See the scorecard</Link> or <Link className="underline hover:text-white" href="/replay">replay a real incident</Link>.</p>
        </div>
      </section>
    </div>
  );
}
