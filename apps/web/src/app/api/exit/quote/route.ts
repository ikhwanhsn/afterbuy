import { z } from "zod";
import { buildExitQuote } from "@/lib/exit";
import { errorResponse, json, requireSession } from "@/lib/http";
import { isSolanaAddress } from "@/lib/siws";

export const dynamic = "force-dynamic";

const Body = z.object({
  mint: z.string().refine(isSolanaAddress, "invalid mint"),
  amountPct: z.number().min(1).max(100),
  outputMint: z.enum(["USDC", "SOL"]).default("USDC"),
  slippageBps: z.number().int().min(10).max(5000).optional(),
});

export async function POST(req: Request) {
  try {
    const s = await requireSession();
    const b = Body.parse(await req.json());
    const q = await buildExitQuote({ wallet: s.wallet, mint: b.mint, amountPct: b.amountPct, output: b.outputMint, slippageBps: b.slippageBps });
    return json(q);
  } catch (e) {
    return errorResponse(e);
  }
}
