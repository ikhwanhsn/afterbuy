// Telegram bot over the Bot API with long polling (no public webhook needed for the worker).
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { ATTRIBUTION_TEXT, DISCLAIMER, STATUS_LABEL, fmtUsd, fmtUtc, type Lang, type Status } from "@afterbuy/core";
import { alerts, holdings, telegramLinks, users, wallets, type Db } from "@afterbuy/core/db";
import { log } from "./log";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface AlertMessage {
  severity: Status;
  symbol: string;
  text: string;
  keyNumbers: string[];
  detectedAt: string;
  incidentUrl: string;
  exitUrl: string;
  blinkUrl: string | null;
  lang: Lang;
}

export function renderAlert(m: AlertMessage): { text: string; buttons: Array<{ text: string; url: string }> } {
  const en = m.lang === "en";
  const lines = [
    `<b>${STATUS_LABEL[m.lang][m.severity]} · ${escapeHtml(m.symbol)}</b>`,
    escapeHtml(m.text),
    "",
    ...m.keyNumbers.map((k) => `• ${escapeHtml(k)}`),
    "",
    `${en ? "Detected" : "Terdeteksi"}: ${fmtUtc(m.detectedAt)}`,
  ];
  const buttons: Array<{ text: string; url: string }> = [];
  const add = (text: string, url: string | null) => {
    if (!url) return;
    // Telegram only accepts public https URLs on inline buttons; fall back to text links locally.
    if (url.startsWith("https://")) buttons.push({ text, url });
    else lines.push(`${text}: ${escapeHtml(url)}`);
  };
  add(en ? "Open incident" : "Buka insiden", m.incidentUrl);
  add(en ? "Exit (review & sign)" : "Keluar (cek & tanda tangan)", m.exitUrl);
  add(en ? "Exit via Blink" : "Keluar via Blink", m.blinkUrl);
  lines.push("", `<i>${ATTRIBUTION_TEXT} · ${en ? DISCLAIMER : "Bukan nasihat keuangan. Afterbuy tidak pernah trading untuk Anda."}</i>`);
  return { text: lines.join("\n"), buttons };
}

export class TelegramBot {
  private offset = 0;
  private running = false;
  private api: string;

  constructor(
    token: string,
    private db: Db,
    private appUrl: string,
  ) {
    this.api = `https://api.telegram.org/bot${token}`;
  }

  private async call<T = unknown>(method: string, body: Record<string, unknown>, timeoutMs = 35_000): Promise<T> {
    const res = await fetch(`${this.api}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!json.ok) throw new Error(`telegram ${method}: ${json.description ?? res.status}`);
    return json.result;
  }

  async send(chatId: string, text: string, buttons: Array<{ text: string; url: string }> = []) {
    await this.call("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}),
    });
  }

  start() {
    this.running = true;
    void this.loop();
  }
  stop() {
    this.running = false;
  }

  private async loop() {
    let backoff = 1000;
    while (this.running) {
      try {
        const updates = await this.call<Array<{ update_id: number; message?: { chat: { id: number }; text?: string } }>>("getUpdates", {
          offset: this.offset,
          timeout: 25,
          allowed_updates: ["message"],
        });
        backoff = 1000;
        for (const u of updates) {
          this.offset = u.update_id + 1;
          if (u.message?.text) await this.onText(String(u.message.chat.id), u.message.text.trim()).catch((e) => log.warn("telegram command failed", e));
        }
      } catch (e) {
        log.warn("telegram poll error", e);
        await new Promise((r) => setTimeout(r, backoff));
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
  }

  private async linkFor(chatId: string) {
    const [link] = await this.db.select().from(telegramLinks).where(eq(telegramLinks.chatId, chatId)).limit(1);
    return link ?? null;
  }

  async onText(chatId: string, text: string) {
    const [cmdRaw, ...args] = text.split(/\s+/);
    const cmd = (cmdRaw ?? "").split("@")[0]!.toLowerCase();
    if (cmd === "/start") {
      const code = args[0];
      if (!code) return this.send(chatId, "Open your Afterbuy dashboard and press “Link Telegram” to get your code, then send /start &lt;code&gt;.");
      const [link] = await this.db
        .select()
        .from(telegramLinks)
        .where(and(eq(telegramLinks.code, code), gt(telegramLinks.codeExpiresAt, new Date())))
        .limit(1);
      if (!link) return this.send(chatId, "That code is invalid or expired. Generate a new one on the dashboard.");
      await this.db.update(telegramLinks).set({ chatId: null }).where(eq(telegramLinks.chatId, chatId));
      await this.db
        .update(telegramLinks)
        .set({ chatId, code: null, codeExpiresAt: null, active: true, linkedAt: new Date() })
        .where(eq(telegramLinks.id, link.id));
      return this.send(chatId, `Linked. You will get Afterbuy alerts here.\nCommands: /holdings, /mute &lt;token&gt; &lt;minutes&gt;, /lang en|id, /stop\n\n<i>${ATTRIBUTION_TEXT}</i>`);
    }
    const link = await this.linkFor(chatId);
    if (!link) return this.send(chatId, "This chat is not linked. Use “Link Telegram” on the Afterbuy dashboard.");
    const [user] = await this.db.select().from(users).where(eq(users.id, link.userId)).limit(1);
    const lang: Lang = user?.lang === "id" ? "id" : "en";

    if (cmd === "/stop") {
      await this.db.update(telegramLinks).set({ active: false }).where(eq(telegramLinks.id, link.id));
      return this.send(chatId, lang === "en" ? "Alerts paused. Send /start with a new code from the dashboard to resume, or use /resume." : "Alert dijeda. Kirim /resume untuk melanjutkan.");
    }
    if (cmd === "/resume") {
      await this.db.update(telegramLinks).set({ active: true }).where(eq(telegramLinks.id, link.id));
      return this.send(chatId, lang === "en" ? "Alerts resumed." : "Alert dilanjutkan.");
    }
    if (cmd === "/lang") {
      const l = args[0]?.toLowerCase();
      if (l !== "en" && l !== "id") return this.send(chatId, "Usage: /lang en|id");
      await this.db.update(users).set({ lang: l }).where(eq(users.id, link.userId));
      return this.send(chatId, l === "en" ? "Language set to English." : "Bahasa diatur ke Bahasa Indonesia.");
    }
    const rows = await this.db
      .select({ mint: holdings.mint, symbol: holdings.symbol, valueUsd: holdings.valueUsd, skipped: holdings.skippedReason })
      .from(holdings)
      .innerJoin(wallets, eq(wallets.id, holdings.walletId))
      .where(eq(wallets.userId, link.userId));
    if (cmd === "/mute") {
      const [tok, minStr] = args;
      const minutes = Number(minStr);
      const h = rows.find((r) => r.mint === tok || r.symbol?.toLowerCase() === tok?.toLowerCase());
      if (!h || !Number.isFinite(minutes) || minutes <= 0) return this.send(chatId, "Usage: /mute &lt;symbol or mint&gt; &lt;minutes&gt;");
      const until = new Date(Date.now() + Math.min(minutes, 7 * 24 * 60) * 60_000).toISOString();
      const mutes = { ...((link.mutes as Record<string, string>) ?? {}), [h.mint]: until };
      await this.db.update(telegramLinks).set({ mutes }).where(eq(telegramLinks.id, link.id));
      return this.send(chatId, `${escapeHtml(h.symbol ?? h.mint)} muted until ${fmtUtc(until)}.`);
    }
    if (cmd === "/holdings") {
      const watched = rows.filter((r) => !r.skipped);
      if (!watched.length) return this.send(chatId, lang === "en" ? "No watched holdings yet. Open the dashboard to sync your wallet." : "Belum ada token yang dipantau.");
      const since = new Date(Date.now() - 30 * 60_000);
      const recent = await this.db
        .select({ mint: alerts.mint, severity: alerts.severity })
        .from(alerts)
        .where(and(eq(alerts.userId, link.userId), gt(alerts.detectedAt, since), isNull(alerts.resolvedAt), inArray(alerts.mint, watched.map((w) => w.mint))))
        .orderBy(desc(alerts.detectedAt));
      const status = new Map<string, string>();
      for (const r of recent) if (!status.has(r.mint)) status.set(r.mint, r.severity);
      const lines = watched
        .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
        .slice(0, 25)
        .map((r) => `• ${escapeHtml(r.symbol ?? r.mint.slice(0, 6))}: ${fmtUsd(r.valueUsd)} · ${STATUS_LABEL[lang][(status.get(r.mint) as Status) ?? "ok"]}`);
      return this.send(chatId, `${lines.join("\n")}\n\n${this.appUrl}/dashboard\n<i>${ATTRIBUTION_TEXT}</i>`);
    }
    return this.send(chatId, "Commands: /holdings, /mute &lt;token&gt; &lt;minutes&gt;, /lang en|id, /stop, /resume");
  }
}
