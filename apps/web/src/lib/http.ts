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
  console.error(e instanceof Error ? e.message : e);
  return NextResponse.json({ error: e instanceof Error ? e.message : "internal error" }, { status: 500, headers });
}

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "sign in first");
  return s;
}
