import { errorResponse, json, requireSession } from "@/lib/http";
import { loadDashboard } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const s = await requireSession();
    return json(await loadDashboard(s));
  } catch (e) {
    return errorResponse(e);
  }
}
