import { isDemoMode } from "@/lib/demo-mode";
import type { ProviderConfig } from "../types";

const SERVER_MANAGED_LOCAL_CONFIGS = new WeakSet<ProviderConfig>();

export function markServerManagedLocalConfig(config: ProviderConfig): void {
  SERVER_MANAGED_LOCAL_CONFIGS.add(config);
}

export function isServerManagedLocalConfig(config: ProviderConfig): boolean {
  return SERVER_MANAGED_LOCAL_CONFIGS.has(config);
}

function endpointOf(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || trimmed.includes("?") || trimmed.includes("#")) return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export interface ProviderCredentialInput {
  configApiKey?: string;
  configBaseUrl?: string;
  envApiKey?: string;
  envBaseUrl?: string;
  defaultBaseUrl: string;
  allowDefaultLocalhost?: boolean;
}

/**
 * A client key defaults to its provider, never to a server-only override.
 * A server key attaches only to its configured base URL (scheme, port and path).
 */
export function resolveProviderCredentialsWithHostPolicy(
  input: ProviderCredentialInput
): { apiKey: string | undefined; baseUrl: string; allowLocalhost: boolean } {
  const clientKey = input.configApiKey?.trim() || undefined;
  const clientBase = input.configBaseUrl?.trim() || undefined;
  const envKey = isDemoMode() ? undefined : input.envApiKey?.trim() || undefined;
  const envBase = isDemoMode() ? undefined : input.envBaseUrl?.trim() || undefined;
  const baseUrl = (clientBase || (!clientKey && envBase) || input.defaultBaseUrl).replace(/\/+$/, "");

  // A deployment key belongs to one endpoint, not the union of the official
  // origin and a deployment override. Include the path for multi-tenant relays.
  const trusted = endpointOf(envBase || input.defaultBaseUrl);
  const apiKey = clientKey || (trusted && endpointOf(baseUrl) === trusted ? envKey : undefined);

  // Only allow development loopback for server-configured local providers, never caller-selected URLs.
  const isServerLocal = !clientBase && (Boolean(envBase) || Boolean(input.allowDefaultLocalhost));
  const allowLocalhost = process.env.NODE_ENV !== "production" && isServerLocal;

  return { apiKey, baseUrl, allowLocalhost };
}

export function resolveProviderCredentials(
  input: ProviderCredentialInput
): { apiKey: string | undefined; baseUrl: string } {
  const { apiKey, baseUrl } = resolveProviderCredentialsWithHostPolicy(input);
  return { apiKey, baseUrl };
}
