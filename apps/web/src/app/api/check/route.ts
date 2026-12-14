import { z } from "zod";
import { checkWallet } from "@/lib/check";
import { errorResponse, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { isSolanaAddress } from "@/lib/siws";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ address: z.string().trim().refine(isSolanaAddress, "That is not a Solana address.") });

export async function POST(req: Request) {
  try {
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) return json({ error: "That is not a Solana address." }, 400);
    rateLimit(req, "check", 6);
    return json(await checkWallet(body.data.address));
  } catch (e) {
    return errorResponse(e);
  }
}
