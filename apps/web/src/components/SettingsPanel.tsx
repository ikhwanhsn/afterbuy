"use client";
import { useState } from "react";
import { DEFAULT_THRESHOLDS, type Lang, type Thresholds } from "@afterbuy/core";

type Field = { group: keyof Thresholds; key: string; label: string; unit: string };
const FIELDS: Field[] = [
  { group: "sellTakeover", key: "ratio", label: "Sell takeover: m5 sell/buy volume ≥", unit: "×" },
  { group: "sellTakeover", key: "minSellers", label: "…and sellers ≥", unit: "" },
  { group: "sellTakeover", key: "minSellUsd", label: "…and sell volume ≥", unit: "USD" },
  { group: "sellTakeover", key: "minNetSellPct", label: "…and sells minus buys ≥ % of pool liquidity", unit: "%" },
  { group: "sellWave", key: "multiple", label: "Sell wave: m5 sells ≥ h1/12 ×", unit: "×" },
  { group: "sellWave", key: "minSellUsd", label: "…and m5 sells ≥", unit: "USD" },
  { group: "sellWave", key: "minNetSellPct", label: "…and sells minus buys ≥ % of pool liquidity", unit: "%" },
  { group: "priceBreakdown", key: "dropPct", label: "Price breakdown: drop ≥", unit: "%" },
  { group: "priceBreakdown", key: "windowMin", label: "…within", unit: "min" },
  { group: "liquidityLeaving", key: "dropPct", label: "Liquidity leaving: reserve drop ≥", unit: "%" },
  { group: "liquidityLeaving", key: "windowMin", label: "…within", unit: "min" },
  { group: "liquidityLeaving", key: "removeMinPctOfReserve", label: "…or removes ≥ % of reserve", unit: "%" },
  { group: "holderExit", key: "dropPct", label: "Top-holder exit: balance drop ≥", unit: "%" },
  { group: "debounceMin", key: "", label: "Debounce repeat alerts per pool", unit: "min" },
  { group: "exposureWarnPct", key: "", label: "Warn when position ≥ % of pool liquidity", unit: "%" },
];

function get(th: Thresholds, f: Field): number {
  const g = th[f.group] as unknown;
  return f.key ? (g as Record<string, number>)[f.key]! : (g as number);
}

export function SettingsPanel({
  thresholds,
  lang,
  includeLargeCaps,
  onSaved,
}: {
  thresholds: Thresholds;
  lang: Lang;
  includeLargeCaps: boolean;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Thresholds>(thresholds);
  const [large, setLarge] = useState(includeLargeCaps);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function set(f: Field, v: number) {
    setDraft((d) => {
      const next = structuredClone(d) as unknown as Record<string, unknown>;
      if (f.key) (next[f.group] as Record<string, number>)[f.key] = v;
      else next[f.group] = v;
      return next as unknown as Thresholds;
    });
  }

  async function save(body: object) {
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    setMsg(res.ok ? "Saved. The watcher picks it up within 30s." : "Save failed.");
    onSaved();
  }

  return (
    <div className="space-y-6 p-5 text-sm md:p-6">
      <div className="flex items-center gap-2">
        <span className="text-muted">Language</span>
        {(["en", "id"] as const).map((l) => (
          <button key={l} className={`btn btn-sm ${lang === l ? "btn-primary" : "btn-ghost"}`} onClick={() => save({ lang: l })}>
            {l === "en" ? "English" : "Bahasa"}
          </button>
        ))}
      </div>
      <div className="grid max-w-2xl gap-y-3">
        {FIELDS.map((f) => (
          <label key={`${f.group}.${f.key}`} className="flex items-center justify-between gap-3">
            <span className="text-muted">{f.label}</span>
            <span className="flex items-center gap-1">
              <input
                type="number"
                min={0}
                step="any"
                className="input !w-24 text-right tabular"
                value={get(draft, f)}
                onChange={(e) => set(f, Number(e.target.value))}
              />
              <span className="w-8 text-xs text-muted">{f.unit}</span>
            </span>
          </label>
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" className="accent-flare" checked={large} onChange={(e) => setLarge(e.target.checked)} />
        <span className="text-muted">Also watch large caps (≥ $1B market cap). Stablecoins and SOL are always skipped.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={saving} onClick={() => save({ thresholds: draft, includeLargeCaps: large })}>
          Save
        </button>
        <button className="btn btn-ghost" disabled={saving} onClick={() => setDraft(DEFAULT_THRESHOLDS)}>
          Reset to defaults
        </button>
        {msg && <span className="text-xs text-muted">{msg}</span>}
      </div>
    </div>
  );
}
