import type { Metadata } from "next";
import Link from "next/link";
import { DISCLAIMER } from "@afterbuy/core";
import { Hanken_Grotesk, IBM_Plex_Mono } from "next/font/google";
import { Attribution } from "@/components/Attribution";
import { Nav } from "@/components/Nav";
import { WalletProviders } from "@/components/WalletProviders";
import "./globals.css";

const sans = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "Afterbuy: a real-time guardian for the Solana tokens you already hold",
  description: "Live CoinGecko on-chain streams watch your long-tail Solana tokens after you buy. Plain-language alerts, exact numbers, and a one-tap exit you sign yourself.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} data-scroll-behavior="smooth">
      <body className="min-h-screen font-sans antialiased">
        <WalletProviders>
          <div className="flex min-h-screen flex-col">
            <Nav />
            <main className="shell flex-1 py-10 md:py-14">{children}</main>
            <footer className="border-t border-line">
              <div className="shell flex flex-wrap items-center gap-x-8 gap-y-3 py-8 text-sm text-muted">
                <Attribution className="!text-sm" />
                <Link href="/roadmap" className="hover:text-fg">Roadmap</Link>
                <a href="https://github.com/ikhwanhsn/afterbuy" target="_blank" rel="noreferrer" className="hover:text-fg">Source code</a>
                <span className="md:ml-auto">{DISCLAIMER}</span>
              </div>
            </footer>
          </div>
        </WalletProviders>
      </body>
    </html>
  );
}
