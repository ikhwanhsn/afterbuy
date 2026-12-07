import { randomBytes } from "node:crypto";
import { appUrl } from "@/lib/env";
import { errorResponse, json } from "@/lib/http";
import { issueNonce } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const nonce = randomBytes(16).toString("hex");
    await issueNonce(nonce);
    const url = new URL(appUrl());
    return json({ nonce, domain: url.host, uri: url.origin, issuedAt: new Date().toISOString() });
  } catch (e) {
    return errorResponse(e);
  }
}
