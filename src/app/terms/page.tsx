import type { Metadata } from "next";
import Link from "next/link";
import { TopNav } from "@/components/navigation/top-nav";
import { WorkspaceAtmosphere } from "@/components/design-system/workspace-atmosphere";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  path: "/terms",
  title: "Terms of Service",
  description: "Terms and conditions for using ResumeForge workspace and deterministic tools.",
});

export default function TermsPage() {
  return (
    <div className="relative min-h-dvh bg-background text-on-surface-variant">
      <WorkspaceAtmosphere variant="quiet" />
      <TopNav />
      <main
        id="main-content"
        tabIndex={-1}
        className="relative z-10 mt-[calc(4rem+env(safe-area-inset-top))] outline-none scroll-mt-16"
      >
        <header className="mx-auto max-w-3xl px-5 py-12 md:px-8 md:py-16">
          <h1 className="text-5xl font-bold tracking-tight text-foreground sm:text-6xl">Terms of Service</h1>
          <p className="mt-4 text-sm text-text-secondary">Last updated: August 14, 2026</p>
        </header>
        <div className="paper-reading">
          <div className="mx-auto max-w-3xl space-y-8 px-5 py-12 text-base leading-relaxed md:px-8">
            <section>
              <h2 className="text-2xl font-bold tracking-tight">1. Service Overview</h2>
              <p className="mt-2">
                ResumeForge is an evidence-grounded resume tailoring and document compilation workspace.
                It operates on a guest-ready browser and hosted Postgres workspace with Bring-Your-Own-Key (BYOK)
                AI routing designed to guarantee user ownership of career data and prevent factual hallucination.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">2. User Ownership of Content</h2>
              <p className="mt-2">
                You retain 100% ownership of your resume documents, evidence items, job tracking data,
                and generated variants. ResumeForge does not claim any intellectual property rights over
                your personal career records or documents.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">3. BYOK &amp; API Usage</h2>
              <p className="mt-2">
                When you supply your own API keys (e.g. OpenAI, Anthropic, Gemini, or local models),
                you are responsible for complying with the respective provider terms. API keys remain in
                your browser storage and are never resold or used for training central models.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">4. Evidence Grounding &amp; Accuracy</h2>
              <p className="mt-2">
                ResumeForge provides deterministic guardrails to prevent AI fabrication. However, you
                remain ultimately responsible for reviewing and certifying the accuracy of all resume
                submissions and job applications made with tailored documents.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">5. Disclaimer of Warranties</h2>
              <p className="mt-2">
                The service is provided &ldquo;as is&rdquo; without warranties of any kind. ResumeForge does
                not guarantee specific interview offers or employment outcomes.
              </p>
            </section>
            <p className="border-t border-black/20 pt-6 font-semibold">
              <Link
                href="/"
                className="underline hover:no-underline"
              >
                Back to home
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
