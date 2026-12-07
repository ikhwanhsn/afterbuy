import { STATUS_LABEL, type Lang, type Status } from "@afterbuy/core";

const statusCls: Record<Status, string> = {
  ok: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  watch: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  warning: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  "exit-now": "bg-red-500/15 text-red-300 border-red-500/40",
};

export function StatusBadge({ status, lang = "en" }: { status: Status; lang?: Lang }) {
  return <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${statusCls[status]}`}>{STATUS_LABEL[lang][status]}</span>;
}

export function StreamBadge({ state }: { state: string }) {
  const cls = state === "live" ? "text-emerald-300" : state === "degraded" ? "text-amber-300" : "text-muted";
  const dot = state === "live" ? "bg-emerald-400 animate-pulse" : state === "degraded" ? "bg-amber-400" : "bg-slate-500";
  const label = state === "live" ? "live" : state === "degraded" ? "degraded: polling" : "connecting";
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
