import { describe, expect, it } from "vitest";
import { soldToken } from "./exitProof";

const bal = (owner: string, amount: string, mint = "M") => ({ mint, owner, uiTokenAmount: { amount } });
const base = { signers: ["me"], wallet: "me", mint: "M", pre: [bal("me", "100")], post: [bal("me", "40")], failed: false };

describe("soldToken", () => {
  it("accepts a sale, including one that closes the account", () => {
    expect(soldToken(base)).toBe(true);
    expect(soldToken({ ...base, post: [] })).toBe(true);
  });
  it("rejects someone else's transaction, a failed one, a buy, and a different token", () => {
    expect(soldToken({ ...base, signers: ["other"] })).toBe(false);
    expect(soldToken({ ...base, failed: true })).toBe(false);
    expect(soldToken({ ...base, post: [bal("me", "150")] })).toBe(false);
    expect(soldToken({ ...base, mint: "N" })).toBe(false);
  });
});
