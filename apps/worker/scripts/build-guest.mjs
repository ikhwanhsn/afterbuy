// Builds the guest worker: one self-contained ESM file plus the SQL migrations.
// Usage: pnpm --filter @afterbuy/worker build:guest [outDir]
import { build } from "esbuild";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const worker = path.resolve(here, "..");
const out = path.resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2] ?? path.join(worker, "dist/guest"));
const git = (args) => execSync(`git ${args}`, { cwd: worker }).toString().trim();

fs.mkdirSync(out, { recursive: true });
await build({
  entryPoints: [path.join(worker, "src/guest.ts")],
  outfile: path.join(out, "worker.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  legalComments: "none",
  external: ["bufferutil", "utf-8-validate"],
  // CommonJS dependencies (ws) need require() inside an ES module.
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});
fs.rmSync(path.join(out, "drizzle"), { recursive: true, force: true });
fs.cpSync(path.resolve(worker, "../../packages/core/drizzle"), path.join(out, "drizzle"), { recursive: true });
const info = { repo: "https://github.com/ikhwanhsn/afterbuy", commit: git("rev-parse HEAD"), dirty: git("status --porcelain") !== "" };
fs.writeFileSync(path.join(out, "BUILD_INFO.json"), JSON.stringify(info, null, 2) + "\n");
console.log(`guest worker built: ${out} (${(fs.statSync(path.join(out, "worker.mjs")).size / 1024).toFixed(0)} KB, ${info.commit.slice(0, 7)}${info.dirty ? "+dirty" : ""})`);
