import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import path from "node:path";

const root = path.join(import.meta.dirname, "../..");
// Monorepo: one .env at the repo root serves web and worker locally. On Vercel, env vars come from the project settings.
loadEnv({ path: path.join(root, ".env"), quiet: true });

const nextConfig: NextConfig = {
  transpilePackages: ["@afterbuy/core"],
  turbopack: { root },
  outputFileTracingRoot: root,
  // Curated real recordings ship with the deployment so /replay works on Vercel.
  outputFileTracingIncludes: { "/api/replay/**": ["../../recordings/incidents/**"], "/replay": ["../../recordings/incidents/**"] },
  poweredByHeader: false,
};

export default nextConfig;
