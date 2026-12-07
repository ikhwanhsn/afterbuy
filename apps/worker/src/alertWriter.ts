// The LLM only narrates. It gets the alert bundle and must use only its numbers.
// Output is checked by validateNarration; on any failure we use the deterministic template.
import { templateNarration, validateNarration, type AlertBundle, type Lang } from "@afterbuy/core";
import { log } from "./log";

export interface Narration {
  en: string;
  id: string;
  narrator: string;
}

const SYSTEM = `You write short risk alerts for someone who already holds a Solana token.
Rules:
- Write 2 to 4 short sentences in the requested language (en = English, id = Bahasa Indonesia).
- Use ONLY numbers that appear in the JSON bundle. Do not compute new numbers, do not round to new values beyond 1 decimal, do not add dates.
- Describe what the data shows. Never predict price, never tell the user to buy or sell, never give financial advice.
- Never invent a reason. If bundle.causeKnown is false, say the cause is unknown from the data.
- Plain text only. No markdown, no emojis.`;

export async function narrate(
  bundle: AlertBundle,
  cfg: { apiKey: string; model: string; fetchImpl?: typeof fetch },
): Promise<Narration> {
  const fallback = (why: string): Narration => {
    if (why) log.info(`narration fallback: ${why}`);
    return { en: templateNarration(bundle, "en"), id: templateNarration(bundle, "id"), narrator: "template" };
  };
  if (!cfg.apiKey || !cfg.model) return fallback("");
  try {
    const [en, id] = await Promise.all([ask(bundle, "en", cfg), ask(bundle, "id", cfg)]);
    const ven = validateNarration(en, bundle);
    const vid = validateNarration(id, bundle);
    return {
      en: ven.ok ? en : templateNarration(bundle, "en"),
      id: vid.ok ? id : templateNarration(bundle, "id"),
      narrator: ven.ok && vid.ok ? `llm:${cfg.model}` : ven.ok || vid.ok ? `mixed:${cfg.model}` : "template",
    };
  } catch (e) {
    return fallback((e as Error).message);
  }
}

async function ask(bundle: AlertBundle, lang: Lang, cfg: { apiKey: string; model: string; fetchImpl?: typeof fetch }): Promise<string> {
  const f = cfg.fetchImpl ?? fetch;
  const compact = {
    token: bundle.token.symbol ?? bundle.token.name,
    severity: bundle.severity,
    causeKnown: bundle.causeKnown,
    exposure: bundle.exposure,
    detectors: bundle.detectors.filter((d) => d.fired).map((d) => ({ detector: d.detector, metrics: d.metrics, thresholds: d.thresholds })),
  };
  const res = await f("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}`, "X-Title": "Afterbuy" },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0,
      max_tokens: 300,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: `Language: ${lang}\nBundle:\n${JSON.stringify(compact)}` },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = body.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("LLM empty response");
  return text.replace(/\s+/g, " ");
}
