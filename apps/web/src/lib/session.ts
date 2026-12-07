import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { authNonces } from "@afterbuy/core/db";
import { db } from "./db";
import { env } from "./env";

const SESSION = "ab_session";
const NONCE = "ab_nonce";
const key = () => new TextEncoder().encode(env().SESSION_SECRET);
const secure = () => env().NEXT_PUBLIC_APP_URL.startsWith("https://");

export interface Session {
  uid: string;
  wallet: string;
}

export async function createSession(s: Session) {
  const token = await new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(key());
  (await cookies()).set(SESSION, token, { httpOnly: true, sameSite: "lax", secure: secure(), path: "/", maxAge: 7 * 24 * 3600 });
}

export async function getSession(): Promise<Session | null> {
  const t = (await cookies()).get(SESSION)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, key());
    if (typeof payload.uid !== "string" || typeof payload.wallet !== "string") return null;
    return { uid: payload.uid, wallet: payload.wallet };
  } catch {
    return null;
  }
}

export async function clearSession() {
  (await cookies()).delete(SESSION);
}

export async function issueNonce(nonce: string) {
  const expiresAt = new Date(Date.now() + 10 * 60_000);
  await db().delete(authNonces).where(lt(authNonces.expiresAt, new Date()));
  await db().insert(authNonces).values({ nonce, expiresAt });
  const token = await new SignJWT({ nonce }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(key());
  (await cookies()).set(NONCE, token, { httpOnly: true, sameSite: "lax", secure: secure(), path: "/api/auth", maxAge: 600 });
}

export async function consumeNonce(): Promise<string | null> {
  const jar = await cookies();
  const t = jar.get(NONCE)?.value;
  jar.delete({ name: NONCE, path: "/api/auth" });
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, key());
    if (typeof payload.nonce !== "string") return null;
    // Single use: the row is deleted atomically; a replayed cookie finds nothing.
    const used = await db()
      .delete(authNonces)
      .where(and(eq(authNonces.nonce, payload.nonce), gt(authNonces.expiresAt, new Date())))
      .returning();
    return used.length ? payload.nonce : null;
  } catch {
    return null;
  }
}
