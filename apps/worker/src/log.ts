// Tiny structured logger. Strips anything that looks like a secret before printing.
const SECRET_RE = /(x_cg_pro_api_key=)[^&\s"]+|(bot)\d+:[A-Za-z0-9_-]+|(Bearer\s+)[A-Za-z0-9._-]+/g;

function scrub(s: string): string {
  return s.replace(SECRET_RE, (_m, a, b, c) => `${a ?? b ?? c}[redacted]`);
}

function out(level: string, msg: string, extra?: unknown) {
  const line = `${new Date().toISOString()} ${level} ${msg}${extra !== undefined ? " " + (extra instanceof Error ? extra.message : JSON.stringify(extra)) : ""}`;
  (level === "ERROR" ? console.error : console.log)(scrub(line));
}

export const log = {
  info: (m: string, e?: unknown) => out("INFO", m, e),
  warn: (m: string, e?: unknown) => out("WARN", m, e),
  error: (m: string, e?: unknown) => out("ERROR", m, e),
};
export { scrub };
