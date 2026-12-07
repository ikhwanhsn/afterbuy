import { describe, expect, it } from "vitest";
import type { AlertBundle } from "@afterbuy/core";
import { narrate } from "../alertWriter";
import { renderAlert } from "../telegram";

// Synthetic bundle for testing the narrator guardrails.
const bundle: AlertBundle = {
  token: { mint: "M", symbol: "TEST", name: "Test" },
  pool: { address: "P", name: "TEST / SOL", dex: "x" },
  severity: "warning",
  detectedAt: "2026-12-08T00:00:00.000Z",
  causeKnown: false,
  exposure: null,
  detectors: [
    { detector: "sellWave", fired: true, severity: "watch", metrics: { m5SellUsd: 5000, h1SellUsd: 6000, baselineM5SellUsd: 500, multipleOfBaseline: 10 }, thresholds: { multiple: 4, minSellUsd: 1000 }, evidenceRefs: [] },
  ],
};

const llm = (text: string) =>
  (async () => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 })) as unknown as typeof fetch;

describe("narrate", () => {
  it("uses the template when no LLM is configured", async () => {
    const n = await narrate(bundle, { apiKey: "", model: "" });
    expect(n.narrator).toBe("template");
    expect(n.en).toContain("$5,000");
  });
  it("accepts LLM text that only uses bundle numbers", async () => {
    const n = await narrate(bundle, { apiKey: "k", model: "m", fetchImpl: llm("TEST saw $5,000 of selling in 5 minutes, 10× the hourly average of $500. The cause is unknown.") });
    expect(n.narrator).toBe("llm:m");
  });
  it("falls back when the LLM invents a number", async () => {
    const n = await narrate(bundle, { apiKey: "k", model: "m", fetchImpl: llm("TEST dumped $80,000 and may drop 50% more.") });
    expect(n.narrator).toBe("template");
  });
  it("falls back on HTTP errors", async () => {
    const n = await narrate(bundle, { apiKey: "k", model: "m", fetchImpl: (async () => new Response("no", { status: 500 })) as unknown as typeof fetch });
    expect(n.narrator).toBe("template");
  });
});

describe("renderAlert", () => {
  it("adds attribution, UTC time, and only https buttons", () => {
    const r = renderAlert({ severity: "warning", symbol: "T<1>", text: "x", keyNumbers: ["a"], detectedAt: bundle.detectedAt, incidentUrl: "http://localhost:3000/incident/1", exitUrl: "https://a.b/dashboard?exit=1", blinkUrl: null, lang: "en" });
    expect(r.text).toContain("Data by Coingecko API");
    expect(r.text).toContain("2026-12-08 00:00:00 UTC");
    expect(r.text).toContain("T&lt;1&gt;");
    expect(r.text).toContain("http://localhost:3000/incident/1");
    expect(r.buttons).toEqual([{ text: "Exit (review & sign)", url: "https://a.b/dashboard?exit=1" }]);
  });
});
