import type { Metadata } from "next";
import Link from "next/link";
import { TopNav } from "@/components/navigation/top-nav";
import { WorkspaceAtmosphere } from "@/components/design-system/workspace-atmosphere";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  path: "/privacy",
  title: "Privacy Policy",
  description:
    "How ResumeForge handles resume data, guest sessions, accounts, and AI API keys you provide.",
});

export default function PrivacyPage() {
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
          <h1 className="text-5xl font-bold tracking-tight text-foreground sm:text-6xl">Privacy Policy</h1>
          <p className="mt-4 text-sm text-text-secondary">Last updated: August 12, 2026</p>
        </header>
        <div className="paper-reading">
          <div className="mx-auto max-w-3xl space-y-8 px-5 py-12 text-base leading-relaxed md:px-8">
            <section>
              <h2 className="text-2xl font-bold tracking-tight">What ResumeForge is</h2>
              <p className="mt-2">
                ResumeForge is an open-source resume workspace built by a Wilfrid Laurier University CS
                student. You can inspect the source code on{" "}
                <a
                  href="https://github.com/ZenzerJs/ResumeForge"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:no-underline"
                >
                  GitHub
                </a>
                , use it as a guest in this browser, or create an optional account so resumes, evidence,
                and jobs persist in our hosted database.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">Data we store</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <span className="font-semibold">Account data</span> — if you sign up: email, username, and a
                  hashed password. We do not store plaintext passwords.
                </li>
                <li>
                  <span className="font-semibold">Workspace data</span> — master resumes, evidence items, job
                  postings, tailored variants, and cover-letter drafts you save while signed in.
                </li>
                <li>
                  <span className="font-semibold">Guest data</span> — guest work stays in this browser session.
                  It is not written to the hosted database until you sign in.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">AI keys you provide</h2>
              <p className="mt-2">
                API keys you provide are encrypted in this browser’s IndexedDB vault using a
                non-extractable Web Crypto key, and are never stored in our database. Keys are sent to
                your chosen provider only when you run an AI action (extract, tailor, cover letter, ATS
                review). We do not sell keys or resume content.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">How AI requests work</h2>
              <p className="mt-2">
                When you opt in to an AI feature, relevant resume or job text is sent to the provider you
                configured (for example OpenAI, Anthropic, Gemini, or a custom endpoint). We do not use that
                content to train ResumeForge models. Provider retention is governed by that provider’s own
                policy.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">Cookies and sessions</h2>
              <p className="mt-2">
                A session cookie keeps you signed in. It is HttpOnly and used only for authentication. We do
                not use advertising trackers or sell personal information.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">Your choices</h2>
              <p className="mt-2">
                You can continue as a guest, sign in, edit or delete saved workspace items in the app, and
                sign out. Clearing site data in your browser removes local keys and guest drafts.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-bold tracking-tight">Contact &amp; source code</h2>
              <p className="mt-2">
                Questions, bug reports, or privacy requests can be opened on{" "}
                <a
                  href="https://github.com/ZenzerJs/ResumeForge/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:no-underline"
                >
                  GitHub Issues
                </a>{" "}
                or reviewed in the{" "}
                <a
                  href="https://github.com/ZenzerJs/ResumeForge"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:no-underline"
                >
                  ResumeForge repository
                </a>
                .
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
