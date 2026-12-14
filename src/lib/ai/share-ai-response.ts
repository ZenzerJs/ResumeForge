import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readCookie } from "@/lib/security/auth-request";
import { getSessionCookieName } from "@/lib/security/session";
import type { ProviderConfig } from "./types";

type Pending = { credentials: Buffer; result: Promise<Response> };
const pending = new Map<string, Set<Pending>>();
const comparisonKey = randomBytes(32);

// Call only after authenticating, refreshing source data and checking any review digest.
// The operation version changes with the corresponding prompt contract.
export async function shareAiResponse(
  request: Request,
  viewer: string | undefined,
  operation: "qualitative-review:v1" | "generate-patches:v1" | "generate-alternate-patch:v1",
  config: ProviderConfig,
  fields: unknown,
  send: () => Promise<Response>,
): Promise<Response> {
  if (!viewer || !request.headers.has("cookie")) return send();
  const session = readCookie(request, getSessionCookieName());
  if (!session) return send();

  const { provider, model, baseUrl, apiKey } = config;
  if (baseUrl) {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      return send();
    }
    if (url.username || url.password || url.search || url.hash) return send();
  }
  const identity = createHash("sha256")
    .update(JSON.stringify([operation, viewer, provider, model, baseUrl, fields]))
    .digest("hex");

  // Credentials are neither part of the request identity nor retained in the map.
  // Compare only process-local, keyed tags while a matching call is outstanding.
  const credentials = createHmac("sha256", comparisonKey)
    .update(JSON.stringify([session, apiKey]))
    .digest();
  const group = pending.get(identity) ?? new Set<Pending>();
  for (const entry of group) {
    if (timingSafeEqual(entry.credentials, credentials)) {
      const shared = (await entry.result).clone();
      shared.headers.set("x-rf-coalesced", "1");
      return shared;
    }
  }

  const entry = { credentials, result: send() };
  group.add(entry);
  pending.set(identity, group);
  try {
    return await entry.result;
  } finally {
    group.delete(entry);
    if (!group.size) pending.delete(identity);
  }
}
