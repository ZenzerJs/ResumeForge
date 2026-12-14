# ResumeForge → Antigravity handoff

13 December 2026 · Local checkpoint after RF-35

## Resume here

Open the existing Resume-Forge checkout on `codex/rf35-ai-usage`. The last audited commit is `9d49ec7278f7e2fa254a71e360921f4495ab13a5` and includes the RF-35 implementation `bab5c5f`. This note follows that commit. Verify ancestry with `git merge-base --is-ancestor 9d49ec7 HEAD` before branching. A checkout from main may lack most of this work. Preserve local edits. No deployment, external mail, real provider traffic or production data changes.

Read [AGENTS.md](../../AGENTS.md) and [DESIGN.md](../../DESIGN.md) before UI work. Use the [audit plan](resumeforge-audit-handoff.md) for requirements and the [implementation log](../implementation-log.md) for actual changes, files, tests and caveats. Keep one concern per branch. The user wants continued implementation and documentation without stopping after each ticket.

## How much is left?

| Evidence at this checkpoint | Items | Count |
| --- | --- | ---: |
| Every numbered acceptance case checked | 06, 33, 35, 36 | 4 |
| Implementation logged, acceptance reconciliation or additional work needed | 01–05, 09, 11, 12, 14, 17, 21, 23–31, 40 | 21 |
| No dedicated implementation checkpoint located | 07, 08, 10, 13, 15, 16, 18–20, 22, 32, 34, 37–39 | 15 |

**25 of 40 items have recorded work.** The plan marks 12 of 125 numbered cases complete. The other 113 include existing tested features whose boxes were never updated. Neither ratio measures effort remaining. For each unchecked case, compare the named behavior with the current code and tests. Record test paths and results before ticking it. Keep manual and partial cases open.

## What already exists

- **01, 02, 11, 12, 30** — Discover eligibility, broader requirement parsing and corrections, mobile filters, persistent filter history and listing previews. Keep the approved either-score threshold for eligible rows. Unknown rows stay out of positive thresholds.
- **03–05, 09, 14, 17** — Tailor onboarding, Home resume links, version comparison and independent restoration, guest/account isolation, meaningful export names and local readiness checks. RF-04-2 still needs real deadline and follow-up fields. Never infer due dates from posting age.
- **21, 23–29** — PDF readability views, consistency checks, command search, recent items, editor focus and layout recovery, Evidence Bank guidance and Tracker bulk archive with undo. RF-21-3 still needs real assistive technology and print checks. RF-27 covers Editor. Recheck other workspaces. Bulk archive does not settle retention policy.
- **31, 33** — Provider previews for ATS feedback, evidence extraction, patches and editor chat. Review other outbound paths individually. Claim review checks cited quantities and excerpts. PostgreSQL checks covered rejection and archival.
- **06, 35, 36** — In-flight sharing for matching signed-in patch and review requests, recovery for failed AI work, optional monthly limits and dated prices. Limits are browser/workspace scoped. Reserve before dispatch, count timeouts and retries, release confirmed duplicates. Clearing history preserves the count. Unknown token usage or rates remain unknown. No global billing ledger.
- **40** — Local ZIP preservation and hash checks. Durable storage, quota, deletion and confirmed submission history remain separate work. Export alone must never mark a job applied.

Earlier work includes the landing and workspace redesign, SSO, job feed and local performance passes. See the dated log for measured results. No production performance result is implied.

## First implementation task — [RF-32 writing preferences](resumeforge-audit-handoff.md#item-32)

1. Branch from the verified checkpoint. Inspect the four files linked under RF-32 and their direct dependencies. Trace where preview, generation and RF-06 request identity receive the same settings.
2. Validate spelling, length and tone. Show a synthetic example before saving. Resolve document override, then workspace default, then safe fallback. Include the resolved preference version in request identity so previous wording cannot be reused after a change.
3. Apply preferences only to proposed prose. Preserve quoted evidence, proper nouns, technical terms, numbers and citation IDs. Never rewrite saved letters or master data on preference changes.
4. Test invalid enums and protected terms, separate R1/R2 overrides, request invalidation, reset and reopening saved letters. Verify no-key templates preserve verified summaries verbatim. Reuse the plan's RF-32-1 through RF-32-3 cases.

## Remaining sequence and decisions

- Independent candidates after RF-32 include RF-34 alternate rewrites, RF-07 job intelligence, RF-22 job comparison, RF-18 evidence reuse, RF-37 skill gaps, RF-19 posting changes and RF-20 practice progression.
- Plan RF-08 application events before RF-39 outcome reporting. Connect RF-38 interview questions to RF-40 submitted revisions. RF-16 portable backup needs ownership and restore checks.
- Revisit the [decision table](resumeforge-audit-handoff.md) before RF-10 migration, RF-13 password recovery, RF-15 retention, RF-39 cohort comparisons and RF-40 durable storage. No silent master replacement, password-store changes, purge jobs or trend claims. Verify the user foreign-key map before any legacy User deletion. Keep external recovery mail off.

## Verification and closeout

Last RF-35 local baseline passed lint, typecheck, production build, 1,329 Vitest cases across 175 files, and 35 selected Chromium cases (27 regular, 8 demo). Browser responses were mocked. The earlier 12 PostgreSQL checks belong to RF-33. These are historical results. This transfer note changes documentation only.

Run `npm run lint`, `npm run typecheck`, `npm run test` and `npm run build` for implementation changes, plus `npm run check:env` for environment reads. Delegate Playwright to a dedicated agent. Use synthetic data and isolated Postgres. Recreate any temporary browser configs if absent. Record failures, fixes, exact rerun totals, changed files, remaining gaps and commit IDs in the implementation log and walkthrough. Update the matching acceptance cases. Keep DESIGN.md unchanged unless approved.
