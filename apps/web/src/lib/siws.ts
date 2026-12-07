// Sign-In With Solana: a human-readable message with a server nonce, signed by the wallet (ed25519).
import bs58 from "bs58";
import nacl from "tweetnacl";

export function buildSignInMessage(p: { domain: string; address: string; nonce: string; issuedAt: string; uri: string }): string {
  return [
    `${p.domain} wants you to sign in with your Solana account:`,
    p.address,
    "",
    "Sign in to Afterbuy to watch the tokens you hold. This signature proves you own the wallet. It does not move funds or approve any transaction.",
    "",
    `URI: ${p.uri}`,
    "Version: 1",
    "Chain ID: mainnet",
    `Nonce: ${p.nonce}`,
    `Issued At: ${p.issuedAt}`,
  ].join("\n");
}

export function parseSignInMessage(msg: string): { domain: string; address: string; nonce: string; issuedAt: string } | null {
  const lines = msg.split("\n");
  const m = /^(.+) wants you to sign in with your Solana account:$/.exec(lines[0] ?? "");
  const field = (k: string) => lines.find((l) => l.startsWith(`${k}: `))?.slice(k.length + 2);
  const nonce = field("Nonce");
  const issuedAt = field("Issued At");
  if (!m || !lines[1] || !nonce || !issuedAt) return null;
  return { domain: m[1]!, address: lines[1], nonce, issuedAt };
}

export function verifySignature(message: string, signatureB58: string, addressB58: string): boolean {
  try {
    const sig = bs58.decode(signatureB58);
    const pk = bs58.decode(addressB58);
    if (sig.length !== 64 || pk.length !== 32) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pk);
  } catch {
    return false;
  }
}

export function isSolanaAddress(a: string): boolean {
  try {
    return bs58.decode(a).length === 32;
  } catch {
    return false;
  }
}
