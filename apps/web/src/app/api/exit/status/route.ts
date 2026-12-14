import { z } from "zod";
import { recordExit } from "@/lib/recordExit";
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
    if (status === "confirmed" && b.alertId) await recordExit(b.alertId, s, b.signature);
    return json({ status, error: v?.err ? JSON.stringify(v.err) : null });
  } catch (e) {
    return errorResponse(e);
  }
}
