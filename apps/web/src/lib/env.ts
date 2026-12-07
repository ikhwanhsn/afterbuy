import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  COINGECKO_API_KEY: z.string().default(""),
  COINGECKO_REST_BASE: z.string().default("https://pro-api.coingecko.com/api/v3"),
  SOLANA_RPC_URL: z.string().default("https://api.mainnet-beta.solana.com"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  JUPITER_API_BASE: z.string().default("https://api.jup.ag/swap/v1"),
  JUPITER_API_KEY: z.string().default(""),
  EXIT_SLIPPAGE_BPS: z.coerce.number().int().min(1).max(5000).default(300),
  MAX_POOLS_PER_USER: z.coerce.number().int().positive().default(50),
  POOLS_PER_TOKEN: z.coerce.number().int().min(1).max(5).default(2),
});

let cached: z.infer<typeof schema> | null = null;
export function env() {
  if (!cached) {
    const p = schema.safeParse(process.env);
    if (!p.success) throw new Error(`Invalid web env: ${p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    cached = p.data;
  }
  return cached;
}
export const appUrl = () => env().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
