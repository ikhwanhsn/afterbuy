import { and, eq } from "drizzle-orm";
import { VersionedTransaction } from "@solana/web3.js";
import { z } from "zod";
import { alerts } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { errorResponse, json, requireSession } from "@/lib/http";
import { connection } from "@/lib/solana";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ signedTx: z.string().max(4000), alertId: z.string().uuid().optional(), lastValidBlockHeight: z.number().int().optional() });

/**
 * Broadcasts a transaction the user already signed in their wallet (so the RPC key stays on the server).
 * We check the fee payer is the signed-in wallet; we cannot and do not sign anything.
 */
export async function POST(req: Request) {
  try {
    const s = await requireSession();
    const b = Body.parse(await req.json());
    const tx = VersionedTransaction.deserialize(Buffer.from(b.signedTx, "base64"));
    const payer = tx.message.staticAccountKeys[0]?.toBase58();
    if (payer !== s.wallet) return json({ error: "transaction fee payer is not your signed-in wallet" }, 400);
    const conn = connection();
    const signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    let status: "confirmed" | "failed" | "pending" = "pending";
    let error: string | null = null;
    try {
      const res = await Promise.race([
        conn.confirmTransaction(
          { signature, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: b.lastValidBlockHeight ?? (await conn.getBlockHeight()) + 150 },
          "confirmed",
        ),
        new Promise<null>((r) => setTimeout(() => r(null), 40_000)),
      ]);
      if (res) {
        status = res.value.err ? "failed" : "confirmed";
        if (res.value.err) error = JSON.stringify(res.value.err);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    if (status === "confirmed" && b.alertId) {
      await db().update(alerts).set({ resolvedAt: new Date(), exitSignature: signature }).where(and(eq(alerts.id, b.alertId), eq(alerts.userId, s.uid)));
    }
    return json({ signature, status, error, solscan: `https://solscan.io/tx/${signature}` });
  } catch (e) {
    return errorResponse(e);
  }
}
