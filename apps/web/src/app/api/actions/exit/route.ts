// Solana Action (Blink) for one-tap exit from a Telegram alert. Builds the same Jupiter swap as the dashboard,
// only for the wallet the alert belongs to. The wallet shows and signs the transaction; we never sign.
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ATTRIBUTION_TEXT, STATUS_LABEL, fmtPct, fmtUsd, type Status } from "@afterbuy/core";
import { alerts } from "@afterbuy/core/db";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { buildExitQuote } from "@/lib/exit";
import { errorResponse } from "@/lib/http";
import { jupSwapTx } from "@/lib/jupiter";
import { isSolanaAddress } from "@/lib/siws";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  "Content-Type": "application/json",
};

const UUID = /^[0-9a-f-]{36}$/i;

async function loadAlert(req: Request) {
  const id = new URL(req.url).searchParams.get("alert") ?? "";
  if (!UUID.test(id)) return null;
  const [a] = await db().select().from(alerts).where(eq(alerts.id, id)).limit(1);
  // Public-board alerts belong to no wallet, so there is nothing to exit.
  return a?.walletAddress ? a : null;
}

const actionError = (message: string, status = 400) => NextResponse.json({ message }, { status, headers: ACTION_HEADERS });

export async function OPTIONS() {
  return new NextResponse(null, { headers: ACTION_HEADERS });
}

export async function GET(req: Request) {
  try {
    const a = await loadAlert(req);
    if (!a) return actionError("Alert not found", 404);
    const base = appUrl();
    const sym = a.symbol ?? a.mint.slice(0, 6);
    const href = (pct: number) => `${base}/api/actions/exit?alert=${a.id}&pct=${pct}`;
    return NextResponse.json(
      {
        type: "action",
        icon: `${base}/icon.svg`,
        title: `${STATUS_LABEL.en[a.severity as Status]}: exit ${sym} to USDC`,
        description: `${a.messageEn}\n\nYour wallet will show the Jupiter swap; review price impact before signing. ${ATTRIBUTION_TEXT}. Not financial advice.`,
        label: "Exit",
        disabled: !!a.resolvedAt,
        links: {
          actions: [
            { type: "transaction", label: "Sell 25%", href: href(25) },
            { type: "transaction", label: "Sell 50%", href: href(50) },
            { type: "transaction", label: "Sell 100%", href: href(100) },
          ],
        },
      },
      { headers: ACTION_HEADERS },
    );
  } catch (e) {
    return errorResponse(e, ACTION_HEADERS);
  }
}

export async function POST(req: Request) {
  try {
    const a = await loadAlert(req);
    if (!a) return actionError("Alert not found", 404);
    const pct = Number(new URL(req.url).searchParams.get("pct") ?? "100");
    if (![25, 50, 100].includes(pct)) return actionError("pct must be 25, 50 or 100");
    const body = (await req.json().catch(() => ({}))) as { account?: string };
    if (!body.account || !isSolanaAddress(body.account)) return actionError("Missing or invalid account");
    if (body.account !== a.walletAddress) return actionError("This exit link belongs to a different wallet.", 403);
    const q = await buildExitQuote({ wallet: body.account, mint: a.mint, amountPct: pct, output: "USDC" });
    const tx = await jupSwapTx(q.quote, body.account);
    const r = q.review;
    return NextResponse.json(
      {
        type: "transaction",
        transaction: tx.swapTransaction,
        message: `Selling ${pct}% for ≈${r.expectedOutUi.toFixed(2)} USDC (min ${r.minOutUi.toFixed(2)}). Price impact ${fmtPct(r.priceImpactPct, 2)}. CoinGecko value ${fmtUsd(r.cgInValueUsd)}${r.deviationPct != null ? `, quote deviation ${fmtPct(r.deviationPct, 2)}` : ""}.`,
      },
      { headers: ACTION_HEADERS },
    );
  } catch (e) {
    return errorResponse(e, ACTION_HEADERS);
  }
}
