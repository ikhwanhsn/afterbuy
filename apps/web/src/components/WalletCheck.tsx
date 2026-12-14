"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useState } from "react";
import { fmtNum, fmtPct, fmtUsd, fmtUtc, truncateAddress } from "@afterbuy/core";
import type { CheckResult } from "@/lib/check";
import { Attribution } from "./Attribution";
import { TokenIcon } from "./TokenIcon";

export function WalletCheck() {
  const { publicKey } = useWallet();
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [r, setR] = useState<CheckResult | null>(null);

  async function run(addr: string) {
    setBusy(true);
    setErr(null);
    setR(null);
    try {
      const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: addr }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not read that wallet.");
      setR(body);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const gap = r && r.quotedValueUsd > 0 ? ((r.quotedOutUsd - r.quotedValueUsd) / r.quotedValueUsd) * 100 : null;
  return (
    <div className="space-y-8">
      <div className="max-w-2xl space-y-3">
        <h1 className="display text-4xl md:text-5xl">Could you get out right now?</h1>
        <p className="lede">Paste a Solana wallet. You see its long-tail tokens, the pool each one depends on, and what selling the whole position would return at this moment. Read-only, nothing is stored.</p>
      </div>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (address.trim()) void run(address.trim());
        }}
      >
        <label className="sr-only" htmlFor="wallet">Solana wallet address</label>
        <input id="wallet" className="input !w-full !rounded-full !px-5 !py-2.5 font-mono sm:!w-[32rem]" placeholder="Solana wallet address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" spellCheck={false} />
        <button className="btn btn-primary" disabled={busy || !address.trim()}>{busy ? "Checking…" : "Check wallet"}</button>
        {publicKey && (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setAddress(publicKey.toBase58()); void run(publicKey.toBase58()); }}>
            Use {truncateAddress(publicKey.toBase58())}
          </button>
        )}
      </form>
      {busy && <p className="text-sm text-muted">Reading balances, pricing them and asking Jupiter for real quotes. This takes a few seconds.</p>}
      {err && <p className="text-sm text-sell" role="alert">{err}</p>}

      {r && !r.rows.length && (
        <p className="panel p-5 text-muted">
          {r.tokens ? `${r.tokens} tokens found, none of them a long-tail token worth more than $1. SOL, stablecoins and large caps are not counted.` : "This wallet holds no tokens."}{" "}
          <Link className="underline hover:text-fg" href="/live">See the live board instead</Link>.
        </p>
      )}

      {r && r.rows.length > 0 && (
        <div className="space-y-4">
          {gap != null && (
            <p className="title text-2xl md:text-3xl">
              {r.rows.filter((x) => x.exit).length} positions quoted: on paper <strong className="font-medium tabular-nums">{fmtUsd(r.quotedValueUsd)}</strong>, if sold now <strong className="font-medium tabular-nums">{fmtUsd(r.quotedOutUsd)}</strong>{" "}
              <span className={`tabular-nums ${gap <= -5 ? "text-sell" : "text-muted"}`}>({gap > 0 ? "+" : ""}{fmtPct(gap)})</span>
            </p>
          )}
          {r.rows.filter((x) => x.noExit === "no route").map((x) => (
            <p key={x.mint} className="text-sell">
              {x.symbol ?? truncateAddress(x.mint)} shows {fmtUsd(x.valueUsd)} on paper, but Jupiter finds no route to sell the whole position.
            </p>
          ))}
          <section className="panel">
            <header className="bar">
              <h2 className="font-semibold">Long-tail tokens in {truncateAddress(r.address)}</h2>
              <Attribution />
            </header>
            <div className="overflow-x-auto">
              <table className="data min-w-[820px]">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th className="!text-right">CoinGecko value</th>
                    <th className="!text-right">If you sell it all</th>
                    <th>Main pool</th>
                    <th className="!text-right">Your share of liquidity</th>
                    <th className="!text-right">Buys / sells, 5 min</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((x) => (
                    <tr key={x.mint}>
                      <td>
                        <div className="flex items-center gap-2">
                          <TokenIcon src={x.imageUrl} label={x.symbol} />
                          <div>
                            <div className="font-semibold">{x.symbol ?? truncateAddress(x.mint)}</div>
                            <div className="text-xs text-muted">{fmtNum(x.amount, 2)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="tabular !text-right">{fmtUsd(x.valueUsd)}</td>
                      <td className="tabular !text-right">
                        {x.exit ? (
                          <>
                            <div>{fmtUsd(x.exit.outUsd)}</div>
                            <div className={`text-xs ${x.exit.gapPct != null && x.exit.gapPct <= -5 ? "text-sell" : "text-muted"}`}>{fmtPct(x.exit.gapPct)}</div>
                          </>
                        ) : (
                          <span className={`text-xs ${x.noExit === "no route" ? "text-sell" : "text-muted"}`} title={x.noExit === "no route" ? "Jupiter finds no route to sell this whole position" : undefined}>{x.noExit}</span>
                        )}
                      </td>
                      <td>
                        {x.pool ? (
                          <a className="hover:underline" href={`https://www.geckoterminal.com/solana/pools/${x.pool.address}`} target="_blank" rel="noreferrer">
                            <div>{x.pool.name}</div>
                            <div className="text-xs text-muted">{fmtUsd(x.pool.reserveUsd)} · {x.pool.dex}</div>
                          </a>
                        ) : (
                          <span className="text-muted">No pool on CoinGecko</span>
                        )}
                      </td>
                      <td className={`tabular !text-right ${x.exposure?.largeVsLiquidity ? "text-warn" : ""}`}>{fmtPct(x.exposure?.shareOfLiquidityPct, 2)}</td>
                      <td className="tabular !text-right">{fmtNum(x.pool?.buysM5)} / {fmtNum(x.pool?.sellsM5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <p className="text-xs text-muted">
            Balances from Solana RPC, prices and pools from CoinGecko, exit values from live Jupiter quotes to USDC at {fmtUtc(r.at)}. Top {r.rows.length} of {r.longTail} long-tail tokens shown; the 5 largest are quoted. SOL, stablecoins and large caps are left out.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
            <p className="max-w-2xl text-muted">This is one moment. Sign in with this wallet and Afterbuy keeps watching these pools, then tells you when the way out starts to close.</p>
            <Link href="/#start" className="btn btn-primary">Watch my wallet</Link>
          </div>
        </div>
      )}
    </div>
  );
}
