"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { BrandMark } from "@/components/design-system/brand-mark";
import { fetchDemoConfig } from "@/components/auth/session-user";
import { readApiResponse } from "@/lib/api-error";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const activeEmail = (emailRef.current?.value ?? email).trim();
    if (!activeEmail || !activeEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: activeEmail }),
      });
      const { ok, data, error: apiError } = await readApiResponse<{ message?: string }>(
        res,
        "Unable to send password reset link."
      );
      if (!ok) {
        setError(apiError || "Unable to send password reset link.");
        setIsSubmitting(false);
        return;
      }
      setSubmittedMessage(
        data?.message ||
          "If an account exists for that email, we've sent a password reset link."
      );
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      data-testid="forgot-password-form"
      onSubmit={handleSubmit}
      noValidate
      className="w-full max-w-md rounded-[10px] border border-border bg-card p-8 shadow-2xl"
    >
      <div className="mb-6">
        <div className="mb-2">
          <BrandMark />
        </div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          Reset your password
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
          Enter the email address for your account and we&apos;ll send you a reset link.
        </p>
      </div>

      {demoMode ? (
        <div
          data-testid="forgot-password-demo-notice"
          role="status"
          className="mb-6 rounded-[6px] border border-hairline bg-elevated p-4 text-sm text-on-surface-variant leading-relaxed"
        >
          <p className="font-semibold text-foreground">Disabled in public demo</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Password recovery is disabled in the public demo. Continue as a guest in this browser or
            self-host ResumeForge for full accounts.
          </p>
        </div>
      ) : submittedMessage ? (
        <div
          data-testid="forgot-password-success"
          role="status"
          className="status-success-surface mb-6 rounded-[6px] p-4 text-sm leading-relaxed"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">Check your inbox</p>
              <p className="mt-1 opacity-90">{submittedMessage}</p>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-5">
            <label
              htmlFor="forgot-email"
              className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-wider text-on-surface-variant"
            >
              Email address
            </label>
            <div className="relative">
              <input
                ref={emailRef}
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@example.com"
                className="h-11 w-full rounded-[6px] border border-outline/70 bg-input px-3 pl-10 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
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
                Sending reset link…
              </>
            ) : (
              "Send reset link"
            )}
          </button>
        </>
      )}

      <div className="mt-5 border-t border-border pt-4 text-center">
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[6px] px-3 text-xs md:text-sm text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
