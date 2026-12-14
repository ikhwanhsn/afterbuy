"use client";
import Link from "next/link";
import { DETECTOR_LABEL, fmtNum, fmtUtc, truncateAddress, type DetectorResult, type Lang } from "@afterbuy/core";
import type { DashAlert } from "@/lib/dashboard";
import { t } from "@/lib/i18n";
import { StatusBadge } from "./Badges";

export function MetricsTable({ r }: { r: DetectorResult }) {
  return (
    <table className="w-full text-xs tabular">
      <tbody>
        {Object.entries(r.metrics).map(([k, v]) => (
          <tr key={k} className="border-t border-line first:border-0">
            <td className="py-1.5 pr-3 text-muted">{k}</td>
            <td className="py-1.5 text-right">{fmtNum(v, 6)}</td>
          </tr>
        ))}
        {Object.entries(r.thresholds).map(([k, v]) => (
          <tr key={`t-${k}`} className="border-t border-line text-muted">
            <td className="py-1.5 pr-3 text-muted">threshold.{k}</td>
            <td className="py-1.5 text-right">{fmtNum(v, 4)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AlertCard({ a, lang, onExit }: { a: DashAlert; lang: Lang; onExit: (mint: string, alertId: string) => void }) {
  const d = t(lang);
  const fired = a.bundle.detectors.filter((x) => x.fired);
  return (
    <article className="space-y-3 rounded-xl border border-line bg-bg p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusBadge status={a.severity} lang={lang} />
          <span className="font-semibold">{a.symbol ?? truncateAddress(a.mint)}</span>
          <span className="text-xs text-muted">{a.poolName}</span>
        </div>
        <time className="text-xs text-muted tabular">{fmtUtc(a.detectedAt)}</time>
      </header>
      <p className="leading-relaxed">{lang === "id" ? a.messageId : a.messageEn}</p>
      <div className="flex flex-wrap gap-1.5">
        {fired.map((r) => (
          <span key={r.detector} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">
            {DETECTOR_LABEL[lang][r.detector]}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted">Numbers and thresholds</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          {fired.map((r) => (
            <div key={r.detector}>
              <div className="mb-1 text-xs font-semibold">{r.detector}</div>
              <MetricsTable r={r} />
            </div>
          ))}
        </div>
      </details>
      <footer className="flex flex-wrap items-center gap-2">
        <Link href={`/incident/${a.id}`} className="btn btn-ghost btn-sm">
          {d.openIncident}
        </Link>
        {a.exitSignature ? (
          <a className="text-xs text-ok underline" href={`https://solscan.io/tx/${a.exitSignature}`} target="_blank" rel="noreferrer">
            Exited · {truncateAddress(a.exitSignature, 6)}
          </a>
        ) : (
          <button className={`btn ${a.severity === "exit-now" ? "btn-danger" : "btn-ghost"} btn-sm`} onClick={() => onExit(a.mint, a.id)}>
            {d.exit}
          </button>
        )}
        <span className="ml-auto text-[11px] text-muted">narrator: {a.narrator}</span>
      </footer>
    </article>
  );
}
