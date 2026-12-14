import "server-only";
import { computeExposure, skipReason, type Exposure } from "@afterbuy/core";
import { cg } from "./cg";
import { env } from "./env";
import { OUTPUTS, reviewQuote } from "./exitMath";
import { jupQuote } from "./jupiter";
import { getWalletTokens } from "./solana";

const MAX_TOKENS = 8;
const MAX_QUOTES = 5;

export interface CheckRow {
  mint: string;
  symbol: string | null;
  imageUrl: string | null;
  amount: number;
  valueUsd: number;
  pool: { address: string; name: string | null; dex: string | null; reserveUsd: number | null; buysM5: number | null; sellsM5: number | null } | null;
  exposure: Exposure | null;
  /** A real Jupiter quote for selling the whole position to USDC. Null when there is none; `noExit` says why. */
  exit: { outUsd: number; gapPct: number | null; priceImpactPct: number } | null;
  noExit: "no route" | "quote failed" | "not quoted" | null;
}

export interface CheckResult {
  address: string;
  tokens: number;
  longTail: number;
  rows: CheckRow[];
  quotedValueUsd: number;
  quotedOutUsd: number;
  at: string;
}

/** Read-only look at any wallet: public chain data, CoinGecko prices and pools, and what an exit would return right now. Nothing is stored. */
export async function checkWallet(address: string): Promise<CheckResult> {
  const tokens = await getWalletTokens(address);
  // Wallets can hold thousands of airdropped tokens; price a bounded number.
  const prices = await cg().tokenPrices(tokens.slice(0, 300).map((t) => t.mint), { includeMarketCap: true });
  const held = tokens
    .flatMap((t) => {
      const p = prices.data[t.mint];
      if (!p?.priceUsd || skipReason(t.mint, p.marketCapUsd, false)) return [];
      return [{ ...t, priceUsd: p.priceUsd, valueUsd: p.priceUsd * t.amount }];
    })
    .filter((t) => t.valueUsd >= 1)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const rows: CheckRow[] = await Promise.all(
    held.slice(0, MAX_TOKENS).map(async (t) => {
      const r = await cg().tokenPools(t.mint).catch(() => null);
      const main = r?.data.pools[0];
      const meta = r?.data.tokens.find((x) => x.address === t.mint);
      const base = main?.baseTokenAddress === t.mint;
      const tx = main?.transactionsM5;
      return {
        mint: t.mint,
        symbol: meta?.symbol ?? null,
        imageUrl: meta?.imageUrl ?? null,
        amount: t.amount,
        valueUsd: t.valueUsd,
        pool: main
          ? { address: main.address, name: main.name, dex: main.dex, reserveUsd: main.reserveUsd, buysM5: (base ? tx?.buys : tx?.sells) ?? null, sellsM5: (base ? tx?.sells : tx?.buys) ?? null }
          : null,
        exposure: computeExposure(t.amount, t.priceUsd, main?.reserveUsd ?? null, 2),
        exit: null,
        noExit: "not quoted",
      };
    }),
  );

  // One at a time: Jupiter's keyless limit is low, and a missing quote is shown as missing.
  for (const row of rows.slice(0, MAX_QUOTES)) {
    const t = held.find((h) => h.mint === row.mint)!;
    try {
      const q = await jupQuote({ inputMint: t.mint, outputMint: OUTPUTS.USDC.mint, amount: t.rawAmount, slippageBps: env().EXIT_SLIPPAGE_BPS });
      const r = reviewQuote({
        inAmountRaw: q.inAmount,
        inDecimals: t.decimals,
        outAmountRaw: q.outAmount,
        otherAmountThresholdRaw: q.otherAmountThreshold,
        outDecimals: OUTPUTS.USDC.decimals,
        priceImpactPct: q.priceImpactPct,
        slippageBps: q.slippageBps,
        cgInPriceUsd: t.priceUsd,
        cgOutPriceUsd: 1,
      });
      row.exit = { outUsd: r.expectedOutUi, gapPct: r.deviationPct, priceImpactPct: r.priceImpactPct };
      row.noExit = null;
    } catch (e) {
      // "No route" is a finding (Jupiter cannot sell this size); anything else is our failure and must not look like one.
      row.noExit = /route|not.?tradable|COULD_NOT_FIND/i.test(e instanceof Error ? e.message : "") ? "no route" : "quote failed";
    }
  }
  const quoted = rows.filter((r) => r.exit);
  return {
    address,
    tokens: tokens.length,
    longTail: held.length,
    rows,
    quotedValueUsd: quoted.reduce((s, r) => s + r.valueUsd, 0),
    quotedOutUsd: quoted.reduce((s, r) => s + r.exit!.outUsd, 0),
    at: new Date().toISOString(),
  };
}
