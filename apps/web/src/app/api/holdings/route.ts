import { errorResponse, json, requireSession } from "@/lib/http";
import { loadDashboard } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const s = await requireSession();
    const d = await loadDashboard(s);
    return json({ holdings: d.holdings, attribution: "Data by Coingecko API" });
  } catch (e) {
    return errorResponse(e);
  }
}
