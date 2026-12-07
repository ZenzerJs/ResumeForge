"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import type { SessionUser } from "@/components/auth/session-user";
import { validateSignupPasswords } from "@/components/auth/login-form";
import {
  GitHubIcon,
  GoogleIcon,
  LinkedInIcon,
} from "@/components/auth/sso-provider-icons";
import { authClient } from "@/lib/auth/auth-client";
import type { SocialProviderId } from "@/lib/auth/providers-config";
import { readApiResponse } from "@/lib/api-error";

interface ConnectedProviderItem {
  id: string;
  providerId: string;
  createdAt: string;
}

export interface SecuritySnapshot {
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  connectedProviders: ConnectedProviderItem[];
  availableProviders: Record<SocialProviderId, boolean>;
  emailDelivery: boolean;
}

export function unwrapSecuritySnapshot(body: unknown): SecuritySnapshot | null {
  if (!body || typeof body !== "object") return null;
  const envelope = body as { data?: unknown };
  const raw =
    envelope.data && typeof envelope.data === "object"
      ? (envelope.data as Record<string, unknown>)
      : (body as Record<string, unknown>);

  if (typeof raw.email !== "string") return null;

  const avail =
    raw.availableProviders && typeof raw.availableProviders === "object"
      ? (raw.availableProviders as Record<string, unknown>)
      : {};

  return {
    email: raw.email,
    emailVerified: Boolean(raw.emailVerified),
    hasPassword: Boolean(raw.hasPassword),
    connectedProviders: Array.isArray(raw.connectedProviders)
      ? (raw.connectedProviders as ConnectedProviderItem[])
      : [],
    availableProviders: {
      google: Boolean(avail.google),
      github: Boolean(avail.github),
      linkedin: Boolean(avail.linkedin),
    },
    emailDelivery: Boolean(raw.emailDelivery),
  };
}

const PROVIDER_META: Array<{
  id: SocialProviderId;
  label: string;
  Icon: typeof GoogleIcon;
}> = [
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "github", label: "GitHub", Icon: GitHubIcon },
  { id: "linkedin", label: "LinkedIn", Icon: LinkedInIcon },
];

export function AccountSecuritySection({
  sessionUser,
}: {
  sessionUser: SessionUser;
}) {
  const [snapshot, setSnapshot] = useState<SecuritySnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isSendingVerify, setIsSendingVerify] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [busyProvider, setBusyProvider] = useState<SocialProviderId | null>(null);
  const [providerFeedback, setProviderFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const fetchSecuritySnapshot = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/auth/security", { cache: "no-store" });
      const { ok, data, error } = await readApiResponse<{
        success?: boolean;
        data?: SecuritySnapshot;
      }>(res, "Unable to load account security settings.");
      const payload = unwrapSecuritySnapshot(data);
      if (!ok || !payload) {
        setLoadError(error || "Unable to load account security settings.");
        return;
      }
      setSnapshot(payload);
    } catch {
      setLoadError("Unable to load account security settings.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSecuritySnapshot();
  }, [fetchSecuritySnapshot]);

  const handleSendVerification = async () => {
    if (!snapshot) return;
    setIsSendingVerify(true);
    setVerifyFeedback(null);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email: snapshot.email || sessionUser.email,
        callbackURL: "/settings",
      });
      if (error) {
        setVerifyFeedback({
          type: "error",
          message: error.message || "Unable to send verification email.",
        });
        return;
      }
      setVerifyFeedback({
        type: "success",
        message: "Verification email sent. Check your inbox (or server console in dev).",
      });
    } catch {
      setVerifyFeedback({
        type: "error",
        message: "Unable to send verification email.",
      });
    } finally {
      setIsSendingVerify(false);
    }
  };

  const handleConnectProvider = async (providerId: SocialProviderId) => {
    setBusyProvider(providerId);
    setProviderFeedback(null);
    try {
      const { error } = await authClient.linkSocial({
        provider: providerId,
        callbackURL: "/settings",
      });
      if (error) {
        setProviderFeedback({
          type: "error",
          message: error.message || `Unable to connect ${providerId}.`,
        });
        setBusyProvider(null);
      }
    } catch {
      setProviderFeedback({
        type: "error",
        message: `Unable to connect ${providerId}.`,
      });
      setBusyProvider(null);
    }
  };

  const handleDisconnectProvider = async (providerId: SocialProviderId) => {
    setBusyProvider(providerId);
    setProviderFeedback(null);
    try {
      const res = await fetch("/api/auth/security", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId }),
      });
      const { ok, error } = await readApiResponse<{ message?: string }>(
        res,
        "Unable to disconnect provider."
      );
      if (!ok) {
        setProviderFeedback({
          type: "error",
          message: error || "Unable to disconnect provider.",
        });
        return;
      }
      setProviderFeedback({
        type: "success",
        message: "Provider disconnected.",
      });
      await fetchSecuritySnapshot();
    } catch {
      setProviderFeedback({
        type: "error",
        message: "Unable to disconnect provider.",
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordFeedback(null);

    if (snapshot?.hasPassword && !currentPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Please enter your current password.",
      });
      return;
    }

    const pwError = validateSignupPasswords(newPassword, confirmPassword);
    if (pwError) {
      setPasswordFeedback({ type: "error", message: pwError });
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await fetch("/api/auth/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: snapshot?.hasPassword ? currentPassword : undefined,
          newPassword,
        }),
      });
      const { ok, data, error } = await readApiResponse<{
        success?: boolean;
        data?: { hasPassword?: boolean };
      }>(res, "Unable to update password.");
      if (!ok) {
        setPasswordFeedback({
          type: "error",
          message: error || "Unable to update password.",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsPasswordOpen(false);
      setPasswordFeedback({
        type: "success",
        message:
          (data?.data || data) && snapshot && !snapshot.hasPassword
            ? "Password set. You can now also sign in with email and password."
            : "Password updated.",
      });
      await fetchSecuritySnapshot();
    } catch {
      setPasswordFeedback({
        type: "error",
        message: "Unable to update password.",
      });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const connectedSet = new Set(
    (snapshot?.connectedProviders ?? []).map((item) => item.providerId)
  );
  const canDisconnectOnlyMethod =
    Boolean(snapshot?.hasPassword) || (snapshot?.connectedProviders.length ?? 0) > 1;
  const anySocialConfigured = PROVIDER_META.some(
    ({ id }) => snapshot?.availableProviders[id] || connectedSet.has(id)
  );

  return (
    <div
      data-testid="account-security-section"
      className="pt-5 border-t border-hairline space-y-5"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
        <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-text-secondary">
          Security &amp; Sign-In Methods
        </h3>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Loading sign-in methods…
        </div>
      ) : loadError ? (
        <p role="alert" className="text-xs text-status-danger">
          {loadError}
        </p>
      ) : snapshot ? (
        <>
          {/* Email & verification row */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-md border border-hairline bg-inset p-3.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
                <span className="text-sm font-medium text-foreground break-all">
                  {snapshot.email}
                </span>
                {snapshot.emailVerified ? (
                  <span
                    data-testid="email-verified-badge"
                    className="status-success-surface inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden />
                    Verified
                  </span>
                ) : (
                  <span
                    data-testid="email-unverified-badge"
                    className="inline-flex items-center rounded-full border border-hairline bg-elevated px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
                  >
                    Unverified
                  </span>
                )}
              </div>
              {verifyFeedback && (
                <p
                  role={verifyFeedback.type === "error" ? "alert" : "status"}
                  className={`text-xs ${
                    verifyFeedback.type === "error"
                      ? "text-status-danger"
                      : "text-status-success-soft"
                  }`}
                >
                  {verifyFeedback.message}
                </p>
              )}
            </div>
            {!snapshot.emailVerified && snapshot.emailDelivery && (
              <button
                type="button"
                data-testid="send-verification-email-btn"
                disabled={isSendingVerify}
                onClick={() => void handleSendVerification()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-hairline bg-elevated px-3.5 text-xs font-semibold text-foreground hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {isSendingVerify ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : null}
                {isSendingVerify ? "Sending…" : "Verify Email"}
              </button>
            )}
          </div>

          {/* Connected SSO accounts */}
          <div className="space-y-2.5">
            <div className="text-xs font-mono font-semibold uppercase tracking-wider text-text-secondary">
              Connected SSO Accounts
            </div>
            {anySocialConfigured ? (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {PROVIDER_META.map(({ id, label, Icon }) => {
                  const isConnected = connectedSet.has(id);
                  const isConfigured = snapshot.availableProviders[id];
                  if (!isConnected && !isConfigured) return null;
                  const isBusy = busyProvider === id;
                  return (
                    <div
                      key={id}
                      data-testid={`sso-account-card-${id}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-hairline bg-inset p-3"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="h-4 w-4 shrink-0 text-foreground" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground truncate">
                            {label}
                          </div>
                          <div
                            className={`text-xs ${
                              isConnected
                                ? "text-status-success-soft"
                                : "text-muted-foreground"
                            }`}
                          >
                            {isConnected ? "Connected" : "Not linked"}
                          </div>
                        </div>
                      </div>
                      {isConnected ? (
                        <button
                          type="button"
                          data-testid={`disconnect-sso-${id}-btn`}
                          disabled={isBusy || !canDisconnectOnlyMethod}
                          title={
                            canDisconnectOnlyMethod
                              ? `Disconnect ${label}`
                              : "Set a password or link another provider before disconnecting."
                          }
                          onClick={() => void handleDisconnectProvider(id)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-md border border-hairline bg-elevated px-2.5 text-xs font-medium text-foreground hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <Unlink className="h-3.5 w-3.5" aria-hidden />
                          )}
                          Unlink
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`connect-sso-${id}-btn`}
                          disabled={isBusy}
                          onClick={() => void handleConnectProvider(id)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-md border border-hairline bg-elevated px-2.5 text-xs font-semibold text-foreground hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" aria-hidden />
                          )}
                          Connect
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No external SSO providers are configured on this server. Configure{" "}
                <code className="font-mono text-foreground">GOOGLE_CLIENT_ID</code>,{" "}
                <code className="font-mono text-foreground">GITHUB_CLIENT_ID</code>, or{" "}
                <code className="font-mono text-foreground">LINKEDIN_CLIENT_ID</code> to enable SSO.
              </p>
            )}
            {providerFeedback && (
              <p
                role={providerFeedback.type === "error" ? "alert" : "status"}
                className={`text-xs ${
                  providerFeedback.type === "error"
                    ? "text-status-danger"
                    : "text-status-success-soft"
                }`}
              >
                {providerFeedback.message}
              </p>
            )}
          </div>

          {/* Password change / set */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold uppercase tracking-wider text-text-secondary">
                  Password
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {snapshot.hasPassword
                    ? "Change the password used with email/username sign-in."
                    : "You currently sign in with SSO. Set a password as an additional sign-in method."}
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-password-section-btn"
                onClick={() => {
                  setPasswordFeedback(null);
                  setIsPasswordOpen((prev) => !prev);
                }}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-hairline bg-elevated px-3.5 text-xs font-semibold text-foreground hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden />
                {isPasswordOpen
                  ? "Cancel"
                  : snapshot.hasPassword
                    ? "Change Password"
                    : "Set Password"}
              </button>
            </div>

            {passwordFeedback && !isPasswordOpen && (
              <p
                role={passwordFeedback.type === "error" ? "alert" : "status"}
                className={`text-xs ${
                  passwordFeedback.type === "error"
                    ? "text-status-danger"
                    : "text-status-success-soft"
                }`}
              >
                {passwordFeedback.message}
              </p>
            )}

            {isPasswordOpen && (
              <form
                data-testid="account-password-form"
                onSubmit={handlePasswordSubmit}
                className="space-y-3 rounded-md border border-hairline bg-inset p-4"
              >
                {snapshot.hasPassword && (
                  <div>
                    <label
                      htmlFor="security-current-password"
                      className="mb-1 block font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary"
                    >
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        id="security-current-password"
                        name="currentPassword"
                        type={showCurrentPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="h-11 w-full rounded-md border border-hairline bg-input px-3 pr-11 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                        className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="security-new-password"
                      className="mb-1 block font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="security-new-password"
                        name="newPassword"
                        type={showNewPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="h-11 w-full rounded-md border border-hairline bg-input px-3 pr-11 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                        className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                      >
                        {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="security-confirm-password"
                      className="mb-1 block font-mono text-xs font-semibold uppercase tracking-wider text-text-secondary"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="security-confirm-password"
                      name="confirmPassword"
                      type={showNewPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="h-11 w-full rounded-md border border-hairline bg-input px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                </div>

                {passwordFeedback && (
                  <p
                    role={passwordFeedback.type === "error" ? "alert" : "status"}
                    className={`text-xs ${
                      passwordFeedback.type === "error"
                        ? "text-status-danger"
                        : "text-status-success-soft"
                    }`}
                  >
                    {passwordFeedback.message}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isSavingPassword}
                  aria-busy={isSavingPassword}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {isSavingPassword ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : null}
                  {isSavingPassword
                    ? "Saving…"
                    : snapshot.hasPassword
                      ? "Save Password"
                      : "Set Password"}
                </button>
              </form>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
