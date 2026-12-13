const PREFIX = "AFTERBUY_";
/** Harmless process basics kept from the host. Everything else must come in with the prefix. */
const KEEP = ["PATH", "HOME", "TMPDIR", "NODE_ENV", "TZ", "LANG"];

/** Environment for guest mode: AFTERBUY_FOO becomes FOO; all other host variables are dropped. */
export function guestEnv(host: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of KEEP) if (host[k] !== undefined) out[k] = host[k];
  for (const [k, v] of Object.entries(host)) {
    const name = k.startsWith(PREFIX) ? k.slice(PREFIX.length) : "";
    if (name && v !== undefined && v !== "") out[name] = v;
  }
  // The host owns the HTTP port.
  delete out.PORT;
  out.WORKER_GUEST = "1";
  return out;
}
