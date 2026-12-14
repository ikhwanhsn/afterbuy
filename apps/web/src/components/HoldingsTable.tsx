"use client";
import { TokenIcon } from "./TokenIcon";
import { fmtNum, fmtPct, fmtUsd, truncateAddress, type Lang } from "@afterbuy/core";
import type { DashHolding } from "@/lib/dashboard";
import { t } from "@/lib/i18n";
import { StatusBadge, StreamBadge } from "./Badges";
import { LiveFlowBar } from "./LiveFlowBar";

export function HoldingsTable({ rows, lang, onExit }: { rows: DashHolding[]; lang: Lang; onExit: (mint: string) => void }) {
  const d = t(lang);
  const watched = rows.filter((r) => !r.skippedReason);
  const skipped = rows.filter((r) => r.skippedReason);
  if (!rows.length) return <p className="p-6 text-muted">{d.noHoldings}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="data min-w-[980px]">
        <thead>
          <tr>
            <th>{d.token}</th>
            <th className="!text-right">{d.value}</th>
            <th>{d.pool}</th>
            <th className="!text-right">{d.liquidity}</th>
            <th>{d.flow}</th>
            <th>{d.status}</th>
            <th>{d.stream}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {watched.map((h) => {
            const p = h.pools[0];
            return (
              <tr key={h.mint}>
                <td>
                  <div className="flex items-center gap-2">
                    <TokenIcon src={h.imageUrl} label={h.symbol} />
                    <div>
                      <div className="font-semibold">{h.symbol ?? truncateAddress(h.mint)}</div>
                      <div className="text-xs text-muted tabular">{fmtNum(h.amount, 4)}</div>
                    </div>
                  </div>
                </td>
                <td className="tabular !text-right">
                  <div>{fmtUsd(h.valueUsd)}</div>
                  <div className="text-xs text-muted">{fmtUsd(h.priceUsd)}</div>
                </td>
                <td>
                  {p ? (
                    <a className="hover:underline" href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">
                      <div>{p.name ?? truncateAddress(p.address)}</div>
                      <div className="text-xs text-muted">{p.dex ?? ""}</div>
                    </a>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
                <td className="tabular !text-right">
                  <div>{fmtUsd(p?.reserveUsd)}</div>
                  {h.exposure && (
                    <div className={`text-xs ${h.exposure.largeVsLiquidity ? "text-warn" : "text-muted"}`} title="Your position as a share of the pool's liquidity">
                      you: {fmtPct(h.exposure.shareOfLiquidityPct, 2)}
                    </div>
                  )}
                </td>
                <td>
                  <LiveFlowBar buyUsd={p?.m5?.bvo ?? null} sellUsd={p?.m5?.svo ?? null} buys={p?.m5?.b} sells={p?.m5?.s} />
                </td>
                <td>
                  <StatusBadge status={h.status} lang={lang} />
                </td>
                <td>{p ? <StreamBadge state={p.streamState} /> : null}</td>
                <td className="!text-right">
                  <button className={`btn ${h.status === "exit-now" ? "btn-danger" : "btn-ghost"} btn-sm`} onClick={() => onExit(h.mint)}>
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
