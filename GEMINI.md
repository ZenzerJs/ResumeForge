# GEMINI.md — Agent Context Architecture for ResumeForge

## Stack & Verification

- **Stack:** Next.js (App Router), TypeScript, Tailwind CSS, CodeMirror, Typst WASM, Prisma + Postgres.
- **Verification:** Run the full CI verification suite before completion: `npm run check:env`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:integration`, `npm run build`, `npx playwright test --config playwright.demo.config.ts e2e/resume-layout-v2-verification.spec.ts` (Playwright resume render & export gate), and `actionlint` when `.github/` files change.

## Anti-Reread Circuit Breaker

- Never call `view_file` on the same file range more than once per task unless the file was modified or `/compress` occurred.
- If an edit target is ambiguous after one read, ask the user instead of re-reading.

## Noise Exclusions

- Never search or read `.next/`, `node_modules/`, `playwright-report/`, `test-results/`, or `*.db`.

## Structured State Protocol

- During multi-file execution, maintain `.gemini/state/session-map.md` with three compact sections:
  - `### Modified Interfaces`
  - `### Verified Checks`
  - `### Open Blockers`
- Update `.gemini/state/session-map.md` before any `/compress` or checkpoint.

## Safety Boundaries

- Never read, print, or modify `.env*` files.
- During read-only audits, write only to `AUDIT_REPORT.md` and make zero source edits.
