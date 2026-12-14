import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  COINGECKO_API_KEY: z.string().min(1, "COINGECKO_API_KEY is required"),
  COINGECKO_REST_BASE: z.string().url().default("https://pro-api.coingecko.com/api/v3"),
  COINGECKO_WS_URL: z.string().default("wss://stream.coingecko.com/v1"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(""),
  LLM_PROVIDER: z.string().default("openrouter"),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  LLM_MODEL: z.string().optional().default(""),
  MAX_POOLS_PER_USER: z.coerce.number().int().positive().default(50),
  POOLS_PER_TOKEN: z.coerce.number().int().min(1).max(5).default(2),
  REST_POLL_SEC: z.coerce.number().int().min(15).default(60),
  RECORD_STREAM: z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1"),
  RECORDINGS_DIR: z.string().default("recordings/raw"),
  /** Sockets this worker may open (Analyst plan: 10 connections). */
  WS_MAX_SOCKETS: z.coerce.number().int().min(1).max(10).default(8),
  /** Size of the public watch board (0 turns it off). */
  PUBLIC_POOLS: z.coerce.number().int().min(0).max(200).default(40),
  WS_POOLS_PER_SOCKET: z.coerce.number().int().min(1).max(100).default(100),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid worker env: ${msg}`);
  }
  return parsed.data;
}
