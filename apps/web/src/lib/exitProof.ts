// Pure check that a confirmed transaction really is this wallet selling this token. Unit-tested.
export interface TokenBalance {
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string };
}

export function soldToken(p: { signers: string[]; wallet: string; mint: string; pre: TokenBalance[]; post: TokenBalance[]; failed: boolean }): boolean {
  if (p.failed || !p.signers.includes(p.wallet)) return false;
  const total = (bs: TokenBalance[]) => bs.filter((b) => b.mint === p.mint && b.owner === p.wallet).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  return total(p.post) < total(p.pre);
}
