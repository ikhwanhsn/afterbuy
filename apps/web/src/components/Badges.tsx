import { STATUS_LABEL, type Lang, type Status } from "@afterbuy/core";

const statusCls: Record<Status, string> = {
  ok: "text-ok border-ok/35",
  watch: "text-info border-info/40",
  warning: "text-warn border-warn/45",
  "exit-now": "bg-flare border-flare text-bg",
};

export function StatusBadge({ status, lang = "en" }: { status: Status; lang?: Lang }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-4 ${statusCls[status]}`}>{STATUS_LABEL[lang][status]}</span>;
}

export function StreamBadge({ state }: { state: string }) {
  const cls = state === "live" ? "text-ok" : state === "degraded" ? "text-warn" : "text-muted";
  const dot = state === "live" ? "bg-ok animate-pulse" : state === "degraded" ? "bg-warn" : "bg-faint";
  const label = state === "live" ? "live" : state === "degraded" ? "degraded: polling" : "connecting";
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
