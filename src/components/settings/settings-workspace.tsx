"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ProviderType } from "@/lib/ai/types";
import { normalizeGeminiModel } from "@/lib/ai/model-defaults";
import {
  DEFAULT_MODELS,
  saveKey,
  getKey,
  removeKey,
  getActiveConfig,
  markProviderConnectionStatus,
  notifyByokUpdated,
  providerSupportsBaseUrl,
  readStoredAiSettings,
  hasSavedKey,
  settingsStorageKey,
  VAULT_LOCK_EVENT,
  type StoredAiSettings,
} from "@/lib/byok-vault";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Loader2,
  Key,
  Server,
  ShieldCheck,
  Trash2,
  LogOut,
  LogIn,
  UserRound,
  Lock,
  ExternalLink,
  ChevronDown,
  Eye,
  EyeOff,
} from "lucide-react";
import { AppShell } from "@/components/design-system/app-shell";
import { WorkspaceArt } from "@/components/design-system/workspace-art";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import {
  fetchDemoConfig,
  fetchSessionPayload,
  signOutAndRedirect,
  usernameInitial,
  type SessionUser,
} from "@/components/auth/session-user";
import { invalidateResumesCache } from "@/lib/client-cache";
import {
  clearActiveApplicationContext,
  parseTailorReturnContext,
  type TailorReturnContext,
} from "@/lib/tailor/application-context";
import { AccountSecuritySection } from "@/components/settings/account-security-section";



export type CloudProviderId = "gemini" | "openai" | "anthropic" | "groq";

export interface ProviderHelpInfo {
  label: string;
  whatIsNeeded: string;
  getKeyUrl: string;
  prerequisites: string;
}

export const PROVIDER_HELP: Record<CloudProviderId, ProviderHelpInfo> = {
  gemini: {
    label: "Google Gemini",
    whatIsNeeded: "A Google account and a Gemini API key from Google AI Studio (AIzaSy... or AQ....).",
    getKeyUrl: "https://aistudio.google.com/app/apikey",
    prerequisites:
      "Google AI Studio includes a rate-limited Free tier with no credit card required (prompts may be used to improve Google products). Higher limits and private data handling require linking a Google Cloud billing account.",
  },
  openai: {
    label: "OpenAI",
    whatIsNeeded: "An OpenAI Platform account and a secret API key.",
    getKeyUrl: "https://platform.openai.com/api-keys",
    prerequisites:
      "Separate from a ChatGPT subscription. Requires an OpenAI Platform organization with a payment method and prepaid API billing credits before requests succeed.",
  },
  anthropic: {
    label: "Anthropic",
    whatIsNeeded: "A Claude Console account and an API key.",
    getKeyUrl: "https://platform.claude.com/settings/keys",
    prerequisites:
      "Separate from consumer Claude plans. Requires a Claude Console organization with prepaid usage credits configured in Billing before API calls succeed.",
  },
  groq: {
    label: "Groq",
    whatIsNeeded: "A GroqCloud account (Google, GitHub, or email) and an API key.",
    getKeyUrl: "https://console.groq.com/keys",
    prerequisites:
      "GroqCloud offers a rate-limited Free tier with no credit card required to sign up. Upgrading to the pay-as-you-go Developer tier requires adding a payment method in Billing.",
  },
};

export function isCloudProvider(provider: ProviderType): provider is CloudProviderId {
  return (
    provider === "gemini" ||
    provider === "openai" ||
    provider === "anthropic" ||
    provider === "groq"
  );
}

export function hasNonDefaultAdvancedConfig(
  provider: ProviderType,
  model: string,
  baseUrl: string
): boolean {
  const trimmedModel = model.trim();
  const defaultModel = DEFAULT_MODELS[provider] || "";
  const hasCustomModel = Boolean(trimmedModel && trimmedModel !== defaultModel);
  const hasOpenAiEndpointOverride = provider === "openai" && baseUrl.trim().length > 0;
  return hasCustomModel || hasOpenAiEndpointOverride;
}

export type ConnectionTestAvailability = "loading" | "sign-in-required" | "ready";

export function isKeyRejectionFailure(message: string): boolean {
  const text = message.trim();
  if (!text) return false;
  if (
    /only https urls|invalid url|private or loopback|allowlist|econnrefused|enotfound|etimedout|timed? out|aborted|fetch failed|network error|sign in to|origin|custom endpoint base urls|internal server error|returned status (404|429|5\d\d)|test failed \((404|429|5\d\d)\)/i.test(
      text
    )
  ) {
    return false;
  }
  return /api key is missing|api key is required|api_key_invalid|api key not valid|invalid(?:\s+provider)?\s+api\s+key|incorrect api key|invalid x-api-key|invalid_api_key|authentication_error|rejected key|returned status 401|test failed \(401\)|invalid authentication|auth failed|unauthorized/i.test(
    text
  );
}

function resolveProviderBaseUrl(saved: StoredAiSettings, targetProvider: ProviderType): string {
  if (!providerSupportsBaseUrl(targetProvider)) {
    return "";
  }
  const perProvider =
    saved.baseUrls && typeof saved.baseUrls === "object"
      ? saved.baseUrls[targetProvider]
      : undefined;
  if (typeof perProvider === "string") {
    const trimmed = perProvider.trim();
    if (trimmed) return trimmed;
    return targetProvider === "ollama" ? "http://localhost:11434" : "";
  }
  if (saved.provider === targetProvider && typeof saved.baseUrl === "string") {
    const legacy = saved.baseUrl.trim();
    if (targetProvider === "custom" && legacy === "http://localhost:11434") {
      return "";
    }
    if (legacy) return legacy;
  }
  return targetProvider === "ollama" ? "http://localhost:11434" : "";
}

function readVerificationState(
  saved: StoredAiSettings,
  targetProvider: ProviderType
): "untested" | "verified" | "failed" {
  const entry = saved.verifiedProviders?.[targetProvider];
  if (entry === true) return "verified";
  if (entry === false) return "failed";
  return "untested";
}

export function getConnectionTestState(params: {
  isHydrated: boolean;
  isSessionLoaded: boolean;
  isDemoLoaded: boolean;
  sessionUser: SessionUser | null;
  demoMode: boolean;
  provider?: ProviderType;
}): ConnectionTestAvailability {
  if (!params.isHydrated || !params.isSessionLoaded || !params.isDemoLoaded) {
    return "loading";
  }
  if (!params.sessionUser && !params.demoMode) {
    if (!params.provider || isCloudProvider(params.provider)) {
      return "ready";
    }
    return "sign-in-required";
  }
  return "ready";
}

export function SettingsWorkspace() {
  const [provider, setProvider] = useState<ProviderType>("gemini");
  const [apiKey, setApiKey] = useState<string>("");
  const [baseUrl, setBaseUrl] = useState<string>("");
  const [model, setModel] = useState<string>(DEFAULT_MODELS.gemini);
  const [hasVaultKey, setHasVaultKey] = useState<boolean>(false);
  const [verificationStatus, setVerificationStatus] = useState<"untested" | "verified" | "failed">("untested");
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
    isKeyError?: boolean;
    availableModels?: string[];
  } | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [isSessionLoaded, setIsSessionLoaded] = useState(false);
  const [isDemoLoaded, setIsDemoLoaded] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [tailorReturnContext, setTailorReturnContext] = useState<TailorReturnContext | null>(null);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isSavingUsername, setIsSavingUsername] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showUnsetMasterConfirm, setShowUnsetMasterConfirm] = useState(false);
  const [isUnsettingMaster, setIsUnsettingMaster] = useState(false);
  const [unsetMasterStatus, setUnsetMasterStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const cancelUnsetMasterRef = useRef<HTMLButtonElement>(null);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [remember, setRemember] = useState(false);
  const [keyMessage, setKeyMessage] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const keyView = useRef(0);
  const expectedOwner = sessionUser ? "account:" + sessionUser.id : "guest";

  useEffect(() => {
    const lock = () => {
      keyView.current++;
      setApiKey(""); setShowApiKey(false); setHasVaultKey(false); setRemember(false);
      setVerificationStatus("untested"); setTestResult(null);
      setKeyMessage("Session changed. Reload Settings before entering a key.");
    };
    window.addEventListener(VAULT_LOCK_EVENT, lock);
    return () => window.removeEventListener(VAULT_LOCK_EVENT, lock);
  }, []);

  // Load saved settings and vault key on mount
  useEffect(() => {
    let cancelled = false;
    async function loadSettings() {
      try {
        const demoConfig = await fetchDemoConfig();
        const isDemo = demoConfig.demoMode === true;
        if (!cancelled) setDemoMode(isDemo);
        const config = await getActiveConfig();
        let activeProvider = (config.provider as ProviderType) || "gemini";
        let activeModel = config.model || DEFAULT_MODELS[activeProvider] || DEFAULT_MODELS.gemini;
        const parsed = readStoredAiSettings();
        if (parsed.provider) activeProvider = parsed.provider as ProviderType;
        if (parsed.model) activeModel = parsed.model;

        if (isDemo && (activeProvider === "ollama" || activeProvider === "custom")) {
          activeProvider = "gemini";
          activeModel = DEFAULT_MODELS.gemini;
        }

        const activeBaseUrl = resolveProviderBaseUrl(parsed, activeProvider);

        if (activeProvider === "gemini") {
          activeModel = normalizeGeminiModel(activeModel);
        }

        const present = await hasSavedKey(activeProvider, activeBaseUrl);

        if (!cancelled) {
          setProvider(activeProvider);
          setModel(activeModel);
          setBaseUrl(activeBaseUrl);
          setHasVaultKey(present);
          setVerificationStatus(readVerificationState(parsed, activeProvider));
          setIsAdvancedOpen(
            hasNonDefaultAdvancedConfig(activeProvider, activeModel, activeBaseUrl)
          );
        }
      } catch (err) {
        console.error("Failed to load BYOK settings:", err);
      } finally {
        if (!cancelled) {
          setIsDemoLoaded(true);
          setIsHydrated(true);
        }
      }
    }

    void loadSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchSessionPayload({ forceRefresh: true }).then((payload) => {
      const user = payload.data ?? null;
      if (cancelled) return;
      setSessionUser(user);
      setUsernameDraft(user?.username ?? "");
      setIsSessionLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setTailorReturnContext(
      parseTailorReturnContext(window.location.search, {
        scope: {
          userId: sessionUser?.id ?? null,
          demoMode,
          scopeResolved: isSessionLoaded && isDemoLoaded,
        },
      })
    );
  }, [sessionUser, demoMode, isSessionLoaded, isDemoLoaded]);

  const handleSaveUsername = async () => {
    setIsSavingUsername(true);
    setUsernameStatus(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: usernameDraft }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setUsernameStatus({ type: "error", message: json.error || "Unable to update username" });
        return;
      }
      setSessionUser(json.data);
      setUsernameDraft(json.data.username);
      setUsernameStatus({ type: "success", message: "Username saved." });
    } catch {
      setUsernameStatus({ type: "error", message: "Unable to update username" });
    } finally {
      setIsSavingUsername(false);
    }
  };

  // Save non-sensitive active config to localStorage (isolating baseUrl per provider)
  const saveSettingsToStorage = (
    newProvider: ProviderType,
    newUrl: string,
    newModel: string,
    options?: { clearVerification?: boolean; notifyOnBlur?: boolean }
  ) => {
    try {
      const current = readStoredAiSettings();
      const nextBaseUrls: Record<string, string> = {};
      if (current.baseUrls && typeof current.baseUrls === "object") {
        for (const [k, v] of Object.entries(current.baseUrls)) {
          if (providerSupportsBaseUrl(k) && typeof v === "string" && v.trim()) {
            nextBaseUrls[k] = v.trim();
          }
        }
      }

      const persistedUrl = providerSupportsBaseUrl(newProvider) ? newUrl.trim() : "";
      if (providerSupportsBaseUrl(newProvider)) {
        if (persistedUrl) {
          nextBaseUrls[newProvider] = persistedUrl;
        } else {
          delete nextBaseUrls[newProvider];
        }
      }

      const nextVerified: Record<string, boolean> =
        current.verifiedProviders && typeof current.verifiedProviders === "object"
          ? { ...current.verifiedProviders }
          : {};
      if (options?.clearVerification) {
        delete nextVerified[newProvider];
      }

      const slot = settingsStorageKey(expectedOwner);
      if (!slot) return;
      localStorage.setItem(
        slot,
        JSON.stringify({
          provider: newProvider,
          baseUrl: persistedUrl,
          baseUrls: nextBaseUrls,
          model: newModel,
          verifiedProviders: nextVerified,
        })
      );
      if (!options?.notifyOnBlur) notifyByokUpdated();
    } catch (err) {
      console.error("Failed to persist settings:", err);
    }
  };

  const selectProvider = async (nextProvider: ProviderType) => {
    const view = ++keyView.current;
    setApiKey(""); setShowApiKey(false); setHasVaultKey(false); setKeyMessage(""); setRemember(false);
    setProvider(nextProvider);
    setTestResult(null);

    const nextModel = DEFAULT_MODELS[nextProvider] || "";
    setModel(nextModel);

    const saved = readStoredAiSettings();
    const nextUrl = resolveProviderBaseUrl(saved, nextProvider);
    setBaseUrl(nextUrl);

    const present = await hasSavedKey(nextProvider, nextUrl);
    if (keyView.current !== view) return;
    setHasVaultKey(present);
    setVerificationStatus(readVerificationState(saved, nextProvider));
    if (hasNonDefaultAdvancedConfig(nextProvider, nextModel, nextUrl)) {
      setIsAdvancedOpen(true);
    }

    saveSettingsToStorage(nextProvider, nextUrl, nextModel);
  };

  const handleProviderChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    await selectProvider(e.target.value as ProviderType);
  };

  const handleKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setApiKey(e.target.value);
    setKeyMessage(""); setTestResult(null); setVerificationStatus("untested");
  };

  const handleSaveKey = async () => {
    const view = keyView.current;
    setSavingKey(true);
    try {
      await saveKey(provider, apiKey, { baseUrl, remember, expectedOwner });
      if (keyView.current !== view) return;
      setApiKey(""); setShowApiKey(false); setHasVaultKey(true);
      setKeyMessage(remember ? "Key saved on this device for this account." : "Key saved for this tab only.");
      saveSettingsToStorage(provider, baseUrl, model, { clearVerification: true });
    } catch {
      setKeyMessage("Key not saved. Check browser storage and the endpoint, or reload Settings if your session changed.");
    } finally { setSavingKey(false); }
  };

  const handleBaseUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextUrl = e.target.value;
    keyView.current++;
    setApiKey(""); setShowApiKey(false); setHasVaultKey(false);
    setKeyMessage("Endpoint changed. Re-enter the key to authorize this destination.");
    setBaseUrl(nextUrl);
    setTestResult(null);
    setVerificationStatus("untested");
    saveSettingsToStorage(provider, nextUrl, model, { clearVerification: true, notifyOnBlur: true });
  };

  const selectModelQuickPick = (nextModel: string) => {
    setModel(nextModel);
    setTestResult(null);
    setVerificationStatus("untested");
    setIsAdvancedOpen(true);
    saveSettingsToStorage(provider, baseUrl, nextModel, { clearVerification: true });
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextModel = e.target.value;
    setModel(nextModel);
    setTestResult(null);
    setVerificationStatus("untested");
    saveSettingsToStorage(provider, baseUrl, nextModel, { clearVerification: true, notifyOnBlur: true });
  };

  const handleClearKey = async () => {
    keyView.current++;
    setApiKey(""); setShowApiKey(false); setTestResult(null); setVerificationStatus("untested");
    try {
      await removeKey(provider, expectedOwner);
      setHasVaultKey(false); setKeyMessage("Key removed.");
    } catch { setKeyMessage("Key could not be removed. Reload Settings and try again."); }
  };

  const connectionTestState = getConnectionTestState({
    isHydrated,
    isSessionLoaded,
    isDemoLoaded,
    sessionUser,
    demoMode,
    provider,
  });

  const handleTestConnection = async () => {
    if (connectionTestState !== "ready") return;
    setIsTesting(true);
    setTestResult(null);

    try {
      const view = keyView.current;
      // Only submit an explicitly saved key bound to this exact destination and owner.
      if (apiKey.trim()) throw new Error("Save the new key before testing.");
      const saved = await getKey(provider, baseUrl, expectedOwner);
      if (keyView.current !== view) return;
      if (!saved && (hasVaultKey || isCloudProvider(provider))) throw new Error("Save a key for this provider and endpoint before testing.");
      const res = await fetch("/api/ai/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: saved || undefined,
          baseUrl: providerSupportsBaseUrl(provider) ? baseUrl.trim() || undefined : undefined,
          model: model.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (keyView.current !== view) return;
      const ok = Boolean(data.success);
      const message =
        data.message ||
        data.error ||
        (res.status === 401
          ? "Sign in to test AI provider connections."
          : "Connection test failed.");
      markProviderConnectionStatus(provider, ok);
      setVerificationStatus(ok ? "verified" : "failed");
      setTestResult({
        success: ok,
        message,
        latencyMs: data.latencyMs,
        isKeyError: !ok && isKeyRejectionFailure(message),
        availableModels: Array.isArray(data.availableModels) ? data.availableModels : undefined,
      });
    } catch (err) {
      markProviderConnectionStatus(provider, false);
      setVerificationStatus("failed");
      setTestResult({
        success: false,
        message: err instanceof Error ? err.message : "Network error testing connection.",
        isKeyError: false,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleUnsetMasterResume = async () => {
    setIsUnsettingMaster(true);
    setUnsetMasterStatus(null);
    try {
      const res = await fetch("/api/resumes/clear-master", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setUnsetMasterStatus({
          type: "error",
          message: json?.error || `Could not unset Master Resume (${res.status}).`,
        });
        return;
      }
      setShowUnsetMasterConfirm(false);
      invalidateResumesCache();
      setUnsetMasterStatus({
        type: "success",
        message: "Master Resume designation removed. You can promote or upload a new master in Editor.",
      });
    } catch {
      setUnsetMasterStatus({
        type: "error",
        message: "Network error while unsetting Master Resume.",
      });
    } finally {
      setIsUnsettingMaster(false);
    }
  };

  if (!isHydrated) {
    return <PageSkeleton variant="settings" />;
  }

  const cloudHelp = isCloudProvider(provider) ? PROVIDER_HELP[provider] : null;

  return (
    <AppShell variant="settings" className="overflow-y-auto">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-6 px-4 py-7 md:px-8 lg:grid-cols-[2fr_3fr] lg:gap-14 lg:py-14">
        <header className="enter-once relative min-w-0 lg:sticky lg:top-24">
          <h1 className="studio-title text-4xl font-bold leading-none tracking-[-0.05em] sm:text-5xl lg:text-6xl">
            Workspace <em>Settings</em>
          </h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-text-secondary sm:text-base">
            {demoMode
              ? "Connect a cloud provider to use AI. Export your drafts before clearing browser data."
              : "Choose an AI provider, test your connection and manage your account."}
          </p>
          {tailorReturnContext && (
            <Link
              href={tailorReturnContext.href}
              data-testid="settings-back-to-tailor-link"
              className="studio-secondary mt-5 inline-flex min-h-11 items-center gap-2 rounded-md px-4 text-sm font-medium"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              {tailorReturnContext.label}
            </Link>
          )}
          <div className="mt-6 hidden max-w-sm items-center gap-4 border-y border-hairline py-3 lg:flex">
            <div className="w-28 shrink-0"><WorkspaceArt scene="wallet" active={!isTesting && verificationStatus === "verified"} /></div>
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Connection</p>
              <p className="mt-1 font-semibold">
                {isTesting ? "Testing…" : verificationStatus === "verified" ? "Verified" : verificationStatus === "failed" ? "Test failed" : "Not tested"}
              </p>
              <p className="mt-1 break-all font-mono text-xs text-text-secondary">{model || DEFAULT_MODELS[provider]}</p>
            </div>
          </div>
        </header>
        <div className="min-w-0 space-y-10 lg:border-l lg:border-hairline lg:pl-12">
          <section className="space-y-5 border-t border-hairline pt-5 lg:border-0 lg:pt-0">
            <h2 className="flex items-baseline gap-3 text-2xl font-semibold tracking-tight">
              <span className="font-mono text-xs text-[#eab58b]">01</span> AI connection
            </h2>
            {/* Provider Selection */}
            <div>
              <label htmlFor="provider-select" className="block font-mono text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                AI provider
              </label>
              <select
                id="provider-select"
                name="provider"
                value={provider}
                onChange={handleProviderChange}
                className="w-full rounded-md border border-control bg-inset px-3.5 py-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="gemini">Google Gemini (Direct API)</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="groq">Groq</option>
                {!demoMode && <option value="ollama">Ollama (Local Inference)</option>}
                {!demoMode && <option value="custom">Custom OpenAI-compatible endpoint (Local / self-hosted endpoint)</option>}
              </select>
            </div>

            {/* Required Endpoint for Custom / Ollama (never hidden under Advanced) */}
            {(provider === "custom" || provider === "ollama") && (
              <div className="border-t border-hairline pt-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="base-url-input" className="block font-mono text-xs font-semibold text-text-secondary uppercase tracking-wider">
                    {provider === "ollama" ? "Ollama Endpoint" : "Endpoint Base URL"}
                  </label>
                  <span className="font-mono text-xs text-muted-foreground">Required</span>
                </div>
                <input
                  id="base-url-input"
                  name="base-url"
                  autoComplete="url"
                  spellCheck={false}
                  data-testid="ollama-endpoint"
                  type="url"
                  value={baseUrl}
                  onChange={handleBaseUrlChange}
                  onBlur={notifyByokUpdated}
                  placeholder={provider === "ollama" ? "http://localhost:11434" : "http://localhost:8000"}
                  className="w-full rounded-md border border-control bg-inset px-3.5 py-2.5 text-sm text-foreground placeholder-text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary font-mono"
                />
                {provider === "ollama" ? (
                  <div
                    data-testid="vault-status"
                    className={`flex items-center gap-2 text-xs pt-0.5 ${
                      verificationStatus === "verified"
                        ? "text-status-success-soft"
                        : verificationStatus === "failed"
                        ? "text-status-danger"
                        : "text-muted-foreground"
                    }`}
                  >
                    <Server
                      className={`h-4 w-4 shrink-0 ${
                        verificationStatus === "verified"
                          ? "text-status-success"
                          : verificationStatus === "failed"
                          ? "text-status-danger"
                          : "text-muted-foreground"
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {verificationStatus === "verified"
                        ? "Local daemon endpoint verified (no API key required)"
                        : verificationStatus === "failed"
                        ? "Local daemon endpoint failed last check (no API key required)"
                        : "Local daemon endpoint (no API key required — run Test Connection to verify)"}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Enter the base URL for your OpenAI-compatible server. An API key below is optional.
                  </p>
                )}
              </div>
            )}

            {/* Contextual Help + API Key Input (Hidden for Ollama) */}
            {provider !== "ollama" && (
              <div className="border-t border-hairline pt-5 space-y-5">
                {cloudHelp && (
                  <div
                    key={provider}
                    data-testid="provider-help"
                    data-provider={provider}
                    className="border-l border-primary/50 pl-4 py-0.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
                        {cloudHelp.label} setup
                      </span>
                      <a
                        href={cloudHelp.getKeyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="provider-get-key-link"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-hairline bg-elevated px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                      >
                        Get an API key
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                    <p className="max-w-2xl text-sm text-foreground leading-relaxed">
                      {cloudHelp.whatIsNeeded}
                    </p>
                    <p className="max-w-2xl text-xs text-text-secondary leading-relaxed">
                      <span className="font-semibold text-foreground">Account &amp; billing: </span>
                      {cloudHelp.prerequisites}
                    </p>
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label htmlFor="api-key-input" className="block font-mono text-xs font-semibold text-text-secondary uppercase tracking-wider">
                      API Key {provider === "custom" ? "(Optional)" : ""}
                    </label>
                    {hasVaultKey ? (
                      <button
                        type="button"
                        id="clear-key-btn"
                        data-testid="clear-key-btn"
                        onClick={handleClearKey}
                        className="inline-flex min-h-11 sm:min-h-0 items-center gap-1 text-xs text-status-danger hover:text-status-danger/80 transition-colors"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Clear Key
                      </button>
                    ) : null}
                  </div>
                  <div className="relative">
                    <input
                      id="api-key-input"
                      name="api-key"
                      autoComplete="off"
                      spellCheck={false}
                      data-testid="api-key-input"
                      type={showApiKey ? "text" : "password"}
                      value={apiKey}
                      onChange={handleKeyChange}
                      aria-invalid={testResult && !testResult.success && testResult.isKeyError ? true : undefined}
                      aria-describedby={testResult && !testResult.success ? "test-result-banner" : undefined}
                      placeholder={
                        provider === "openai"
                          ? "sk-proj-..."
                          : provider === "anthropic"
                          ? "sk-ant-..."
                          : provider === "gemini"
                          ? "AIzaSy... or AQ...."
                          : provider === "groq"
                          ? "gsk_..."
                          : "Optional API Key for custom endpoint"
                      }
                      className="w-full rounded-md border border-control bg-inset pl-3.5 pr-11 py-2.5 text-sm text-foreground placeholder-text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary font-mono"
                    />
                    <button
                      type="button"
                      data-testid="toggle-api-key-visibility-btn"
                      onClick={() => setShowApiKey((prev) => !prev)}
                      aria-label={showApiKey ? "Hide API key" : "Show API key"}
                      aria-pressed={showApiKey}
                      className="absolute right-1 top-1/2 inline-flex min-h-9 min-w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showApiKey ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-text-secondary">
                    A saved key is never shown here. Keys from older, unscoped vaults are not used or deleted.
                    Re-enter your key for this provider and endpoint; rotate old keys on shared devices.
                  </p>
                  {sessionUser && <label className="block mt-2 text-sm">
                    <input id="remember-api-key" name="remember-api-key" type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
                    {" "}Remember this key on this device for my account
                  </label>}
                  <button type="button" data-testid="save-key-btn" disabled={!apiKey.trim() || savingKey || !isSessionLoaded}
                    onClick={() => void handleSaveKey()} className="mt-2 px-3 py-2 border border-control rounded-md">
                    {remember ? "Save key on this device" : "Use key for this tab"}
                  </button>
                  <p role="status" className="text-xs text-text-secondary">{keyMessage}</p>
                  {/* Visual Vault Status Indicator (distinct from connection test status) */}
                  <div data-testid="vault-status" className="mt-2 flex items-center gap-2 text-xs">
                    {hasVaultKey ? (
                      <div className="flex items-center gap-1.5 text-status-success-soft">
                        <Lock className="h-4 w-4 text-status-success" />
                        <span>
                          Key configured for this provider and endpoint.{" "}
                          {verificationStatus === "verified"
                            ? "Verified key."
                            : verificationStatus === "failed"
                            ? "Saved key (last test failed)."
                            : "Saved key (not tested)."}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Key className="h-4 w-4 text-muted-foreground" />
                        <span>No saved key for {provider} at this endpoint</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Advanced Disclosure: Optional Model Name + OpenAI Endpoint Override */}
            <details
              open={isAdvancedOpen}
              onToggle={(event) => {
                setIsAdvancedOpen(event.currentTarget.open);
              }}
              data-testid="advanced-settings-disclosure"
              className="group border-t border-hairline pt-4"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md py-1.5 text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Advanced
                  </span>
                  <span className="text-xs text-muted-foreground font-normal">
                    {provider === "openai"
                      ? "Optional model name and endpoint override"
                      : "Optional model name"}
                  </span>
                </div>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>

              <div className="space-y-4 pt-3">
                {provider === "openai" && (
                  <div>
                    <label htmlFor="base-url-input" className="block font-mono text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                      Endpoint Base URL <span className="font-sans text-muted-foreground font-normal normal-case">(optional override)</span>
                    </label>
                    <input
                      id="base-url-input"
                      name="openai-base-url"
                      autoComplete="url"
                      spellCheck={false}
                      data-testid="ollama-endpoint"
                      type="url"
                      value={baseUrl}
                      onChange={handleBaseUrlChange}
                  onBlur={notifyByokUpdated}
                      placeholder="https://api.openai.com"
                      className="w-full rounded-md border border-control bg-inset px-3.5 py-2.5 text-sm text-foreground placeholder-text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary font-mono"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="model-input" className="block font-mono text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                    Model Name <span className="font-sans text-muted-foreground font-normal normal-case">(optional — leave blank for provider default)</span>
                  </label>
                  <input
                    id="model-input"
                    name="model"
                    autoComplete="off"
                    spellCheck={false}
                    type="text"
                    value={model}
                    onChange={handleModelChange}
                      onBlur={notifyByokUpdated}
                    placeholder={DEFAULT_MODELS[provider] || DEFAULT_MODELS.gemini}
                    className="w-full rounded-md border border-control bg-inset px-3.5 py-2.5 text-sm text-foreground placeholder-text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary font-mono"
                  />
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Default for {provider}: <code className="text-text-secondary font-mono">{DEFAULT_MODELS[provider]}</code>
                  </p>
                </div>
              </div>
            </details>

            {/* Action Buttons & Status */}
            {connectionTestState === "sign-in-required" && (
              <p className="text-sm text-muted-foreground">
                Sign in to test local or custom AI endpoints on this self-hosted instance.
              </p>
            )}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-hairline">
              {connectionTestState === "sign-in-required" ? (
                <Link
                  href="/login?next=%2Fsettings"
                  data-testid="settings-signin-to-test-link"
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden />
                  Sign in to test connection
                </Link>
              ) : (
                <button
                  type="button"
                  id="test-connection-btn"
                  onClick={handleTestConnection}
                  disabled={isTesting || connectionTestState !== "ready"}
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 text-sm font-semibold shadow-sm disabled:opacity-50 transition-colors"
                >
                  {isTesting ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <Server className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  {isTesting
                    ? "Testing Connection…"
                    : connectionTestState === "loading"
                      ? "Checking session…"
                      : "Test Connection"}
                </button>
              )}

              <div className="flex items-start sm:items-center gap-2 text-xs text-muted-foreground min-w-0">
                <ShieldCheck className="h-4 w-4 shrink-0 text-status-success mt-0.5 sm:mt-0" aria-hidden="true" />
                <span>Connection tests and some AI requests send your key through the ResumeForge server to your chosen provider. We don’t store your key in the ResumeForge database.</span>
              </div>
            </div>

            {/* Test Result Indicator */}
            {testResult && (
              <div
                id="test-result-banner"
                role="status"
                aria-live="polite"
                className={`rounded-lg p-4 border text-sm ${
                  testResult.success
                    ? "status-success-surface"
                    : "border-status-danger/30 bg-status-danger/10 text-status-danger"
                }`}
              >
                <div className="flex items-start gap-3">
                  {testResult.success ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-status-success mt-0.5" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-status-danger mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-semibold">
                      {testResult.success ? "Connection Verified" : "Connection Failed"}
                    </div>
                    <p className="text-sm opacity-90">{testResult.message}</p>
                    {testResult.latencyMs !== undefined && (
                      <div className="text-xs opacity-75 tabular-nums">
                        Latency: {testResult.latencyMs}ms
                      </div>
                    )}
                    {!testResult.success && testResult.availableModels && testResult.availableModels.length > 0 && (
                      <div className="pt-2 space-y-1.5" data-testid="available-models-suggestions">
                        <div className="text-xs font-mono uppercase tracking-wider text-text-secondary">
                          Select an available model and re-test
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {testResult.availableModels.slice(0, 8).map((candidate) => (
                            <button
                              key={candidate}
                              type="button"
                              onClick={() => selectModelQuickPick(candidate)}
                              className="rounded-md border border-hairline bg-elevated px-2.5 py-1 font-mono text-xs text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                            >
                              {candidate}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {(!demoMode || sessionUser) && (
            <section className="border-t border-hairline pt-6 space-y-5" data-testid="account-settings">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="flex items-baseline gap-3 text-2xl font-semibold tracking-tight"><span className="font-mono text-xs text-[#eab58b]">02</span> Account</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {sessionUser
                      ? "Your username appears in the navigation."
                      : "Sign in to save resumes, evidence, and jobs."}
                  </p>
                </div>
                {sessionUser ? (
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline bg-elevated font-bold text-ember">
                    {usernameInitial(sessionUser.username)}
                  </span>
                ) : (
                  <UserRound className="h-5 w-5 text-muted-foreground" aria-hidden />
                )}
              </div>

              {sessionUser ? (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="settings-username" className="block text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
                      Username
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="settings-username"
                        name="username"
                        autoComplete="username"
                        spellCheck={false}
                        value={usernameDraft}
                        onChange={(event) => setUsernameDraft(event.target.value)}
                        className="h-11 w-full rounded-md border border-control bg-inset px-3.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <button
                        type="button"
                        disabled={isSavingUsername || usernameDraft.trim() === sessionUser.username}
                        onClick={() => void handleSaveUsername()}
                        className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-elevated px-4 text-sm font-semibold text-foreground hover:bg-panel focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
                      >
                        {isSavingUsername ? "Saving…" : "Save username"}
                      </button>
                    </div>
                  </div>
                  {usernameStatus ? (
                    <p className={`text-xs ${usernameStatus.type === "success" ? "text-status-success-soft" : "text-status-danger"}`} role="status">
                      {usernameStatus.message}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    aria-label="Sign Out"
                    disabled={isSigningOut}
                    onClick={() => {
                      setIsSigningOut(true);
                      clearActiveApplicationContext();
                      void signOutAndRedirect("/");
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-md studio-secondary px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50"
                  >
                    <LogOut className="h-4 w-4" aria-hidden />
                    Sign Out
                  </button>

                  {!demoMode && <AccountSecuritySection sessionUser={sessionUser} />}

                  {!demoMode && (
                    <div
                      data-testid="settings-master-resume-section"
                      className="pt-4 border-t border-hairline space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-text-secondary">
                            Master Resume
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                            Removes the Master Resume designation so you can upload or promote a different resume. Your saved file stays in your account.
                          </p>
                        </div>
                        <button
                          type="button"
                          data-testid="unset-master-resume-btn"
                          disabled={isUnsettingMaster}
                          onClick={() => {
                            setUnsetMasterStatus(null);
                            setShowUnsetMasterConfirm(true);
                          }}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-status-danger/40 bg-status-danger/10 px-4 text-xs font-semibold text-status-danger hover:bg-status-danger/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          Unset Master Resume
                        </button>
                      </div>
                      {unsetMasterStatus && (
                        <p
                          role={unsetMasterStatus.type === "error" ? "alert" : "status"}
                          className={`text-xs ${
                            unsetMasterStatus.type === "success"
                              ? "text-status-success-soft"
                              : "text-status-danger"
                          }`}
                        >
                          {unsetMasterStatus.message}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center gap-2 rounded-md studio-secondary px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary/60"
                  >
                    <LogIn className="h-4 w-4" aria-hidden />
                    Sign In
                  </Link>
                  <Link
                    href="/login?mode=signup"
                    className="inline-flex min-h-11 items-center gap-2 rounded-md studio-secondary px-4 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary/60"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
      <Dialog open={showUnsetMasterConfirm} onOpenChange={setShowUnsetMasterConfirm}>
        <DialogContent
          className="max-w-sm border-outline bg-elevated p-5"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelUnsetMasterRef.current?.focus();
          }}
        >
          <DialogHeader className="text-left">
            <DialogTitle className="text-base font-semibold text-foreground">
              Unset master resume?
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Removes the Master Resume designation so you can upload or promote a different resume. Your saved file stays in your account.
            </DialogDescription>
          </DialogHeader>
          {unsetMasterStatus?.type === "error" && (
            <p role="alert" className="text-xs text-status-danger">
              {unsetMasterStatus.message}
            </p>
          )}
          <DialogFooter className="mt-2 gap-2 sm:justify-end">
            <button
              ref={cancelUnsetMasterRef}
              type="button"
              onClick={() => setShowUnsetMasterConfirm(false)}
              className="rounded-[6px] border border-outline px-3 py-2 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-elevated"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isUnsettingMaster}
              onClick={() => void handleUnsetMasterResume()}
              className="rounded-[6px] bg-status-danger px-3 py-2 text-sm font-semibold text-accent-ink hover:bg-status-danger/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-elevated disabled:opacity-50"
            >
              {isUnsettingMaster ? "Unsetting…" : "Unset Master Resume"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
