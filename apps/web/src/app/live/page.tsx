import type { Metadata } from "next";
import { LiveBoard } from "@/components/LiveBoard";
import { loadLive } from "@/lib/live";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Live watch · Afterbuy",
  description: "Long-tail Solana pools watched live on CoinGecko streams, every alert, and what the price did in the next hour.",
};

export default async function LivePage() {
  return <LiveBoard initial={await loadLive()} />;
}
