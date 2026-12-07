import "server-only";
import { HttpError } from "./cg";
import { env } from "./env";

// Jupiter Swap API v1: GET /quote, POST /swap (https://developers.jup.ag/docs/swap/v1/).
export interface JupQuote {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: Array<{ swapInfo: { ammKey: string; label?: string; inputMint: string; outputMint: string; inAmount: string; outAmount: string }; percent: number }>;
  [k: string]: unknown;
}

function headers(): HeadersInit {
  const h: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  if (env().JUPITER_API_KEY) h["x-api-key"] = env().JUPITER_API_KEY;
  return h;
}

export async function jupQuote(p: { inputMint: string; outputMint: string; amount: bigint; slippageBps: number }): Promise<JupQuote> {
  const qs = new URLSearchParams({
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    amount: p.amount.toString(),
    slippageBps: String(p.slippageBps),
    restrictIntermediateTokens: "true",
  });
  const res = await fetch(`${env().JUPITER_API_BASE.replace(/\/$/, "")}/quote?${qs}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const body = (await res.json().catch(() => ({}))) as JupQuote & { error?: string; errorCode?: string };
  if (!res.ok || body.error) throw new HttpError(502, `Jupiter quote failed: ${body.error ?? body.errorCode ?? res.status}`);
  return body;
}

export async function jupSwapTx(quote: JupQuote, userPublicKey: string): Promise<{ swapTransaction: string; lastValidBlockHeight: number; prioritizationFeeLamports?: number }> {
  const res = await fetch(`${env().JUPITER_API_BASE.replace(/\/$/, "")}/swap`, {
    method: "POST",
    headers: headers(),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: "high" } },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { swapTransaction?: string; lastValidBlockHeight?: number; prioritizationFeeLamports?: number; error?: string; simulationError?: unknown };
  if (!res.ok || !body.swapTransaction) throw new HttpError(502, `Jupiter swap build failed: ${body.error ?? res.status}`);
  return { swapTransaction: body.swapTransaction, lastValidBlockHeight: body.lastValidBlockHeight ?? 0, prioritizationFeeLamports: body.prioritizationFeeLamports };
}
