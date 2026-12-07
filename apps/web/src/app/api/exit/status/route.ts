import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { alerts } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { errorResponse, json, requireSession } from "@/lib/http";
import { connection } from "@/lib/solana";

export const dynamic = "force-dynamic";

const Body = z.object({ signature: z.string().min(40).max(100), alertId: z.string().uuid().optional() });

export async function POST(req: Request) {
  try {
    const s = await requireSession();
    const b = Body.parse(await req.json());
    const st = await connection().getSignatureStatus(b.signature, { searchTransactionHistory: true });
    const v = st.value;
    const status = !v ? "pending" : v.err ? "failed" : v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized" ? "confirmed" : "pending";
    if (status === "confirmed" && b.alertId) {
      await db().update(alerts).set({ resolvedAt: new Date(), exitSignature: b.signature }).where(and(eq(alerts.id, b.alertId), eq(alerts.userId, s.uid)));
    }
    return json({ status, error: v?.err ? JSON.stringify(v.err) : null });
  } catch (e) {
    return errorResponse(e);
  }
}
