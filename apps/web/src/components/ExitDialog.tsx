"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import { ATTRIBUTION_TEXT, fmtNum, fmtPct, fmtUsd, fmtUtc, truncateAddress } from "@afterbuy/core";
import type { ExitReview } from "@/lib/exitMath";

interface QuoteResp {
  mint: string;
  output: "USDC" | "SOL";
  amountPct: number;
  review: ExitReview;
  route: Array<{ label: string; percent: number }>;
  cgEndpoint: string;
  cgAt: string;
  quotedAt: string;
  quote: Record<string, unknown>;
}

type Phase = "idle" | "quoting" | "ready" | "building" | "signing" | "sending" | "done" | "error";

export function ExitDialog({
  mint,
  symbol,
  alertId,
  exposureWarn,
  onClose,
  onDone,
}: {
  mint: string;
  symbol: string;
  alertId: string | null;
  exposureWarn: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { publicKey, signTransaction } = useWallet();
  const [pct, setPct] = useState(100);
  const [output, setOutput] = useState<"USDC" | "SOL">("USDC");
  const [slippageBps, setSlippageBps] = useState(300);
  const [q, setQ] = useState<QuoteResp | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ signature: string; status: string; solscan: string } | null>(null);

  const quote = useCallback(async () => {
    setPhase("quoting");
    setErr(null);
    setQ(null);
    try {
      const res = await fetch("/api/exit/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mint, amountPct: pct, outputMint: output, slippageBps }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "quote failed");
      setQ(body);
      setPhase("ready");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  }, [mint, pct, output, slippageBps]);

  useEffect(() => {
    void quote();
  }, [quote]);

  async function signAndSend() {
    if (!q || !signTransaction || !publicKey) {
      setErr("Connect the wallet you signed in with.");
      return;
    }
    try {
      setPhase("building");
      setErr(null);
      const res = await fetch("/api/exit/tx", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quote: q.quote }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "could not build transaction");
      const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(body.swapTransaction), (c) => c.charCodeAt(0)));
      setPhase("signing");
      const signed = await signTransaction(tx);
      setPhase("sending");
      const b64 = btoa(String.fromCharCode(...signed.serialize()));
      const sres = await fetch("/api/exit/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ signedTx: b64, alertId: alertId ?? undefined, lastValidBlockHeight: body.lastValidBlockHeight || undefined }),
      });
      const sbody = await sres.json();
      if (!sres.ok) throw new Error(sbody.error ?? "send failed");
      setResult(sbody);
      setPhase("done");
      if (sbody.status === "pending") {
        // Keep checking a few times; the transaction may still land.
        for (let i = 0; i < 10; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const st = await (await fetch("/api/exit/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature: sbody.signature, alertId: alertId ?? undefined }) })).json();
          if (st.status !== "pending") {
            setResult({ ...sbody, status: st.status });
            break;
          }
        }
      }
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase("ready");
    }
  }

  const r = q?.review;
  const busy = phase === "quoting" || phase === "building" || phase === "signing" || phase === "sending";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="panel max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Exit {symbol}</h2>
          <button className="text-muted hover:text-white" onClick={onClose} aria-label="Close">✕</button>
        </header>

        {phase === "done" && result ? (
          <div className="space-y-3">
            <p className={result.status === "confirmed" ? "text-buy" : result.status === "failed" ? "text-sell" : "text-warn"}>
              Transaction {result.status}.
            </p>
            <a className="btn btn-ghost" href={result.solscan} target="_blank" rel="noreferrer">
              View {truncateAddress(result.signature, 6)} on Solscan
            </a>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-muted">Amount</span>
                <select className="input" value={pct} disabled={busy} onChange={(e) => setPct(Number(e.target.value))}>
                  {[10, 25, 50, 100].map((p) => (
                    <option key={p} value={p}>{p}%</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted">Receive</span>
                <select className="input" value={output} disabled={busy} onChange={(e) => setOutput(e.target.value as "USDC" | "SOL")}>
                  <option>USDC</option>
                  <option>SOL</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted">Max slippage</span>
                <select className="input" value={slippageBps} disabled={busy} onChange={(e) => setSlippageBps(Number(e.target.value))}>
                  {[50, 100, 300, 500, 1000].map((b) => (
                    <option key={b} value={b}>{(b / 100).toFixed(1)}%</option>
                  ))}
                </select>
              </label>
            </div>

            {phase === "quoting" && <p className="text-sm text-muted">Getting a Jupiter quote and the CoinGecko reference price…</p>}

            {r && q && (
              <div className="space-y-3">
                <table className="w-full text-sm tabular">
                  <tbody className="[&_td]:py-1">
                    <tr><td className="text-muted">You sell</td><td className="text-right">{fmtNum(r.inAmountUi, 6)} {symbol}</td></tr>
                    <tr><td className="text-muted">Expected to receive</td><td className="text-right font-semibold">{fmtNum(r.expectedOutUi, 6)} {q.output}</td></tr>
                    <tr><td className="text-muted">Minimum after slippage</td><td className="text-right">{fmtNum(r.minOutUi, 6)} {q.output}</td></tr>
                    <tr><td className="text-muted">Slippage setting</td><td className="text-right">{fmtPct(r.slippageBps / 100, 2)}</td></tr>
                    <tr><td className="text-muted">Price impact (Jupiter)</td><td className={`text-right ${r.priceImpactPct >= 5 ? "text-sell" : ""}`}>{fmtPct(r.priceImpactPct, 2)}</td></tr>
                    <tr><td className="text-muted">CoinGecko price of {symbol}</td><td className="text-right">{fmtUsd(r.cgInPriceUsd)}</td></tr>
                    <tr><td className="text-muted">Value at CoinGecko price</td><td className="text-right">{fmtUsd(r.cgInValueUsd)}</td></tr>
                    <tr><td className="text-muted">Quote value (CoinGecko {q.output} price)</td><td className="text-right">{fmtUsd(r.quoteOutValueUsd)}</td></tr>
                    <tr>
                      <td className="text-muted">Quote vs CoinGecko</td>
                      <td className={`text-right ${r.deviationPct != null && r.deviationPct <= -5 ? "text-sell" : ""}`}>{r.deviationPct != null ? fmtPct(r.deviationPct, 2) : "–"}</td>
                    </tr>
                    <tr><td className="text-muted">Route</td><td className="text-right">{q.route.map((x) => `${x.label} ${x.percent}%`).join(" → ")}</td></tr>
                  </tbody>
                </table>
                {(r.warnings.length > 0 || exposureWarn) && (
                  <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">
                    {exposureWarn && <li>Your position is large relative to the pool&apos;s liquidity. Selling it will move the price; consider a smaller amount.</li>}
                    {r.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted">
                  Quote {fmtUtc(q.quotedAt)} via Jupiter. Reference price {fmtUtc(q.cgAt)} from {q.cgEndpoint}. {ATTRIBUTION_TEXT}.
                </p>
              </div>
            )}

            {err && <p className="text-sm text-sell">{err}</p>}

            <div className="flex flex-wrap gap-2">
              <button className="btn btn-ghost" disabled={busy} onClick={quote}>Refresh quote</button>
              <button className="btn btn-danger" disabled={!q || busy} onClick={signAndSend}>
                {phase === "building" ? "Building…" : phase === "signing" ? "Approve in wallet…" : phase === "sending" ? "Sending…" : "Review & sign in wallet"}
              </button>
            </div>
            <p className="text-xs text-muted">Afterbuy builds an unsigned Jupiter transaction. Your wallet shows it and you decide. We never sign or hold funds. Not financial advice.</p>
          </>
        )}
      </div>
    </div>
  );
}
