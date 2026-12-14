import { fmtUsd } from "@afterbuy/core";

/** Buy vs sell USD volume in the rolling 5-minute window from OnchainPoolStats (held-token perspective). */
export function LiveFlowBar({ buyUsd, sellUsd, buys, sells }: { buyUsd: number | null; sellUsd: number | null; buys?: number | null; sells?: number | null }) {
  if (buyUsd == null || sellUsd == null) return <span className="text-xs text-muted">waiting for stream…</span>;
  const total = buyUsd + sellUsd;
  const buyPct = total > 0 ? (buyUsd / total) * 100 : 50;
  return (
    <div className="w-36 shrink-0 sm:w-52">
      <div className="flex h-1.5 gap-px overflow-hidden bg-line">
        <div className="bg-buy" style={{ width: `${total > 0 ? buyPct : 0}%` }} />
        <div className="bg-flare" style={{ width: `${total > 0 ? 100 - buyPct : 0}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between gap-2 whitespace-nowrap text-[11px] tabular">
        <span className="text-buy">{fmtUsd(buyUsd)}{buys != null && <span className="hidden sm:inline"> ({buys})</span>}</span>
        <span className="text-sell">{fmtUsd(sellUsd)}{sells != null && <span className="hidden sm:inline"> ({sells})</span>}</span>
      </div>
    </div>
  );
}
