# ResumeForge | Product audit and implementation handoff

12 December 2026 · Local review · 40 work items · Proposed work

**Resuming implementation?** Read the [implementation log](../implementation-log.md) first. It records the local checkpoints for #9 and #1, later work, verification results and remaining limitations. Check the current branch against those commits before repeating earlier steps.

This document preserves the original audit and proposed acceptance tests. Results are recorded per checkpoint. No single test run covers all 40 items. An unchecked case may have partial coverage in the implementation log.

## Step 0. Preserve the audited checkout

**Audit base** · `4666451d505d3c09a62e337d8c5ac1b74d00cbbb` plus uncommitted changes in the main checkout. The hash identifies the parent only. A fresh worktree from that commit alone will miss local dependencies. File counts change as untracked folders expand. Use the file inventory and a new checkpoint SHA to establish reproducibility.

1. Before feature work, inventory tracked edits, deletions and untracked files. Review changes by concern, including the handoff itself. Exclude credentials, private documents, generated outputs and unrelated local tools. Preserve all unpublished work. Avoid blanket staging, resets and branch switches over pending edits.
2. With authorization, checkpoint reviewed changes in focused commits on concern-specific branches. Document which commits depend on each other and assemble a tested local baseline containing the required changes. Do not push or deploy. Record the final baseline SHA, remaining local differences, date and test results in the walkthrough.
3. Verify that baseline includes `src/lib/auth/`, `tests/sso.test.ts`, `e2e/feed-performance.spec.ts`, `scripts/benchmark-workspace.mjs`, `src/lib/ai/cover-letter-template.ts`, `prisma/schema.prisma` and the untracked migrations `prisma/migrations/20261205160000_better_auth_models/` and `prisma/migrations/20261212130000_no_social_credentials/`. Compare these paths against the actual commit tree before starting a separate worktree. Neither migration contains destructive SQL, but the second adds the `Account_identity_only` CHECK, which fails if any existing `Account` row stores `accessToken`, `refreshToken`, `idToken` or `password`. Count such rows in each target database with a read-only query before applying it.
4. Run the engineering checklist against that checkpoint using isolated test data. Record suite names, pass/fail/skip counts, environment and benchmark fixture. Separate pre-existing failures from regressions. Recheck cited line numbers when the SHA changes. Begin #9 after this baseline is documented.

**Legacy user relations for #10 and #13.** Review the current Prisma relations before designing identity changes. At audit time `docs/user-fk-map.md` was absent from this checkout and present on `feat/tonal-surface-depth`. Inspect that version with `git show feat/tonal-surface-depth:docs/user-fk-map.md` and reconcile it against current schema and migrations. AGENTS.md requires the complete relation and cascade map before deleting any legacy User row. Neither migration nor password recovery requires deleting users. Keep both flows non-destructive. A missing map blocks legacy deletion only.

## Decisions awaiting approval

These are proposals. Record the chosen policy, approver and date here when resolved. A product default never supplies an individual user's consent.

| Item | Decision | Proposed default until decided | Decision owner | Status |
| --- | --- | --- | --- | --- |
| #1 | Missing component display and threshold semantics | Show Unscored for unavailable fit and unavailable components as N/A. Preserve either-score threshold for eligible rows. | Product owner | Approved 2026-12-12 |
| #10 | Conflict handling for an existing master | Import as a separate draft. Require explicit confirmation for each replacement. | Product owner and affected account holder | Approved 2026-12-13 |
| #13 | Mail service, eligibility, expiry and session revocation | Local mail sink only. No external delivery. Expiring single-use tokens and session revocation. | Product owner and auth maintainer | Approved 2026-12-13 |
| #13 | Password store for recovery: legacy `User.passwordHash` or Better Auth email/password, which conflicts with the `Account_identity_only` CHECK | Recover against legacy `User.passwordHash`. Keep the CHECK unchanged. | Product owner and security reviewer | Approved 2026-12-13 |
| #15 | Archive retention, undo period and permanent deletion | Reversible archive only. Archived view and keyboard-accessible undo. No purge job. | Product owner | Approved 2026-12-13 |
| #40 | Exact file retention, storage quota and deletion | User-controlled local export only until retention is agreed. | Product owner | Open |
| #35 | Pricing and timeout policy | Use provider-published rates with visible last-checked dates. Show Unknown for missing rates. Reserve before dispatch and count timeouts. | Product owner | Approved 2026-12-13 |
| #39 | Minimum cohort size and comparison rules | Cohort by submission date; response = interview/offer/rejected/employer-response (excluding exports); show counts and denominators; minimum sample = 10 before trend claims. | Product owner | Approved 2026-12-13 |

## Sizing and rollback by item

Estimates cover implementation and testing. S means a contained change, M spans multiple components or a service, L involves persistence, cross-workflow coordination or an external dependency. Flag indicates a proposed feature flag. Test both states before rollout. For direct fixes, retain a safe fallback. Rollback must preserve ownership boundaries, accepted work and audit records.

| Item | Size | Flag | Rollback action |
| --- | --- | --- | --- |
| [#1](#item-1) | M | No | Disable personal filtering and hide unknown scores if eligibility fails. Never restore placeholder fit. |
| [#2](#item-2) | M | Yes | Restore inline controls using the same serialized query. |
| [#3](#item-3) | M | Yes | Restore current readiness panel and preserve job drafts. |
| [#4](#item-4) | L | Yes | Fall back to existing homepage and Continue link. |
| [#5](#item-5) | L | Yes | Hide comparison and retain all revisions. |
| [#6](#item-6) | L | Yes | Disable result reuse while keeping request guards. |
| [#7](#item-7) | L | Yes | Hide insights without removing postings or corrections. |
| [#8](#item-8) | L | Yes | Pause event writes. Keep existing history readable and reconcile missed events before resuming. |
| [#9](#item-9) | L | No | Disable ambiguous local reads and account-cache writes. Keep scoped drafts and quarantine intact. Verify guest and B cannot see A after rollback. |
| [#10](#item-10) | L | Yes | Pause imports and cleanup. Preserve source data, receipts and ID mappings. Reconcile acknowledged batches before resuming. Never replay master replacement. |
| [#11](#item-11) | L | Yes | Pin previous parser for new scans. Retain corrections and previous extraction versions. |
| [#12](#item-12) | S | No | Ignore new query fields gracefully and preserve supported links. |
| [#13](#item-13) | L | Yes | Disable delivery and redemption. Revoke outstanding recovery links and retain working sign-in methods. |
| [#14](#item-14) | S | No | Restore generic safe filenames for future downloads. |
| [#15](#item-15) | M | Yes | Disable new archive actions. Keep archived items discoverable and restorable. Suspend purges. |
| [#16](#item-16) | L | Yes | Suspend imports. Keep exports and prior backup readers available. |
| [#17](#item-17) | M | Yes | Return to manual review and preserve compilation checks. |
| [#18](#item-18) | M | Yes | Hide derived usage counts. Retain citation records. |
| [#19](#item-19) | L | Yes | Stop refresh jobs and retain saved versions. |
| [#20](#item-20) | L | Yes | Hide progression and preserve practice drafts and attempts. |
| [#21](#item-21) | M | Yes | Return to standard preview and preserve export validation. |
| [#22](#item-22) | M | Yes | Return to single-job view with selections intact. |
| [#23](#item-23) | M | Yes | Disable warnings without modifying source documents. |
| [#24](#item-24) | M | Yes | Disable shortcut and menu. Retain standard navigation. |
| [#25](#item-25) | S | Yes | Hide recent items and stop recording opens. |
| [#26](#item-26) | S | No | Restore standard layout without resetting editor buffers. |
| [#27](#item-27) | M | Yes | Ignore newer layout preferences and use safe defaults. |
| [#28](#item-28) | S | Yes | Hide prompts and retain dismissal choices. |
| [#29](#item-29) | L | Yes | Stop new batches. Reconcile partial operations using receipts before retry. |
| [#30](#item-30) | M | Yes | Restore existing preview dialog with focus and position intact. |
| [#31](#item-31) | M | Yes | Block affected AI sends if preview integrity fails. Keep manual tools available. |
| [#32](#item-32) | M | Yes | Use default writing preferences for new requests only. |
| [#33](#item-33) | L | Yes | Hide new presentation only. Keep citation validation and block unsupported edits. |
| [#34](#item-34) | M | Yes | Disable alternate requests and retain accepted patches. |
| [#35](#item-35) | L | Yes | Disable estimates. Pause paid calls subject to limits until enforcement is reliable. |
| [#36](#item-36) | M | Yes | Restore manual recovery and retain drafts. Never automatically resend. |
| [#37](#item-37) | M | Yes | Hide roadmap and preserve verified evidence. |
| [#38](#item-38) | M | Yes | Fall back to general practice and preserve private notes. |
| [#39](#item-39) | L | Yes | Hide trends and retain underlying application events. |
| [#40](#item-40) | L | Yes | Stop snapshot writes and cleanup. Keep authorized downloads and manifests readable. Verify existing hashes and reconcile incomplete uploads before resuming. |

## Start a new session

Copy this prompt when ready to authorize the first fix.

> Read AGENTS.md and docs/plans/resumeforge-audit-handoff.md. Verify the Step 0 checkpoint and baseline first. Work on #9 only. Inspect current storage and sign-out paths, reproduce with synthetic users in an isolated browser, and add a failing regression test before fixing. Preserve unclaimed drafts, do not touch real accounts or master records, and keep work local. If changing UI, read DESIGN.md first and leave it unchanged. Run required checks, delegate Playwright execution, and report proof for each acceptance case, remaining risks and changed files. Stop after this item.

Use the same prompt with a different item number for later sessions. An item number identifies its original position in the audit, not its urgency. Where an item requires product approval, start with a proposal and fixtures. Do not silently decide data retention, billing, external messaging or account migration policy.

### How to read this document

- **Observed** means reproduced in a local guest browser, often with synthetic state. A narrower reproduction is documented where relevant.
- **Code finding** means the implementation suggests a gap. Verify the end-to-end behavior on the current checkout before changing anything.
- **Proposal** describes a design or product decision. Check for existing capabilities and extend them where possible.
- **P0** protects privacy or decision accuracy. **P1** removes common workflow failures. **P2** improves frequent tasks. **P3** needs more evidence, data or product decisions.
- **U** means a deterministic unit test, **I** an integration test across services or persistence, **B** a browser test and **M** a manual review. Each numbered test states the setup, action and expected result. Test IDs stay stable for issue trackers.
- Paths below are relative to the repository. They are starting points. Inspect current code and direct imports before choosing a change. Many suggestions need no database change.

## Recommended sequence

| Order | Work items | Exit condition |
| --- | --- | --- |
| 1. Protect data | 9, 16, 10, 13, 15 | Switching accounts cannot expose drafts. Users can recover and transfer work safely. |
| 2. Correct job signals | 1, 11, 12, 2, 30 | Unknown scores stay unranked. A mobile user can find a job, inspect it and return to the same list. |
| 3. Finish an application | 3, 14, 5, 17, 21, 23, 40 | User can compare, check, export and later retrieve exactly what they submitted. |
| 4. Improve navigation | 25, 4, 24, 26, 27, 28, 29 | Returning users can resume work quickly. Guest, account and demo contexts stay separate. |
| 5. Make AI optional and understandable | 31, 33, 36, 6, 35, 32, 34 | Every AI flow has visible data boundaries, grounded outputs, recovery and a useful no-key path. |
| 6. Connect jobs and learning | 7, 18, 19, 22, 20, 37, 38 | Job evidence drives comparison, recommendations and practice. Every suggestion can be traced back to its source. |
| 7. Learn from outcomes | 8, 39 | Accurate event history exists before drawing conclusions. |

Sequence reflects dependencies. Promote #31 and #33 before expanding any provider integration. Split larger changes into independently testable slices. For example, #40 can start with a locally downloadable package and manifest before adding durable account storage.

### Baseline worth preserving

Previous local production-build review used Chromium, a warm server and five fresh guest contexts at 1440 × 900. The first 30 jobs took one summary request of 27,945 encoded body bytes. Median first card appeared at 222 ms. Home LCP was 152 ms and Tailor job input appeared at 175 ms. The alternate path for guest skill matching loads more text. Treat these as local reference points, never universal thresholds. Compare like-for-like fixtures on the same machine.

**Historical results only.** Earlier verification covered 1,130 Vitest cases and 16 selected Chromium cases. GitHub sign-in used a simulated provider with local PostgreSQL. Real consent, external job-board refreshes, paid AI requests, production metrics and a complete cross-browser review remain unverified.

Keep existing warm dark palette, amber actions, paper documents and restrained copper motion. Avoid returning to nested panels. Respect the user's pause setting and reduced motion. Keep essential actions visible with animation disabled.

## Shared test fixtures

Use synthetic data. Never rely on a live listing remaining available or a particular job board returning the same order.

| Fixture | Contents and purpose |
| --- | --- |
| G, A, B | Fresh guest, Alice and Ben. Use one isolated browser profile for identity transitions. Give each a distinct resume marker, job and evidence summary. Use separate contexts for independent devices. |
| R1, R2 | Protected master with a known hash and one editable variant. Include accented characters, a long project title, a URL and a two-page example. Hash the master before and after tests. |
| E1–E5 | Verified Python API project with one verified bullet and one unverified bullet, draft Docker project, archived SQL item, verified design project with a portfolio, and a planned Kubernetes course. Only valid verified evidence may back claims. |
| J0 | Valid posting with no extractable requirements. Store empty required and preferred arrays. Keep separate samples for a loading request, a parser failure and a placeholder description. |
| J1 | Backend Engineer. Python and PostgreSQL required. Docker preferred. Give the candidate Python only. Include one item with a deliberately invalid citation. |
| J2 | Product Design Intern. “You must submit a portfolio and build interactive prototypes. Figma is a plus. No coding experience required.” Preserve this exact text as a regression fixture. |
| J3, J4 | Same employer, title and location. Distinct requisition links ending in /101 and /102. Add a tracking-parameter copy of /101, a remote role, missing salary and separate CAD and USD examples. |
| F30, F501 | Deterministic feeds with 30 and 501 distinct recent roles. Include J0–J4, multiple cities and ties. Freeze the clock. Verify the documented 500-candidate boundary independently of filtering. |
| P | Mock provider with counters and selectable success, refusal, timeout, malformed JSON, invalid citations, 429 and late-response states. Use synthetic non-secret placeholders. Deny outbound provider traffic. |

For each storage operation, exercise normal storage, unavailable storage, a malformed old record and a failed write. For each data-backed list, check loading, empty, error, retry, stale responses and keyboard navigation. For each mutation, check double submission and retry after a lost response.

## Work item index

1. [Honest match scores](#item-1) · P0 · Observed
2. [Mobile discovery](#item-2) · P1 · Observed
3. [Tailor onboarding](#item-3) · P1 · Observed
4. [Returning-user dashboard](#item-4) · P2 · Proposal
5. [Resume version comparison](#item-5) · P1 · Proposal
6. [AI efficiency and cost visibility](#item-6) · P2 · Proposal
7. [Job intelligence](#item-7) · P2 · Proposal
8. [Application event history](#item-8) · P2 · Proposal
9. [Account and guest storage isolation](#item-9) · P0 · Observed with synthetic storage
10. [Complete guest migration](#item-10) · P1 · Code finding
11. [Broader job requirement extraction](#item-11) · P1 · Observed
12. [Persistent Discover filters](#item-12) · P1 · Observed
13. [Password recovery](#item-13) · P1 · Observed
14. [Descriptive export names](#item-14) · P1 · Code finding
15. [Archive and undo](#item-15) · P1 · Code finding
16. [Portable workspace backup](#item-16) · P1 · Proposal
17. [Application readiness checklist](#item-17) · P1 · Proposal
18. [Evidence reuse insights](#item-18) · P2 · Proposal
19. [Posting change detection](#item-19) · P2 · Proposal
20. [Interview practice progression](#item-20) · P2 · Proposal
21. [Resume readability views](#item-21) · P2 · Proposal
22. [Job comparison](#item-22) · P2 · Proposal
23. [Resume consistency checks](#item-23) · P2 · Proposal
24. [Global search and command menu](#item-24) · P2 · Proposal
25. [Recently opened documents](#item-25) · P2 · Proposal
26. [Distraction-free editor](#item-26) · P2 · Proposal
27. [Resilient workspace layouts](#item-27) · P2 · Code finding
28. [Contextual onboarding](#item-28) · P2 · Proposal
29. [Multi-select and bulk actions](#item-29) · P2 · Proposal
30. [Job preview without losing position](#item-30) · P2 · Proposal
31. [AI privacy preview](#item-31) · P1 · Proposal
32. [Personal writing preferences](#item-32) · P3 · Proposal
33. [Claim-level evidence review](#item-33) · P1 · Proposal
34. [Compare alternate rewrites](#item-34) · P3 · Proposal
35. [AI usage budgets](#item-35) · P3 · Proposal
36. [Provider failure recovery](#item-36) · P1 · Proposal
37. [Skill gap roadmap](#item-37) · P2 · Proposal
38. [Interview questions from submitted claims](#item-38) · P2 · Proposal
39. [Application outcome insights](#item-39) · P3 · Proposal
40. [Immutable application package snapshots](#item-40) · P1 · Proposal

<a id="item-1"></a>

## 1. Honest match scores

**P0 · Observed**

With no verified evidence, the 70%+ filter returned 30 roles. All 30 had zero required and preferred skills. The compatibility engine returned 75. This can make users prioritize the least understood jobs.

**Proposed change**

At [route.ts line 256](../../src/app/api/connectors/jobs/route.ts#L256), a positive threshold excludes a job only when both `compatibility.overallScore` and `scoreBreakdown.finalScore` fall below it. Either score alone can admit an unknown job. Check eligibility before that comparison. The [compatibility engine](../../src/lib/scoring/compatibility-engine.ts#L159-L176) supplies 80 for absent required skills, 70 for absent preferred skills and 75 overall when both lists are empty. Keep those internal defaults out of missing-component labels.

Separate score eligibility from arithmetic. Model missing evidence, missing requirements, parse failure and pending evaluation explicitly. Suppress percentages and rank unknowns last on fit sorts. Apply eligibility before filtering, counting and paging. Preserve the signed calculateMatchScore empty core-stack value of 100. Coordinate the separate scorable flag with RF-SCORE-NULL. Explain the distinction between job fit and the fraction of a guest's tags mentioned in a posting.

**Inspect first**

- [`src/lib/scoring/compatibility-engine.ts`](../../src/lib/scoring/compatibility-engine.ts)
- [`src/lib/scoring/user-evidence.ts`](../../src/lib/scoring/user-evidence.ts)
- [`src/app/api/connectors/jobs/route.ts`](../../src/app/api/connectors/jobs/route.ts)
- [`src/components/tracker/discover-feed.tsx`](../../src/components/tracker/discover-feed.tsx)
- [`tests/connectors-jobs-perf.test.ts`](../../tests/connectors-jobs-perf.test.ts)

**Acceptance tests**

- [x] **RF-01-1 · U** Score J0 and J1 with no verified evidence. Both lack a personal score. The compatibility fallback never reaches a fit badge. Existing core-stack arithmetic remains unchanged.
- [x] **RF-01-2 · I** At threshold 70, test (compatibility, final) pairs (70,69), (69,70), (70,70) and (69,69). For eligible rows under the current either-score rule, include the first three only. Repeat with missing requirements and missing evidence independently. Exclude every ineligible row even at (100,100). Verify totals, page boundaries and ordering across two pages. With filter off, unknown jobs remain browsable.
- [x] **RF-01-3 · B** Open Discover as G. Explain unavailable scoring and offer Add evidence. Add verified evidence and reload. J1 shows the matching skill and missing requirements. J0 offers review.
- [x] **RF-01-4 · U** Preferred-only with one of two matches gives 50 overall and no displayed required score despite the internal 80. Required-only with one of two matches gives 50 overall and no displayed preferred score despite the internal 70. Both empty gives Unscored despite 75. Keep a valid zero visible. A failed extraction offers retry.

<a id="item-2"></a>

## 2. Mobile discovery

**P1 · Observed**

At 390 × 844 the first card began about 632 px down. Search and multiple controls occupy most of the initial viewport.

**Proposed change**

Keep search, sort and a Filters button visible. Move secondary controls into an accessible sheet. Show removable chips and count active filters. Apply changes as a group. Retain desktop controls and share the state model with #12.

**Inspect first**

- [`src/components/tracker/discover-feed.tsx`](../../src/components/tracker/discover-feed.tsx)
- [`e2e/ws2-discover-filters.spec.ts`](../../e2e/ws2-discover-filters.spec.ts)

**Acceptance tests**

- [x] **RF-02-1 · B** At 390 × 844 with default text, target a visible first title and employer within the first 500 px. At 320 px and 200% zoom, no clipped controls or horizontal page scroll.
- [x] **RF-02-2 · B** Change city, radius and salary. Cancel restores the old query. Apply sends one list request and resets to page one.
- [x] **RF-02-3 · B** Open by keyboard. Focus enters the sheet, Escape restores the trigger and removing a chip announces the updated count.

<a id="item-3"></a>

## 3. Tailor onboarding

**P1 · Observed**

A fresh guest sees multiple missing prerequisites beside a loaded sample. Users may conclude that a master, an API key and verified evidence are needed to paste a job.

**Proposed change**

Choose one next action from the selected goal. Allow local extraction and saving immediately. Explain prerequisites only when the user requests dependent features. Keep sample data visibly separate. Offer Resume → Evidence → Job → Review → Export as an optional guide with deep links back to the current job.

**Inspect first**

- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)
- [`src/lib/tailor/application-context.ts`](../../src/lib/tailor/application-context.ts)
- [`src/components/landing/home-landing.tsx`](../../src/components/landing/home-landing.tsx)

**Acceptance tests**

- [x] **RF-03-1 · B** G pastes J1, extracts requirements and saves with no AI configuration. Reload restores the same role and text without inserting demo evidence.
- [x] **RF-03-2 · B** A opens a saved job, follows Add evidence and returns. The selected job and tab survive. Unsaved typing is preserved or explicitly protected.
- [x] **RF-03-3 · B** Request AI edits with missing prerequisites. Name the first missing requirement and show a usable alternative. Completed steps remain accessible.

<a id="item-4"></a>

## 4. Returning-user dashboard

**P2 · Proposal**

Returning applicants spend time finding the last job and deciding what needs attention. The homepage already has resume-work behavior. Extend it without displacing the public landing page.

**Proposed change**

Start with Continue, upcoming deadlines and jobs awaiting follow-up. Derive each card from real records with visible dates. Keep counts scoped to the current viewer and load secondary sections independently. Add comparisons only after #1 and #8.

**Inspect first**

- [`src/components/landing/home-landing.tsx`](../../src/components/landing/home-landing.tsx)
- [`src/lib/db/stats.ts`](../../src/lib/db/stats.ts)
- [`src/lib/tailor/application-context.ts`](../../src/lib/tailor/application-context.ts)

**Acceptance tests**

- [x] **RF-04-1 · B** A first-time guest sees the original landing page. After saving J1, Continue opens J1. Removing J1 prevents a dead link.
- [x] **RF-04-2 · I** Freeze time around local midnight. Due today and overdue counts agree with filtered tracker rows, including jobs with no due date.
- [x] **RF-04-3 · B** Fail one dashboard request. Other sections and New job keep working. Switching A to B removes A's details before B renders.

<a id="item-5"></a>

## 5. Resume version comparison

**P1 · Proposal**

Applicants need to verify exactly which facts and wording changed before sending a variant. Existing patch review provides a starting point.

**Proposed change**

Compare a selected baseline and variant at section and bullet level. Label additions, removals, moves and wording changes. Attach citation links and explain score changes only when both use the same job and scoring version. Restore into a new draft. Keep the master immutable.

**Inspect first**

- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)
- [`src/components/editor/editor-workspace.tsx`](../../src/components/editor/editor-workspace.tsx)
- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)

**Acceptance tests**

- [x] **RF-05-1 · U** Move a bullet and edit a second bullet. Report one move and one edit. Repeated text in another section stays distinct.
- [x] **RF-05-2 · B** Switch from side-by-side to stacked mobile view. Change labels remain understandable without color. Keyboard navigation reaches each change and citation.
- [x] **RF-05-3 · I** Restore R2 from an earlier version. A new editable draft appears. Hash of R1 and old versions remains unchanged. Missing source shows a recoverable error.

<a id="item-6"></a>

## 6. AI efficiency and cost visibility

**P2 · Proposal**

Tailor already guards repeated requests and reopens unchanged reviews. Extend consistent behavior to other expensive actions so users can predict work and recover from partial failures.

**Proposed change**

Build request identity from operation, viewer, provider, model, prompt version, role, source revision and verified evidence revision. Exclude secrets. Share in-flight work within one viewer. Invalidate stale results. Display estimated ranges only with known pricing. Keep durable caching an explicit privacy decision.

**Inspect first**

- [`src/components/tailor/ats-score-panel.tsx`](../../src/components/tailor/ats-score-panel.tsx)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)
- [`src/lib/ai/gateway.ts`](../../src/lib/ai/gateway.ts)

**Acceptance tests**

- [x] **RF-06-1 · I** Double-click review with P delayed. Count one provider call. Editing job text with unchanged skills invalidates the review and late responses do not replace the new result.
- [x] **RF-06-2 · I** Change evidence verification, model or account. No previous result is reused. Inspect logs for absence of raw material and keys.
- [x] **RF-06-3 · B** Fail one independent suggestion. Retry only that unit and preserve accepted work. If provider returns one atomic response, disclose the full retry cost first.

See the [in-flight route tests](../../tests/ai-in-flight.test.ts) and [Chromium cases](../../e2e/ai-efficiency.spec.ts). Sharing covers overlapping signed-in ATS and patch requests within a server process. Retries are full requests with unknown charges until pricing and usage are available.

<a id="item-7"></a>

## 7. Job intelligence

**P2 · Proposal**

Applicants need to decide whether a listing is actionable before investing in tailoring. A title match alone misses location, deadlines and eligibility.

**Proposed change**

Separate explicit constraints from preferences and unknowns. Cite matching posting excerpts, allow correction and show when last checked. Reuse requisition identity and expiry logic. Offer practice for verified gaps. Leave final application decisions with the user.

**Inspect first**

- [`src/lib/jobs/posting-identity.ts`](../../src/lib/jobs/posting-identity.ts)
- [`src/lib/jobs/expiry.ts`](../../src/lib/jobs/expiry.ts)
- [`src/components/tracker/job-detail-pane.tsx`](../../src/components/tracker/job-detail-pane.tsx)
- [`src/components/practice/practice-workspace.tsx`](../../src/components/practice/practice-workspace.tsx)

**Acceptance tests**

- [x] **RF-07-1 · U** J3 and J4 remain distinct. A tracking copy merges with its original. Remote with a residency restriction is labeled accurately.
- [x] **RF-07-2 · I** Expired, unreachable and undated fixtures receive different states. A timeout never marks a job closed. Saved applications remain accessible.
- [x] **RF-07-3 · B** Select a missing skill. Show source text and a relevant practice option. User correction changes only their record.

<a id="item-8"></a>

## 8. Application event history

**P2 · Proposal**

Current status alone cannot tell users which resume they submitted or when to follow up. Outcomes need a reliable history before analytics.

**Proposed change**

Record actor, event type, application identifier, occurrence time, recorded time and optional snapshot reference. Distinguish draft saved, exported, applied, interview, offer and rejection. Only explicit confirmation or a reliable source marks an application submitted. Corrections retain provenance.

**Inspect first**

- [`src/components/tracker/apply-sheet.tsx`](../../src/components/tracker/apply-sheet.tsx)
- [`src/components/tracker/outcomes-panel.tsx`](../../src/components/tracker/outcomes-panel.tsx)
- [`src/lib/db/applications.ts`](../../src/lib/db/applications.ts)
- [`prisma/schema.prisma`](../../prisma/schema.prisma)

**Acceptance tests**

- [x] **RF-08-1 · I** Replay the same saved-to-applied request after a lost response. One application and one applied event exist. A second account remains independent.
- [x] **RF-08-2 · B** Export R2 without applying. The timeline records export only. Confirm submission and show its timestamp and snapshot.
- [x] **RF-08-3 · I** Backdate an interview and correct its time. Timeline follows occurrence time, handles ties deterministically and retains the correction.

<a id="item-9"></a>

## 9. Account and guest storage isolation

**P0 · Observed with synthetic storage**

A guest Editor displayed a synthetic resume from resumeforge_typst_source with resumeforge_draft_migrated=true and no guest-draft flag. Editor also writes a signed-in master to that shared key. This demonstrates an unsafe fallback state. A real user's post-logout disclosure has not been demonstrated.

**Proposed change**

**Storage map at audit time** — follow `resumeforge_typst_source` and its aliases. Check current lines before implementing.

- [Editor](../../src/components/editor/editor-workspace.tsx#L583-L587) writes the account master and migration marker. The key is defined at line 69. Inspect reads at 499, 502 and the local fallback at 598.
- [Guest migration](../../src/components/auth/guest-migration-modal.tsx#L294) checks pending drafts at lines 60 and 294. Inspect cleanup at 204, 258 and 476.
- [App shell](../../src/components/design-system/app-shell.tsx#L154) and [Home](../../src/components/landing/home-landing.tsx#L644) read local state. Home also writes at 798 and 824.
- [AI sidebar](../../src/components/editor/ai-sidebar.tsx#L330) checks the base at 330 and 528 and writes at 553. [Patch review](../../src/components/tailor/patch-diff-review.tsx#L254) defaults the key at 254, compares at 485 and writes at 596.
- Also inspect Tailor workspace 913 and 923, tracker feed 569 and 601, job detail pane 357 and 372, apply sheet 185 and 258, and demo-client 6 and 38. Distinguish demo-only access from ordinary guest fallback.
- **Additional writers.** Editor also writes `STORAGE_KEY` at 515 (starter), 681, 735, 783 (on change), 802 (blank), 964 (`cleanMasterSource`), 1066 (`restoredSource`) and 1155. Lines 964 and 1066 can place account-master content in the shared key and need the same ownership rule as 585. Tailor writes at 927 and 2828 and passes the key to patch review at 2943 (demo only). Apply sheet reads at 262, 410 and 441 and writes at 288. Demo-client also reads at 10.
- **This list is a starting point, not a full inventory.** Before fixing, grep the literal `resumeforge_typst_source` across `src/` and `STORAGE_KEY` inside `editor-workspace.tsx` (other files define unrelated `STORAGE_KEY` constants). Fix every reader and writer, not only the lines named here.

Trace every reader and writer of resume, evidence, job, letter and practice data. Resolve identity before reading a draft. Keep guest data separate from account caches, clear account-specific memory on sign-out and invalidate other tabs. Quarantine ambiguous legacy data without showing or deleting it. Never infer ownership from a migration flag alone. Do not store provider credentials in drafts.

**Inspect first**

- [`src/components/editor/editor-workspace.tsx`](../../src/components/editor/editor-workspace.tsx)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)
- [`src/components/auth/session-user.ts`](../../src/components/auth/session-user.ts)
- [`src/components/auth/guest-migration-modal.tsx`](../../src/components/auth/guest-migration-modal.tsx)
- [`src/lib/tailor/application-context.ts`](../../src/lib/tailor/application-context.ts)

**Acceptance tests**

- [x] **RF-09-1 · B** In a fresh isolated guest context seed the migrated marker and a synthetic source. Open Editor, Home and Tailor. No marker appears in forms, preview, recent jobs or network requests. Legacy content remains recoverable through the intended owner flow.
- [x] **RF-09-2 · B** Use mocked A in two tabs. Sign out in one, then sign in as B. Browser Back, reload and tab refocus never show A's source or metadata. A separate guest draft survives.
- [x] **RF-09-3 · I** Delay or fail the session request. Show a neutral loading or retry state and make no ownership-dependent write. A late A response cannot hydrate B.
- [x] **RF-09-4 · B** Open a genuinely new guest draft, edit, reload and close the browser. It persists under its guest scope. A signed-in master and its hash stay unchanged.

<a id="item-10"></a>

## 10. Complete guest migration

**Identity prerequisite** — follow Step 0’s relation review. No legacy user deletion in this item.

**P1 · Code finding**

The guest migration flow handles resumes and evidence. Jobs are stored separately and local no-key letters can live on job.coverLetterDraft. Signing in can leave part of the workspace behind.

**Proposed change**

Inventory eligible jobs, notes, statuses, cover letters and evidence. Show counts and a conflict preview. Map old IDs to new scoped IDs before resolving citations. Keep the existing migration identity and resume conflict choices. Require explicit confirmation for master replacement. Clear only acknowledged guest records after validation. Depends on #9 and a recovery path from #16.

**Inspect first**

- [`src/components/auth/guest-migration-modal.tsx`](../../src/components/auth/guest-migration-modal.tsx)
- [`src/app/api/auth/migrate-guest-drafts/route.ts`](../../src/app/api/auth/migrate-guest-drafts/route.ts)
- [`src/components/tailor/cover-letter-panel.tsx`](../../src/components/tailor/cover-letter-panel.tsx)
- [`src/components/tracker/tracker-feed.tsx`](../../src/components/tracker/tracker-feed.tsx)

**Acceptance tests**

- [x] **RF-10-1 · I** Migrate a jobs-only guest and a letter with two citations. Prompt appears even without a resume. Job, note, status and valid references survive. Missing references require review.
- [x] **RF-10-2 · I** Migrate 51 evidence items. Fail the second batch after 50. Retry produces exactly 51 records with no duplicates. Unconfirmed data stays local.
- [x] **RF-10-3 · B** Dismiss the prompt, reopen it later, then switch accounts mid-transfer. No records transfer to the wrong account. Existing master remains unchanged without confirmation.
- [x] **RF-10-4 · I** Try two simultaneous imports of the same guest job and a different requisition with the same title. Keep each distinct job once.

<a id="item-11"></a>

## 11. Broader job requirement extraction

**P1 · Observed**

A design internship mentioning interactive prototypes returned zero extracted requirements. A job can be useful even if the engineering dictionary recognizes nothing.

**Proposed change**

Build a small labeled corpus for design, product, data, operations and engineering. Keep source spans and distinguish mandatory, preferred, excluded and inferred terms. Provide manual corrections with an explicit source. Reruns must preserve overrides. Pair with #1 so unknowns never look like a match.

**Inspect first**

- [`src/lib/jd-parser/parser.ts`](../../src/lib/jd-parser/parser.ts)
- [`src/lib/jd-parser/dictionary.ts`](../../src/lib/jd-parser/dictionary.ts)
- [`src/lib/jd-parser/types.ts`](../../src/lib/jd-parser/types.ts)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-11-1 · U** Parse J2. Portfolio and prototyping are mandatory, Figma preferred and coding excluded. Every term points to an original phrase.
- [x] **RF-11-2 · U** Compare plain text, sanitized HTML and bullet lists. Go must not match Google. SQL must not count as PostgreSQL without an explicit alias rule.
- [x] **RF-11-3 · I** Correct a requirement, rescan and reopen. User correction remains labeled. Report precision and recall per role family against a held-out fixture set, including false positives.

<a id="item-12"></a>

## 12. Persistent Discover filters

**P1 · Observed**

Selecting Toronto and 50 km left the URL unchanged. Reload reset city to All. Search, company, workplace, sort and page already have some URL support.

**Proposed change**

Use one validated serializer and parser for all controls. Include city, radius, source, salary, minimum score, date range and Canada-only. Omit defaults and invalid combinations. Preserve relevant unrelated parameters. Reset page once on an actual filter change. Keep private evidence and keys out of URLs.

**Inspect first**

- [`src/components/tracker/discover-feed.tsx`](../../src/components/tracker/discover-feed.tsx)
- [`src/app/api/connectors/jobs/route.ts`](../../src/app/api/connectors/jobs/route.ts)
- [`e2e/feed-performance.spec.ts`](../../e2e/feed-performance.spec.ts)

**Acceptance tests**

- [x] **RF-12-1 · U** Round-trip all supported filters including mixed-case input and search text with an ampersand. Unknown city removes radius. Invalid page becomes one.
- [x] **RF-12-2 · B** Choose Toronto, 50 km and a salary threshold. Reload and open the copied URL in another guest tab. Controls and first request agree without an intermediate unfiltered fetch.
- [x] **RF-12-3 · B** Navigate page two, change search, then use Back and Forward. List and controls match the chosen history policy. Clear all removes filters and returns page one.

<a id="item-13"></a>

## 13. Password recovery

**Identity prerequisite** — follow Step 0’s relation review. No legacy user deletion in this item.

**P1 · Observed**

Login currently explains that self-service reset is unavailable. Users without provider access can get locked out.

**Proposed change**

At audit time passwords live on the legacy `User.passwordHash` ([schema line 24](../../prisma/schema.prisma#L24)). Migration `20261212130000_no_social_credentials` adds the `Account_identity_only` CHECK, which requires `Account.password` and all token columns to stay NULL. Better Auth email/password credentials would therefore violate it. Choose one path and record it in Decisions awaiting approval: recover against legacy `User.passwordHash`, or adopt Better Auth email/password and revisit the CHECK as a reviewed security change. Do not relax the constraint inside this item.

Decide supported sign-in methods, email service and recovery policy before enabling delivery. Use an established recovery flow with generic acknowledgments, bounded retries, expiring single-use links and session revocation. Never silently convert a provider-only account into a password account. Test only with a local mail sink and synthetic accounts.

**Inspect first**

- [`src/components/auth/login-form.tsx`](../../src/components/auth/login-form.tsx)
- [`src/lib/auth/better-auth.ts`](../../src/lib/auth/better-auth.ts)
- [`src/lib/security/session.ts`](../../src/lib/security/session.ts)
- [`tests/login-form.test.ts`](../../tests/login-form.test.ts)

**Acceptance tests**

- [x] **RF-13-1 · I** Submit existing, unknown and social-only fixture addresses. Public acknowledgments are equivalent. Only eligible users receive recovery instructions through the fake sink.
- [x] **RF-13-2 · I** Use a valid link once. Expired, superseded and already-used links return safe retry guidance. Old sessions are invalidated under the chosen policy.
- [x] **RF-13-3 · B** Exercise keyboard-only recovery, offline submission and delivery failure. Preserve user input where safe. No credential or recovery value appears in logs or analytics.

<a id="item-14"></a>

## 14. Descriptive export names

**P1 · Code finding**

The editor downloads resume.pdf, resume.docx and similar generic names. The ZIP path uses Target_Company. Nearly identical files increase the chance of sending the wrong version.

**Proposed change**

Centralize filename generation across formats, including the package contents. Offer an editable preview such as Alex_Chen_Example_API_Engineer.pdf. Derive names from the selected variant and target. Support a privacy-friendly generic name. Sanitize paths, reserved names and lengths. No hidden IDs or match scores.

**Inspect first**

- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)
- [`src/lib/export/resume-text.ts`](../../src/lib/export/resume-text.ts)
- [`src/lib/export/zip.ts`](../../src/lib/export/zip.ts)

**Acceptance tests**

- [x] **RF-14-1 · U** Use accented names, empty role, reserved device names, slashes, repeated spaces and long company names. Emit a safe filename with exactly one correct extension.
- [x] **RF-14-2 · B** Export J3 then J4 using the same company and role. Distinguish variants with a user-visible version choice. Preview matches downloaded name in every format.
- [x] **RF-14-3 · I** Change the active source during compilation. Prevent an older document being saved under the newer name. Keep the draft and provide a retry.

<a id="item-15"></a>

## 15. Archive and undo

**P1 · Code finding**

Tracker warns that deletion cannot be undone. A mistaken click can remove application context and associated local drafts.

**Proposed change**

Offer reversible archive first. Include an Archived view and keyboard-accessible undo. Preserve statuses, application events, variants and citation links. A separate permanent-delete decision needs explicit user consent, dependency review and a retention policy. Avoid destructive schema changes.

**Inspect first**

- [`src/components/tracker/tracker-feed.tsx`](../../src/components/tracker/tracker-feed.tsx)
- [`src/components/tracker/job-detail-pane.tsx`](../../src/components/tracker/job-detail-pane.tsx)
- [`src/lib/db/applications.ts`](../../src/lib/db/applications.ts)

**Acceptance tests**

- [x] **RF-15-1 · B** Archive a saved guest job with a local letter. Undo restores the same ID and data. After reload the Archived view can still restore it.
- [x] **RF-15-2 · I** Archive A's application to a shared catalog job. B's application and the catalog entry remain unchanged. Repeating archive has no additional effect.
- [x] **RF-15-3 · B** Simulate a failed write. Restore the row, focus its action and announce failure. Cancelling confirmation makes zero writes.

<a id="item-16"></a>

## 16. Portable workspace backup

**P1 · Proposal**

Guest storage can disappear when browser data is cleared. Existing document exports do not cover the full linked workspace.

**Proposed change**

Define a versioned allowlist for resumes, evidence, jobs, notes, drafts, citations, events and preferences. Offer a local export, import preview and conflict report. Parse with schemas, validate relationships and sizes, then stage before committing. Exclude keys, tokens, credentials, raw provider logs and device-specific caches. Warn that exported files contain personal information.

**Inspect first**

- [`src/components/settings/settings-workspace.tsx`](../../src/components/settings/settings-workspace.tsx)
- [`src/components/auth/guest-migration-modal.tsx`](../../src/components/auth/guest-migration-modal.tsx)
- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)
- [`prisma/schema.prisma`](../../prisma/schema.prisma)

**Acceptance tests**

- [x] **RF-16-1 · I** Round-trip G into an empty isolated profile. Compare text, timestamps, verified status and relationships. No broken references. Reimporting the same backup does not duplicate content.
- [x] **RF-16-2 · U** Reject an unknown future version, malformed object, missing citation, oversized attachment and unsafe archive path before any write. Show actionable counts.
- [x] **RF-16-3 · B** Try restoring over R1. Default creates a separate draft. Cancellation leaves all hashes unchanged. A simulated quota failure preserves original data.
- [x] **RF-16-4 · I** Seed fake sensitive markers in provider and session storage. Inspect the unpacked backup. None appear anywhere, including nested metadata or filenames.

<a id="item-17"></a>

## 17. Application readiness checklist

**P1 · Proposal**

An export can succeed technically even when the cover letter names a different employer or a placeholder remains. Catch these errors before submission.

**Proposed change**

Build a local checklist using the selected job, exact document revision, letter and rendered page count. Separate blockers such as failed compilation from warnings such as a second page. Link each warning to the relevant field. Do not contact personal links automatically. Export and marking applied stay separate actions.

**Inspect first**

- [`src/components/tracker/apply-sheet.tsx`](../../src/components/tracker/apply-sheet.tsx)
- [`src/components/tracker/apply-prep-sheet-modal.tsx`](../../src/components/tracker/apply-prep-sheet-modal.tsx)
- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)

**Acceptance tests**

- [x] **RF-17-1 · U** J1 with a J2 salutation, placeholder signature and missing proof flags all three with source locations. A company in employment history alone triggers no mismatch.
- [x] **RF-17-2 · B** Fix one field and recompile. Resolved warning disappears. User can acknowledge a deliberate two-page resume. Editing afterward invalidates stale results.
- [x] **RF-17-3 · I** Compilation fails or the source changes mid-check. Do not issue a ready state, export a mismatched package or mark the job applied.

<a id="item-18"></a>

## 18. Evidence reuse insights

**P2 · Proposal**

Users need to know which achievements support real applications and which evidence needs clarification. Repeated AI suggestions can overstate usage.

**Proposed change**

Separate potential relevance from actual accepted citations and submitted uses. Count distinct jobs and snapshots. Show the contributing records. Flag missing context as a question the user can answer. Never invent metrics or promote a draft automatically.

**Inspect first**

- [`src/components/library/library-workspace.tsx`](../../src/components/library/library-workspace.tsx)
- [`src/lib/matching/matcher.ts`](../../src/lib/matching/matcher.ts)
- [`prisma/schema.prisma`](../../prisma/schema.prisma)

**Acceptance tests**

- [x] **RF-18-1 · U** Two bullets from E1 cited three times on J1 count as one job. Rejected edits and unopened suggestions contribute zero accepted uses. See [evidence usage tests](../../tests/evidence-usage.test.ts).
- [x] **RF-18-2 · I** Archive E1. Historical snapshots retain provenance. New suggestions exclude it. Another account cannot affect counts. See [evidence usage tests](../../tests/evidence-usage.test.ts) and [PostgreSQL contract](../../tests/integration/postgres-contract.test.ts).
- [x] **RF-18-3 · B** Open the usage count and reconcile every row. A newly created item shows an honest empty state with an edit action. See [browser evidence usage coverage](../../e2e/evidence-usage.spec.ts).

<a id="item-19"></a>

## 19. Posting change detection

**P2 · Proposal**

A previously saved role can change or close before the applicant submits. Overwriting saved text destroys the evidence for earlier decisions.

**Proposed change**

Compare a newly authorized public fetch with the last stored version. Normalize markup and whitespace. Highlight meaningful requirement, compensation, location and deadline changes. Offer Keep saved, Review changes or Update working copy. Preserve manual corrections and submission snapshots. Respect fetch protections and provider limits.

**Inspect first**

- [`src/lib/connectors/orchestrator.ts`](../../src/lib/connectors/orchestrator.ts)
- [`src/lib/security/safe-fetch.ts`](../../src/lib/security/safe-fetch.ts)
- [`src/components/tracker/job-detail-pane.tsx`](../../src/components/tracker/job-detail-pane.tsx)

**Acceptance tests**

- [x] **RF-19-1 · U** Markup-only and tracking URL changes yield no content warning. Removing remote eligibility and moving a deadline both appear with old and new values. See [posting change tests](../../tests/posting-changes.test.ts).
- [x] **RF-19-2 · I** Mock timeout, rate limit and an unavailable posting. Retain prior content and show the last successful check. Only reliable closure evidence changes availability. See [posting change tests](../../tests/posting-changes.test.ts).
- [x] **RF-19-3 · B** Decline update and reload. Original remains. Accept later and recalculate current fit while prior R2 submission stays unchanged. See [browser posting change coverage](../../e2e/posting-changes.spec.ts).

<a id="item-20"></a>

## 20. Interview practice progression

**P2 · Proposal**

Practice saves code per problem and language. Draft existence does not indicate whether a user solved a problem independently or needs review.

**Proposed change**

Add explicit attempt records, confidence, hint use and review dates. Start with user-marked outcomes. Keep timers opt-in and pausable. Group practice suggestions by target role or verified gap. Scope both progress and draft keys to their owner after #9.

**Inspect first**

- [`src/components/practice/practice-workspace.tsx`](../../src/components/practice/practice-workspace.tsx)
- [`src/components/interview/dsa-workspace.tsx`](../../src/components/interview/dsa-workspace.tsx)
- [`src/components/interview/interview-hub.tsx`](../../src/components/interview/interview-hub.tsx)

**Acceptance tests**

- [x] **RF-20-1 · U** With a frozen clock record independent success, success with hints and retry. Review ordering follows documented policy. Opening a solution alone does not mark solved. See [practice progression tests](../../tests/practice-progression.test.ts).
- [x] **RF-20-2 · B** Switch Python to JavaScript, reload, then return. Each draft and timer is correct. Resetting code leaves attempt history intact unless separately confirmed. See [browser practice progression coverage](../../e2e/practice-progression.spec.ts).
- [x] **RF-20-3 · I** Complete one problem for two targets. Global solved count stays one and each target sees its link. A different account sees neither history nor draft. See [practice progression tests](../../tests/practice-progression.test.ts).

<a id="item-21"></a>

## 21. Resume readability views

**P2 · Proposal**

A polished PDF can have confusing extracted text, clipped content or weak print contrast. Applicants need evidence of what each format contains.

**Proposed change**

Extend preview with extracted text, phone width and grayscale views. Mark reading order and missing text. Describe the extraction method and limits. Avoid promises about third-party ATS rankings or accessibility certification. Use a manual screen-reader check alongside automated comparisons.

**Inspect first**

- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)
- [`src/lib/export/resume-text.ts`](../../src/lib/export/resume-text.ts)
- [`src/lib/export/docx.ts`](../../src/lib/export/docx.ts)

**Acceptance tests**

- [x] **RF-21-1 · I** Export R2 with columns, accented text and bullets. Compare extracted names, headings and dates against fixture expectations. Flag missing fields without changing content.
- [x] **RF-21-2 · B** Switch text, PDF and mobile modes at 320 px. Zoom remains usable, scrolling stays inside preview where needed and source edits survive.
- [ ] **RF-21-3 · M** Read a generated file with a screen reader and inspect grayscale print preview. Record reading order and lost distinctions. Distinguish observed findings from automated hints.

<a id="item-22"></a>

## 22. Job comparison

**P2 · Proposal**

Users can spend time comparing roles with different pay periods, currencies, deadlines and missing data. A single fit number hides those differences.

**Proposed change**

Compare two to four selected requisitions. Show salary with original currency and period, location rules, deadline, verified coverage and unknowns. Show missing details explicitly. Keep comparison useful without AI or a score. Reuse #1 and #7.

**Inspect first**

- [`src/components/tracker/discover-feed.tsx`](../../src/components/tracker/discover-feed.tsx)
- [`src/components/tracker/job-detail-pane.tsx`](../../src/components/tracker/job-detail-pane.tsx)
- [`src/lib/jobs/posting-identity.ts`](../../src/lib/jobs/posting-identity.ts)

**Acceptance tests**

- [x] **RF-22-1 · U** Compare CAD annual, USD hourly and undisclosed pay. Never rank raw values across incompatible units. Missing pay displays Unknown. See [job comparison tests](../../tests/job-comparison.test.ts).
- [x] **RF-22-2 · B** Compare J3 and J4 with the same title. Identify each by location or requisition. Mobile stacked cards retain row labels and keyboard controls. See [browser job comparison coverage](../../e2e/job-comparison.spec.ts).
- [x] **RF-22-3 · I** One role expires after selection. Keep the other choices, show the updated state and preserve saved data when the user removes a comparison column. See [job comparison tests](../../tests/job-comparison.test.ts).

<a id="item-23"></a>

## 23. Resume consistency checks

**P2 · Proposal**

Dates, titles and contact details can drift across a master, tailored variant and cover letter. Legitimate concurrent jobs can look like errors.

**Proposed change**

Compare normalized facts against the selected master revision. Explain the source of every difference. Recognize partial dates, ongoing roles and concurrent work. Let users acknowledge exceptions per revision. Suggest corrections only with verified support and explicit approval.

**Inspect first**

- [`src/lib/facts/extract.ts`](../../src/lib/facts/extract.ts)
- [`src/lib/diagnostics/auditResume.ts`](../../src/lib/diagnostics/auditResume.ts)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-23-1 · U** Compare month-only dates, year-only dates, Present and reversed ranges. Only definite contradictions receive strong warnings. Overlap alone stays informational.
- [x] **RF-23-2 · B** Change contact email in R2. Show both source locations. Acknowledge the exception and then change it again. New mismatch reappears.
- [x] **RF-23-3 · I** Choose to correct the variant. Validate proposed edits and evidence, then verify R1 and historical submissions remain byte-identical.

<a id="item-24"></a>

## 24. Global search and command menu

**P2 · Proposal**

Resume, evidence and job lookups live in different workspaces. A keyboard-first menu could reduce repeated navigation.

**Proposed change**

Start with navigation commands and scoped title search. Support Ctrl+K and Cmd+K plus a visible trigger. Group results by type with role and employer context. Include useful empty states. Avoid indexing raw keys, provider transcripts and hidden account data. Confirm any action that risks losing edits.

**Inspect first**

- [`src/components/navigation/top-nav.tsx`](../../src/components/navigation/top-nav.tsx)
- [`src/components/ui/keyboard-shortcuts-modal.tsx`](../../src/components/ui/keyboard-shortcuts-modal.tsx)
- [`src/lib/tailor/application-context.ts`](../../src/lib/tailor/application-context.ts)

**Acceptance tests**

- [x] **RF-24-1 · B** Open using shortcut and touch trigger. Arrows move through results, Enter selects, Escape restores focus. Avoid conflicts with editor shortcuts and text composition.
- [x] **RF-24-2 · I** Delay the first search response. Only the newest query results render. A session change immediately clears previous suggestions and counts.
- [x] **RF-24-3 · B** Choose a saved job while editing an unsaved resume. Saving, cancelling and leaving each follow the existing unsaved-work contract.

<a id="item-25"></a>

## 25. Recently opened documents

**P2 · Proposal**

The last active job is useful, but applicants often alternate among multiple jobs and resume variants. A small recent list can reduce repeated searching.

**Proposed change**

Store a bounded list of scoped IDs, document kind and last-opened time. Resolve titles from current records. Deduplicate reopens, omit inaccessible objects and provide Clear recent. Do not store raw resume content or sensitive job text in navigation history.

**Inspect first**

- [`src/components/landing/home-landing.tsx`](../../src/components/landing/home-landing.tsx)
- [`src/lib/tailor/application-context.ts`](../../src/lib/tailor/application-context.ts)
- [`src/components/navigation/top-nav.tsx`](../../src/components/navigation/top-nav.tsx)

**Acceptance tests**

- [x] **RF-25-1 · U** Open R2, J1, R2. R2 appears once at the top. A renamed job resolves to its current title.
- [x] **RF-25-2 · I** Delete or revoke access to a recent object. The list omits it without leaking the old title. A change of account resets the visible list.
- [x] **RF-25-3 · B** Clear recent items. Reopen the underlying job from Tracker and confirm its content and application status are unaffected.

<a id="item-26"></a>

## 26. Distraction-free editor

**P2 · Proposal**

Editing on smaller screens competes with toolbars, AI controls and preview panes. Long writing sessions benefit from a focused view.

**Proposed change**

Add a reversible focus mode that keeps document identity, save status, edit surface and exit visible. Provide quick preview access. Remember prior panel arrangement from #27. Do not hide validation errors or approval dialogs.

**Inspect first**

- [`src/components/editor/editor-workspace.tsx`](../../src/components/editor/editor-workspace.tsx)
- [`src/components/editor/code-editor.tsx`](../../src/components/editor/code-editor.tsx)
- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)

**Acceptance tests**

- [x] **RF-26-1 · B** Enter from an edited R2, type, toggle preview and exit. Cursor, selection, scroll position and undo history survive.
- [x] **RF-26-2 · B** Open a dialog while focused. Escape closes the dialog before exiting focus mode. Hidden controls drop out of the tab order.
- [ ] **RF-26-3 · M** At 320 px and with reduced motion, verify visible exit and errors, stable text sizing and no toolbar overlap with the software keyboard.

<a id="item-27"></a>

## 27. Resilient workspace layouts

**P2 · Code finding**

Editor already persists pane sizes and AI pop-out state. The opportunity is reliable restoration across screens and a clear reset, avoiding a second storage system.

**Proposed change**

Version layout preferences. Clamp saved widths against the current viewport. Keep desktop and narrow-screen choices separate. Add Reset layout without deleting content. Reuse working editor behavior before extending to Tracker and Tailor.

**Inspect first**

- [`src/components/editor/editor-workspace.tsx`](../../src/components/editor/editor-workspace.tsx)
- [`src/components/tracker/tracker-feed.tsx`](../../src/components/tracker/tracker-feed.tsx)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-27-1 · U** Load invalid JSON, outdated versions, negative widths and oversized values. Recover safe defaults without writing over drafts.
- [x] **RF-27-2 · B** Resize at 1440 px, reopen at 390 px, then return to desktop. Mobile remains usable and prior desktop arrangement returns.
- [x] **RF-27-3 · B** Block storage or a pop-out window. Keep controls reachable in the main window. Reset affects preferences only.

<a id="item-28"></a>

## 28. Contextual onboarding

**P2 · Proposal**

Users meet terms like protected master, verified evidence and ATS before seeing why each matters. A mandatory tour adds friction for experienced users.

**Proposed change**

Teach one concept at its first relevant action. Show a short example and a direct action. Make guidance dismissible and discoverable again. Use per-viewer progress. Avoid sample content entering personal drafts or verified evidence.

**Inspect first**

- [`src/components/landing/home-landing.tsx`](../../src/components/landing/home-landing.tsx)
- [`src/components/library/library-workspace.tsx`](../../src/components/library/library-workspace.tsx)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-28-1 · B** First-time G opens Evidence Bank. Explain verification and offer a sample preview. Dismiss and reload. Guidance stays dismissed for G only.
- [x] **RF-28-2 · B** A has existing verified evidence. Skip introductory instructions. Reopen help manually without losing the active job.
- [ ] **RF-28-3 · M** Keyboard and screen-reader users can read and dismiss guidance without focus theft. No automatic navigation, timed dismissal or required animation.

<a id="item-29"></a>

## 29. Multi-select and bulk actions

**P2 · Proposal**

Managing many listings individually is slow. Bulk actions can magnify selection mistakes, especially across filtered pages.

**Proposed change**

Begin with reversible actions such as archive or apply labels. Distinguish page selection from all filtered matches. Show affected count, preserve explicit IDs, validate ownership server-side and report per-item outcomes. Require confirmation before modifying many records.

**Inspect first**

- [`src/components/tracker/tracker-feed.tsx`](../../src/components/tracker/tracker-feed.tsx)
- [`src/components/tracker/job-list-row.tsx`](../../src/components/tracker/job-list-row.tsx)
- [`src/lib/db/applications.ts`](../../src/lib/db/applications.ts)

**Acceptance tests**

- [x] **RF-29-1 · B** Select a page, change filters and revisit. Clear or visibly reconcile hidden selections. The confirmation count must equal submitted IDs.
- [x] **RF-29-2 · I** Submit ten IDs including duplicate, stale and inaccessible entries. Process eligible IDs once. Report failures without disclosing another user's data.
- [x] **RF-29-3 · B** Fail two writes and retry. Successful rows are unchanged. Undo restores only records modified by the operation, respecting intervening edits.

<a id="item-30"></a>

## 30. Job preview without losing position

**P2 · Proposal**

The existing preview dialog fetches one description and supports retry. Reviewing many listings still requires repeated open and close actions.

**Proposed change**

Prototype a resizable desktop side pane with previous and next controls. Keep an accessible mobile dialog. Preserve list position, filters and focus. Share in-flight detail requests and discard responses for a stale selection. Avoid downloading every description in advance.

**Inspect first**

- [`src/components/tracker/discover-feed.tsx`](../../src/components/tracker/discover-feed.tsx)
- [`src/components/tracker/job-detail-pane.tsx`](../../src/components/tracker/job-detail-pane.tsx)
- [`e2e/feed-performance.spec.ts`](../../e2e/feed-performance.spec.ts)

**Acceptance tests**

- [x] **RF-30-1 · B** Open row 24, move to the next listing, then close. Return to the selected row with the same page, scroll position and filters.
- [x] **RF-30-2 · I** Delay J3, open J4 and fail J3. J4 stays visible and receives no stale error. Saving J4 during loading reuses its pending request.
- [x] **RF-30-3 · B** Resize using keyboard and pointer. At a narrow breakpoint switch to a dialog without clipping Apply, Save or Close. Initial F30 still requests one summary page.

<a id="item-31"></a>

## 31. AI privacy preview

**P1 · Proposal**

An applicant may want wording help without sending contact details or unrelated achievements. The selected provider and actual destination should be clear before sending.

**Proposed change**

Generate the preview from the same structured input used to build the request. Show provider, destination type, included fields and exclusions. Offer optional removal of personal contact data. Explain possible free-text identifiers. Keep credentials and internal instructions out of the preview. Reconfirm material input changes.

**Inspect first**

- [`src/lib/ai/gateway.ts`](../../src/lib/ai/gateway.ts)
- [`src/lib/ai/redact.ts`](../../src/lib/ai/redact.ts)
- [`src/lib/byok-vault.ts`](../../src/lib/byok-vault.ts)
- [`src/components/settings/settings-workspace.tsx`](../../src/components/settings/settings-workspace.tsx)

**Acceptance tests**

- [x] **RF-31-1 · I** Use synthetic contact and evidence markers. Inspect an intercepted provider payload. Selected exclusions are absent, included facts match the preview and the source remains intact.
- [x] **RF-31-2 · B** Cancel before sending. P sees zero requests. Change the provider or resume while preview is open. Require an updated preview before submission.
- [x] **RF-31-3 · I** Simulate provider error text containing a fake credential marker. The UI, saved state, logs and diagnostic export contain no marker.

<a id="item-32"></a>

## 32. Personal writing preferences

**P3 · Proposal**

Users repeatedly request the same spelling conventions, bullet length and tone. Consistent preferences reduce repeated prompts and edits.

**Proposed change**

Allow a small validated preference set with document overrides and a reset. Apply only to proposed wording. Keep evidence quotes, proper nouns, metrics and technology names intact. Show a short synthetic example before saving. Include preference version in #6.

**Inspect first**

- [`src/components/settings/settings-workspace.tsx`](../../src/components/settings/settings-workspace.tsx)
- [`src/lib/ai/master-prompt.ts`](../../src/lib/ai/master-prompt.ts)
- [`src/lib/ai/cover-letter-prompt.ts`](../../src/lib/ai/cover-letter-prompt.ts)
- [`src/lib/ai/cover-letter-template.ts`](../../src/lib/ai/cover-letter-template.ts)

**Acceptance tests**

- [x] **RF-32-1 · U** Switch spelling convention and length. Product names, quantities and cited IDs remain unchanged. Invalid enum values fall back safely. See [writing preference tests](../../tests/writing-preferences.test.ts).
- [x] **RF-32-2 · I** Set an override for R2. R1 and the account default remain unchanged. The next generation uses the correct preference version. See [writing preference tests](../../tests/writing-preferences.test.ts) and [browser writing preference coverage](../../e2e/writing-preferences.spec.ts).
- [x] **RF-32-3 · B** Reset preferences and reopen a saved letter. Its original wording remains. The no-key template continues using verified summaries verbatim. See [writing preference tests](../../tests/writing-preferences.test.ts) and [browser writing preference coverage](../../e2e/writing-preferences.spec.ts).

<a id="item-33"></a>

## 33. Claim-level evidence review

**P1 · Proposal**

An existing citation ID proves that a source record exists. It does not prove a new metric, leadership claim or technology. Reviewers need the relevant source beside each proposed claim.

**Proposed change**

Show supporting evidence and original text. Distinguish quoted wording, paraphrases needing review and unsupported gaps. Reject invalid links and invented metrics. Treat uncertain semantic matches as review items. Avoid numerical confidence percentages without calibration. Revalidate citations when applying a patch.

**Inspect first**

- [`src/lib/ai/patch-citations.ts`](../../src/lib/ai/patch-citations.ts)
- [`src/lib/ai/patch-application.ts`](../../src/lib/ai/patch-application.ts)
- [`src/lib/ai/cover-letter-verifier.ts`](../../src/lib/ai/cover-letter-verifier.ts)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-33-1 · U** E1 says built an API. Proposed 35% latency reduction with E1's valid ID is unsupported. Flag or reject the metric. A missing Kubernetes requirement becomes a Gap. See [claim tests](../../tests/claim-review.test.ts).
- [x] **RF-33-2 · I** Supply both a bullet and an unrelated evidence ID. Reject before persistence. Archive evidence after preview, then apply. Require fresh validation. See the [PostgreSQL contract](../../tests/integration/postgres-contract.test.ts).
- [x] **RF-33-3 · B** Open a paraphrase. Show the relevant verified excerpt and a path to reject or edit. Review by keyboard. Only explicit acceptance changes R2. See [keyboard and export coverage](../../e2e/suggestion-preview-verification.spec.ts).

The [mocked transaction tests](../../tests/patch-batches.test.ts) also cover legacy batches and edits to structured citations.

<a id="item-34"></a>

## 34. Compare alternate rewrites

**P3 · Proposal**

A single suggestion may be too long or emphasize the wrong skill. Multiple automatic generations would increase cost without guaranteeing better choices.

**Proposed change**

Offer one optional alternate for a selected bullet. Compare wording, length, supporting sources and estimated additional cost. Bind both to the same base revision. Applying one invalidates the other. Keep previously accepted decisions intact.

**Inspect first**

- [`src/lib/ai/patch-batches.ts`](../../src/lib/ai/patch-batches.ts)
- [`src/lib/ai/patch-application.ts`](../../src/lib/ai/patch-application.ts)
- [`src/components/tailor/tailor-workspace.tsx`](../../src/components/tailor/tailor-workspace.tsx)

**Acceptance tests**

- [x] **RF-34-1 · I** Generate one normal batch. No alternate request until explicitly requested. Double-click creates one additional request for the selected bullet only. See [alternate rewrite tests](../../tests/alternate-rewrites.test.ts) and [browser alternate rewrite coverage](../../e2e/alternate-rewrites.spec.ts).
- [x] **RF-34-2 · B** Reject both versions. Original remains untouched. Select an alternate and apply once. Only the selected bullet changes. See [alternate rewrite tests](../../tests/alternate-rewrites.test.ts) and [browser alternate rewrite coverage](../../e2e/alternate-rewrites.spec.ts).
- [x] **RF-34-3 · I** Edit the original while an alternative is in flight. The old alternative cannot apply to the updated source. Invalid citations fail identically for both choices. See [alternate rewrite tests](../../tests/alternate-rewrites.test.ts).

<a id="item-35"></a>

## 35. AI usage budgets

**P3 · Proposal**

Users supplying their own keys need visibility into requests and possible costs. Providers may omit usage data or use different pricing.

**Proposed change**

Start with counts, model, date and reported usage. Separate estimates from measured usage. Store no raw prompts, documents or secrets. Offer optional warning thresholds and application-side request limits. Communicate that spending elsewhere on the same key is outside the app's view. Requires #6 and an agreed pricing source.

**Inspect first**

- [`src/lib/ai/gateway.ts`](../../src/lib/ai/gateway.ts)
- [`src/lib/ai/types.ts`](../../src/lib/ai/types.ts)
- [`src/components/settings/settings-workspace.tsx`](../../src/components/settings/settings-workspace.tsx)

**Acceptance tests**

- [x] **RF-35-1 · U** Use fixture prices and known token counts. Verify units, rounding and monthly reset timezone. Missing prices display Unknown rather than zero.
- [x] **RF-35-2 · I** Start two simultaneous requests near a limit. Apply the agreed reservation policy. Reconcile success, timeout and retry without double-counting known calls.
- [x] **RF-35-3 · B** Reach a limit. Show the reason and a no-key option. Switching models refreshes the estimate. Clearing local history does not promise to cancel provider charges.

Verified locally with [pricing fixtures](../../tests/ai-pricing.test.ts), [reservation tests](../../tests/ai-usage.test.ts), [provider response fixtures](../../tests/ai-token-usage.test.ts) and [Chromium flows](../../e2e/ai-usage.spec.ts). The [rate table](../../src/lib/ai/pricing.ts) links to each provider and records the check date. Recheck those sources before rollout.

The optional limit covers client-configured AI sends within one browser workspace. Tabs share a lock. Timeouts and retries count, confirmed duplicates release their slots, and clearing details keeps the count until the UTC month changes. Clearing site data removes the local limit. No shared account billing ledger or rollout flag was added. Connection tests, server-only calls and other uses of a key are outside this limit. Streaming chat and direct calls count but show unknown costs without trusted token headers.

<a id="item-36"></a>

## 36. Provider failure recovery

**P1 · Proposal**

Network errors and invalid model responses should not strand users or silently trigger extra charges. Guest extraction and no-key letters already provide examples.

**Proposed change**

Map each AI action to a deterministic alternative. Offer local extraction, evidence lookup, editable manual review or a verified-summary letter. Preserve the last usable result. Distinguish configuration, rate limit, connectivity, validation and cancellation. Never switch provider, send additional data or incur a retry charge silently.

**Inspect first**

- [`src/components/tailor/cover-letter-panel.tsx`](../../src/components/tailor/cover-letter-panel.tsx)
- [`src/components/tailor/ats-score-panel.tsx`](../../src/components/tailor/ats-score-panel.tsx)
- [`src/lib/ai/cover-letter-template.ts`](../../src/lib/ai/cover-letter-template.ts)
- [`src/lib/ai/gateway.ts`](../../src/lib/ai/gateway.ts)

**Acceptance tests**

- [x] **RF-36-1 · I** P returns timeout, 429, malformed output or invalid citations. Each gives appropriate recovery. No unvalidated write, secondary provider call or automatic paid retry.
- [x] **RF-36-2 · B** After failure choose Draft without AI. Only verified summaries and valid citations appear. With no evidence, offer manual input and a link to add evidence.
- [x] **RF-36-3 · B** Navigate to J4 during J3 generation. A late success or failure cannot replace J4 state. Reopen J3 and retain previously accepted work.

The [route tests](../../tests/cover-letter-recovery.test.ts) and [browser checks](../../e2e/cover-letter-recovery.spec.ts) cover these cases for letters. Additional AI actions still need individual recovery checks.

<a id="item-37"></a>

## 37. Skill gap roadmap

**P2 · Proposal**

Repeated requirements across saved roles can guide learning better than a generic skill list. Incorrect extraction or duplicate jobs can distort priority.

**Proposed change**

Aggregate distinct eligible postings after #1 and #11. Normalize synonyms, separate required from preferred and show numerator, denominator, excluded roles and date range. Compare with verified evidence. Label gaps as missing evidence or possible learning needs. Suggested projects remain plans until independently verified.

**Inspect first**

- [`src/lib/jd-parser/dictionary.ts`](../../src/lib/jd-parser/dictionary.ts)
- [`src/lib/scoring/compatibility-engine.ts`](../../src/lib/scoring/compatibility-engine.ts)
- [`src/components/library/library-workspace.tsx`](../../src/components/library/library-workspace.tsx)
- [`src/components/practice/practice-workspace.tsx`](../../src/components/practice/practice-workspace.tsx)

**Acceptance tests**

- [x] **RF-37-1 · U** Among ten eligible distinct fixtures, seven require Docker and two prefer it. Duplicate one role and add J0. Counts remain seven and two out of ten. Show the exclusion. See [skill gap roadmap tests](../../tests/skill-gap-roadmap.test.ts).
- [x] **RF-37-2 · I** Add a planned Docker project. The gap remains. Verify a qualifying achievement and refresh. Coverage changes with a visible source. See [skill gap roadmap tests](../../tests/skill-gap-roadmap.test.ts).
- [x] **RF-37-3 · B** Filter by role and time. Clicking a count lists the exact contributing jobs. With no usable roles, explain how to begin. See [browser skill gap roadmap coverage](../../e2e/skill-gap-roadmap.spec.ts).

<a id="item-38"></a>

## 38. Interview questions from submitted claims

**P2 · Proposal**

Generic coding practice misses the claims the applicant actually made. Questions should help them explain decisions, measurements and tradeoffs.

**Proposed change**

Use the selected submission snapshot from #40 when present. Otherwise label the working revision. Provide local question templates tied to verified statements and optional AI follow-ups after #31. Keep notes private. Never supply invented measurement methods or results.

**Inspect first**

- [`src/components/practice/practice-workspace.tsx`](../../src/components/practice/practice-workspace.tsx)
- [`src/components/interview/interview-hub.tsx`](../../src/components/interview/interview-hub.tsx)
- [`src/lib/ai/patch-citations.ts`](../../src/lib/ai/patch-citations.ts)

**Acceptance tests**

- [x] **RF-38-1 · U** A submitted bullet contains a verified 35% reduction. Ask how it was measured. For a bullet without a number, do not introduce one.
- [x] **RF-38-2 · B** Edit the current master after submission. Practice still cites the saved revision and opens the original supporting excerpt.

  New citations retain the verified excerpt at patch acceptance. Older submissions without saved excerpts explain the limitation. See [claim tests](../../tests/claim-questions.test.ts) and [Practice browser coverage](../../e2e/claim-questions.spec.ts).
- [x] **RF-38-3 · I** Disable providers and run local practice. Questions still work with zero provider calls. When no snapshot exists, users can choose a labeled draft.

<a id="item-39"></a>

## 39. Application outcome insights

**P3 · Proposal**

Applicants want to know what is working. Small samples, self-selection and incomplete outcomes can produce misleading advice.

**Proposed change**

Depend on #8 and #40. Define the cohort by submission date, deduplicate applications and document what constitutes a response. Separate outstanding and unknown outcomes. Show counts and denominator beside percentages. Agree on a minimum comparison sample before enabling recommendations. Avoid causal language.

**Inspect first**

- [`src/components/tracker/outcomes-panel.tsx`](../../src/components/tracker/outcomes-panel.tsx)
- [`src/lib/db/applications.ts`](../../src/lib/db/applications.ts)
- [`prisma/schema.prisma`](../../prisma/schema.prisma)

**Acceptance tests**

- [x] **RF-39-1 · U** Create ten submitted applications with three interviews, two other responses and five pending. Show 3/10 interviews, 5/10 responses and five pending under that definition.
- [x] **RF-39-2 · I** Correct one interview and replay a duplicate event. Results reconcile to unique eligible applications. Drafts, tests and another user's data are excluded.
- [x] **RF-39-3 · B** Filter to a small cohort. Counts remain visible and trend claims are suppressed. Users can inspect the contributing rows and date window.

<a id="item-40"></a>

## 40. Immutable application package snapshots

**P1 · Proposal**

An applicant needs the exact documents used at submission. A link to an editable variant can drift after a later edit. Existing ZIP export is a starting point.

**Proposed change**

First produce a manifest of selected posting text, variant revision, exported files, letter, citation references, creation time and content hashes. Keep exact exported bytes if promising exact reproduction. Distinguish prepared, downloaded and confirmed submitted. Account retention, deletion and storage quotas require approval before durable rollout. Preserve data minimization and owner scope.

**Inspect first**

- [`src/components/editor/preview-panel.tsx`](../../src/components/editor/preview-panel.tsx)
- [`src/lib/export/zip.ts`](../../src/lib/export/zip.ts)
- [`src/components/tracker/apply-sheet.tsx`](../../src/components/tracker/apply-sheet.tsx)
- [`src/lib/db/applications.ts`](../../src/lib/db/applications.ts)
- [`prisma/schema.prisma`](../../prisma/schema.prisma)

**Acceptance tests**

- [x] **RF-40-1 · I** Freeze a package for J1 and R2. Modify the working resume, letter and job. Re-download the snapshot. File hashes and manifest still match the originals.
- [x] **RF-40-2 · B** Export without submitting. No applied event is added. Confirm twice after a simulated lost response. One submission references one complete snapshot.

  [Browser coverage](../../e2e/application-events.spec.ts) includes variant switches, delayed and failed export recording, and a dropped response after a simulated commit. The retry preserves the exact timestamp, idempotency key and downloaded ZIP hash.
- [x] **RF-40-3 · I** Fail after one file is prepared. No partial package appears as complete. Retry safely. B cannot list or retrieve A's package.
- [x] **RF-40-4 · M** Inspect the archive for meaningful filenames, correct company and no provider secrets or unrelated evidence. Confirm the user can see exactly what will be retained.

## Engineering and release checklist

### Guardrails for every item

- Preserve local work. Inspect AGENTS.md on each task and DESIGN.md before UI work. Keep existing user edits, including unpublished ones. Do not edit DESIGN.md without separate approval.
- Keep PostgreSQL as authoritative server storage. Guest drafts remain browser-local until explicit transfer. Scope all personalized reads, writes, caches and invalidation to the intended viewer. No automatic changes to a protected master.
- Respect existing Better Auth identity mapping and session behavior. Keep the existing signing secret until the planned cutover. No live sign-in, email delivery, remote provider call or deployment without authorization.
- Validate model responses with Zod before persistence. Resume edits follow the Patch contract with verified citations. A bullet must belong to its cited evidence item. Missing support produces a Gap. Never weaken safe-fetch protections, log raw request bodies or persist BYOK credentials server-side.
- Use additive schema changes first. Follow repository dry-run and migration requirements. A plan item is not authorization for destructive operations or cleanup of existing records.
- Keep one concern per branch. Use conventional commit messages if asked to commit. Document non-obvious product choices, compatibility impact and rollback before shipping.

### Test strategy

1. Reproduce the smallest failing case on current code. Record baseline behavior, fixture IDs, account state and viewport. For proposals, record the existing workflow and what the new feature should improve.
2. Add a deterministic test for the behavior before changing it. Check the failure is caused by the intended defect. A stale selector or an unavailable dependency is a test setup problem.
3. Test success, failure and recovery. Read persisted results independently after reload. Verify master hash, record counts, viewer scope and request count where relevant.
4. For interactive changes test at 320, 390, 768 and 1440 px, keyboard-only, reduced motion and 200% zoom. Check visible focus, accessible labels, error announcements and no page-wide horizontal overflow. Add a manual assistive-technology check for dialogs or new navigation.
5. Use isolated PostgreSQL for integration tests. Inspect setup and teardown before running them. Use synthetic fixtures and a disposable database or verified rollback. Never run seed/reset routines against the personal workspace.
6. Delegate Playwright CLI execution to a dedicated subagent. Confirm base URL, account fixtures and global setup first. Use an isolated configuration when the standard setup writes master data. Mock external requests and keep reports free of personal data. Re-run the affected journey end to end after fixing any failure.
7. Run repository checks from the root. Run typecheck and production build sequentially to avoid generated-type races. Do not rebuild over a running local production preview. On Windows use npm.cmd if needed.

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

Run `npm run check:env` if environment reads change. Inspect full failure output, fix the cause and repeat the required checks. Report unexpected failures and their final retest status. Do not mark a case passed while its process is running.

### Suggested existing regression suites

| Work | Start with |
| --- | --- |
| Identity and migration | `tests/sso.test.ts`, `tests/login-form.test.ts`, `tests/guest-migration.test.ts`, `tests/db-security.test.ts` |
| Job discovery and scoring | `tests/connectors-jobs-perf.test.ts`, `tests/connectors-orchestrator.test.ts`, `tests/compatibility-engine.test.ts`, `tests/critical-batch.test.ts` |
| Letters and safe failure | `tests/cover-letter-template.test.ts`, `tests/task-8.5-cover-letter.test.ts`, `tests/audit-api-fixes.test.ts` |
| Guest journeys and layout | `e2e/feed-performance.spec.ts`, `e2e/ws2-discover-filters.spec.ts`, `e2e/tailor-polish-verification.spec.ts`, `e2e/design-depth.spec.ts` |

These suites offer existing fixtures and regression coverage. New acceptance cases above still need implementation. Some existing tests may encode the previous behavior. Update those assertions only after documenting the intended change and retaining any unrelated coverage.

### Performance validation

Use the local production server, fresh browser contexts, the same deterministic fixtures and the same viewport. Warm once and record at least five measured runs. Capture medians and range, HTML separately from resource bytes, JS transfer, API count, first usable content, LCP, detail latency and errors. Record account state and whether guest skill tags are present. Check both cold and repeat navigation when changing prefetch. A smaller payload can shift work to the first click.

```sh
node scripts/benchmark-workspace.mjs http://127.0.0.1:3177 5
node scripts/benchmark-workspace.mjs http://127.0.0.1:3177 5 --replay
```

The script requires active postings and a first posting with a meaningful description. Replay bypasses only the list request and still parses and renders the cards. Compare it with a normal run before proposing shared caching. Earlier local replay saved roughly 21 ms. A 33.9× drop in job payload and 24.7× improvement on a repetitive synthetic scoring workload did not translate to a 10× whole-site speedup. Report the metric actually improved. Investigate repeated regressions with a trace and an isolated control before changing architecture.

### End-of-session record

Copy this block into the session walkthrough. Leave unfinished tests unchecked. Keep evidence links local and sanitized.

```md
## Item number and title
- Scope and baseline reproduction
- User-visible change and rationale
- Files added, changed or removed
- Decisions requiring product confirmation
- Data handling, migrations and rollback
- Test IDs passed, failed, skipped or blocked, with evidence
- Original failures, diagnosis, corrections and retests
- Lint, typecheck, Vitest, build and environment results
- Browser, viewport, accessibility and performance comparisons
- Remaining risks and next independent item
```

**Suggested first milestone** — a guest can open Editor safely on a shared computer, save a distinct posting, see an honest fit status, preserve filters, draft a letter without a provider and move the work to an account without losing or duplicating records.
