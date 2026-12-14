import type { Metadata } from "next";
import { WalletCheck } from "@/components/WalletCheck";

export const metadata: Metadata = {
  title: "Check a wallet · Afterbuy",
  description: "Paste any Solana wallet to see its long-tail tokens, the pools behind them, and what selling would really return.",
};

export default function CheckPage() {
  return <WalletCheck />;
}
