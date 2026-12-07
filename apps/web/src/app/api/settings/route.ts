import { eq } from "drizzle-orm";
import { z } from "zod";
import { resolveThresholds } from "@afterbuy/core";
import { users } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { errorResponse, json, requireSession } from "@/lib/http";

export const dynamic = "force-dynamic";

const Body = z.object({
  lang: z.enum(["en", "id"]).optional(),
  includeLargeCaps: z.boolean().optional(),
  thresholds: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: Request) {
  try {
    const s = await requireSession();
    const b = Body.parse(await req.json());
    const set: Partial<typeof users.$inferInsert> = {};
    if (b.lang) set.lang = b.lang;
    if (b.includeLargeCaps !== undefined) set.includeLargeCaps = b.includeLargeCaps;
    if (b.thresholds) set.thresholds = resolveThresholds(b.thresholds);
    if (Object.keys(set).length) await db().update(users).set(set).where(eq(users.id, s.uid));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
