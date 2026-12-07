import { eq } from "drizzle-orm";
import { z } from "zod";
import { users, wallets } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { errorResponse, json } from "@/lib/http";
import { consumeNonce, createSession } from "@/lib/session";
import { isSolanaAddress, parseSignInMessage, verifySignature } from "@/lib/siws";

export const dynamic = "force-dynamic";

const Body = z.object({ address: z.string(), message: z.string().max(2000), signature: z.string() });

export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json());
    if (!isSolanaAddress(body.address)) return json({ error: "invalid address" }, 400);
    const nonce = await consumeNonce();
    const parsed = parseSignInMessage(body.message);
    if (!nonce || !parsed) return json({ error: "nonce missing or expired; try again" }, 400);
    const host = new URL(appUrl()).host;
    const age = Date.now() - Date.parse(parsed.issuedAt);
    if (parsed.nonce !== nonce || parsed.address !== body.address || parsed.domain !== host || !(age >= -60_000 && age < 10 * 60_000)) {
      return json({ error: "sign-in message does not match this session" }, 400);
    }
    if (!verifySignature(body.message, body.signature, body.address)) return json({ error: "bad signature" }, 401);

    const d = db();
    let [w] = await d.select().from(wallets).where(eq(wallets.address, body.address)).limit(1);
    if (!w) {
      const [u] = await d.insert(users).values({}).returning();
      [w] = await d.insert(wallets).values({ userId: u!.id, address: body.address }).returning();
    } else {
      await d.update(wallets).set({ lastSignInAt: new Date() }).where(eq(wallets.id, w.id));
    }
    await createSession({ uid: w!.userId, wallet: body.address });
    return json({ ok: true, wallet: body.address });
  } catch (e) {
    return errorResponse(e);
  }
}
