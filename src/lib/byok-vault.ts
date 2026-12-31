/**
 * Browser-native Web Crypto API (AES-GCM) encrypted vault for BYOK API keys.
 * Keys stay in tab memory by default. Only explicit account-level opt-in writes
 * a non-extractable AES-GCM CryptoKey and its ciphertext to IndexedDB.
 */

import { DEFAULT_MODELS, normalizeGeminiModel } from "@/lib/ai/model-defaults";

export { DEFAULT_MODELS };

export type ByokProvider = "gemini" | "openai" | "anthropic" | "groq" | "ollama" | "custom";

// Never open the unscoped v1 database or auto-adopt credentials from it.
const VAULT_DB_NAME = "resumeforge-byok-vault-scoped-v2";
const VAULT_DB_VERSION = 1;
const STORE_SECRETS = "secrets";

const SETTINGS_PREFIX = "resumeforge_ai_settings:v2:";
const LOCK_MARKER = "resumeforge:byok-session-boundary";
export const VAULT_LOCK_EVENT = "resumeforge:byok-lock";

export const BYOK_UPDATED_EVENT = "resumeforge:byok-updated";

const PROVIDERS_WITH_BASE_URL = new Set<string>(["openai", "ollama", "custom"]);

export function providerSupportsBaseUrl(provider: string): boolean {
  return PROVIDERS_WITH_BASE_URL.has(provider.trim().toLowerCase());
}

export interface StoredAiSettings {
  provider?: string;
  model?: string;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  verifiedProviders?: Record<string, boolean>;
}

const KNOWN_PROVIDERS: readonly ByokProvider[] = [
  "gemini",
  "openai",
  "anthropic",
  "groq",
  "ollama",
  "custom",
];

interface VaultSecretRecord {
  provider: string;
  endpoint: string;
  key: CryptoKey;
  payload: string;
  revision: string;
}

type VaultScope = { owner: string; generation: number; marker: string };
let owner: string | null = null;
let generation = 0;
let loggingOut = false;
let pendingScope: { generation: number; marker: string; result: Promise<VaultScope | null> } | null = null;
let listenerWindow: Window | undefined;
const memorySecrets = new Map<string, { endpoint: string; value: string; revision: string }>();
function resetSecrets() {
  owner = null;
  pendingScope = null;
  generation++;
  memorySecrets.clear();
}
export function __resetByokVaultForTests() {
  resetSecrets();
  loggingOut = false;
}
function syncLock() {
  resetSecrets();
  window.dispatchEvent?.(new Event(VAULT_LOCK_EVENT));
}
function ensureListeners() {
  if (listenerWindow === window || !window.addEventListener) return;
  listenerWindow = window;
  window.addEventListener("storage", (e) => {
    if (e.key === LOCK_MARKER || e.key === null) syncLock();
  });
  window.addEventListener("pagehide", syncLock);
  window.addEventListener("resumeforge:session-updated", syncLock);
}
function readMarker(key: string) {
  try { return getLocalStorage()?.getItem(key) || ""; } catch { return ""; }
}
export function lockForLogout(pending: boolean) {
  loggingOut = pending;
  syncLock();
  try {
    getLocalStorage()?.setItem(LOCK_MARKER, (pending ? "logout:" : "done:") + Date.now() + ":" + crypto.randomUUID());
  } catch { /* Authentication is still checked before every secret use. */ }
}
// Only the session endpoint establishes ownership, never persisted settings or the UI cache.
function currentScope(): Promise<VaultScope | null> {
  if (!isBrowser() || loggingOut) return Promise.resolve(null);
  const marker = readMarker(LOCK_MARKER);
  if (pendingScope && pendingScope.generation === generation && pendingScope.marker === marker) return pendingScope.result;
  const result = verifyScope();
  pendingScope = { generation, marker, result };
  void result.finally(() => { if (pendingScope?.result === result) pendingScope = null; });
  return result;
}
async function verifyScope(): Promise<VaultScope | null> {
  if (!isBrowser() || loggingOut) return null;
  ensureListeners();
  const before = generation;
  const marker = readMarker(LOCK_MARKER);
  // An interrupted logout must not permanently strand the browser. A fresh
  // server decision is still mandatory once this short cross-tab lease expires.
  if (marker.startsWith("logout:") && Date.now() - Number(marker.split(":")[1]) < 30_000) return null;
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store", credentials: "same-origin", redirect: "error" });
    const data = res.ok ? await res.json() : null;
    if (before !== generation || readMarker(LOCK_MARKER) !== marker || loggingOut) return null;
    const next = !data || data.success === false || data.error ? null : typeof data?.data?.id === "string" && data.data.id && data.guest !== true
      ? "account:" + data.data.id
      : data?.guest === true && data.data === null ? "guest" : null;
    if (next !== owner) {
      const previous = owner;
      if (previous) resetSecrets();
      owner = next;
      if (previous && window.dispatchEvent) window.dispatchEvent(new Event(VAULT_LOCK_EVENT));
    }
    return next ? { owner: next, generation, marker } : null;
  } catch {
    if (generation === before) resetSecrets();
    return null;
  }
}
function unchanged(scope: VaultScope) {
  return !loggingOut && scope.owner === owner && scope.generation === generation &&
    scope.marker === readMarker(LOCK_MARKER);
}
export function settingsStorageKey(expectedOwner?: string) {
  return owner && (!expectedOwner || owner === expectedOwner) ? SETTINGS_PREFIX + owner : null;
}
function boundEndpoint(provider: string, url = ""): string | null {
  if (!KNOWN_PROVIDERS.includes(provider as ByokProvider)) return null;
  if (!providerSupportsBaseUrl(provider)) return url.trim() ? null : "default";
  const input = url.trim();
  if (!input) return provider === "custom" ? null : "default";
  try {
    const parsed = new URL(input);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if ((parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) ||
        parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    return parsed.href.replace(/\/+$/, "");
  } catch { return null; }
}
function configuredEndpoint(provider: string, settings = readStoredAiSettings()) {
  return providerSupportsBaseUrl(provider) ?
    (settings.baseUrls?.[provider] ?? (settings.provider === provider ? settings.baseUrl : "") ?? "") : "";
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  } catch {
    return null;
  }
}

export function notifyByokUpdated(): void {
  if (
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function" &&
    typeof CustomEvent === "function"
  ) {
    window.dispatchEvent(new CustomEvent(BYOK_UPDATED_EVENT));
  }
}

export function readStoredAiSettings(): StoredAiSettings {
  const storage = getLocalStorage();
  if (!storage) return {};
  try {
    const slot = settingsStorageKey();
    if (!slot) return {};
    const raw = storage.getItem(slot);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as StoredAiSettings) : {};
  } catch {
    return {};
  }
}

/**
 * Persists per-provider verification state (`verifiedProviders`) in localStorage
 * and dispatches `resumeforge:byok-updated` so navigation and workspace badges sync live.
 */
export function markProviderConnectionStatus(provider: string, ok: boolean | null): void {
  const storage = getLocalStorage();
  if (!storage) {
    notifyByokUpdated();
    return;
  }
  const normalized = provider.trim().toLowerCase();
  if (!normalized) return;

  const current = readStoredAiSettings();
  const nextVerified: Record<string, boolean> =
    current.verifiedProviders && typeof current.verifiedProviders === "object"
      ? { ...current.verifiedProviders }
      : {};

  if (ok === null) {
    delete nextVerified[normalized];
  } else {
    nextVerified[normalized] = ok;
  }

  try {
    const slot = settingsStorageKey();
    if (!slot) return;
    storage.setItem(
      slot,
      JSON.stringify({
        ...current,
        verifiedProviders: nextVerified,
      })
    );
  } catch {
    // Ignore storage write errors
  }
  notifyByokUpdated();
}

function clearVerificationIfPresent(provider: string): void {
  const normalized = provider.trim().toLowerCase();
  const current = readStoredAiSettings();
  if (current.verifiedProviders && normalized in current.verifiedProviders) {
    markProviderConnectionStatus(normalized, null);
    return;
  }
  notifyByokUpdated();
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function generateNonExtractableMasterKey(): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is not supported in this environment");
  }
  return subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptWithKey(key: CryptoKey, plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertextBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );
  const ivB64 = uint8ArrayToBase64(iv);
  const cipherB64 = uint8ArrayToBase64(new Uint8Array(ciphertextBuffer));
  return `${ivB64}:${cipherB64}`;
}

async function decryptWithKey(key: CryptoKey, payload: string): Promise<string | null> {
  try {
    const parts = payload.split(":");
    if (parts.length !== 2) return null;

    const iv = base64ToUint8Array(parts[0]);
    const ciphertext = base64ToUint8Array(parts[1]);
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    return null;
  }
}

function idbRequestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function idbTxComplete(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function openVaultDatabase(): Promise<IDBDatabase> {
  const idb = globalThis.indexedDB;
  if (!idb) {
    return Promise.reject(new Error("IndexedDB is unavailable"));
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = idb.open(VAULT_DB_NAME, VAULT_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SECRETS)) {
        db.createObjectStore(STORE_SECRETS, { keyPath: "provider" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB vault"));
    request.onblocked = () => reject(new Error("IndexedDB vault open blocked"));
  });
}

// Each durable record contains its own non-extractable key and ciphertext, written
// together in one transaction. Concurrent tabs cannot overwrite a shared master key.
type SaveOptions = { baseUrl?: string; remember?: boolean; expectedOwner?: string };
async function durable<T>(fn: (store: IDBObjectStore) => IDBRequest<T>, write: boolean) {
  const db = await openVaultDatabase();
  try {
    const tx = db.transaction([STORE_SECRETS], write ? "readwrite" : "readonly");
    const request = fn(tx.objectStore(STORE_SECRETS));
    const [value] = await Promise.all([idbRequestToPromise(request), idbTxComplete(tx)]);
    return value;
  } finally { db.close(); }
}
function revisionSlot(slot: string) { return "resumeforge:byok-revision:" + slot; }
function invalidateSlot(slot: string, state: "device" | "tab" | "clearing") {
  const revision = state + ":" + crypto.randomUUID();
  memorySecrets.delete(slot);
  const storage = getLocalStorage();
  if (!storage) return "";
  try { storage.setItem(revisionSlot(slot), revision); } catch {
    // No durable record could have been written without a revision. If one
    // already exists, do not claim to replace or erase it while storage fails.
    if (readMarker(revisionSlot(slot))) throw new Error("Browser storage is unavailable.");
    return "";
  }
  return revision;
}
export async function saveKey(provider: string, rawKey: string, options: SaveOptions = {}) {
  const scope = await currentScope();
  if (!scope || (options.expectedOwner !== undefined && options.expectedOwner !== scope.owner))
    throw new Error("Session changed. Reload Settings and re-enter your key.");
  const endpoint = boundEndpoint(provider, options.baseUrl ?? configuredEndpoint(provider));
  if (!endpoint || !rawKey.trim()) throw new Error("Enter a key and a valid trusted endpoint.");
  const slot = JSON.stringify([scope.owner, provider]);
  const remember = options.remember === true && scope.owner !== "guest";
  const previous = readMarker(revisionSlot(slot));
  const mayHaveDurable = previous.startsWith("device:") || previous.startsWith("clearing:");
  const revision = invalidateSlot(slot, remember ? "device" : mayHaveDurable ? "clearing" : "tab");
  if (remember) {
    if (!revision) throw new Error("Browser storage is unavailable; use a tab-only key.");
    const key = await generateNonExtractableMasterKey();
    const payload = await encryptWithKey(key, rawKey.trim());
    await durable(store => {
      if (!unchanged(scope) || revision !== readMarker(revisionSlot(slot))) throw new Error("Session or key changed.");
      return store.put({ provider: slot, endpoint, payload, key, revision } satisfies VaultSecretRecord);
    }, true);
  } else {
    if (scope.owner !== "guest" && mayHaveDurable)
      await durable(store => {
        if (!unchanged(scope) || revision !== readMarker(revisionSlot(slot))) throw new Error("Session or key changed.");
        return store.delete(slot);
      }, true);
    if (!unchanged(scope) || revision !== readMarker(revisionSlot(slot))) throw new Error("Session or key changed.");
    memorySecrets.set(slot, { endpoint, value: rawKey.trim(), revision });
  }
  clearVerificationIfPresent(provider);
}

async function lookup(provider: string, baseUrl: string | undefined, plaintext: boolean, expectedOwner?: string, initialScope?: VaultScope) {
  const scope = initialScope || await currentScope();
  if (!scope || (expectedOwner !== undefined && scope.owner !== expectedOwner)) return null;
  const endpoint = boundEndpoint(provider, baseUrl ?? configuredEndpoint(provider));
  if (!endpoint) return null;
  const slot = JSON.stringify([scope.owner, provider]);
  const revision = readMarker(revisionSlot(slot));
  const cached = memorySecrets.get(slot);
  let value: string | null = null;
  if (cached && cached.revision === revision && cached.endpoint === endpoint) {
    value = plaintext ? cached.value : "present";
  } else if (scope.owner !== "guest" && revision.startsWith("device:") && globalThis.indexedDB) {
    try {
      const row = await durable(store => store.get(slot), false) as VaultSecretRecord | undefined;
      if (row && revision && row.revision === revision && row.endpoint === endpoint && row.provider === slot) {
        value = plaintext ? await decryptWithKey(row.key, row.payload) : "present";
      }
    } catch { return null; }
  }
  return unchanged(scope) && revision === readMarker(revisionSlot(slot)) ? value : null;
}
export function getKey(provider: string, baseUrl?: string, expectedOwner?: string) {
  return lookup(provider, baseUrl, true, expectedOwner);
}
export async function hasSavedKey(provider: string, baseUrl?: string) {
  return Boolean(await lookup(provider, baseUrl, false));
}
export async function removeKey(provider: string, expectedOwner?: string) {
  const scope = await currentScope();
  if (!scope || (expectedOwner !== undefined && expectedOwner !== scope.owner))
    throw new Error("Session changed. Reload Settings.");
  const slot = JSON.stringify([scope.owner, provider]);
  const previous = readMarker(revisionSlot(slot));
  const mayHaveDurable = previous.startsWith("device:") || previous.startsWith("clearing:");
  const revision = invalidateSlot(slot, mayHaveDurable ? "clearing" : "tab");
  if (scope.owner !== "guest" && mayHaveDurable) await durable(store => {
    if (!unchanged(scope) || revision !== readMarker(revisionSlot(slot))) throw new Error("Session or key changed.");
    return store.delete(slot);
  }, true);
  clearVerificationIfPresent(provider);
}

/**
 * Returns the currently active provider configuration and truthful verification status.
 */
export async function getActiveConfig(): Promise<{
  provider: string;
  model: string;
  hasKey: boolean;
  keyless: boolean;
  verified: boolean;
}> {
  let provider = "gemini";
  let model = DEFAULT_MODELS.gemini;
  let verificationStatus: boolean | undefined = undefined;

  const initialScope = await currentScope();
  const parsed = initialScope ? readStoredAiSettings() : {};
  if (typeof parsed.provider === "string" && parsed.provider.trim()) {
    provider = parsed.provider.trim().toLowerCase();
  }
  if (typeof parsed.model === "string" && parsed.model.trim()) {
    model = parsed.model.trim();
  }
  if (parsed.verifiedProviders && typeof parsed.verifiedProviders === "object") {
    const entry = parsed.verifiedProviders[provider];
    if (typeof entry === "boolean") {
      verificationStatus = entry;
    }
  }

  if (!model || (provider !== "gemini" && model === DEFAULT_MODELS.gemini)) {
    model = DEFAULT_MODELS[provider] || DEFAULT_MODELS.gemini;
  }
  if (provider === "gemini") {
    model = normalizeGeminiModel(model);
  }

  const hasStoredKey = initialScope ? Boolean(await lookup(provider, configuredEndpoint(provider, parsed), false, initialScope.owner, initialScope)) : false;
  const isLocalOrCustom = provider === "ollama" || provider === "custom";
  const isVerified = verificationStatus === true;

  // Untested ollama/custom or providers whose last test/call failed must not report hasKey: true.
  const hasKey = isLocalOrCustom
    ? isVerified
    : hasStoredKey && verificationStatus !== false;
  const keyless = isLocalOrCustom ? !isVerified : false;

  return { provider, model, hasKey, keyless, verified: isVerified };
}

export interface ClientProviderConfig {
  provider: ByokProvider;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

type CallOverride = { provider?: string; model?: string; baseUrl?: string; apiKey?: string };
function describeConfig(scope: VaultScope | null, override: CallOverride): ClientProviderConfig {
  const settings = scope ? readStoredAiSettings() : {};
  const provider = (override.provider || settings.provider || "gemini").trim().toLowerCase() as ByokProvider;
  const configured = settings.provider === provider || (!settings.provider && provider === "gemini");
  let model = override.model || (configured ? settings.model : "") || DEFAULT_MODELS[provider] || "";
  if (provider === "gemini") model = normalizeGeminiModel(model);
  let baseUrl = providerSupportsBaseUrl(provider)
    ? (override.baseUrl ?? configuredEndpoint(provider, settings)).trim() : "";
  if (provider === "custom" && override.baseUrl === undefined && !settings.baseUrls?.[provider] &&
      baseUrl === "http://localhost:11434") baseUrl = "";
  return { provider, model: model || undefined,
    baseUrl: baseUrl || (provider === "ollama" ? "http://localhost:11434" : undefined) };
}
/** Take one authoritative owner snapshot for both preference selection and key retrieval. */
export async function resolveClientCallConfig(override: CallOverride = {}): Promise<ClientProviderConfig> {
  const scope = await currentScope();
  const config = describeConfig(scope, override);
  const key = override.apiKey || (scope ? await lookup(config.provider, config.baseUrl || "", true, scope.owner, scope) : null);
  if (scope && !unchanged(scope)) throw new Error("Session changed. Retry this request.");
  return { ...config, apiKey: key || undefined };
}

/** For requests that must await other work before calling AI, keep only nonsecret
 * metadata during preparation. Recheck session, exact settings and credential
 * revision immediately before dispatch; never substitute the next user's key. */
export async function prepareClientProviderUse() {
  const scope = await currentScope();
  if (!scope) return null;
  const config = describeConfig(scope, {});
  const slot = revisionSlot(JSON.stringify([scope.owner, config.provider]));
  const revision = readMarker(slot);
  if (config.provider !== "ollama" && config.provider !== "custom" &&
      !await lookup(config.provider, config.baseUrl || "", false, scope.owner, scope)) return null;
  return async (): Promise<ClientProviderConfig> => {
    const active = await currentScope();
    const changed = () => !unchanged(scope) || readMarker(slot) !== revision;
    const fresh = describeConfig(active, {});
    if (!active || changed() || fresh.provider !== config.provider ||
        fresh.model !== config.model || fresh.baseUrl !== config.baseUrl) throw new Error("Session or AI settings changed. Retry this request.");
    const key = await lookup(config.provider, config.baseUrl || "", true, scope.owner, scope);
    if (changed() || (!key && config.provider !== "ollama" && config.provider !== "custom"))
      throw new Error("Saved key changed. Retry this request.");
    return { ...config, apiKey: key || undefined };
  };
}
export async function resolveClientProviderConfig(): Promise<ClientProviderConfig | null> {
  if (!isBrowser()) return null;
  const config = await resolveClientCallConfig();
  if (!config.apiKey && config.provider !== "ollama" && config.provider !== "custom") return null;
  return config;
}
