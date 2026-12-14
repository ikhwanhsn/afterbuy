import "server-only";
import { and, eq } from "drizzle-orm";
import { alerts } from "@afterbuy/core/db";
import { db } from "./db";
import { soldToken } from "./exitProof";
import type { Session } from "./session";
import { connection } from "./solana";

/**
 * Marks an alert as exited only after reading the transaction from chain: it must be signed by the holder and lower
 * their balance of the alerted token. Incident pages are public, so a signature alone is not proof.
 */
export async function recordExit(alertId: string, s: Session, signature: string): Promise<boolean> {
  const mine = and(eq(alerts.id, alertId), eq(alerts.userId, s.uid));
  const [a] = await db().select({ mint: alerts.mint }).from(alerts).where(mine).limit(1);
  if (!a) return false;
  let tx = null;
  // The RPC can lag a moment behind the confirmation it just reported.
  for (let i = 0; i < 4 && !tx; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500));
    tx = await connection().getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
  }
  if (!tx?.meta) return false;
  const ok = soldToken({
    signers: tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey.toBase58()),
    wallet: s.wallet,
    mint: a.mint,
    pre: tx.meta.preTokenBalances ?? [],
    post: tx.meta.postTokenBalances ?? [],
    failed: !!tx.meta.err,
  });
  if (ok) await db().update(alerts).set({ resolvedAt: new Date(), exitSignature: signature }).where(mine);
  return ok;
}
