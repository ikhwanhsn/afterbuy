import type { Metadata } from "next";
import Link from "next/link";
import { publicStats } from "@/lib/stats";

export const metadata: Metadata = {
  title: "Roadmap · Afterbuy",
  description: "What Afterbuy shipped during the hackathon, and the plan after it: harden, reach holders where they trade, then scale beyond Solana.",
};

// Live counters come from the production database on every request.
export const dynamic = "force-dynamic";

const REPO = "https://github.com/ikhwanhsn/afterbuy";
const code = (path: string) => `${REPO}/blob/main/${path}`;

const shipped: { t: string; d: string; href: string }[] = [
  { t: "Sign-In With Solana", d: "ed25519 signature, single-use nonce, no funds move.", href: code("apps/web/src/lib/siws.ts") },
  { t: "On-chain holdings", d: "SPL Token and Token-2022 balances from Solana RPC.", href: code("apps/web/src/lib/holdings.ts") },
  { t: "CoinGecko live streams", d: "OnchainPoolStats + OnchainTrade over WebSocket, sharded, with reconnect and degraded polling.", href: code("apps/worker/src/wsClient.ts") },
  { t: "Five deterministic detectors", d: "Sell takeover, sell wave, price breakdown, liquidity leaving, top-holder exit. Unit-tested.", href: `${REPO}/tree/main/packages/core/src/detectors` },
  { t: "Numbers you can trace", d: "Every number in an alert links to the message or response it came from. An LLM may narrate; a validator rejects any number it invents.", href: code("packages/core/src/format.ts") },
  { t: "User-signed exit", d: "Jupiter quote, full cost review, unsigned transaction, you sign. Also as a Solana Action (Blink).", href: `${REPO}/tree/main/apps/web/src/app/api/exit` },
  { t: "English + Bahasa Indonesia", d: "Alerts and the dashboard in either language.", href: code("apps/web/src/lib/i18n.ts") },
  { t: "Incident pages + replay", d: "Public timeline per alert; /replay runs recorded real stream data through the same detectors.", href: "/replay" },
  { t: "Public board + scorecard", d: "40 real pools watched without a wallet. Every alert is measured an hour later against ordinary moments in the same pools, good or bad.", href: "/live#scorecard" },
  { t: "Wallet exit check", d: "Paste any wallet: paper value next to what live Jupiter quotes would return.", href: "/check" },
];

type Phase = {
  tag: string;
  when: string;
  title: string;
  why: string;
  items: { t: string; d: string }[];
  done: string;
};

const phases: Phase[] = [
  {
    tag: "Phase 1",
    when: "First 30 days after results (Jan 2027)",
    title: "Harden: make every alert trustworthy",
    why: "A guardian is only useful if people believe it. Before adding features, prove the detectors on real data and remove every reason an alert could be late.",
    items: [
      { t: "Dedicated worker", d: "Move the stream worker from a shared server to its own instance, so it scales with the number of holders." },
      { t: "Retune from the scorecard", d: "So far alerts describe what is happening and do not predict a further fall. Collect months of outcomes, retune the thresholds on one part and judge them on the part they never saw." },
      { t: "Durable recordings", d: "Store raw stream recordings in object storage instead of the host's ephemeral disk, so every incident can be replayed later." },
      { t: "Threshold presets", d: "Conservative, balanced and degen presets on top of the per-user thresholds that already exist." },
      { t: "Public status page", d: "Stream state and worker heartbeat, live, so users know when Afterbuy is watching." },
    ],
    done: "Done when: each detector's thresholds are judged on real data they were not tuned on, and the result is public.",
  },
  {
    tag: "Phase 2",
    when: "Q1 2027",
    title: "Reach: meet holders where they trade",
    why: "Long-tail holders live in Telegram and on their phones. The alert has to reach them in seconds and the exit has to be one tap from the message.",
    items: [
      { t: "Telegram alerts, switched on", d: "The bot, account linking and alert delivery are already in the code. This demo runs without a bot token, so nothing is sent yet." },
      { t: "Telegram-first onboarding", d: "Link a wallet from the bot and exit through a Blink in the chat, without opening the dashboard." },
      { t: "Mobile web push", d: "Installable app with push notifications for warning and exit-now alerts." },
      { t: "Exit plans you pre-approve", d: "Partial and laddered exits you set up in advance. Still built unsigned and signed by you, every time. Never automatic." },
      { t: "New on-chain signals", d: "Mint and freeze authority changes and large transfers from the deployer, read from Solana RPC alongside CoinGecko streams." },
      { t: "LP positions", d: "Watch liquidity positions, not just token balances, for holders who provide liquidity." },
    ],
    done: "Done when: a holder can go from alert to signed exit inside Telegram in under a minute.",
  },
  {
    tag: "Phase 3",
    when: "Q2 2027",
    title: "Scale: more chains, more holders, sustainable",
    why: "The problem is not Solana-only. CoinGecko on-chain data already covers many networks, so the detectors can follow it.",
    items: [
      { t: "Beyond Solana", d: "Start with one EVM network covered by CoinGecko on-chain data, keeping the same rule: the user signs every exit." },
      { t: "Wallet and community integrations", d: "Offer the alert feed and Blink exit to wallets and trading communities, so protection is built into where people already hold." },
      { t: "Free core, paid Pro", d: "Free for a small number of pools. Pro for more pools, faster polling and priority alerts. Users pay for the alerting service, never for raw data; Pro runs on a CoinGecko plan licensed for commercial use." },
      { t: "Open detector library", d: "Keep the detectors open source and tested, so anyone can audit exactly why an alert fired." },
    ],
    done: "Done when: Afterbuy pays for its own infrastructure and data plan.",
  },
];

const rules = [
  ["Never custodial", "No server-side keys, ever. Every transaction is built unsigned and signed in the user's wallet."],
  ["Never auto-trades", "Afterbuy alerts and prepares an exit. The user decides and signs."],
  ["Every number traceable", "Each number in an alert links to the stream message or REST response it came from, with its UTC time."],
  ["No synthetic incidents", "Replays use real recorded CoinGecko data, labelled with original timestamps."],
];

function fmt(n: number) {
  return new Intl.NumberFormat("en-US").format(n);
}

export default async function Roadmap() {
  const stats = await publicStats();
  const counters: [string, number | undefined][] = [
    ["Wallets signed in", stats?.users],
    ["Pools watched now", stats?.pools],
    ["Alerts fired", stats?.alerts],
    ["Exits signed", stats?.exits],
  ];
  const workerFresh = stats?.workerSeenAt ? Date.now() - stats.workerSeenAt.getTime() < 2 * 60_000 : false;

  return (
    <div className="space-y-20">
      <section className="space-y-5 pt-6">
        <h1 className="display max-w-4xl text-4xl md:text-6xl">
          From hackathon build to the default guardian for long-tail holders.
        </h1>
        <p className="lede max-w-2xl">
          Pre-buy checks are everywhere. After you buy, you are on your own. Afterbuy already runs on live Solana markets. Here is what is live today, and the plan
          to make it the thing every long-tail holder runs in the background.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/live" className="btn btn-primary">Watch it live</Link>
          <a href={REPO} target="_blank" rel="noreferrer" className="btn btn-ghost">Read the code</a>
        </div>
      </section>

      <section aria-labelledby="live-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="live-heading" className="title text-3xl">Live from production</h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${workerFresh ? "animate-pulse bg-ok" : "bg-faint"}`} />
            {workerFresh ? "worker watching now" : "worker status unavailable"}
          </span>
        </div>
        <div className="panel grid grid-cols-2 gap-px !bg-line md:grid-cols-4">
          {counters.map(([label, n]) => (
            <div key={label} className="bg-panel p-6 md:p-8">
              <div className="text-4xl font-light tracking-tight tabular-nums">{n === undefined ? "–" : fmt(n)}</div>
              <div className="mt-1 text-sm text-muted">{label}</div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">Counted from the production database when this page loads. Nothing here is estimated.</p>
      </section>

      <section aria-labelledby="shipped-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 id="shipped-heading" className="title text-3xl">Shipped during the hackathon</h2>
          <span className="rounded-full border border-ok/30 bg-ok/10 px-2.5 py-0.5 text-xs font-medium text-ok">Live · Dec 2026</span>
        </div>
        <p className="text-muted">Each item links to the code or page that does it.</p>
        <ul className="grid gap-3 md:grid-cols-2">
          {shipped.map((s) => (
            <li key={s.t}>
              <a
                href={s.href}
                target={s.href.startsWith("http") ? "_blank" : undefined}
                rel="noreferrer"
                className="panel flex h-full gap-3 p-4 transition-colors hover:bg-raised"
              >
                <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok/15 text-xs text-ok">✓</span>
                <span>
                  <span className="block font-medium">{s.t}</span>
                  <span className="block text-sm text-muted">{s.d}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="next-heading" className="space-y-6">
        <h2 id="next-heading" className="title text-3xl">After the hackathon</h2>
        <ol className="relative space-y-8 border-l border-line pl-6 md:pl-8">
          {phases.map((p, i) => (
            <li key={p.tag} className="relative">
              <span
                aria-hidden
                className={`absolute -left-[33px] top-1 h-4 w-4 rounded-full border-2 md:-left-[41px] ${
                  i === 0 ? "border-flare bg-flare/30" : "border-line bg-bg"
                }`}
              />
              <div className="panel p-6 md:p-8">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full border px-2.5 py-0.5 font-medium ${i === 0 ? "border-flare/50 text-flare" : "border-line text-muted"}`}>
                    {p.tag}
                  </span>
                  <span className="text-muted">{p.when}</span>
                </div>
                <h3 className="title text-2xl">{p.title}</h3>
                <p className="mt-2 max-w-3xl text-muted">{p.why}</p>
                <ul className="mt-6 grid gap-x-10 gap-y-5 md:grid-cols-2">
                  {p.items.map((it) => (
                    <li key={it.t} className="border-t border-line pt-3">
                      <div className="font-medium">{it.t}</div>
                      <p className="text-sm text-muted">{it.d}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-sm text-muted">{p.done}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="rules-heading" className="space-y-4">
        <h2 id="rules-heading" className="title text-3xl">What will not change</h2>
        <p className="text-muted">Growth never comes at the cost of these.</p>
        <div className="grid gap-8 md:grid-cols-4">
          {rules.map(([t, d]) => (
            <div key={t} className="border-t border-line pt-4">
              <div className="mb-1 font-medium">{t}</div>
              <p className="text-sm text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel flex flex-col items-start justify-between gap-6 p-8 md:flex-row md:items-center">
        <div>
          <h2 className="title text-2xl">Hold a long-tail Solana token?</h2>
          <p className="text-muted">Sign in and Afterbuy starts watching it. No funds move.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard" className="btn btn-primary">Start watching</Link>
          <Link href="/replay" className="btn btn-ghost">Watch a replay</Link>
        </div>
      </section>

    </div>
  );
}
