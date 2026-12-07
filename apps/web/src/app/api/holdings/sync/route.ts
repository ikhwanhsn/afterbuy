import { errorResponse, json, requireSession } from "@/lib/http";
import { syncHoldings } from "@/lib/holdings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const last = new Map<string, number>();

export async function POST() {
  try {
    const s = await requireSession();
    const prev = last.get(s.wallet) ?? 0;
    if (Date.now() - prev < 20_000) return json({ error: "Synced a moment ago; try again in a few seconds." }, 429);
    last.set(s.wallet, Date.now());
    const summary = await syncHoldings(s.uid, s.wallet);
    return json({ ok: true, summary });
  } catch (e) {
    return errorResponse(e);
  }
}
