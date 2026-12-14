import type { AlertBundle, DetectorId, DetectorResult, Exposure, Lang, Status } from "./types";

export const ATTRIBUTION_TEXT = "Data by Coingecko API";
export const ATTRIBUTION_URL = "https://www.coingecko.com/en/api/";
export const DISCLAIMER = "Not financial advice. Afterbuy never trades for you.";

export function fmtUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (a >= 10_000) return `$${(v / 1000).toFixed(1)}K`;
  if (a >= 1) return `$${v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
  if (a === 0) return "$0";
  return `$${Number(v.toPrecision(4))}`;
}

export function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return v.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "–";
  return `${v.toFixed(digits)}%`;
}

/** "2026-12-08 14:03:12 UTC" */
export function fmtUtc(at: string | number | Date): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

export function truncateAddress(a: string, n = 4): string {
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}

export function computeExposure(balance: number, priceUsd: number | null, reserveUsd: number | null, warnPct: number): Exposure | null {
  if (priceUsd == null || reserveUsd == null || reserveUsd <= 0) return null;
  const positionUsd = balance * priceUsd;
  const shareOfLiquidityPct = (positionUsd / reserveUsd) * 100;
  return { positionUsd, poolReserveUsd: reserveUsd, shareOfLiquidityPct, largeVsLiquidity: shareOfLiquidityPct >= warnPct };
}

export const DETECTOR_LABEL: Record<Lang, Record<DetectorId, string>> = {
  en: {
    sellTakeover: "Sellers taking over",
    sellWave: "Sudden sell wave",
    priceBreakdown: "Price breaking down",
    liquidityLeaving: "Liquidity leaving",
    holderExit: "Top holder exiting",
  },
  id: {
    sellTakeover: "Penjual mengambil alih",
    sellWave: "Gelombang jual mendadak",
    priceBreakdown: "Harga anjlok",
    liquidityLeaving: "Likuiditas ditarik",
    holderExit: "Holder besar keluar",
  },
};

export const STATUS_LABEL: Record<Lang, Record<Status, string>> = {
  en: { ok: "OK", watch: "WATCH", warning: "WARNING", "exit-now": "EXIT NOW" },
  id: { ok: "AMAN", watch: "PANTAU", warning: "PERINGATAN", "exit-now": "KELUAR SEKARANG" },
};

/** One plain sentence per fired detector, numbers straight from metrics. */
export function detectorSentence(r: DetectorResult, lang: Lang, symbol: string): string {
  const m = r.metrics;
  const t = r.thresholds;
  const en = lang === "en";
  switch (r.detector) {
    case "sellTakeover":
      return en
        ? `In the last 5 minutes ${fmtNum(m.m5Sellers, 0)} sellers sold ${fmtUsd(m.m5SellUsd)} of ${symbol} against ${fmtUsd(m.m5BuyUsd)} bought${m.sellBuyRatio != null ? ` (${fmtNum(m.sellBuyRatio)}× more selling, threshold ${fmtNum(t.ratio)}×)` : ""}.`
        : `Dalam 5 menit terakhir ${fmtNum(m.m5Sellers, 0)} penjual menjual ${symbol} senilai ${fmtUsd(m.m5SellUsd)}, sementara pembelian hanya ${fmtUsd(m.m5BuyUsd)}${m.sellBuyRatio != null ? ` (${fmtNum(m.sellBuyRatio)}× lebih banyak jual, ambang ${fmtNum(t.ratio)}×)` : ""}.`;
    case "sellWave":
      return en
        ? `5-minute sell volume of ${fmtUsd(m.m5SellUsd)} is ${m.multipleOfBaseline != null ? `${fmtNum(m.multipleOfBaseline)}×` : "far above"} the last hour's 5-minute average of ${fmtUsd(m.baselineM5SellUsd)}.`
        : `Volume jual 5 menit ${fmtUsd(m.m5SellUsd)}, ${m.multipleOfBaseline != null ? `${fmtNum(m.multipleOfBaseline)}×` : "jauh di atas"} rata-rata 5 menit dalam 1 jam terakhir (${fmtUsd(m.baselineM5SellUsd)}).`;
    case "priceBreakdown":
      return en
        ? `Price fell ${fmtPct(m.priceDropPct)} from ${fmtUsd(m.peakPriceUsd)} to ${fmtUsd(m.lastPriceUsd)} within ${fmtNum(m.minutesSincePeak, 1)} minutes.`
        : `Harga turun ${fmtPct(m.priceDropPct)} dari ${fmtUsd(m.peakPriceUsd)} ke ${fmtUsd(m.lastPriceUsd)} dalam ${fmtNum(m.minutesSincePeak, 1)} menit.`;
    case "liquidityLeaving":
      return (m.removeEvents ?? 0) > 0
        ? en
          ? `${fmtNum(m.removeEvents, 0)} remove-liquidity event(s) took out ${fmtUsd(m.removedUsd)}; pool liquidity is now ${fmtUsd(m.lastReserveUsd)} (down ${fmtPct(m.reserveDropPct)}).`
          : `${fmtNum(m.removeEvents, 0)} penarikan likuiditas senilai ${fmtUsd(m.removedUsd)}; likuiditas pool kini ${fmtUsd(m.lastReserveUsd)} (turun ${fmtPct(m.reserveDropPct)}).`
        : en
          ? `Pool liquidity fell ${fmtPct(m.reserveDropPct)} from ${fmtUsd(m.peakReserveUsd)} to ${fmtUsd(m.lastReserveUsd)}.`
          : `Likuiditas pool turun ${fmtPct(m.reserveDropPct)} dari ${fmtUsd(m.peakReserveUsd)} ke ${fmtUsd(m.lastReserveUsd)}.`;
    case "holderExit":
      return en
        ? `Top holder #${fmtNum(m.holderRank, 0)} cut their balance by ${m.holderDropIsLowerBound ? "at least " : ""}${fmtPct(m.holderDropPct)} between snapshots ${fmtNum(m.minutesBetweenSnapshots, 0)} minutes apart.`
        : `Holder teratas #${fmtNum(m.holderRank, 0)} mengurangi saldonya ${m.holderDropIsLowerBound ? "minimal " : ""}${fmtPct(m.holderDropPct)} antara dua snapshot berjarak ${fmtNum(m.minutesBetweenSnapshots, 0)} menit.`;
  }
}

/** Deterministic fallback narration. Always passes the validator because it only formats bundle numbers. */
export function templateNarration(b: AlertBundle, lang: Lang): string {
  const symbol = b.token.symbol ?? "this token";
  const fired = b.detectors.filter((d) => d.fired);
  const parts = fired.slice(0, 3).map((d) => detectorSentence(d, lang, symbol));
  const flow = fired.slice(0, 3).reduce((last, d, i) => (d.metrics.netSellPctOfPool != null ? i : last), -1);
  if (flow >= 0) {
    const m = fired[flow]!.metrics;
    parts[flow] += lang === "en" ? ` Net selling of ${fmtUsd(m.netSellUsd)} is ${fmtPct(m.netSellPctOfPool, 2)} of the pool's liquidity.` : ` Jual bersih ${fmtUsd(m.netSellUsd)} setara ${fmtPct(m.netSellPctOfPool, 2)} likuiditas pool.`;
  }
  if (b.exposure) {
    parts.push(
      lang === "en"
        ? `Your position is about ${fmtUsd(b.exposure.positionUsd)}, ${fmtPct(b.exposure.shareOfLiquidityPct, 2)} of the pool's liquidity${b.exposure.largeVsLiquidity ? ", so exiting will move the price" : ""}.`
        : `Posisi Anda sekitar ${fmtUsd(b.exposure.positionUsd)}, ${fmtPct(b.exposure.shareOfLiquidityPct, 2)} dari likuiditas pool${b.exposure.largeVsLiquidity ? ", jadi keluar akan menggerakkan harga" : ""}.`,
    );
  }
  if (!b.causeKnown && parts.length < 4) parts.push(lang === "en" ? "CoinGecko data shows no clear cause." : "Data CoinGecko tidak menunjukkan penyebab yang jelas.");
  return parts.slice(0, 4).join(" ");
}

// ---------- number validator ----------

/** Every number a narration may quote: metrics, thresholds, exposure, and their common display forms. */
export function allowedNumbers(b: AlertBundle): number[] {
  const out: number[] = [];
  const add = (v: number | null | undefined) => {
    if (v == null || !Number.isFinite(v)) return;
    out.push(v);
  };
  for (const d of b.detectors) {
    for (const v of Object.values(d.metrics)) add(v);
    for (const v of Object.values(d.thresholds)) add(v);
  }
  if (b.exposure) {
    add(b.exposure.positionUsd);
    add(b.exposure.poolReserveUsd);
    add(b.exposure.shareOfLiquidityPct);
  }
  // windows the detectors are defined on
  for (const w of [0, 5, 15, 30, 1, 24, 10]) add(w);
  return out;
}

/** Pull numbers out of text, honouring K/M suffixes and thousands separators ("1,234" or Indonesian "1.234"). */
export function extractNumbers(text: string): number[] {
  const out: number[] = [];
  // strip things that are not quantities: ranks like #3 are numbers too, keep them.
  const re = /(\d[\d.,]*)(\s?[kKmMbB](?![a-zA-Z]))?/g;
  for (const m of text.matchAll(re)) {
    let raw = m[1]!.replace(/[.,]$/, "");
    // decide decimal separator: if both present, last one is decimal
    const lastDot = raw.lastIndexOf(".");
    const lastComma = raw.lastIndexOf(",");
    if (lastDot >= 0 && lastComma >= 0) {
      raw = lastDot > lastComma ? raw.replace(/,/g, "") : raw.replace(/\./g, "").replace(",", ".");
    } else if (lastComma >= 0) {
      // "1,234" thousands vs "1,5" decimal
      raw = /,\d{3}(,|$)/.test(raw) ? raw.replace(/,/g, "") : raw.replace(",", ".");
    } else if ((raw.match(/\./g) ?? []).length > 1) {
      raw = raw.replace(/\./g, "");
    }
    let v = Number(raw);
    if (!Number.isFinite(v)) continue;
    const suf = m[2]?.trim().toLowerCase();
    if (suf === "k") v *= 1e3;
    else if (suf === "m") v *= 1e6;
    else if (suf === "b") v *= 1e9;
    out.push(v);
  }
  return out;
}

/** A quoted number matches an allowed one if it is within 1% relative or the display rounding. */
export function numberAllowed(v: number, allowed: number[]): boolean {
  return allowed.some((a) => {
    if (a === v) return true;
    const tol = Math.max(Math.abs(a) * 0.01, Math.abs(a) >= 1 ? 0.051 : Math.abs(a) * 0.01);
    return Math.abs(a - v) <= tol;
  });
}

export function validateNarration(text: string, b: AlertBundle): { ok: boolean; offending: number[] } {
  const allowed = allowedNumbers(b);
  // Token symbols and names can contain digits (e.g. "PEPE2"); they are not quantities.
  let scrubbed = text;
  for (const s of [b.token.symbol, b.token.name, b.pool.name]) if (s) scrubbed = scrubbed.split(s).join(" ");
  const offending = extractNumbers(scrubbed).filter((v) => !numberAllowed(v, allowed));
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim()).length;
  const banned = /(will (rise|fall|pump|dump|recover)|should (sell|buy)|we recommend|financial advice|akan (naik|turun)|sebaiknya (jual|beli))/i;
  return { ok: offending.length === 0 && sentences >= 1 && sentences <= 4 && !banned.test(text), offending };
}
