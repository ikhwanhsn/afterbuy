// Telegram command handling against a real Postgres; outgoing messages are captured instead of sent.
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb, holdings, telegramLinks, users, wallets } from "@afterbuy/core/db";
import { TelegramBot } from "../telegram";

config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });

class CaptureBot extends TelegramBot {
  sent: string[] = [];
  override async send(_chatId: string, text: string) {
    this.sent.push(text);
  }
}

let userId = "";
afterAll(async () => {
  if (userId) await getDb().delete(users).where(eq(users.id, userId));
  await closeDb();
});

describe.skipIf(!process.env.DATABASE_URL)("Telegram commands", () => {
  it("links with a one-time code, then handles /lang, /mute, /holdings, /stop", async () => {
    const db = getDb();
    const [u] = await db.insert(users).values({}).returning();
    userId = u!.id;
    const [w] = await db.insert(wallets).values({ userId, address: `TgTestWallet${Date.now()}` }).returning();
    await db.insert(holdings).values({ walletId: w!.id, mint: "MintTg", symbol: "TGT", decimals: 6, amount: 10, rawAmount: "10000000", tokenProgram: "x", valueUsd: 12.5 });
    const code = `code${Date.now()}`;
    await db.insert(telegramLinks).values({ userId, code, codeExpiresAt: new Date(Date.now() + 60_000) });
    const bot = new CaptureBot("000:test", db, "http://localhost:3000");
    const chat = `chat${Date.now()}`;

    await bot.onText(chat, "/start wrongcode");
    expect(bot.sent.at(-1)).toContain("invalid or expired");
    await bot.onText(chat, `/start ${code}`);
    expect(bot.sent.at(-1)).toContain("Linked");
    const [link] = await db.select().from(telegramLinks).where(eq(telegramLinks.userId, userId));
    expect(link?.chatId).toBe(chat);
    expect(link?.code).toBeNull();

    await bot.onText(chat, "/lang id");
    expect((await db.select().from(users).where(eq(users.id, userId)))[0]!.lang).toBe("id");
    await bot.onText(chat, "/mute TGT 30");
    const [l2] = await db.select().from(telegramLinks).where(eq(telegramLinks.userId, userId));
    expect(Object.keys(l2!.mutes as object)).toEqual(["MintTg"]);
    await bot.onText(chat, "/holdings");
    expect(bot.sent.at(-1)).toContain("TGT: $12.5");
    expect(bot.sent.at(-1)).toContain("Data by Coingecko API");
    await bot.onText(chat, "/stop");
    expect((await db.select().from(telegramLinks).where(eq(telegramLinks.userId, userId)))[0]!.active).toBe(false);
  });
});
