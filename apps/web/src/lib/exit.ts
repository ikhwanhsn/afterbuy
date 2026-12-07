import "server-only";
import { cg, HttpError } from "./cg";
import { env } from "./env";
import { amountForPct, OUTPUTS, reviewQuote, type ExitReview, type OutputSymbol } from "./exitMath";
import { jupQuote, type JupQuote } from "./jupiter";
import { getAtaBalance } from "./solana";

export interface ExitQuote {
  mint: string;
  output: OutputSymbol;
  amountPct: number;
  review: ExitReview;
  route: Array<{ label: string; percent: number }>;
  cgEndpoint: string;
  cgAt: string;
  quotedAt: string;
  quote: JupQuote;
}

export async function buildExitQuote(p: { wallet: string; mint: string; amountPct: number; output: OutputSymbol; slippageBps?: number }): Promise<ExitQuote> {
  const out = OUTPUTS[p.output];
  if (p.mint === out.mint) throw new HttpError(400, "input and output are the same token");
  const bal = await getAtaBalance(p.wallet, p.mint);
  if (!bal || bal.raw === 0n) throw new HttpError(400, "No balance in this wallet's associated token account for that mint.");
  const amount = amountForPct(bal.raw, p.amountPct);
  if (amount === 0n) throw new HttpError(400, "Amount rounds to zero.");
  const slippageBps = p.slippageBps ?? env().EXIT_SLIPPAGE_BPS;
  const [quote, prices] = await Promise.all([
    jupQuote({ inputMint: p.mint, outputMint: out.mint, amount, slippageBps }),
    // A missing reference price is shown as a warning, not a blocker: the user can still exit.
    cg()
      .tokenPrices([p.mint, out.mint])
      .catch(() => ({ endpoint: "CoinGecko unavailable", receivedAt: new Date().toISOString(), data: {} as Record<string, { priceUsd: number | null }> })),
  ]);
  const review = reviewQuote({
    inAmountRaw: quote.inAmount,
    inDecimals: bal.decimals,
    outAmountRaw: quote.outAmount,
    otherAmountThresholdRaw: quote.otherAmountThreshold,
    outDecimals: out.decimals,
    priceImpactPct: quote.priceImpactPct,
    slippageBps: quote.slippageBps,
    cgInPriceUsd: prices.data[p.mint]?.priceUsd ?? null,
    cgOutPriceUsd: prices.data[out.mint]?.priceUsd ?? null,
  });
  return {
    mint: p.mint,
    output: p.output,
    amountPct: p.amountPct,
    review,
    route: quote.routePlan.map((r) => ({ label: r.swapInfo.label ?? "unknown", percent: r.percent })),
    cgEndpoint: prices.endpoint,
    cgAt: prices.receivedAt,
    quotedAt: new Date().toISOString(),
    quote,
  };
}
