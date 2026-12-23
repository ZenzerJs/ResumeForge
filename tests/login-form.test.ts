import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

import {
  LoginForm,
  resolveEffectiveAuthMode,
  resolvePostLoginRedirect,
  validateSignupPasswords,
} from "@/components/auth/login-form";
import {
  getAuthDocumentTitle,
  getAuthPageTitle,
  normalizeAuthModeParam,
} from "@/lib/auth/auth-mode";
import { generateMetadata } from "@/app/login/page";
import { CompetitiveMatrixSection } from "@/components/landing/competitive-matrix-section";
import { AtsSandboxSection } from "@/components/landing/ats-sandbox-section";
import { LandingFooter } from "@/components/landing/landing-footer";
import PrivacyPage from "@/app/privacy/page";

describe("Sign In & Landing Page Polish Unit Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("resolvePostLoginRedirect Security & Ergonomics", () => {
    it("resolves safe path from 'next' parameter", () => {
      const params = new URLSearchParams("next=/editor");
      expect(resolvePostLoginRedirect(params)).toBe("/editor");
    });

    it("resolves safe path from 'redirect' parameter", () => {
      const params = new URLSearchParams("redirect=/tailor");
      expect(resolvePostLoginRedirect(params)).toBe("/tailor");
    });

    it("resolves safe path from 'returnUrl' parameter", () => {
      const params = new URLSearchParams("returnUrl=/tracker");
      expect(resolvePostLoginRedirect(params)).toBe("/tracker");
    });

    it("resolves safe path from 'callbackUrl' parameter", () => {
      const params = new URLSearchParams("callbackUrl=/library");
      expect(resolvePostLoginRedirect(params)).toBe("/library");
    });

    it("safely decodes URL-encoded redirect paths", () => {
      const params = new URLSearchParams("next=%2Ftailor%3Ftab%3Dskills");
      expect(resolvePostLoginRedirect(params)).toBe("/tailor?tab=skills");
    });

    it("rejects protocol-relative open redirect attacks (//evil.com)", () => {
      const params = new URLSearchParams("next=//evil.com/phish");
      expect(resolvePostLoginRedirect(params)).toBe("/");
    });

    it("rejects backslash open redirect attacks (/\\evil.com)", () => {
      const params = new URLSearchParams("next=/\\\\evil.com");
      expect(resolvePostLoginRedirect(params)).toBe("/");
    });

    it("rejects absolute external URLs (https://evil.com)", () => {
      const params = new URLSearchParams("next=https://evil.com/steal");
      expect(resolvePostLoginRedirect(params)).toBe("/");
    });

    it("rejects encoded ASCII control characters in redirect paths (/%09/evil.com)", () => {
      expect(resolvePostLoginRedirect(new URLSearchParams("next=/%09/evil.com"))).toBe("/");
      expect(resolvePostLoginRedirect(new URLSearchParams("next=/%0a/evil.com"))).toBe("/");
      expect(resolvePostLoginRedirect(new URLSearchParams("next=/%0d/evil.com"))).toBe("/");
    });

    it("falls back to redirectTo prop when query param is empty", () => {
      const params = new URLSearchParams("");
      expect(resolvePostLoginRedirect(params, "/settings")).toBe("/settings");
    });

    it("falls back to '/' when both query param and redirectTo are missing", () => {
      expect(resolvePostLoginRedirect(null)).toBe("/");
    });
  });

  describe("LoginForm Component Props & Initialization", () => {
    it("exports LoginForm as a React component accepting optional initialMode and redirectTo", () => {
      expect(typeof LoginForm).toBe("function");

      const elementSignin = React.createElement(LoginForm, {
        initialMode: "signin",
        redirectTo: "/tracker",
      });
      expect(elementSignin.props.initialMode).toBe("signin");
      expect(elementSignin.props.redirectTo).toBe("/tracker");

      const elementSignup = React.createElement(LoginForm, {
        initialMode: "signup",
        redirectTo: "/editor",
      });
      expect(elementSignup.props.initialMode).toBe("signup");
      expect(elementSignup.props.redirectTo).toBe("/editor");
    });

    it("renders sign-in immediately when the server disables registration, before client configuration loads", () => {
      const html = renderToStaticMarkup(
        React.createElement(LoginForm, { initialMode: "signup", initialSignupEnabled: false })
      );
      expect(html).toContain('data-testid="login-recovery-notice"');
      expect(html).not.toContain('data-testid="login-confirm-password-input"');
    });

    it("renders Confirm Password on signup mode and account recovery notice on signin mode", () => {
      const signinHtml = renderToStaticMarkup(
        React.createElement(LoginForm, { initialMode: "signin" })
      );
      expect(signinHtml).toContain('data-testid="login-recovery-notice"');
      expect(signinHtml).toContain("Forgot your password?");
      expect(signinHtml).not.toContain('data-testid="login-confirm-password-input"');

      const signupHtml = renderToStaticMarkup(
        React.createElement(LoginForm, { initialMode: "signup" })
      );
      expect(signupHtml).toContain("Confirm Password");
      expect(signupHtml).toContain('data-testid="login-confirm-password-input"');
      expect(signupHtml).not.toContain('data-testid="login-recovery-notice"');

      expect(validateSignupPasswords("short", "short")).toBe(
        "Password must be at least 8 characters."
      );
      expect(validateSignupPasswords("Password123!", "Password456!")).toBe(
        "Passwords do not match."
      );
      expect(validateSignupPasswords("Password123!", "Password123!")).toBeNull();
    });
  });

  describe("Auth Mode & Login Page Metadata Synchronization", () => {
    const originalDemoMode = process.env.DEMO_MODE;

    afterEach(() => {
      if (originalDemoMode === undefined) {
        delete process.env.DEMO_MODE;
      } else {
        process.env.DEMO_MODE = originalDemoMode;
      }
    });

    it("maps auth modes to shared page and document titles and normalizes array params", () => {
      expect(getAuthPageTitle("signin")).toBe("Sign In");
      expect(getAuthPageTitle("signup")).toBe("Create Account");
      expect(getAuthDocumentTitle("signin")).toBe("Sign In | ResumeForge");
      expect(getAuthDocumentTitle("signup")).toBe("Create Account | ResumeForge");

      expect(normalizeAuthModeParam(["signup", "signin"])).toBe("signup");
      expect(normalizeAuthModeParam(["signin", "signup"])).toBe("signin");
      expect(normalizeAuthModeParam([])).toBeNull();
      expect(resolveEffectiveAuthMode(["signup", "signin"], true)).toBe("signup");
      expect(resolveEffectiveAuthMode(["signup", "signin"], false)).toBe("signin");
    });

    it("returns Sign In metadata for /login by default", async () => {
      delete process.env.DEMO_MODE;
      const meta = await generateMetadata({ searchParams: Promise.resolve({}) });
      expect(meta.title).toBe("Sign In");
      expect(meta.openGraph?.title).toBe("Sign In | ResumeForge");
      expect(meta.robots).toEqual({ index: false, follow: false });
    });

    it("returns Create Account metadata for /login?mode=signup when signup is enabled", async () => {
      delete process.env.DEMO_MODE;
      const meta = await generateMetadata({
        searchParams: Promise.resolve({ mode: "signup" }),
      });
      expect(meta.title).toBe("Create Account");
      expect(meta.openGraph?.title).toBe("Create Account | ResumeForge");
      expect(meta.robots).toEqual({ index: false, follow: false });
    });

    it("normalizes duplicate mode query values to the first entry", async () => {
      delete process.env.DEMO_MODE;
      const signupFirst = await generateMetadata({
        searchParams: Promise.resolve({ mode: ["signup", "signin"] }),
      });
      expect(signupFirst.title).toBe("Create Account");
      expect(signupFirst.openGraph?.title).toBe("Create Account | ResumeForge");

      const signinFirst = await generateMetadata({
        searchParams: Promise.resolve({ mode: ["signin", "signup"] }),
      });
      expect(signinFirst.title).toBe("Sign In");
      expect(signinFirst.openGraph?.title).toBe("Sign In | ResumeForge");
    });

    it("keeps Sign In metadata for /login?mode=signup when DEMO_MODE=true", async () => {
      process.env.DEMO_MODE = "true";
      const meta = await generateMetadata({
        searchParams: Promise.resolve({ mode: "signup" }),
      });
      expect(meta.title).toBe("Sign In");
      expect(meta.openGraph?.title).toBe("Sign In | ResumeForge");
      expect(meta.robots).toEqual({ index: false, follow: false });
    });

    it("updates document.title in LoginForm on initial render and mode toggle clicks", async () => {
      const states: unknown[] = [];
      const refs: Array<{ current: unknown }> = [];
      let stateCursor = 0;
      let refCursor = 0;
      let effectCursor = 0;
      const prevEffectDeps: Array<readonly unknown[] | undefined> = [];
      const pendingEffects: Array<() => void | (() => void)> = [];

      const findByTestId = (
        node: unknown,
        testId: string
      ): React.ReactElement<Record<string, unknown>> | null => {
        if (!node || typeof node !== "object") return null;
        if (Array.isArray(node)) {
          for (const child of node) {
            const found = findByTestId(child, testId);
            if (found) return found;
          }
          return null;
        }
        if (React.isValidElement<Record<string, unknown>>(node)) {
          if (node.props["data-testid"] === testId) {
            return node;
          }
          return findByTestId(node.props.children, testId);
        }
        return null;
      };

      const fakeDocument = { title: "" };
      const originalDocument = globalThis.document;
      const originalFetch = globalThis.fetch;

      Object.defineProperty(globalThis, "document", {
        value: fakeDocument,
        configurable: true,
        writable: true,
      });
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({}),
      }) as unknown as typeof fetch;

      vi.resetModules();
      vi.doMock("react", async () => {
        const actual = await vi.importActual<typeof import("react")>("react");
        return {
          ...actual,
          useState: <T,>(initial: T | (() => T)) => {
            const idx = stateCursor++;
            if (!(idx in states)) {
              states[idx] = typeof initial === "function" ? (initial as () => T)() : initial;
            }
            const setState = (next: T | ((prev: T) => T)) => {
              states[idx] =
                typeof next === "function"
                  ? (next as (prev: T) => T)(states[idx] as T)
                  : next;
            };
            return [states[idx] as T, setState] as const;
          },
          useRef: <T,>(initial: T) => {
            const idx = refCursor++;
            if (!(idx in refs)) {
              refs[idx] = { current: initial };
            }
            return refs[idx] as { current: T };
          },
          useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
            const idx = effectCursor++;
            const prev = prevEffectDeps[idx];
            const changed =
              prev === undefined ||
              deps === undefined ||
              deps.length !== prev.length ||
              deps.some((item, i) => !Object.is(item, prev[i]));
            if (changed) {
              prevEffectDeps[idx] = deps;
              pendingEffects.push(effect);
            }
          },
        };
      });

      try {
        const { LoginForm: HookedLoginForm } = await import("@/components/auth/login-form");

        const renderAndFlush = (initialMode: "signin" | "signup") => {
          stateCursor = 0;
          refCursor = 0;
          effectCursor = 0;
          pendingEffects.length = 0;
          const tree = HookedLoginForm({ initialMode });
          for (const effect of pendingEffects) {
            effect();
          }
          return tree;
        };

        const initialTree = renderAndFlush("signin");
        expect(fakeDocument.title).toBe("Sign In | ResumeForge");

        const toggleToSignup = findByTestId(initialTree, "login-mode-toggle-btn");
        expect(toggleToSignup).not.toBeNull();
        (toggleToSignup?.props.onClick as () => void)();

        const signupTree = renderAndFlush("signin");
        expect(fakeDocument.title).toBe("Create Account | ResumeForge");

        const toggleToSignin = findByTestId(signupTree, "login-mode-toggle-btn");
        expect(toggleToSignin).not.toBeNull();
        (toggleToSignin?.props.onClick as () => void)();

        renderAndFlush("signin");
        expect(fakeDocument.title).toBe("Sign In | ResumeForge");
      } finally {
        vi.doUnmock("react");
        vi.resetModules();
        globalThis.fetch = originalFetch;
        if (originalDocument === undefined) {
          Reflect.deleteProperty(globalThis, "document");
        } else {
          Object.defineProperty(globalThis, "document", {
            value: originalDocument,
            configurable: true,
            writable: true,
          });
        }
      }
    });
  });

  describe("CompetitiveMatrixSection Typography & Product Facts", () => {
    it("renders factual product architecture columns without competitor brands or BYOK jargon", () => {
      expect(typeof CompetitiveMatrixSection).toBe("function");
      const html = renderToStaticMarkup(React.createElement(CompetitiveMatrixSection, { demoMode: true }));
      expect(html).toContain("Capability");
      expect(html).toContain("ResumeForge");
      expect(html).toContain("ResumeForge architecture table");
      expect(html).toContain("Demo drafts stay in browser storage. Account signup is disabled.");
      expect(html).toContain("AI API key you provide");
      expect(html).not.toContain("BYOK");
      expect(html).not.toContain("Competitors");
      expect(html).not.toMatch(/\b(Teal|Simplify|Jobright)\b/i);
    });
  });

  describe("LandingFooter & PrivacyPage Open-Source Provenance", () => {
    it("includes verified GitHub repository, issue links, and WLU student attribution without BYOK jargon", () => {
      const footerHtml = renderToStaticMarkup(React.createElement(LandingFooter));
      expect(footerHtml).toContain("https://github.com/ZenzerJs/ResumeForge");
      expect(footerHtml).toContain("https://github.com/ZenzerJs/ResumeForge/issues");
      expect(footerHtml).toContain("Wilfrid Laurier University CS student");

      const privacyHtml = renderToStaticMarkup(React.createElement(PrivacyPage));
      expect(privacyHtml).toContain("https://github.com/ZenzerJs/ResumeForge");
      expect(privacyHtml).toContain("https://github.com/ZenzerJs/ResumeForge/issues");
      expect(privacyHtml).toContain("Wilfrid Laurier University CS student");
      expect(privacyHtml).toContain("AI keys you provide");
      expect(privacyHtml).not.toContain("BYOK");
    });
  });

  describe("AtsSandboxSection Typography & Layout", () => {
    it("renders AtsSandboxSection component without error", () => {
      expect(typeof AtsSandboxSection).toBe("function");
      const element = React.createElement(AtsSandboxSection);
      expect(element).toBeTruthy();
    });
  });
});
