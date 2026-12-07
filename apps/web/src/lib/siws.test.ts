import bs58 from "bs58";
import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import { buildSignInMessage, parseSignInMessage, verifySignature } from "./siws";

describe("SIWS", () => {
  const kp = nacl.sign.keyPair();
  const address = bs58.encode(kp.publicKey);
  const msg = buildSignInMessage({ domain: "localhost:3000", address, nonce: "abc123", issuedAt: "2026-12-08T00:00:00.000Z", uri: "http://localhost:3000" });
  it("round-trips the message", () => {
    expect(parseSignInMessage(msg)).toEqual({ domain: "localhost:3000", address, nonce: "abc123", issuedAt: "2026-12-08T00:00:00.000Z" });
  });
  it("verifies a real ed25519 signature and rejects tampering", () => {
    const sig = bs58.encode(nacl.sign.detached(new TextEncoder().encode(msg), kp.secretKey));
    expect(verifySignature(msg, sig, address)).toBe(true);
    expect(verifySignature(msg.replace("abc123", "zzz"), sig, address)).toBe(false);
    expect(verifySignature(msg, sig, bs58.encode(nacl.sign.keyPair().publicKey))).toBe(false);
    expect(verifySignature(msg, "notbase58!", address)).toBe(false);
  });
});
