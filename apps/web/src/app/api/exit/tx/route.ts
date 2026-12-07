import { z } from "zod";
import { errorResponse, json, requireSession } from "@/lib/http";
import { jupSwapTx, type JupQuote } from "@/lib/jupiter";

export const dynamic = "force-dynamic";

const Body = z.object({ quote: z.record(z.string(), z.unknown()) });

/** Builds the unsigned swap transaction for the signed-in wallet. The server never signs. */
export async function POST(req: Request) {
  try {
    const s = await requireSession();
    const b = Body.parse(await req.json());
    const q = b.quote as unknown as JupQuote;
    if (typeof q.inputMint !== "string" || typeof q.outAmount !== "string" || !Array.isArray(q.routePlan)) return json({ error: "invalid quote" }, 400);
    const tx = await jupSwapTx(q, s.wallet);
    return json(tx);
  } catch (e) {
    return errorResponse(e);
  }
}
