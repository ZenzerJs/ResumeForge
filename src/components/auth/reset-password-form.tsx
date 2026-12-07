"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { BrandMark } from "@/components/design-system/brand-mark";
import { fetchDemoConfig } from "@/components/auth/session-user";
import { validateSignupPasswords } from "@/components/auth/login-form";
import { authClient } from "@/lib/auth/auth-client";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";
  const urlError = searchParams.get("error")?.trim() || "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchDemoConfig().then((config) => {
      if (!cancelled && config?.demoMode) {
        setDemoMode(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const isInvalidLink = Boolean(urlError) || !token;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const passwordError = validateSignupPasswords(newPassword, confirmPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setIsSubmitting(true);
    try {
      const { error: resetError } = await authClient.resetPassword({
        newPassword,
        token,
      });
      if (resetError) {
        setError(
          resetError.message || "This reset link is invalid or expired. Please request a new one."
        );
        setIsSubmitting(false);
        return;
      }
      setIsCompleted(true);
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      data-testid="reset-password-form"
      onSubmit={handleSubmit}
      noValidate
      className="w-full max-w-md rounded-[10px] border border-border bg-card p-8 shadow-2xl"
    >
      <div className="mb-6">
        <div className="mb-2">
          <BrandMark />
        </div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          Choose a new password
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
          Create a strong password (minimum 8 characters) to secure your account.
        </p>
      </div>

      {demoMode ? (
        <div
          data-testid="reset-password-demo-notice"
          role="status"
          className="mb-6 rounded-[6px] border border-hairline bg-elevated p-4 text-sm text-on-surface-variant leading-relaxed"
        >
          <p className="font-semibold text-foreground">Disabled in public demo</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Password resets are disabled in the public demo. Continue as a guest in this browser or
            self-host ResumeForge for full accounts.
          </p>
        </div>
      ) : isCompleted ? (
        <div
          data-testid="reset-password-success"
          role="status"
          className="status-success-surface mb-6 rounded-[6px] p-4 text-sm leading-relaxed"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">Password updated</p>
              <p className="mt-1 opacity-90">
                Your password has been reset. You can now sign in with your new password.
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="mt-4 flex h-11 w-full items-center justify-center rounded-[6px] bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Continue to sign in
          </Link>
        </div>
      ) : isInvalidLink ? (
        <div className="space-y-4">
          <div
            data-testid="reset-password-invalid"
            role="alert"
            className="rounded-[6px] border border-status-danger/50 bg-status-danger/10 p-4 text-sm text-status-danger leading-relaxed"
          >
            This password reset link is invalid or has expired. Please request a fresh link.
          </div>
          <Link
            href="/forgot-password"
            className="flex h-11 w-full items-center justify-center rounded-[6px] bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Request new reset link
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-4">
            <label
              htmlFor="reset-new-password"
              className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-on-surface-variant"
            >
              New Password
            </label>
            <div className="relative">
              <input
                id="reset-new-password"
                name="newPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                required
                minLength={8}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Minimum 8 characters"
                className="h-11 w-full rounded-[6px] border border-outline/70 bg-input px-3 pl-10 pr-12 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="mb-5">
            <label
              htmlFor="reset-confirm-password"
              className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-on-surface-variant"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <input
                id="reset-confirm-password"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter your new password"
                className="h-11 w-full rounded-[6px] border border-outline/70 bg-input px-3 pl-10 pr-12 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="mb-5 rounded-[6px] border border-status-danger/50 bg-status-danger/10 p-3 text-xs md:text-sm text-status-danger leading-relaxed"
            >
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className="flex h-11 w-full items-center justify-center rounded-[6px] bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                Updating password…
              </>
            ) : (
              "Update Password"
            )}
          </button>
        </>
      )}

      <div className="mt-5 border-t border-border pt-4 text-center">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[6px] px-3 text-xs md:text-sm text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
