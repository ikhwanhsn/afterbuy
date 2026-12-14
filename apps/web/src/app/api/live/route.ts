import { errorResponse, json } from "@/lib/http";
import { loadLive } from "@/lib/live";

export const dynamic = "force-dynamic";

/** Public, read-only view of the watch board. Detector output and Afterbuy's own state, not a proxy of CoinGecko endpoints. */
export async function GET() {
  try {
    return json(await loadLive(), { headers: { "cache-control": "public, s-maxage=4, stale-while-revalidate=10" } });
  } catch (e) {
    return errorResponse(e);
  }
}
