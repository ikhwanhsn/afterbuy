import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CoinGeckoError } from "@afterbuy/core/server";
import { HttpError } from "./cg";
import { getSession, type Session } from "./session";

export function json(data: unknown, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

export function errorResponse(e: unknown, headers?: HeadersInit) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers });
  if (e instanceof ZodError) return NextResponse.json({ error: "invalid request", issues: e.issues.map((i) => i.message) }, { status: 400, headers });
  if (e instanceof CoinGeckoError) return NextResponse.json({ error: `CoinGecko error ${e.status} on ${e.endpoint}` }, { status: 502, headers });
  // Log the root cause (Drizzle wraps driver errors as "Failed query"), never a connection string.
  console.error(describeError(e));
  return NextResponse.json({ error: "internal error" }, { status: 500, headers });
}

function describeError(e: unknown): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let i = 0; cur && i < 4; i++) {
    if (cur instanceof Error) {
      const code = (cur as { code?: unknown }).code;
      parts.push(`${cur.name}${code ? ` [${String(code)}]` : ""}: ${cur.message}`);
      cur = (cur as { cause?: unknown }).cause;
    } else {
      parts.push(String(cur));
      break;
    }
  }
  return parts.join(" <- caused by: ").replace(/postgres(ql)?:\/\/[^\s"']+/gi, "postgres://[redacted]");
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "sign in first");
  return s;
}
