import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { WorkspaceAtmosphere } from "@/components/design-system/workspace-atmosphere";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/forgot-password",
  title: "Forgot Password",
  description: "Request a password reset link for your ResumeForge account.",
  noIndex: true,
});

export default function ForgotPasswordPage() {
  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-foreground">
      <WorkspaceAtmosphere variant="quiet" />
      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 flex flex-1 items-center justify-center px-4 py-12 outline-none"
      >
        <Suspense fallback={<div className="h-80 w-full max-w-md animate-pulse rounded-[10px] bg-card/50" />}>
          <ForgotPasswordForm />
        </Suspense>
      </main>
    </div>
  );
}
