import type { Metadata } from "next";
import Link from "next/link";
import { DISCLAIMER } from "@afterbuy/core";
import { Attribution } from "@/components/Attribution";
import { WalletProviders } from "@/components/WalletProviders";
import "./globals.css";

export const metadata: Metadata = {
  title: "Afterbuy: a real-time guardian for the Solana tokens you already hold",
  description: "Live CoinGecko on-chain streams watch your long-tail Solana tokens after you buy. Plain-language alerts, exact numbers, and a one-tap exit you sign yourself.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <WalletProviders>
          <header className="border-b border-line">
            <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
              <Link href="/" className="flex items-center gap-2 font-semibold">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icon.svg" alt="" width={24} height={24} />
                Afterbuy
              </Link>
              <div className="flex items-center gap-4 text-sm sm:gap-5 text-muted">
                <Link href="/live" className="hover:text-white">Live</Link>
                <Link href="/check" className="hover:text-white">Check<span className="hidden sm:inline"> a wallet</span></Link>
                <Link href="/replay" className="hover:text-white">Replay</Link>
                <Link href="/dashboard" className="hover:text-white">Dashboard</Link>
              </div>
            </nav>
          </header>
          <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
          <footer className="border-t border-line">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted">
              <Attribution />
              <Link href="/roadmap" className="hover:text-white">Roadmap</Link>
              <span>{DISCLAIMER}</span>
            </div>
          </footer>
        </WalletProviders>
      </body>
    </html>
  );
}
