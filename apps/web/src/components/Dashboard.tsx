"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { fmtUtc, truncateAddress } from "@afterbuy/core";
import type { DashboardData } from "@/lib/dashboard";
import { t } from "@/lib/i18n";
import { AlertCard } from "./AlertCard";
import { Attribution } from "./Attribution";
import { ExitDialog } from "./ExitDialog";
import { HoldingsTable } from "./HoldingsTable";
import { SettingsPanel } from "./SettingsPanel";
import { TelegramLink } from "./TelegramLink";

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [exit, setExit] = useState<{ mint: string; alertId: string | null } | null>(null);
  const [tab, setTab] = useState<"alerts" | "settings" | "telegram">("alerts");
  const params = useSearchParams();
  const { publicKey } = useWallet();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "failed to load");
      setData(body);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/holdings/sync", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "sync failed");
      const s = body.summary;
      setSyncMsg(`${s.tokens} tokens found · watching ${s.watchedTokens} tokens across ${s.watchedPools} pools · prices from ${s.priceEndpoint} at ${fmtUtc(s.pricedAt)}`);
      await load();
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(false);
    }
  }, [load]);

  useEffect(() => {
    void load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [load]);

  // First visit: sync automatically.
  useEffect(() => {
    if (data && !data.lastSyncedAt && !syncing && !syncMsg) void sync();
  }, [data, syncing, syncMsg, sync]);

  // Deep link from Telegram: /dashboard?exit=<alertId>
  useEffect(() => {
    const id = params.get("exit");
    if (!id || !data || exit) return;
    const a = data.alerts.find((x) => x.id === id);
    if (a) setExit({ mint: a.mint, alertId: a.id });
  }, [params, data, exit]);

  if (err && !data) return <p className="text-sell">{err}</p>;
  if (!data) return <p className="text-muted">Loading…</p>;
  const lang = data.settings.lang;
  const d = t(lang);
  const exitHolding = exit ? data.holdings.find((h) => h.mint === exit.mint) : null;
  const walletMismatch = publicKey && publicKey.toBase58() !== data.wallet;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Your holdings, watched live</h1>
          <p className="text-sm text-muted">
            Wallet {truncateAddress(data.wallet)} ·{" "}
            <span className={data.worker.online ? "text-buy" : "text-warn"}>{data.worker.online ? d.workerOnline : d.workerOffline}</span>
            {data.lastSyncedAt && <> · synced {fmtUtc(data.lastSyncedAt)}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <WalletMultiButton />
          <button className="btn btn-primary" disabled={syncing} onClick={sync}>
            {syncing ? d.syncing : d.sync}
          </button>
        </div>
      </div>
      {walletMismatch && <p className="rounded-lg border border-amber-500/30 p-3 text-sm text-amber-200">The connected wallet is not the one you signed in with. Switch back to {truncateAddress(data.wallet)} to exit.</p>}
      {syncMsg && <p className="text-xs text-muted">{syncMsg}</p>}

      <section className="panel">
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-semibold">{d.holdings}</h2>
          <Attribution />
        </header>
        <HoldingsTable rows={data.holdings} lang={lang} onExit={(mint) => setExit({ mint, alertId: null })} />
      </section>

      <section className="panel">
        <header className="flex gap-1 border-b border-line px-2 pt-2">
          {(["alerts", "settings", "telegram"] as const).map((k) => (
            <button key={k} className={`rounded-t-lg px-3 py-2 text-sm ${tab === k ? "bg-line font-semibold" : "text-muted hover:text-white"}`} onClick={() => setTab(k)}>
              {k === "alerts" ? `${d.alerts} (${data.alerts.length})` : k === "settings" ? d.settings : d.telegram}
            </button>
          ))}
        </header>
        {tab === "alerts" && (
          <div className="space-y-3 p-4">
            {data.alerts.length ? data.alerts.map((a) => <AlertCard key={a.id} a={a} lang={lang} onExit={(mint, alertId) => setExit({ mint, alertId })} />) : <p className="text-sm text-muted">{d.noAlerts}</p>}
          </div>
        )}
        {tab === "settings" && <SettingsPanel thresholds={data.settings.thresholds} lang={lang} includeLargeCaps={data.settings.includeLargeCaps} onSaved={load} />}
        {tab === "telegram" && <TelegramLink linked={data.telegram.linked} active={data.telegram.active} />}
      </section>

      {exit && (
        <ExitDialog
          mint={exit.mint}
          symbol={exitHolding?.symbol ?? truncateAddress(exit.mint)}
          alertId={exit.alertId}
          exposureWarn={!!exitHolding?.exposure?.largeVsLiquidity}
          onClose={() => setExit(null)}
          onDone={load}
        />
      )}
    </div>
  );
}
