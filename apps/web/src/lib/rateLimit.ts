import "server-only";
import { HttpError } from "./cg";

const hits = new Map<string, number[]>();

/** Best effort, per server instance: enough to stop one visitor from draining the API budget. */
export function rateLimit(req: Request, name: string, max: number, windowMs = 60_000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${name}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, "Too many requests. Try again in a minute.");
  hits.set(key, [...recent, now]);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.at(-1)! > windowMs) hits.delete(k);
}
