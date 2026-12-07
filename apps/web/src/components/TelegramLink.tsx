"use client";
import { useState } from "react";

export function TelegramLink({ linked, active }: { linked: boolean; active: boolean }) {
  const [code, setCode] = useState<{ code: string; bot: string | null; expiresAt: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function link() {
    setErr(null);
    const res = await fetch("/api/telegram/link", { method: "POST" });
    const body = await res.json();
    if (!res.ok) setErr(body.error ?? "failed");
    else setCode(body);
  }

  return (
    <div className="space-y-2 p-4 text-sm">
      <p className="text-muted">
        {linked ? (active ? "Telegram is linked. Alerts go to your chat." : "Telegram is linked but paused (/resume in the bot).") : "Get alerts in Telegram with an Exit link."}
      </p>
      <button className="btn btn-ghost" onClick={link}>{linked ? "Re-link Telegram" : "Link Telegram"}</button>
      {code && (
        <div className="space-y-1 rounded-lg border border-line p-3">
          <p>
            Send this to {code.bot ? <a className="underline" href={`https://t.me/${code.bot}?start=${code.code}`} target="_blank" rel="noreferrer">@{code.bot}</a> : "the Afterbuy bot"}:
          </p>
          <code className="block select-all rounded bg-black/40 px-2 py-1 font-mono">/start {code.code}</code>
          <p className="text-xs text-muted">Valid for 15 minutes.</p>
        </div>
      )}
      {err && <p className="text-sell">{err}</p>}
    </div>
  );
}
