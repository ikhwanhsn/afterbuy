"use client";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import bs58 from "bs58";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buildSignInMessage } from "@/lib/siws";

export function SignInButton({ signedInAs }: { signedInAs: string | null }) {
  const { publicKey, signMessage, connected } = useWallet();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const address = publicKey?.toBase58() ?? null;
  if (signedInAs && (!address || address === signedInAs)) {
    return (
      <div className="flex items-center gap-2">
        <button className="btn btn-primary" onClick={() => router.push("/dashboard")}>Open dashboard</button>
        <button
          className="btn btn-ghost"
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" });
            router.refresh();
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  async function signIn() {
    if (!address || !signMessage) {
      setErr("This wallet cannot sign messages.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const n = await (await fetch("/api/auth/nonce")).json();
      const message = buildSignInMessage({ domain: n.domain, address, nonce: n.nonce, issuedAt: n.issuedAt, uri: n.uri });
      const sig = await signMessage(new TextEncoder().encode(message));
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, message, signature: bs58.encode(sig) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "sign-in failed");
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <WalletMultiButton />
        {connected && (
          <button className="btn btn-primary" disabled={busy} onClick={signIn}>
            {busy ? "Check your wallet…" : "Sign in (no funds move)"}
          </button>
        )}
      </div>
      {err && <p className="text-sm text-sell">{err}</p>}
    </div>
  );
}
