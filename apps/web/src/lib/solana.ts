import "server-only";
import { Connection, PublicKey, type ParsedAccountData } from "@solana/web3.js";
import { env } from "./env";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022_PROGRAM = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

const g = globalThis as unknown as { __conn?: Connection };
export function connection(): Connection {
  g.__conn ??= new Connection(env().SOLANA_RPC_URL, "confirmed");
  return g.__conn;
}

export interface RpcHolding {
  mint: string;
  decimals: number;
  rawAmount: bigint;
  amount: number;
  tokenProgram: string;
}

/** All SPL Token and Token-2022 balances of a wallet, summed per mint, non-zero only. */
export async function getWalletTokens(owner: string): Promise<RpcHolding[]> {
  const pk = new PublicKey(owner);
  const conn = connection();
  const [a, b] = await Promise.all([
    conn.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_PROGRAM }),
    conn.getParsedTokenAccountsByOwner(pk, { programId: TOKEN_2022_PROGRAM }),
  ]);
  const byMint = new Map<string, RpcHolding>();
  for (const [list, program] of [
    [a.value, TOKEN_PROGRAM],
    [b.value, TOKEN_2022_PROGRAM],
  ] as const) {
    for (const acc of list) {
      const info = (acc.account.data as ParsedAccountData).parsed?.info as
        | { mint: string; tokenAmount: { amount: string; decimals: number } }
        | undefined;
      if (!info) continue;
      const raw = BigInt(info.tokenAmount.amount);
      if (raw === 0n) continue;
      const prev = byMint.get(info.mint);
      const total = (prev?.rawAmount ?? 0n) + raw;
      byMint.set(info.mint, {
        mint: info.mint,
        decimals: info.tokenAmount.decimals,
        rawAmount: total,
        amount: Number(total) / 10 ** info.tokenAmount.decimals,
        tokenProgram: program.toBase58(),
      });
    }
  }
  return [...byMint.values()];
}

/** Balance of the wallet's associated token account for a mint (the account Jupiter swaps from). */
export async function getAtaBalance(owner: string, mint: string): Promise<{ raw: bigint; decimals: number; tokenProgram: string } | null> {
  const ownerPk = new PublicKey(owner);
  const mintPk = new PublicKey(mint);
  const conn = connection();
  const mintInfo = await conn.getAccountInfo(mintPk);
  if (!mintInfo) return null;
  const program = mintInfo.owner;
  const [ata] = PublicKey.findProgramAddressSync([ownerPk.toBuffer(), program.toBuffer(), mintPk.toBuffer()], ATA_PROGRAM);
  try {
    const bal = await conn.getTokenAccountBalance(ata);
    return { raw: BigInt(bal.value.amount), decimals: bal.value.decimals, tokenProgram: program.toBase58() };
  } catch {
    return { raw: 0n, decimals: 0, tokenProgram: program.toBase58() };
  }
}
