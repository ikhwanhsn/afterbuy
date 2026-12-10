import { Attribution } from "@/components/Attribution";
import { SignInButton } from "@/components/SignInButton";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const steps = [
  { t: "Sign in", d: "Connect a Solana wallet and sign a message. No funds move." },
  { t: "We find your pools", d: "Your SPL holdings from Solana RPC, priced and mapped to their main pools with the CoinGecko API." },
  { t: "Live stream", d: "Each pool is subscribed on the CoinGecko WebSocket (OnchainPoolStats, OnchainTrade)." },
  { t: "Deterministic detectors", d: "Sell takeover, sell wave, price breakdown, liquidity leaving, top-holder exit. Thresholds shown." },
  { t: "Plain alert + exit", d: "Dashboard and Telegram, in English or Bahasa. One-tap Jupiter exit that you review and sign." },
];

export default async function Home() {
  const s = await getSession();
  return (
    <div className="space-y-12">
      <section className="space-y-6 pt-6">
        <p className="text-sm uppercase tracking-widest text-buy">After you buy</p>
        <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-5xl">
          Every tool checks a token before you buy. Afterbuy watches the ones you already hold, live.
        </h1>
        <p className="max-w-2xl text-lg text-muted">
          When sellers take over, liquidity leaves, or the price breaks down, you get the exact numbers behind it, with UTC times, and a one-tap exit to USDC or SOL
          that you sign in your own wallet. Afterbuy never holds keys and never sells for you.
        </p>
        <SignInButton signedInAs={s?.wallet ?? null} />
        <p className="text-sm text-muted">
          No long-tail tokens handy? <a className="underline hover:text-white" href="/replay">Watch a replay of recorded CoinGecko stream data</a>.
        </p>
      </section>

      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-muted">How it works</h2>
        <ol className="grid gap-3 md:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.t} className="panel p-4">
              <div className="mb-2 text-xs text-muted">{i + 1}</div>
              <div className="mb-1 font-semibold">{s.t}</div>
              <p className="text-sm text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-4">
          <Attribution />
        </div>
      </section>

      <section className="panel flex flex-col items-start justify-between gap-4 p-6 md:flex-row md:items-center">
        <div>
          <h2 className="text-xl font-bold">Where Afterbuy goes next</h2>
          <p className="text-muted">Harden the detectors on real data, reach holders in Telegram and on mobile, then follow CoinGecko on-chain data beyond Solana.</p>
        </div>
        <a href="/roadmap" className="btn btn-ghost shrink-0">See the roadmap</a>
      </section>
    </div>
  );
}
