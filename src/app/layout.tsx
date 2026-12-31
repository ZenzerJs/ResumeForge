import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { KeyboardShortcutsModal } from "@/components/ui/keyboard-shortcuts-modal";
import { SkipLink } from "@/components/navigation/skip-link";
import { SessionBootstrap } from "@/components/auth/session-bootstrap";
import { getServerSessionPayload } from "@/lib/security/server-session";
import { demoConfig } from "@/lib/demo-mode";
import { getAppBaseUrl } from "@/lib/seo/metadata";
import "./globals.css";

const hankenGrotesk = localFont({
  src: [
    { path: "./fonts/HankenGrotesk-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/HankenGrotesk-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/HankenGrotesk-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-hanken",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: [
    { path: "./fonts/JetBrainsMono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/JetBrainsMono-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});

const defaultUrl = getAppBaseUrl();

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: {
    default: "ResumeForge — AI Resume Workspace",
    template: "%s | ResumeForge",
  },
  description:
    "Craft truthful, job-specific resume variants from one protected master resume. Use as a guest, or sign in to save. Evidence-grounded, zero-hallucination AI with live Typst WASM preview.",
  keywords: [
    "Resume",
    "Typst",
    "AI Resume Tailoring",
    "ATS Score",
    "Cover Letter Generator",
    "Guest Resume Editor",
    "Evidence Bank",
  ],
  authors: [{ name: "ResumeForge Team" }],
  creator: "ResumeForge",
  publisher: "ResumeForge",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "ResumeForge — AI Resume Workspace",
    description:
      "Craft truthful, job-specific resume variants from one protected master resume. Use as a guest, or sign in to save.",
    siteName: "ResumeForge",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ResumeForge — AI Resume Workspace",
    description:
      "Craft truthful, job-specific resume variants from one protected master resume. Evidence-grounded AI with Typst WASM compilation.",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon", type: "image/png" },
    ],
    apple: "/apple-icon",
  },
};

export const viewport: Viewport = {
  themeColor: "#121010",
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialSession = await getServerSessionPayload();
  const initialDemoConfig = demoConfig();

  return (
    <html
      lang="en"
      className={`dark ${hankenGrotesk.variable} ${jetbrainsMono.variable}`}
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <body
        className="bg-background text-on-surface font-body-regular antialiased min-h-screen"
        suppressHydrationWarning
      >
        <SkipLink />
        <SessionBootstrap
          initialSession={initialSession}
          initialDemoConfig={initialDemoConfig}
        >
          {children}
        </SessionBootstrap>
        <KeyboardShortcutsModal />
        {process.env.VERCEL === "1" ? <Analytics /> : null}
      </body>
    </html>
  );
}
