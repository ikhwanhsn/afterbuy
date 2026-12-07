import { randomBytes } from "node:crypto";
import { telegramLinks } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { errorResponse, json, requireSession } from "@/lib/http";

export const dynamic = "force-dynamic";

/** One-time code; the user sends `/start <code>` to the bot (or opens the t.me deep link). */
export async function POST() {
  try {
    const s = await requireSession();
    const code = randomBytes(9).toString("base64url");
    const expires = new Date(Date.now() + 15 * 60_000);
    await db()
      .insert(telegramLinks)
      .values({ userId: s.uid, code, codeExpiresAt: expires })
      .onConflictDoUpdate({ target: telegramLinks.userId, set: { code, codeExpiresAt: expires } });
    return json({ code, expiresAt: expires.toISOString(), bot: process.env.NEXT_PUBLIC_TELEGRAM_BOT || null });
  } catch (e) {
    return errorResponse(e);
  }
}
