# AGENTS.md — AI Engineering Guidelines for ResumeForge

Welcome, AI Agent (Gemini, Claude, GPT, or custom subagent).

This repository is governed by strict architecture, security, and scoping rules. You must read and follow these guidelines unconditionally on every turn and task.

Before building or changing UI, read DESIGN.md.

---

## Invariants

Hard rules for every agent. Sprint 1 signed decisions sit under them so later tasks do not relitigate them.

1. Postgres is the only source of truth. No SQLite runtime. Fix any doc that says otherwise.
2. All AI/LLM output is Zod-validated before it touches the DB.
3. API keys (BYOK) never persist server-side. Never log request bodies that may contain keys. `src/lib/security/safe-fetch.ts` keeps its private-IP block.
4. No destructive migration runs without a verified `--dry-run` report committed to the PR. Do not drop `Patch.evidenceCitations` in the same PR that adds `PatchCitation`.
5. Every task ends with passing `npm run check:env`, `npm run lint`, `npm run typecheck`, `npm run test`, `npm run test:integration`, `npm run build`, (when UI, API, export, Playwright config, or `e2e/` paths change) `npm run test:e2e:demo`, (before release or `main` merges) `npm run test:e2e:release`, and (when `.github/` files change) `actionlint`.
6. One branch, one concern. Conventional commits (`feat:`, `fix:`, `chore:`, `test:`).

Signed Sprint 1 decisions:

- Patch citations store `evidenceId` and/or `bulletId`. At least one is required. If both are set and `bullet.evidenceId !== evidenceId`, reject the citation. `onDelete: Restrict` blocks hard delete only. Archive stays application logic.
- Better Auth models are `AuthUser`, `Session`, `Account`, and `Verification`. `AuthUser.id === User.id`. Do not delete legacy `User` rows until `docs/user-fk-map.md` lists every relation and its cascade behavior.
- `calculateMatchScore` with empty requirements keeps core-stack at 100. Ticket `RF-SCORE-NULL` (later sprint) introduces `scorable: false` instead of flipping that number.
- `APP_ACCESS_SECRET` stays the session signing secret until the Better Auth cutover.

---

## Scoping & Context Rules (Ponytail + Caveman)

- **Targeted File Inspection**: When asked to inspect, debug, optimize, or edit specific files, inspect ONLY the target files and their direct imports. DO NOT read foundational docs or run git status.
- **Reference Docs (On-Demand Only)**: Consult docs/ (architecture.md, data-model.md, ai-guardrails.md) ONLY when explicitly instructed to plan a multi-phase system roadmap. Never load them for file-specific tasks.

---

## Core Scoping Discipline

- **Strict Task Boundaries**: Implement ONLY the task assigned to you. Do NOT add extra utilities, refactor adjacent modules, or build unrequested features "while you were in there."
- **No Speculation**: Never guess file paths, schema structures, or variable names. Inspect existing source files using code viewing tools before writing code.
- **No Silent Overwrites**: You must never modify master data records without explicit user confirmation.

---

## Required Pre-Completion Checks

Never mark a task complete or report success to the user until ALL of the following automated verification checks pass cleanly:

```bash
npm run check:env          # Environment parity check
npm run lint               # ESLint rules check across src, packages, scripts, tests, e2e, prisma (--max-warnings=0)
npm run typecheck          # TypeScript compilation check (tsc --noEmit)
npm run test               # Vitest unit & smoke tests
npm run test:integration   # PostgreSQL integration tests
npm run build              # Prisma compilation and Next.js build
npm run test:e2e:demo      # Playwright demo E2E & resume render gate (all 7 demo specs)
npm run test:e2e:release   # Isolated release E2E suite (@persistent and @demo, no API keys)
```

When modifying files under `.github/`, also run `actionlint` locally using either the pinned CI Docker image or a local `actionlint` binary:

```bash
docker run --rm -v "$(pwd):/repo" --workdir /repo rhysd/actionlint:1.7.7
# or, if installed locally:
actionlint
```

If any check fails, you must diagnose the full, un-truncated error log, fix the root cause, and re-run all checks until they pass.

---

## Playwright & Execution Reporting Discipline

- **Subagent Delegation for Playwright**: Always delegate Playwright test execution (`npx playwright test`) to a dedicated subagent to monitor and report test status.
- **No Premature Reporting**: Never state that commands or tests ran without error if they are still executing in the background. State in-progress status explicitly until completion notification is received.
- **Unbiased Transparency on Failures**: Always act as an unbiased marker. If any test or command fails during development (such as an interim timeout or parsing error), explicitly report the failure, root cause diagnosis, code fix applied, and final re-test verification status.

---

## Mandatory Post-Phase Walkthrough Artifact

After completing any phase or major implementation task, you MUST write or update a comprehensive `walkthrough.md` artifact (in `<appDataDir>\brain\<conversation-id>/walkthrough.md`) detailing:
1. Deliverable Summary of implemented features
2. Full list of created/modified files
3. Automated verification test results (`lint`, `typecheck`, `test`, `build`)
4. Known limitations and deferred scope items
5. Suggested next task


---

## The Patch-Only AI Contract

When writing code or prompts for AI modules:
1. Output MUST strictly conform to the `Patch` object schema defined in [`docs/ai-guardrails.md`](docs/ai-guardrails.md).
2. Every change MUST cite valid `evidenceIds` from the user's Evidence Bank.
3. If a job requirement cannot be matched to verified evidence, return an explicit `Gap` item — NEVER invent or hallucinate experience.

---

## Environment & Secrets Safety

- Never write API keys, tokens, or plaintext credentials into `.env`, code, database models, or log outputs.
- Read settings from environment variables or OS keychain references only.
