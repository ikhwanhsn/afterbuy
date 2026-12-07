"use client";
import { fmtNum, fmtPct, fmtUsd, truncateAddress, type Lang } from "@afterbuy/core";
import type { DashHolding } from "@/lib/dashboard";
import { t } from "@/lib/i18n";
import { StatusBadge, StreamBadge } from "./Badges";
import { LiveFlowBar } from "./LiveFlowBar";

export function HoldingsTable({ rows, lang, onExit }: { rows: DashHolding[]; lang: Lang; onExit: (mint: string) => void }) {
  const d = t(lang);
  const watched = rows.filter((r) => !r.skippedReason);
  const skipped = rows.filter((r) => r.skippedReason);
  if (!rows.length) return <p className="p-6 text-sm text-muted">{d.noHoldings}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr className="border-b border-line">
            <th className="px-4 py-2">{d.token}</th>
            <th className="px-4 py-2 text-right">{d.value}</th>
            <th className="px-4 py-2">{d.pool}</th>
            <th className="px-4 py-2 text-right">{d.liquidity}</th>
            <th className="px-4 py-2">{d.flow}</th>
            <th className="px-4 py-2">{d.status}</th>
            <th className="px-4 py-2">{d.stream}</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {watched.map((h) => {
            const p = h.pools[0];
            return (
              <tr key={h.mint} className="border-b border-line/60 align-middle">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {h.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={h.imageUrl} alt="" className="h-6 w-6 rounded-full" />
                    ) : (
                      <div className="h-6 w-6 rounded-full bg-line" />
                    )}
                    <div>
                      <div className="font-semibold">{h.symbol ?? truncateAddress(h.mint)}</div>
                      <div className="text-xs text-muted tabular">{fmtNum(h.amount, 4)}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular">
                  <div>{fmtUsd(h.valueUsd)}</div>
                  <div className="text-xs text-muted">{fmtUsd(h.priceUsd)}</div>
                </td>
                <td className="px-4 py-3">
                  {p ? (
                    <a className="hover:underline" href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">
                      <div>{p.name ?? truncateAddress(p.address)}</div>
                      <div className="text-xs text-muted">{p.dex ?? ""}</div>
                    </a>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular">
                  <div>{fmtUsd(p?.reserveUsd)}</div>
                  {h.exposure && (
                    <div className={`text-xs ${h.exposure.largeVsLiquidity ? "text-warn" : "text-muted"}`} title="Your position as a share of the pool's liquidity">
                      you: {fmtPct(h.exposure.shareOfLiquidityPct, 2)}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <LiveFlowBar buyUsd={p?.m5?.bvo ?? null} sellUsd={p?.m5?.svo ?? null} buys={p?.m5?.b} sells={p?.m5?.s} />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={h.status} lang={lang} />
                </td>
                <td className="px-4 py-3">{p ? <StreamBadge state={p.streamState} /> : null}</td>
                <td className="px-4 py-3 text-right">
                  <button className={`btn ${h.status === "exit-now" ? "btn-danger" : "btn-ghost"} !px-3 !py-1.5`} onClick={() => onExit(h.mint)}>
                    {d.exit}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {skipped.length > 0 && (
        <details className="px-4 py-3 text-sm text-muted">
          <summary className="cursor-pointer">
            {d.skipped} ({skipped.length})
          </summary>
          <ul className="mt-2 grid gap-1 md:grid-cols-2">
            {skipped.map((h) => (
              <li key={h.mint} className="flex justify-between gap-4">
                <span>{h.symbol ?? truncateAddress(h.mint)}</span>
                <span>
                  {fmtUsd(h.valueUsd)} · {h.skippedReason}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
