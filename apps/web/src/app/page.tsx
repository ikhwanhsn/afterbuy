import Link from "next/link";
import { HomeLive } from "@/components/HomeLive";
import { SignInButton } from "@/components/SignInButton";
import { loadLive } from "@/lib/live";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const detectors = [
  { t: "Sellers taking over", d: "5-minute sells are 3 times buys or more, from 5 or more sellers and over $2,000, and the difference is at least 1% of the pool." },
  { t: "Sudden sell wave", d: "5-minute sells are 4 times the last hour's average, and buyers leave at least 1% of the pool unabsorbed." },
  { t: "Price breaking down", d: "Down 20% from its high within 15 minutes." },
  { t: "Liquidity leaving", d: "The pool loses 30% in 30 minutes, or 10% is pulled by liquidity providers." },
  { t: "Top holder exiting", d: "One of the ten largest holders, not counting pools, cuts their balance in half between hourly snapshots." },
];

const promises = [
  { t: "It never trades for you", d: "Afterbuy prepares a Jupiter swap. Your wallet shows it and you sign, or you don't." },
  { t: "Every number has a source", d: "Each alert links to the CoinGecko message behind it, with its UTC time." },
];

function Intro() {
  return (
    <div className="space-y-8">
      <h1 className="display text-[2.6rem] sm:text-6xl xl:text-[4.25rem]">
        You checked the token before you bought it. <span className="text-flare">Who is checking it now?</span>
      </h1>
      <p className="lede max-w-xl">
        Afterbuy watches the long-tail Solana tokens you already hold. When sellers take over or liquidity leaves, you see exactly what is happening and what you would really get if you left now. You sign the exit yourself.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/live" className="btn btn-primary">See it live, no wallet needed</Link>
        <Link href="/check" className="btn btn-ghost">Check any wallet</Link>
      </div>
    </div>
  );
}

export default async function Home() {
  // The landing page must render even if the database is briefly unreachable.
  const [s, live] = await Promise.all([getSession(), loadLive().catch(() => null)]);
  return (
    <div className="space-y-24 md:space-y-32">
      {live ? <HomeLive initial={live}><Intro /></HomeLive> : <div className="max-w-3xl"><Intro /><p className="mt-8 text-sm text-warn">Live data is unavailable right now.</p></div>}

      <section className="grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.6fr]">
        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <h2 className="display text-4xl">Five things it looks for</h2>
          <p className="lede">Plain rules on live CoinGecko data. You can change every number. No AI decides when to warn you.</p>
        </div>
        <dl className="border-b border-line">
          {detectors.map((d) => (
            <div key={d.t} className="grid gap-x-8 gap-y-1 border-t border-line py-5 sm:grid-cols-[13rem_1fr]">
              <dt className="text-lg font-medium">{d.t}</dt>
              <dd className="text-muted">{d.d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-x-12 gap-y-8 md:grid-cols-3">
        {promises.map((p) => (
          <div key={p.t} className="space-y-2">
            <h3 className="title text-xl">{p.t}</h3>
            <p className="text-muted">{p.d}</p>
          </div>
        ))}
        <div className="space-y-2">
          <h3 className="title text-xl">Misses are published too</h3>
          <p className="text-muted">Each public alert is checked an hour later. <Link className="link hover:text-fg" href="/live#scorecard">See the scorecard</Link> or <Link className="link hover:text-fg" href="/replay">replay a real incident</Link>.</p>
        </div>
      </section>

      <section id="start" className="panel flex flex-col items-start justify-between gap-8 p-8 md:flex-row md:items-center md:p-12">
        <div className="max-w-xl space-y-3">
          <h2 className="display text-4xl">Have tokens to protect?</h2>
          <p className="lede">Connect your wallet and sign a message. No funds move, and Afterbuy starts watching the pools behind what you hold.</p>
        </div>
        <SignInButton signedInAs={s?.wallet ?? null} />
      </section>
    </div>
  );
}
