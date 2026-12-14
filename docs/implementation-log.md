# ResumeForge implementation log

This log tracks local changes, test results, unresolved issues and follow-up work. The [audit handoff](plans/resumeforge-audit-handoff.md) defines scope and acceptance tests. Each checkpoint covers the work described in that entry. Individual proposals may still have open requirements.

## Reading the history

- Entries run from the earliest redesign to the most recent handoff work. Later results supersede prior counts, screenshots and recommendations.
- The original local walkthrough was imported through commit `b496247`. Screenshots and the separate optimization report are local artifacts outside this repository.
- Use `git show <commit>` for an exact patch or `git show --stat <commit>` for the affected files. Search this document for the item number or commit hash.
- Append entries with the decision, affected files, checks, limitations and next work. Record local validation separately from production verification.

## ResumeForge visual redesign

December 11, 2026

## Delivered

The landing page now demonstrates a source-backed edit on a fictional resume. Accept, Reject and Reset example update only the example. Larger type, a quieter animated background and a paperclip illustration draw attention to the white page. The sample match score has been replaced by this example. The match sandbox remains available lower down.

The shared app shell uses a folded-page mark, a quieter guest notice, more prominent headings, a dotted canvas and curved lines on workspace headers. The editor has a more compact input toolbar and clearer section controls. The Evidence Bank, Jobs, Practice, Tailor, Settings and authentication forms received targeted layout, copy and control changes. Existing local edits remain in place. No changes to backend behavior, master data, deployment or skill installations.

## Files created

- public/application-folder.svg
- public/draft-lines.svg
- public/paperclip.svg

## Files modified

- src/app/globals.css
- src/components/auth/login-form.tsx
- src/components/design-system/app-shell.tsx
- src/components/design-system/brand-mark.tsx
- src/components/design-system/page-header.tsx
- src/components/design-system/workspace-atmosphere.tsx
- src/components/editor/code-editor.tsx
- src/components/editor/editor-workspace.tsx
- src/components/editor/managed-resume-form.tsx
- src/components/evidence/bulk-pdf-dropzone.tsx
- src/components/landing/home-landing.tsx
- src/components/landing/landing-atmosphere.tsx
- src/components/landing/landing-footer.tsx
- src/components/landing/product-proof-card.tsx
- src/components/library/library-workspace.tsx
- src/components/navigation/top-nav.tsx
- src/components/practice/practice-workspace.tsx
- src/components/settings/settings-workspace.tsx
- src/components/tailor/tailor-workspace.tsx
- src/components/tracker/discover-feed.tsx
- src/components/tracker/tracker-feed.tsx
- src/components/tracker/tracker-sub-nav.tsx
- src/components/ui/button.tsx

## Verification

- npm run lint passed with no ESLint warnings or errors.
- npm run typecheck passed.
- npm run test passed twice. The final run passed 1,112 tests in 149 files.
- npm run build passed. Next lint and Prisma emitted configuration deprecation notices.
- git diff --check passed for changed source paths.
- Chromium checks passed for the example decisions, reset, focus after changes and page width at 320, 390, 768, 1024 and 1440 pixels with reduced motion. The initial mobile CTA widths were uneven. Full-width buttons corrected that. The editor toolbar initially clipped the reformat action at 1024. Tighter tab spacing and a scroll fallback fixed it. Its content and available widths both measured 350 pixels on recheck.
- The production preview served all eight checked routes with HTTP 200. See landing (`landing.png`), mobile (`mobile.png`), library (`library.png`), editor (`editor.png`), jobs (`tracker.png`), practice (`practice.png`), settings (`settings.png`), tailor (`tailor.png`) and login (`login.png`). These files and this walkthrough are separate from the repository.
- An inspection script had a syntax error, a Windows search glob was invalid, and one config lookup used .ts instead of .mts. Corrected queries succeeded without source changes. Automatic approval blocked the detached preview launch. The foreground Next server worked on loopback. Node printed an experimental SQLite warning on startup. No database configuration was changed.

## Limitations and next task

The visual checks used guest and sample content. Signed-in data, live AI calls and every dialog state were outside this pass. The full end-to-end suite was not run. The project uses server-rendered Next.js routes, so validation used those routes in Chromium instead of the static HTML gate from Taste. No production release was made.

Next, review the signed-in experience with a populated application tracker and a long resume before release.

## Second local preview, December 11

The homepage opens with a paper resume, separate pale blue edit and copper linework. An open tool directory uses a warm paper ground, followed by blue and gold disclosures. Shared page headings sit directly on the page. Jobs uses columns with rules, Practice uses rows, and Tailor, Evidence Bank, job discovery and Settings use fewer framed sections.

### Preview files

Desktop (`preview/landing.png`) · Mobile (`preview/mobile.png`) · Tailor (`preview/tailor.png`) · Jobs (`preview/tracker.png`) · Practice (`preview/practice.png`) · Library (`preview/library.png`) · Settings (`preview/settings.png`) · Editor (`preview/editor.png`)

### Added and modified source

Added public/paper-current.svg. Modified the following files for this preview.

- src/app/globals.css
- src/components/landing/home-landing.tsx
- src/components/landing/landing-atmosphere.tsx
- src/components/landing/product-proof-card.tsx
- src/components/landing/ats-sandbox-section.tsx
- src/components/landing/competitive-matrix-section.tsx
- src/components/design-system/page-header.tsx
- src/components/design-system/workspace-atmosphere.tsx
- src/components/interview/interview-hub.tsx
- src/components/library/library-workspace.tsx
- src/components/evidence/bulk-pdf-dropzone.tsx
- src/components/settings/settings-workspace.tsx
- src/components/tailor/tailor-workspace.tsx
- src/components/tracker/discover-feed.tsx
- src/components/tracker/tracker-feed.tsx
- src/components/tracker/job-detail-pane.tsx

### Verification and scope

Both runs of lint, typecheck and test passed, including 1,112 tests in 149 files. The production build passed. The local production preview returned HTTP 200 on all seven routes captured. Chromium checked the pause button, both disclosure controls and sample edit decisions with widths from 320 through 1440. The architecture table scrolls horizontally on small screens. Impeccable screenshot review returned ship for the desktop and mobile homepage. The complete sample edit on mobile requires scrolling. Review used guest and fictional data. No full end-to-end suite or signed-in account checks. The preview was restarted on loopback after the build. No deployment or changes to DESIGN.md.

### Learn Taste proposals on hold

| User feedback | Candidate rule | Reason and scope |
| --- | --- | --- |
| “all the same colour” | Use distinct background colors for adjacent homepage sections. | Repetition made the page feel plain. DESIGN.md Colors. |
| “block inside of a block” | Set page headings directly on the canvas and separate related content with spacing or rules. | Repeated card frames created a nested appearance. DESIGN.md Layout and PageHeader. |

Current dark grounds and raised header conventions conflict with these preferences. The user chose to preview first. No rules or lint checks were added. A code-only check would miss visual grouping and intentional document overlays. SVG permission was a creative option, so no permanent rule was proposed for it.

Next, review the local preview before deciding whether to adopt either proposal.

## Motion and typography preview

The copper lines move on a 21-second cycle behind the document. The ASCII canvas now lives inside the match-score disclosure and stops drawing offscreen. The pause control also pauses the drifting light behind the directory. The note uses warm paper while verified text keeps its blue signal. Native disclosures expand and collapse over 260 ms with a short opacity transition and rotating plus sign. The hero emphasizes master protection and the example emphasizes the suggested edit. The directory uses semibold link titles.

Desktop (`motion/1440.png`) · Mobile (`motion/390.png`) · Score section in view (`motion/score.png`)

### Files changed

- src/app/globals.css
- src/components/landing/home-landing.tsx
- src/components/landing/landing-atmosphere.tsx
- src/components/landing/product-proof-card.tsx
- e2e/design-depth.spec.ts
- e2e/phase10-repair.spec.ts

### Browser verification

Five targeted Playwright checks passed in Chromium twice with an isolated guest configuration. They checked score-section wave placement, changing frames, resizing, reduced motion, sandbox controls and the architecture section. Guest checks skipped the repository's account and master setup. Keyboard checks measured intermediate heights while both sections opened and closed at 320, 390, 768 and 1440 pixels. Pausing held the copper layer still. Reduced motion disabled drift and removed the moving canvas.

The first Vitest run passed 1,111 of 1,112 tests. The tracker/editor audit searches the browser test source for the named canvasMetrics measurement following a resize. I restored that measurement inside a retry assertion so the canvas has time to render after it enters the viewport. The source audit remains unchanged.

The final npm run lint, npm run typecheck, npm run test (1,112 passed across 149 files) and npm run build all passed. The rebuilt preview returned HTTP 200.

### Scope

This preview remains local. DESIGN.md remains unchanged per request. Browsers without native details-content interpolation may open and close instantly. Only Chromium was checked. Next, review the motion speed and emphasis on your own screen before deciding whether to update the project design defaults.

## Flow and workspace pass

The hero draws one animated SVG path across 192 parallel strokes. A delayed crest travels along its bends over twelve seconds with stationary endpoints. The SVG pauses when offscreen, under reduced motion, and when paused by the user. Disclosures open over 560 ms and close over 440 ms with slower initial acceleration. The score header uses the content background and fades its copper-colored ASCII field behind the introduction. The previous static SVG is used on desktop sign-in and signup pages.

The workspace pass adds italic title accents in the Evidence Bank, Practice, Settings and Job Discovery. The Evidence Bank drop area uses the paper and clip motif. Editor field labels and secondary controls are lighter in visual weight overall. Privacy and Terms have wide paper reading sections. No copy changes to the legal text, deployment, account changes or master edits.

### Files

Created src/components/landing/copper-current.tsx. Modified the following files.

- src/app/globals.css
- src/app/login/page.tsx
- src/app/privacy/page.tsx
- src/app/terms/page.tsx
- src/components/landing/ats-sandbox-section.tsx
- src/components/landing/home-landing.tsx
- src/components/landing/landing-atmosphere.tsx
- src/components/auth/login-form.tsx
- src/components/design-system/page-header.tsx
- src/components/editor/managed-resume-form.tsx
- src/components/evidence/bulk-pdf-dropzone.tsx
- src/components/library/library-workspace.tsx
- src/components/practice/practice-workspace.tsx
- src/components/settings/settings-workspace.tsx
- src/components/tracker/discover-feed.tsx

### Verification

- npm run lint and npm run typecheck passed.
- npm run test passed all 1,112 tests across 149 files.
- npm run build passed. The preview is available on loopback port 3177.
- Five guest-only Playwright tests passed in Chromium. A separate browser check measured an animated path point, tested pause and reduced motion, and verified intermediate disclosure heights with Enter and Space at 320, 390, 768 and 1440 pixels.
- git diff --check initially flagged blank lines containing indentation on the reading pages. Removed the spaces and verified the check passed.
- The page routes returned HTTP 200. The Job Discovery API returned HTTP 500. Its configured local PostgreSQL endpoint refused a TCP connection. The populated Job Discovery view remains unverified. No database configuration or records were changed. Next, verify populated Job Discovery and signed-in pages with PostgreSQL running.

Homepage (`flow/landing.png`) · Mobile (`flow/mobile.png`) · Expanded score (`flow/expanded.png`) · Login (`flow/login.png`) · Signup (`flow/signup.png`) · Library (`flow/library.png`) · Practice (`flow/practice.png`) · Settings (`flow/settings.png`) · Editor (`flow/editor.png`) · Discovery error state (`flow/tracker-feed.png`) · Privacy (`flow/privacy.png`) · Terms (`flow/terms.png`)

## Synchronized copper lines and workspace updates

The homepage now uses 192 copies of one fixed curve and a single shared SVG gradient. The light travels from upper right to lower left on a six-second loop. The pause control, visibility checks and reduced-motion preference still stop the current. This local preview leaves DESIGN.md, database records and deployment settings unchanged.

### Source files changed in this pass

- src/components/landing/copper-current.tsx — shared path and animation, stable stroke precision.
- src/components/interview/dsa-workspace.tsx — split problem and coding panes, a cream sheet for examples, scrolling for shorter screens.
- src/components/tracker/discover-feed.tsx — separated listings, error and retry state, account-only sync controls.
- src/components/tracker/outcomes-panel.tsx — application folder illustration in the empty state, stage counts, paper chart and variant rows.
- src/components/tailor/tailor-workspace.tsx — paper job description, underlined input tabs and open evidence rows.
- src/components/tailor/patch-diff-review.tsx — proposal tabs and change markers with fewer enclosing panels.
- src/components/tailor/ats-score-panel.module.css — score hierarchy, flat category rows and dividers.

### Verification

- npm run lint passed with no ESLint findings. npm run typecheck and npm run build passed.
- npm run test passed all 1,112 tests across 149 files. Five targeted guest-only Chromium tests passed in 9.4 seconds with database setup disabled. git diff --check passed on the edited files.
- An initial development screenshot comparison differed at the loop boundary. Repeated the comparison with fonts loaded, the page pause control engaged and a clear strip of linework. In development and production the sampled pixels matched exactly at 0 and 6 seconds and changed in between. The shared gradient moved by equal amounts at 1.5 second intervals. The curve remained fixed. Rounding the calculated stroke values eliminated a React hydration warning from floating point differences. Verified pause, resume and reduced motion in production.
- Checked the landing page, runner, Tailor, outcomes and feed at 320, 390, 768 and 1440 pixels in Chromium. No horizontal page overflow or unhandled browser errors appeared. Saved PNG screenshots under current beside this walkthrough. The unsuffixed screenshots are desktop views, with mobile and tablet views named by viewport width.

### Limits and next task

The live local feed request still fails with the PostgreSQL endpoint unavailable. Confirmed the real error state, then used two fictional listings in an isolated browser response to verify Try again and the populated view. Outcomes used temporary guest data in that same disposable browser. No real job ingestion, account-backed data or AI provider calls were tested. Next, verify signed-in reviews and live feed results with the development database available.

Landing (`current/landing.png`) · Runner (`current/runner.png`) · Tailor (`current/tailor.png`) · Outcomes sample (`current/guest-outcomes.png`) · Discovery sample (`current/discovery-fixture.png`) · Discovery error (`current/discovery-live.png`)

### Local PostgreSQL verification

Docker Desktop and the existing resumeforge-postgres container were running. Compose could not resolve the separate app and database configuration variables, so I verified the healthy running container directly. It uses the existing project volume on loopback port 5432. No source, environment, schema, or database content changes were needed.

The previously unavailable job feed returned HTTP 200 and 97 roles. The guest outcomes API returned HTTP 200. In fresh Chromium contexts at widths of 1440 and 390 pixels, page one and page two each showed 30 roles, the first listing changed after pagination, and the preview dialog opened and closed within the viewport. There were no page errors or horizontal overflow. These checks used the same production build verified above, with no fixtures. The earlier feed limitation is resolved. Signed-in workflows remain untested.

Desktop feed (`current/discovery-db-1440.png`) · Mobile feed (`current/discovery-db-390.png`)

## Matte workspace and interactive SVG details

This refinement removes the fixed dot texture and header linework behind text on shared workspace pages. The background now fades from espresso to deep brown, with low-opacity light confined to the edges. Supporting text is brighter. Tailor has larger form labels, a distinct skill coverage display, ink-colored text selection and a light scrollbar track on the paper editor. The main actions fit together from 360px in the sample state and stack at 320px.

### Changes in this pass

- src/app/globals.css — workspace background, supporting text, selection and editor surface.
- src/components/design-system/workspace-atmosphere.tsx — removed the dot overlay and isolated the edge lighting.
- src/components/design-system/page-header.tsx — optional desktop illustration yields to page actions.
- src/components/design-system/workspace-art.tsx and src/components/design-system/workspace-art.module.css — new vector artwork and short state transitions gated by reduced motion.
- src/components/tailor/tailor-workspace.tsx — animated pencil, field hierarchy, sample controls and evidence coverage.
- src/components/practice/practice-workspace.tsx — role-aware flashcards.
- src/components/tracker/discover-feed.tsx — compass responds to loading.
- src/components/evidence/bulk-pdf-dropzone.tsx — paperclip responds to hover and drag.
- src/components/settings/settings-workspace.tsx — gold key reflects testing and verification state.

### Verification

All required project checks passed. ESLint reported no issues, TypeScript passed, all 1,112 Vitest tests passed across 149 files, and the production build completed. The targeted whitespace check passed. All eight isolated Chromium tests passed across the Tailor polish and design depth suites, with global database setup disabled. The preview remains local on port 3177.

Checked Tailor, Practice, Settings, the Evidence Bank and the PostgreSQL-backed Discover feed at 320, 390, 768, 1280 and 1580 pixels with no horizontal page overflow or uncaught script errors. The job description label measured 11.34 to 1, the evidence coverage label 11.25 to 1 and dark ink on the job description 14.52 to 1. The selected job text measured 11.62 to 1. These are samples, not a full accessibility audit.

The pencil, compass, paperclip, flashcards and key changed with their respective triggers and stayed still with reduced motion. One manual browser script initially timed out looking for Test Connection on a local provider in a guest session. That state correctly requires sign-in. The revised check verified the sign-in link and used the guest cloud-provider UI with an intercepted synthetic response. Both normal and reduced-motion runs passed. No provider was contacted and no credentials were used.

### Limitations and next task

Testing covered Chromium and guest or simulated account states. No changes to DESIGN.md, authentication, live records or deployment. Next, check the same workspace interactions in Safari and Firefox.

Tailor (`art/tailor-1580.png`) · Tailor mobile (`art/tailor-390.png`) · Practice (`art/practice-1580.png`) · Jobs (`art/tracker-feed-1580.png`) · Evidence Bank (`art/library-1580.png`) · Settings (`art/settings-1580.png`)

## 12 December 2026 local performance and reliability pass

Detailed review, grades, raw samples, test commands and screenshots (`optimization-review.md`)

### Deliverables

Restored Google and GitHub sign-in on the existing app session. Added the Better Auth identity tables and database guard against retained OAuth credentials. Improved job ingestion, requisition handling, scoped scoring, pagination and concurrent saves. Guest discovery now uses a single list request and shared on-demand descriptions. Tailor uses verified evidence for provider letters and offers a no-key draft that persists with the guest job. Deferred unused modules and routes, compressed five local fonts and removed stacked route loading screens while preserving loading feedback.

The guest job payload went from 946,708 to 27,945 bytes. The 100-posting benchmark fell from 10.12 to 0.411 ms with identical output. First job card time fell from 476 to 222 ms locally. The broader 10× goal remains unmet. The review records a constrained connection experiment, a cache replay, the slower intermediate measurements and their diagnosis.

### Files created or modified in this pass

- `package.json`
- `package-lock.json`
- `.env.example`
- `prisma/schema.prisma`
- `prisma/migrations/20261205160000_better_auth_models/migration.sql`
- `prisma/migrations/20261212130000_no_social_credentials/migration.sql`
- `src/app/api/auth/sso/route.ts`
- `src/app/api/auth/callback/[provider]/route.ts`
- `src/lib/auth/better-auth.ts`
- `src/lib/auth/providers-config.ts`
- `src/lib/security/login-redirect.ts`
- `src/app/login/page.tsx`
- `src/app/signup/page.tsx`
- `src/components/auth/login-form.tsx`
- `src/app/api/connectors/jobs/route.ts`
- `src/lib/connectors/orchestrator.ts`
- `src/lib/connectors/dedupe.ts`
- `src/lib/jobs/posting-identity.ts`
- `src/lib/scoring/compatibility-engine.ts`
- `src/lib/scoring/user-evidence.ts`
- `src/components/tracker/discover-feed.tsx`
- `src/components/tracker/tracker-sub-nav.tsx`
- `src/components/tailor/ats-score-panel.tsx`
- `src/components/tailor/cover-letter-panel.tsx`
- `src/components/tailor/tailor-workspace.tsx`
- `src/lib/ai/cover-letter-prompt.ts`
- `src/lib/ai/cover-letter-verifier.ts`
- `src/lib/ai/cover-letter-template.ts`
- `src/app/api/ai/generate-cover-letter/route.ts`
- `src/app/api/demo/generate-cover-letter/route.ts`
- `src/app/api/cover-letters/generate/route.ts`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/components/design-system/app-shell.tsx`
- `src/components/navigation/top-nav.tsx`
- `src/components/landing/home-landing.tsx`
- `src/components/landing/landing-footer.tsx`
- `src/components/landing/copper-current.tsx`
- `src/app/fonts/HankenGrotesk-400.woff2`
- `src/app/fonts/HankenGrotesk-600.woff2`
- `src/app/fonts/HankenGrotesk-700.woff2`
- `src/app/fonts/JetBrainsMono-400.woff2`
- `src/app/fonts/JetBrainsMono-600.woff2`
- `scripts/benchmark-workspace.mjs`
- `e2e/feed-performance.spec.ts`
- `src/lib/connectors/__tests__/dedupe.test.ts`
- `tests/login-form.test.ts`
- `tests/sso.test.ts`
- `tests/db-security.test.ts`
- `tests/compatibility-engine.test.ts`
- `tests/connectors-orchestrator.test.ts`
- `tests/connectors-jobs-perf.test.ts`
- `tests/critical-batch.test.ts`
- `tests/cover-letter-template.test.ts`
- `tests/audit-api-fixes.test.ts`
- `tests/task-8.5-cover-letter.test.ts`

### Redundant fallback files removed

- `src/app/loading.tsx`
- `src/app/tailor/loading.tsx`
- `src/app/tracker/loading.tsx`
- `src/app/tracker/feed/loading.tsx`

Their copies are in the before-loading-change artifact directory. No edits to DESIGN.md.

### Verification

- Final npm run lint and npm run typecheck passed. The environment parity check covered 42 names. The production build passed.
- npm run test passed 1,130 tests across 151 files. The initial run rejected the restored adapter schema in two checks. The revised schema checks and null-only credential constraint are detailed in the review.
- A dedicated runner passed all 16 selected isolated Chromium tests. Manual browser checks covered Home, Login, Discover and Tailor at 390 and 1440 px, including disclosure state. Targeted whitespace checks passed.
- First and repeat simulated GitHub sign-in reached PostgreSQL, the application session worked and the transaction rolled back. Google and GitHub local starts redirected as expected. Eight concurrent saves and a 501-posting boundary case passed in disposable PostgreSQL.
- Files in this artifact directory include this walkthrough, the review, baseline and optimized samples, replay, connection and scoring results, the two benchmark helpers, the two database verification helpers, eight audit screenshots and the pre-fix measurement archive. The earlier repeat trial is also retained in that archive.

### Limits and next task

Only local guest benchmarks and isolated provider scenarios were run. No deployment or production telemetry. No live OAuth consent, live board refresh or paid model calls. The feed still considers at most 500 recent candidate records. The next useful check is an authorized end-to-end OAuth test with dedicated test accounts and a representative signed-in evidence bank, followed by browser timings on a slower device.


## Product audit handoff · 12 December 2026

Created [the new-session implementation plan](plans/resumeforge-audit-handoff.md). This walkthrough and that Markdown document were the only authored files for the planning request. No feature implementation, schema change, deployment or DESIGN.md change.

The plan preserves all 40 numbered items and includes 125 proposed acceptance cases, synthetic fixtures, dependency order, test commands and a starter prompt. Structural checks confirmed sequential headings, working internal index targets, unique test IDs, at least three cases per item and existence of referenced source paths and regression suites.

Existing app checks passed during drafting. ESLint reported no warnings or errors, TypeScript passed, Vitest passed 1,130 cases in 151 files and production build succeeded. Both production previews restarted locally. Environment reads did not change. No new browser suite was run. An initial path-validation helper used the wrong field and failed to parse. Correcting the field and validating the completed file with Node confirmed the references.

Next suggested task is #9, isolating guest and account storage using synthetic profiles. The 125 acceptance cases are future specifications, not completed tests.

## RF-09 pre-fix checkpoint — 12 December 2026

Starting at 4666451 on feat/critique-remediation. Local stacked commits codex/auth-checkpoint cdd9dd4 → codex/feed-checkpoint 3edceb2 → codex/tailor-checkpoint af1c19d → codex/workspace-checkpoint 962025f → codex/audit-baseline ba44281283ce9d0db7a3e08a58b4042959cec941. Each includes its predecessors. Only combined baseline tested. 122 paths captured including the two migration files, auth code, SSO tests, letter template, feed regression and benchmark. Unrelated agent tooling, skill files, design-plans and WORKSPACE_UX_REPAIR_PLAN.md remain local. No database migration, push or deployment.

Lint and typecheck passed. Vitest passed 1130 cases across 151 files. Production build passed. Dedicated Chromium runner passed previous 16 isolated tests and reproduced RF-09-1 through 4 failures. Initial .typ navigation downloaded a file, so test setup switched to blank synthetic HTML and confirmed legacy content disclosure. Other failures included stale identity after logout, early resume reads and new writes to the shared key. Disposable Docker setup was blocked by execution policy. Used an unreachable database URL and mocked session/API fixtures at 127.0.0.1 port 3177 instead. Five fresh Chromium contexts after warm-up at 1440x900, synthetic 30-job fixture. Median first DOM selector Home 23 ms, Editor 161 ms, Tailor 181 ms, Discover 195 ms.

## #9 · Account and guest storage isolation

**Local branch** `codex/rf09-storage-isolation` based on `ba44281283ce9d0db7a3e08a58b4042959cec941`. First handoff session stops here. No deployment, identity migration, external sign-in or real account mutation. DESIGN.md unchanged.

### What changed

- A session check now gates private workspaces. An unavailable session offers a keyboard-accessible retry. Public pages and Discover remain available. Invalid or contradictory responses cannot select a guest store.
- Every document binds to one owner. New guest sources use `resumeforge_guest_source_v2`. Established guest-only job and evidence lists remain accessible. Demo samples use separate keys. Scoped tab storage holds account edits and transient application context. Server master loads, saves and undo no longer copy master text into shared storage or mark guest work migrated.
- Sign-in and logout notify other tabs with a random value, using BroadcastChannel if writing that signal fails. Focus revalidates identity. A changed identity invalidates previous writes and reloads the document. Restored browser history pages revalidate before showing work.
- The editor flushes the exact pending edit before a page or account transition. Storage failures keep edits visible with a warning and allow retry. A failed save does not display a success toast.
- Tests seed explicit guest or demo data. Only quarantine tests intentionally exercise ambiguous legacy values. Existing tests for injected storage keep their logical key names.

### Verification

- Lint passed with no warnings or errors. Typecheck passed, including a repeat after the last browser tests were added. Vitest passed 1,134 tests in 152 files. Production build passed. No environment reads changed. Prisma and Next reported existing deprecation notices.
- Initial typecheck rejected an inferred string as an account scope. The account identifier now uses a literal template type. First build caught an import above a UTF-8 BOM-prefixed client directive in patch review. Restored directive order and reran all checks.
- First post-fix browser run passed 25 of 26. Home-to-Home logout matched its own URL before navigation completed and interrupted the login fixture. Waiting for main-frame navigation and a guest Sign In link fixed the race. The complete 26-case rerun passed before expanding coverage.
- The first 29-test run had one test retry Ctrl+S inside the existing 300 ms repeat lock. The quota fixture now waits for the second blocked autosave before restoring storage and pressing Ctrl+S.
- The isolated config lives under `%TEMP%/rf09-isolated-3177/isolated.config.cjs`. It bypasses global setup that can write master records. The new browser cases live in `e2e/storage-isolation.spec.ts`. The existing selection includes design depth, feed performance, jobs polish, Tailor polish, Discover recovery and compatibility. Browser tests use synthetic sessions, no third-party traffic, and no working database connection. Live SSO and PostgreSQL-backed migration remain unverified.

| Case | Evidence |
| --- | --- |
| RF-09-1 | A migrated legacy marker never appeared in Editor, Home, Tailor, inputs or inspected requests. The legacy source was unchanged after logging in. The signed-in editor loaded the mock server master. |
| RF-09-2 | Two tabs switched from Alice to guest to Ben. Refocus, Back and reload showed the current user only. Guest text survived. With a blocked storage notification the background tab still switched to guest. |
| RF-09-3 | Delayed auth made no premature resume request or write. Releasing Alice’s response after switching did not hydrate Ben’s editor with Alice’s work. A 503 showed an alert. Keyboard retry restored the expected master without changing the guest text. Visible focus, reduced motion, and no horizontal overflow checked at 320, 390, 768, 1440 and a 200% reflow equivalent. No actual screen-reader or browser zoom test. |
| RF-09-4 | New guest text survived reload and reopening a persistent Chromium profile. The master’s SHA-256 matched and there were zero master writes. A pagehide before the autosave timer saved the latest edit. Simulated quota exhaustion left text editable, showed an error and allowed successful retry and reload. |

### Compatibility and rollback

Ambiguous legacy content is quarantined in place. No automatic import, deletion or owner-claim UI was added. A verified account can still load its master from Postgres. A legacy browser-only draft would need a separate recovery process with ownership verification. Browser scoping prevents accidental display in the app. It does not encrypt local data against someone with direct browser-profile access. Account edits stay tab-local, so users should explicitly save intended master changes. If both tab messaging methods are unavailable, the next focus check revalidates the session.

If rollback becomes necessary, keep the old shared source inaccessible. Disable account caching and local fallback, preserve versioned drafts, and retest guest and B isolation before shipping. No schema rollback or data cleanup is required. Next independent item is #1, unknown job fit, pending the display decision.

### Final results and local timing

All 29 selected Chromium cases passed in 52.0 seconds, with no skips. The 13 new checks and 16 existing checks ran against the final local production build. Full logs are in `%TEMP%/rf09-isolated-3177/final29-corrected.log`. No full production or database-backed browser suite was run.

| First matching DOM element | Baseline median | Final median | Final range |
| --- | ---: | ---: | ---: |
| Home headline | 23 ms | 19 ms | 17–19 ms |
| Editor code panel | 161 ms | 134 ms | 129–143 ms |
| Tailor job input | 181 ms | 170 ms | 157–172 ms |
| Discover first card | 195 ms | 197 ms | 188–211 ms |

Same guest Chromium fixture at 1440 × 900, no skill tags, one warm-up and five fresh contexts per route, mocked endpoints with 30 synthetic jobs. These local timings measure the first matching DOM element only. They do not measure interactive readiness or real-network session latency. The two-millisecond difference on Discover is inside the observed range.

### Files for #9

49 paths in the local working tree on `codex/rf09-storage-isolation`. The checkpoint commits above preserve the starting state. This fix remains uncommitted for review. New files are `src/components/auth/workspace-boundary.tsx`, `src/lib/workspace-storage.ts`, `tests/workspace-storage.test.ts` and `e2e/storage-isolation.spec.ts`.


- `e2e/critique-remediation-regression.spec.ts`
- `e2e/cross-page-journey.spec.ts`
- `e2e/deep-audit-regressions.spec.ts`
- `e2e/feed-performance.spec.ts`
- `e2e/guest-guardrail-export.spec.ts`
- `e2e/jobs-polish-verification.spec.ts`
- `e2e/mobile-tablet-verification.spec.ts`
- `e2e/phase4-polish-and-wui.spec.ts`
- `e2e/release/release.spec.ts`
- `e2e/resume-layout-v2-verification.spec.ts`
- `e2e/smoke-t5.spec.ts`
- `e2e/storage-isolation.spec.ts`
- `e2e/suggestion-preview-verification.spec.ts`
- `e2e/tailor-polish-verification.spec.ts`
- `e2e/tailor-settings-return.spec.ts`
- `e2e/user-requested-screenshots.spec.ts`
- `e2e/with-ai-screenshots-gallery.spec.ts`
- `e2e/ws9-dsa-sandbox.spec.ts`
- `src/app/layout.tsx`
- `src/components/auth/guest-migration-modal.tsx`
- `src/components/auth/login-form.tsx`
- `src/components/auth/session-user.ts`
- `src/components/auth/workspace-boundary.tsx`
- `src/components/design-system/app-shell.tsx`
- `src/components/editor/ai-sidebar.tsx`
- `src/components/editor/chat-panel.tsx`
- `src/components/editor/editor-workspace.tsx`
- `src/components/interview/dsa-workspace.tsx`
- `src/components/landing/home-landing.tsx`
- `src/components/library/library-workspace.tsx`
- `src/components/practice/practice-workspace.tsx`
- `src/components/tailor/cover-letter-panel.tsx`
- `src/components/tailor/patch-diff-review.tsx`
- `src/components/tailor/qualitative-review-panel.tsx`
- `src/components/tailor/quick-add-evidence-modal.tsx`
- `src/components/tailor/suggestion-preview.tsx`
- `src/components/tailor/tailor-workspace.tsx`
- `src/components/tracker/apply-sheet.tsx`
- `src/components/tracker/discover-feed.tsx`
- `src/components/tracker/job-detail-pane.tsx`
- `src/components/tracker/job-list-row.tsx`
- `src/components/tracker/outcomes-panel.tsx`
- `src/components/tracker/tracker-feed.tsx`
- `src/lib/demo-client.ts`
- `src/lib/tailor/application-context.ts`
- `src/lib/workspace-storage.ts`
- `tests/audit-tracker-editor-fixes.test.ts`
- `tests/demo-mode.test.ts`
- `tests/workspace-storage.test.ts`

## #1 · Honest match scores — 12 December 2026

**Scope** · Local branch `codex/rf01-honest-fit`. The prior #9 working tree was checkpointed as `cc9c90d` before this item. No changes to DESIGN.md, migrations, production data or deployment.

**Decision** · The product owner approved retaining the either-score threshold for eligible jobs. This decision is recorded in the handoff. If either skill fit or blended match reaches the minimum, the job qualifies. Personal fit requires verified account skills and at least one extracted required or preferred skill.

**Before** · A new six-job fixture reproduced four results under the 70% filter where only three should qualify. A posting without skills received an internal default and qualified. The blended score could independently admit it.

**After** · Eligibility precedes score calculation, filtering, totals and paging. Unscored roles remain browsable without a positive minimum and sort after genuine zeros on fit sorts. The API omits unavailable scores. The UI labels absent components N/A and distinguishes verified guest tag mentions from personal fit. Guest tag matching runs in the browser. Stored extraction failures are marked and can be retried without modifying job records during a feed read. Empty legacy results without a failure marker cannot be distinguished from successful empty extractions and offer posting review.

### Coverage

- RF-01-1 tests J0 and J1 without evidence. No compatibility result reaches a personal score. Shared legacy math and the signed core-stack rule remain unchanged.
- RF-01-2 tests (70,69), (69,70), (70,70), (69,69) and (100,100). Missing evidence, missing requirements, failed parsing and pending evaluation all fail a positive threshold. Mock database integration checks total count, two pages, both fit sorts and a real zero.
- RF-01-3 uses mocked guest and account feeds. Guest tags stay local. Verified Python matches while unverified PostgreSQL does not. Review opens the job preview. Retry refreshes a failed result.
- RF-01-4 tests 50% for a one-of-two match on either component alone, N/A for the absent component, 0% when nothing matches and no percentage for unknown states. Parser tests force an exception and subsequent recovery.

### Corrections during verification

The new failing regression initially admitted one extra posting. Eligibility removed it. The text-response assertion was updated to include public required and preferred skills for guest comparisons while the summary response stays compact. Two mock postings lacked required descriptionHtml fields, which were added. A Vitest run started before the new threshold helper was exported had five failures from an older module loaded alongside newer tests. A fresh focused run passed all 21 tests. A PowerShell wildcard inspection also failed on a guessed duplicate-module filename. Reading the route import located the correct module in src/lib/jobs/posting-identity.ts.

**Rollback** · Hide score badges and turn off positive thresholds if a compatibility issue appears. Keep browsing available and do not expose legacy defaults. No schema migration or cleanup required. Browser checks use mocked responses. Route tests use isolated fixtures with no live PostgreSQL connection. No remote provider calls.

### Final checks and follow-up

- Lint and typecheck passed. Production build passed. Fresh Vitest run passed all 1,143 tests across 152 files. No environment reads changed.
- Isolated Chromium passed 19 tests, including three new cases and 16 regressions. Five temporary viewport checks passed at 320, 390, 768, 1440 and 720 px (200% reflow equivalent). Keyboard retry, reduced motion and zero horizontal overflow verified. Actual screen-reader use and native zoom remain untested. Logs under %TEMP%/rf01-isolated-3177.
- Fresh guest Chromium contexts with 30 synthetic postings, no skill tags, 1440 × 900, one warmup and five runs. First Discover card median 181 ms, range 179–203 ms, compared with 197 ms in #9. These are local DOM timings with mocked APIs. No backend speedup inferred.
- Next independent item in the job signals group is #11, broader requirement extraction. Review separately.
- #1 remains local and uncommitted for review. The new browser spec is e2e/discover-honest-fit.spec.ts. All ten changed or added paths follow.

- `docs/plans/resumeforge-audit-handoff.md`
- `e2e/discover-honest-fit.spec.ts`
- `src/app/api/connectors/jobs/route.ts`
- `src/components/tracker/discover-feed.tsx`
- `src/components/tracker/job-card-signal-badge.tsx`
- `src/lib/connectors/enrichment.ts`
- `src/lib/jd-parser/types.ts`
- `src/lib/scoring/compatibility-engine.ts`
- `tests/compatibility-engine.test.ts`
- `tests/connectors-jobs-perf.test.ts`

## #11 · Broader job requirement extraction — 12 December 2026

Local branch codex/rf11-requirements. The previous #1 work was checkpointed in cf13cde. This item remains uncommitted for review. No deployment, real accounts, master changes, schema migration or edits to DESIGN.md.

### Deliverable and behavior

Tailor now recognizes additional design, product, data and operations phrases alongside engineering terms. The deterministic parser records a canonical label, classification, posting phrase and UTF-16 offsets. Review sources and corrections shows those phrases, supports reclassification and marks manual decisions. Rescans reapply user decisions while refreshing phrase offsets. Removing a skill records an exclusion. Custom additions use the same persistence path. The existing job JSON stores this optional metadata.

### Files

- src/lib/jd-parser/dictionary.ts — role vocabulary and aliases
- src/lib/jd-parser/parser.ts — phrase boundaries, section and sentence classification, source spans and correction merging
- src/lib/jd-parser/types.ts — optional validated requirement terms
- src/components/tailor/tailor-workspace.tsx — correction controls, persistence, scan and reload behavior
- tests/requirement-extraction.test.ts — development and evaluation fixtures, mock database account round trip
- e2e/requirement-corrections.spec.ts — guest rescan and reopen journeys

### Verification

RF-11-1 initially reproduced zero required skills for J2. The revised parser extracts Portfolio and Prototyping as required, Figma as preferred and Coding as excluded. Each source slice matches the input. One editing script failed to parse before making changes and was corrected. The original GraphQL regression test caught a generic experience phrase overriding a preferred heading. Made generic experience cues subordinate to explicit section headings. Focused and full reruns passed.

RF-11-2 exercises plain text, sanitized HTML and bullets, including Google versus Go, PostgreSQL versus SQL, and punctuation in C++ and C#.

RF-11-3 tests account changes with a mock database and a shifted source position. Browser tests cover moving Figma, adding Motion studies, rescanning and reopening with synthetic guest data. No real PostgreSQL or live sign-in was used.

Held-out evaluation used three new snippets per family after parser implementation, separate from the 15 development samples and J2. Exact canonical term and classification pairs were compared per posting.

| Family | Correct | False positives | Missed | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Design | 4 | 0 | 0 | 100% | 100% |
| Product | 3 | 0 | 0 | 100% | 100% |
| Data | 4 | 0 | 0 | 100% | 100% |
| Operations | 4 | 0 | 0 | 100% | 100% |
| Engineering | 4 | 0 | 0 | 100% | 100% |

All 1,156 Vitest cases across 153 files passed. Lint, typecheck and production build passed. Environment reads unchanged. Isolated Chromium ran 21 cases with zero failures or skips. Five temporary viewport cases passed with reduced motion and keyboard interaction. No document or disclosure overflow at 320, 390, 768, 1440 and 720 px (200% equivalent). Logs in %TEMP%/rf11-isolated-3177/rf11.log and viewport.log.

### Limits and next step

These are small synthetic fixtures. Vocabulary gaps, ambiguous wording and mixed clauses can still cause errors. Existing unsectioned engineering mentions retain legacy required-list behavior and carry an inferred label. Previously stored postings need a rescan to gain new metadata. No bulk backfill. Manual decisions apply to the same saved job. No native zoom or assistive technology run. If rollback is needed, preserve stored terms and manual decisions before reverting to any writer that ignores the metadata. Next independent item is #12, persistent Discover filters.

## #12 · Persistent Discover filters — 12 December 2026

Branch codex/rf12-discover-filters, based on #11 checkpoint f4d51aa. No deployment, account changes, environment reads or database writes. DESIGN.md unchanged.

### Changes

- src/lib/jobs/discover-filters.ts — shared option lists, parser, serializer and filter transitions.
- src/components/tracker/discover-feed.tsx — one committed filter state drives the address bar, controls and requests.
- tests/discover-filters.test.ts — round-trip, defaults, invalid input and no-op tests.
- e2e/discover-filter-history.spec.ts — guest reload, shared link and Back/Forward journeys.

History policy chosen for this item. Each actual filter or page change adds one entry. Search commits after a 250 ms pause. Initial normalization replaces the current entry. Restoring history updates the controls and results without pushing another entry. Clear filters resets sorting too. For guests the default automatic sort shows newest first.

Reload and copied links preserve city, radius, salary, minimum score, source, workplace, company, search, sort, date range, Canada-only and page. Unknown cities discard their radius. Defaults are omitted. Unrelated parameters and fragments survive normalization. Only public controls are serialized and known sensitive parameter names are stripped. Search and company text remain visible in the URL and history. Account-specific results can differ for the same filters.

### Verification

RF-12-1 initially could not import the new module before implementation. All three unit tests passed once implemented. They include mixed case, legacy search aliases, ampersands, invalid pages, omitted defaults and unchanged selections.

Both browser regressions reproduced on the baseline. RF-12-2 sent correct filters to the API but left the URL empty. RF-12-3 failed to restore page two after searching and going Back. The fix restores a validated filter snapshot before fetching and handles popstate explicitly.

Lint and typecheck passed. Production build passed. Vitest passed all 1,159 cases across 154 files. No environment changes. Isolated Chromium used synthetic guest data and mocked endpoints. No live credentials or PostgreSQL connection.

Final Chromium results, 23 passed in 30.4 seconds including both new journeys. The first request on reload and copied URLs included all selected controls. Back, Forward and Clear each triggered one expected request. No guest evidence appeared in the copied URL. Six temporary checks passed in 4.1 seconds. Five viewport widths (320, 390, 768, 1440 and 720 px for equivalent 200% reflow) showed zero document overflow. Keyboard open, Escape, Tab and Clear worked. Clicking the already-selected 7-day range retained page two and made no extra request. Logs under %TEMP%/rf12-isolated-3177/final.log and viewport.log. No native zoom or screen-reader run.

The four files remain uncommitted for review. Rollback can restore the previous client URL handling without touching stored jobs. Extended filter parameters would then be ignored. Next item in the job signals sequence is #2, mobile discovery.

## RF-02 — Mobile Discover

Checkpointed the previous RF-12 work locally at 755dd64. Current changes on codex/rf02-mobile-discover remain uncommitted.

- Modified src/components/tracker/discover-feed.tsx. Below 768 CSS pixels, keep search and sort, compact the header and move company and secondary controls into Filters. Desktop keeps its inline controls.
- Created src/components/tracker/mobile-discover-filters.tsx. A bottom sheet holds draft choices until Apply. Cancel and Escape discard changes. Removable chips and a live count reflect applied choices, grouping city and radius together. RF-12 handles URLs, pagination and history.
- Created e2e/discover-mobile-filters.spec.ts. Seven isolated Chromium tests cover measurement, reflow, desktop controls, batching, cancellation, keyboard focus and count changes.

All three initial mobile tests failed against the old layout. The trigger was absent and the 390 × 844 guest fixture placed employer and title bottoms at 737 and 780.5 px. Both moved up 322 px to 415 and 458.5 px. Apply from page two issued a single list request for page one. Cancel kept page two. Escape restored focus. Keyboard chip removal updated the live region. All 30 Chromium cases passed in 38.9 seconds including 23 earlier checks. Log at %TEMP%/rf02-isolated-3177/final.log.

Initial typecheck rejected reducedMotion as a top-level Playwright fixture. Moved it under contextOptions. Repeated lint, typecheck and production build passed. Vitest passed 1,159 tests across 154 files.

Local production build only. Guest fixtures used mocked routes. The isolated server logged expected connection errors for unmocked queries to the deliberately unavailable PostgreSQL endpoint. Both local servers were stopped intentionally. No live account or database validation. Widths tested were 320, 390, 720, 768 and 1440 px. The 720 px case approximates 200% zoom on a 1440 px display. Native browser zoom and screen reader speech remain unverified.

Rollback by restoring the previous Discover feed component and removing the new component and its test. No data changes. Next handoff item is #30, job preview.

## RF-30, RF-03, RF-14 and RF-05 — local batch

The previous RF-02 mobile work is checkpointed at 70e8283. Each subsequent concern has its own local branch and checkpoint. No deployment, live login, migration, external AI calls or changes to DESIGN.md.

- RF-30 adds a resizable right-side dialog at 1024 px and above, previous and next within the current summary page and selected-title focus restoration. Arrow keys resize, Home and End choose bounds. A stale detail completion cannot replace the active selection. The page cache shares detail requests with guest saves. Closing after row 24 to 25 preserved the page, query and scroll position. Revert de18f1f to restore the original dialog.
- RF-03 starts Tailor with an empty posting unless a previous context or explicit sample is selected. Local extraction and save remain available. The optional guide preserves context across navigation. Asking for AI edits reveals the first setup requirement and a path to proceed locally. Revert 91bad99 to return to the previous header. Keep saved jobs.
- RF-14 adds editable filename and version previews to Editor and tracker exports, generic naming, Unicode and reserved-name handling, matching archive contents and an in-flight document change check. Generic mode affects filenames only. The sent-variant selector records what was sent and does not select a different export source. Revert 99edce6 to restore generic names. Keep the guard against stale downloads.
- RF-05 compares the open account variant to the master or earlier variants for the same job and master. Changes are labelled and verified citations expand inline. Restore checks source availability, ownership and the selected timestamp in a transaction, creates a new DRAFT and leaves existing versions intact. No scores are displayed without comparable scoring metadata. Matching is heuristic for repeated lines and simultaneous edits. Custom Typst uses source lines rather than the managed document model. Revert 79df37e to remove the view and endpoint. Retain any restored drafts.

### Changed files by checkpoint
768bffc test: exercise custom Typst preview independent of starter layout
e2e/editor-workspace.spec.ts

79df37e feat: compare tailored versions and restore independent drafts
e2e/compare-versions.spec.ts
src/app/api/variants/[id]/comparison/route.ts
src/components/editor/editor-workspace.tsx
src/components/editor/version-comparison.tsx
src/lib/editor/compare-versions.ts
tests/compare-versions.test.ts
tests/variant-comparison-api.test.ts

99edce6 feat: preview versioned export names and prevent stale downloads
e2e/editor-workspace.spec.ts
e2e/export-filenames.spec.ts
e2e/guest-guardrail-export.spec.ts
e2e/release/release.spec.ts
e2e/zip-export-bundle.spec.ts
src/components/editor/editor-workspace.tsx
src/components/editor/preview-panel.tsx
src/components/tracker/apply-sheet.tsx
src/components/use-resume-export.tsx
src/lib/db/variants.ts
src/lib/export/filename.ts
src/lib/export/zip.ts
tests/apply-sheet.test.ts
tests/zip-export.test.ts

91bad99 feat: guide Tailor users through local posting and optional AI setup
e2e/critique-remediation-regression.spec.ts
e2e/phase4-patch-generator.spec.ts
e2e/tailor-polish-verification.spec.ts
e2e/tailor-settings-return.spec.ts
src/components/design-system/app-shell.tsx
src/components/tailor/tailor-workspace.tsx
src/lib/tailor/application-context.ts
tests/tailor-task-sequence.test.ts

de18f1f feat: browse job previews without losing the selected listing
e2e/discover-preview.spec.ts
src/components/tracker/discover-feed.tsx
src/components/tracker/discover-preview-pane.tsx

### Verification and corrections

Initial overlapping edits failed typecheck and build. Narrowed Tailor sample type, removed references to retired readiness controls, completed editor export props, corrected an optional request gate and both Worker.postMessage overloads. Direct ESLint invocation expected flat config. The repository npm lint command worked. An initial Windows glob, range expression and text encoding failed during inspection or script preparation. Corrected the searches, used explicit ranges and UTF-8. No partial writes from those attempts.

One demo homepage test initially ran on the regular server, which returns sample=1. Retesting with DEMO_MODE enabled returned the expected demo link. Three legacy guest editor checks timed out waiting on a transient SVG because managed starters settle on PDF page images. The custom Typst fixture in 768bffc makes the renderer under test explicit. The four SVG cases passed on both demo and normal servers. SVG safety assertions remain in place.

Production build, lint and typecheck passed. Vitest passed 1,173 cases in 156 files. Chromium passed 53 distinct tests plus 4 editor repeats with no skips. Logs under %TEMP%/rf30-isolated-3177/final-*.log. Browser tests used local ports 3177 and 3178 with synthetic fixtures and mocked APIs. The PostgreSQL connection intentionally pointed at an unavailable local endpoint. Server-rendered fallback reads logged expected connection failures. The comparison API used mocked database transactions. Live data isolation and concurrency under PostgreSQL remain unverified. Rollout flags remain proposals.

## RF-17 — Application checklist

Commit e3fb2b4 · Check application documents locally before packaging.

Added local checks for an explicitly pasted ZIP letter, the working résumé, required evidence matches and page count. Letter warnings select the relevant line. Required evidence warnings point to the Evidence Bank. Checking documents compiles locally. Two-page consent and the measured PDF belong to the current revision. Changes invalidate approval and prevent stale downloads. Verify without AI skips provider resolution and remote job extraction. Guardrail status now uses the actual export policy even with missing master facts. Employer links must pass the existing safe URL check. No submission event is written by checking or downloading.

Changed files
- src/components/tracker/apply-sheet.tsx
- src/components/tracker/job-detail-pane.tsx
- src/components/tracker/use-application-checks.tsx
- src/components/use-resume-export.tsx
- src/lib/export/application-checks.ts
- tests/application-checks.test.ts
- e2e/application-readiness.spec.ts

The tracker job model includes letter metadata only. Letter content is optional, provided by the user and cleared on close. Employer detection checks explicit team greetings and intentionally ignores prior employers in work history. These checks cannot verify every claim. Restoring the prior checklist UI needs no data changes. Preserve revision checks when rolling back. The first lint run warned about incrementing a ref in cleanup. Replaced the counter with a per-check identity invalidated on cleanup.

Final RF-17 verification passed with clean lint, typecheck and production build. Vitest passed all 1,179 tests across 157 files. All 57 selected Chromium tests passed, none skipped. The four application cases covered invalidation after editing, a late worker completion, failed compilation and the exact ZIP letter with mandatory two-page consent. No requests wrote data in the local verification flow. See %TEMP%/rf30-isolated-3177/rf17-final-*.log. The next item in the application sequence is #21, PDF readability views.

## RF-21 — PDF readability views

Local branch codex/rf21-readability, commit 322f2f0. This extends the existing paper preview with a 390 px maximum phone view, grayscale rendering and selectable numbered PDF text. PDF.js extraction starts only when the user chooses text. It reuses the measured PDF for managed layouts, compiles custom Typst locally and discards superseded work. No source or master changes are made by viewing. Revert this checkpoint to restore the original paper viewer without data changes.

- src/components/editor/preview-panel.tsx
- src/components/editor/pdf-reading-order.tsx
- src/lib/export/pdf-reading-order.ts
- tests/pdf-reading-order.test.ts
- e2e/preview-readability.spec.ts

RF-21-1 and RF-21-2 passed on a synthetic two-column document. At both 320 and 1440 px the observed order was José García, Experience, two bullet points, Dates, 2022–2025, Skills, SQL and Python. The source edit survived view changes. Actual-size zoom remained within the preview. Grayscale turned blue headings dark gray and kept bold emphasis. At 320 px fit-width paper is tiny, so text view or zoom is more practical. See mobile reading order (`rf21-320-reading-order.png`), mobile grayscale (`rf21-320-grayscale.png`), desktop reading order (`rf21-1440-reading-order.png`) and desktop grayscale (`rf21-1440-grayscale.png`).

RF-21-3 remains open. Visual inspection used screenshots of the in-app grayscale view. No OS screen-reader, native print dialog or physical print session was performed. PDF.js file order is a hint and may differ from assistive technology. Omission matching covers detected names, section headings, years and simple source bullets. It does not certify reading order, ATS compatibility or accessibility.

The first typecheck rejected the browser test's dotAll regex flag for the project's JS target. Replaced it with a cross-line character class. Repeated typecheck and lint passed. The local production build passed. All 59 selected Chromium cases passed with zero skips (33 isolated, 14 workspace, 6 demo, 4 readiness, 2 readability). Logs under %TEMP%/rf30-isolated-3177/rf21-final-*.log. No environment reads changed. The next independent item is #23, comparing contact and employment facts with their source revision. Durable package storage in #40 still needs a product decision on retention, quotas and deletion.
Final clean rerun passed all 1,181 Vitest cases across 158 files in 92.15 seconds. Both temporary servers were stopped intentionally after Chromium verification. No deployment.

## 2026-12-12 • RF-23, RF-40 local packages and RF-25

### What changed

- RF-23. Editor compares supported contact and employment facts against the master. It reports differing email addresses, title and date conflicts and possible overlaps. Keeping a draft email acknowledges just that revision. Correcting it rechecks the working source and master version before applying the user's choice to the working draft. The letter check covers standalone signature emails. Ambiguous addresses and unsupported edits are skipped. No automatic master update.
- RF-40. A package records prepared status, hashes and optional posting and letter content. Export freezes the selected inputs before asynchronous work. It no longer generates a stand-in PDF or fake digest. Re-downloading uses the original ZIP in memory for the current document or application sheet. Closing it or switching context can discard the package. Preparation does not mark an application submitted. Cross-session storage and submission links remain deferred pending retention, quota and deletion decisions.
- RF-25. Home offers up to six recent jobs and variants. Tab history is scoped to the workspace and stores only kind, ID and time. Account lookups recheck access and omit archived records. Local workspaces resolve saved job titles from their current collection. Clearing history preserves the job and status. Local variants without a stored record are omitted.

### Files by local commit
#### 5ecd0c7 feat: flag résumé inconsistencies and verify contact corrections

e2e/consistency.spec.ts
src/components/editor/editor-workspace.tsx
src/components/editor/version-comparison.tsx
src/lib/export/application-checks.ts
src/lib/facts/contact-consistency.ts
src/lib/facts/employment-consistency.ts
tests/contact-consistency.test.ts
tests/employment-consistency.test.ts

#### fd931de feat: preserve the last local application ZIP and verify snapshot hashes

e2e/application-readiness.spec.ts
src/components/tracker/apply-sheet.tsx
src/components/use-resume-export.tsx
src/lib/export/zip.ts
tests/apply-sheet.test.ts
tests/zip-export.test.ts

#### 7fee808 feat: reopen recent jobs and variants with current workspace permissions

e2e/recent-items.spec.ts
src/app/api/recent/route.ts
src/components/editor/editor-workspace.tsx
src/components/landing/home-landing.tsx
src/components/landing/recent-items.tsx
src/components/tailor/tailor-workspace.tsx
src/components/tracker/tracker-feed.tsx
src/lib/tailor/recent-items.ts
tests/recent-items.test.ts
tests/recent-route.test.ts

#### a77c76b test: bind guest workspace in consistency fixture

e2e/consistency.spec.ts

### Verification

Focused RF-23 checks passed 24 cases. RF-40 focused checks passed 27 after correcting the missing prepared status. Direct ESLint invocation expected a flat config. Repository lint passed. The first consistency browser check failed because its auth fixture returned an array instead of a guest session. The corrected guest fixture passed in isolation and in the full run. Four readiness cases passed. Earlier PowerShell path globbing and array indexing errors were corrected by using explicit paths and separate ranges. One patch context mismatch required reading the exact heading before retrying. No files were lost.

Final RF-25 checks passed lint, typecheck, 1,210 Vitest cases across 162 files and the local production build. Delegated Chromium passed 61 unique cases with zero retries and skips, comprising 33 isolated, 22 workspace and 6 demo. Local servers were intentionally stopped after verification. Tests used isolated fixtures, no production data, actual provider, live account or deployment. No manual screen-reader certification. No environment reads changed.

Next work covers RF-04 returning-user navigation.

## RF-04 • Continue from Home

Home checks the active guest job against current storage. Renaming updates the label, an archived or deleted selection falls back to the first remaining personal job, and an empty workspace gets the original Start Tailoring action. Account continuation waits for a viewer-scoped lookup. A failed lookup hides that link and leaves New Job usable. Leaving the workspace aborts requests and clears the title, even if JSON parsing already started.

#### 8eca779 fix: check current job availability before resuming from Home

e2e/recent-items.spec.ts
src/components/landing/home-landing.tsx
tests/nav-meta-remediation.test.ts

Focused tests passed 18/18. Final lint, typecheck, production build and 1,211 Vitest cases in 162 files passed. Repeated lint and typecheck after the last browser fixture edits. Delegated Chromium passed all 63 distinct cases (33 isolated, 24 workspace and 6 demo), no retries or skips. Both local Next servers stopped intentionally. A Windows wildcard search and an absent tracker library path were corrected by searching the actual tracker components and schema. No environment changes or deployment.

Scope covers RF-04-1 and the failure and workspace-exit behavior of RF-04-3. Browser tests used seeded jobs and simulated account sessions, not a live two-account sign-in. RF-04-2 still needs an actual date source. Job and JobApplication have no deadline or follow-up field. A listing age or application date cannot establish a due date. Add per-application dates and matching tracker filters before computing local-day totals. Next independent item is RF-24 command navigation and scoped search, including dirty editor navigation and keyboard tests.

## 2026-12-13 • RF-24 command menu

Ctrl+K, Cmd+K and a header search button open a lazy-loaded menu. The keyboard supports arrows, Enter, Escape and focus restoration. Composition and existing dialogs take priority. Local guest and demo queries stay on the device. Account queries use POST, return up to three matching labels per category, check account access, skip archived records and exclude document bodies and credentials. Stale searches are cancelled and ignored after parsing. Leaving a workspace removes the menu. Evidence links expand and focus the selected card. Editor offers to save a browser draft, cancel, or leave. Existing browser autosaves may remain. Saving never replaces a master. Failed draft saves keep the editor open. Tailor warns before leaving with unsaved work.

#### b1fcef9 feat: search workspace titles and protect unsaved command navigation

e2e/command-menu.spec.ts
src/app/api/command-search/route.ts
src/components/design-system/app-shell.tsx
src/components/editor/editor-workspace.tsx
src/components/library/library-workspace.tsx
src/components/navigation/command-menu.tsx
src/components/navigation/command-search.ts
src/components/navigation/top-nav.tsx
src/components/tailor/tailor-workspace.tsx
src/components/ui/keyboard-shortcuts-modal.tsx
tests/command-search-route.test.ts
tests/command-search.test.ts

### Verification and limits

Five route tests and 18 combined focused tests passed. The first 320px screenshot showed placeholder clipping and the centered menu shifted while typing. Shortened the text, inset the focus ring and anchored the menu. Rechecked 320, 390 and 1440px. Final local logs show lint clean, no typecheck diagnostics, 1,218 Vitest cases in 164 files and completed production build. After a host interruption, verified the build with another delegated 70/70 Chromium run (33 isolated, 31 workspace, 6 demo). All seven command tests passed including account exit during delayed responses, guest quota failure, save, cancellation and leaving. Temporary servers stopped. Inspection used a corrected PowerShell glob and named Select-String parameters. A screenshot wrapper lost its finished process ID, recovered from logs and reran successfully. No production DB or real account was used. Storage saves are browser-scoped. Search does not index document text. Next is RF-27, the layout prerequisite for RF-26.

## 2026-12-13 • RF-27 editor layout recovery

The editor accepts valid original preferences and stores versioned, independent two-pane and three-pane percentages on the next resize. Unknown versions, invalid totals, unsafe minimums and malformed data fall back to defaults. Mobile tabs do not overwrite desktop splits. Floating assistant geometry stays within the current viewport and readjusts on resize. Reset layout clears only split sizes, assistant pop-out and floating window state. With blocked storage the reset lasts for this visit.

#### fc94597 fix: restore editor layouts by viewport and reset panel preferences safely

e2e/editor-layout-reset.spec.ts
src/components/editor/ai-assistant-window.tsx
src/components/editor/editor-workspace.tsx
src/lib/editor/layout-persistence.ts
tests/editor-resizable-panels.test.ts

### Verification and limits

Lint, typecheck, production build and 1,227 Vitest cases in 164 files passed. The standalone ESLint default expected a flat config. Rechecked using repository lint and compatible eslintrc mode. A build log read occurred before creation, later confirmed successful completion. All 79 delegated Chromium tests passed (5 new, 4 existing panel tests, 70 regression cases). Coverage includes desktop to 390px and back, the independent 1100px layout, live floating window resize to 1300x400, blocked layout storage, and reset with editor text retained. No production data, deployment or env changes. Stopped both temporary servers after the run. The assistant uses an in-page floating panel. No external popup permission is needed. Tracker and Tailor layout changes deferred. Next is RF-26 Editor focus mode.

## 2026-12-13 • RF-26 Editor focus mode

The editor reuses its mounted document and preview hosts in a distraction-free view. A compact toolbar shows title, local draft status, quick Preview or Edit, and Exit focus. The layout returns on exit. Escape lets a dialog close first. The editor retains selection, undo history and scroll position. Existing validation and approval surfaces remain available. Compilation failures are visible while editing. Typst diagnostics without a reported line now omit the location rather than pointing at line one.

#### 339a58c feat: preserve editing state in focus mode and show located diagnostics accurately

e2e/editor-focus.spec.ts
src/components/editor/editor-workspace.tsx
src/lib/typst/compiler.ts
tests/typst-diagnostics.test.ts

### Initial verification and findings

Clean lint, typecheck, local production build and 1,227 Vitest cases followed by 82 Chromium passes (3 focus, 9 layout, 70 prior cases) before the diagnostic fix. The first 320px test timed out by clicking an already selected hidden mode tab during CodeMirror initialization. Updated the fixture to wait for aria-selected. Both desktop and reduced-motion phone checks passed. The mobile screenshot caught an unlocated error reported as Line 1 even though the invalid call was on line 121. Removed that fallback and added two focused tests, both passed. An exploratory compiler search included a missing workers folder, then used the direct compiler import. See RF-28 for the final integrated rerun. No physical phone software keyboard or manual screen-reader session. Next is RF-28.

## RF-28 • Evidence Bank guidance and integrated verification

First-time viewers without verified records see a short guide on verifying only claims supported by personal records. The disclosure offers an example and an action to open the blank evidence form. It never imports the example. Verified accounts see the guide collapsed. Dismissal returns focus to its trigger and stays scoped using the existing workspace store. Guest preferences survive reload, account preferences use the current tab, and blocked writes limit dismissal to the current visit. Reopening help does not navigate or update an application.

#### 67d05d8 feat: teach evidence verification with a dismissible workspace example

e2e/evidence-guidance.spec.ts
src/components/library/library-workspace.tsx

#### 8013cbc test: verify unlocated Typst errors and preserve the last good preview

e2e/editor-workspace.spec.ts
src/lib/typst/compiler.test.ts
tests/typst-diagnostics.test.ts

### Verification history

- Keyboard dismissal, focus return, 320px preview, empty form after preview, guest-to-account isolation and verified-account reopening passed all four RF-28 browser cases.
- All three focus cases passed with the compiler correction. The phone screenshot now shows the unknown variable with no fabricated line. An existing demo case still asserted that every error must include a line. Updated it to check the exact diagnostic, absence of an invented first line, and the message about the retained last valid preview. Existing SVG checks remain. The demo rerun passed all six. In total 86 distinct Chromium cases passed across six local suites (4 guidance, 3 focus, 9 layout, 33 isolated, 31 workspace and 6 demo). Temporary servers stopped intentionally.
- The existing compiler unit test named for an undefined line still asserted 1. Aligned the expectation with the message and combined the two new cases into src/lib/typst/compiler.test.ts. The first Vitest run also queued the old file before consolidation, causing one missing-file error. All 12 focused compiler tests passed afterward. No further test files changed during the clean rerun.
- Local verification only. No deployment, live account access, database writes or changes to environment reads. No manual screen reader or physical mobile keyboard testing. Navigation, layout and guidance changes are reversible through the local commits above.

### Next task

RF-29 bulk Tracker actions. The current guest feed filters then deduplicates and paginates. The account feed requests one page with scope=tracked. Page selection must use only the IDs rendered on that page. Clear pending selection on filter or page changes. Avoid routing bulk archive through an unconditional application upsert, which can create application records for an otherwise untracked public job. Validate each current application and expected revision, preserve event history, return per-item outcomes and test that undo skips newer edits.

### Final result at 8013cbc

Clean rerun passed npm run lint, npm run typecheck, npm run build and npm run test with 1,229/1,229 tests in 164 files (105.20 seconds). All 86 distinct Chromium cases passed with the final application code. git diff --check passed for all 21 changed source and test files since 8eca779. Local only.

## 2026-12-13 • RF-29 Tracker bulk archive

### Delivered

Select jobs in Tracker split view, choose individual eligible jobs or the current page (maximum 40), and confirm an exact count. Switching filters, pages, view or job revisions clears the checked IDs. No all-results operation. Partial successes stay separate from unavailable and failed items. Retry submits only failures. Undo submits receipts for the successful subset. Done or leaving the page discards the in-memory receipts. Retry after a lost response rechecks revisions and cannot overwrite a newer application. A lost response may require checking Tracker for changes since the client has no receipt.

Guests and demos use local storage. Undo compares the saved snapshot and skips removed or modified rows, including a manual status round trip in Tracker. A storage error never falls through to an account write. Signed-in batches validate the authenticated viewer and expected application revision in a per-job Postgres transaction. They deduplicate IDs, require an existing viewer application for shared listings, and can start a private saved application only for its owner. Undo verifies the event and restores the recorded previous status, preserving application dates and variants. No hard deletes or schema migrations.

### Changed files

#### b62db3a feat: archive selected tracker jobs with revision-checked undo and per-job retry

e2e/tracker-bulk-archive.spec.ts
src/app/api/jobs/bulk-archive/route.ts
src/components/tracker/bulk-archive.ts
src/components/tracker/job-list-row.tsx
src/components/tracker/job-types.ts
src/components/tracker/tracker-feed.tsx
src/components/tracker/use-bulk-archive.tsx
src/lib/db/jobs.ts
tests/bulk-archive-route.test.ts
tests/integration/bulk-archive.test.ts
tests/tracker-bulk-archive.test.ts

#### bd796e0 test: check feed backfill parity with real viewer scores

tests/integration/postgres-contract.test.ts

### Validation history

- First pass had 1,238 passing unit tests and 89 passing Chromium cases. Later changes added a guest revision check and a fourth browser case. A source contract test caught overbroad selection cleanup in signed-in views. Restored guest-only cleanup. Direct ESLint 9 expected flat config. Repository lint used the project config successfully. Corrected an earlier .ts lookup to vitest.config.mts.
- Docker Desktop failed to expose its Linux engine. Its start and stop clients stalled. Stopped only processes created by this run, confirmed no Docker processes remained. Used temporary PostgreSQL 16.14 on 127.0.0.1 with a randomly generated in-memory password and a fresh runner-scoped schema. Windows initdb treated a dash as a filename, so supplied the password via a private local named pipe. No credentials saved to the repository. Both Postgres instances stopped. Automatic execution policy blocked recursive removal of the disposable directory at %TEMP%/rf29-postgres-9cf021525d4c459a8d39b89043399a4c. The binaries and stopped synthetic clusters remain there.
- New database case passed on first run. An old parity fixture expected personal scoring fields on an anonymous response. Added a signed-in synthetic viewer with verified skills and asserted a numeric score before comparing feed enrichment. Fresh integration run passed all 12 tests in two files. No production data, environment read changes or deployment.
- This is a local split-view implementation. No Kanban bulk selection, durable cross-session Undo or rollout flag. Before rollout decide how to gate new batches, preserving access to in-flight undo. Browser coverage uses synthetic fixtures and includes a 320px selection and results review.

### Final verification at bd796e0

Repository lint, typecheck and Next production build passed. All 1,238 Vitest cases in 166 files passed in 127.49 seconds. All 12 PostgreSQL integration tests passed. Delegated Chromium passed all 90 cases, with 4 Tracker, 33 discovery, 47 workspace and 6 demo cases. All suites exited 0. The four Tracker cases cover page selection, filter changes and cancellation, guest stale undo including a manual round trip, and partial account retry and undo. The final 320px screenshots were reviewed. Stopped both isolated local Next servers intentionally. Git whitespace checks passed.

Next handoff phase starts with RF-31. Inventory AI send paths and preview exactly which data would leave the browser before expanding provider features. RF-33 follows for claim-level evidence review.

### RF-31 · AI request review for Tailor and Editor

On codex/rf31-ai-privacy, Tailor opens a review before requesting qualitative feedback. The ATS grade still works without sending. Editor saves a confirmed master unchanged, then prompts separately for optional evidence extraction. Cancelling this second step leaves the save intact. Both dialogs show the provider origin, local or remote destination, included fields and excluded records. Each submission uses the reviewed copy, masks common phone numbers and email formats by default, and filters key material. Tailor also allows omitting the full posting while retaining requirements. A settings change or stale source prevents submission. The routes and gateway return controlled failure messages, discard upstream error text and block error envelopes before persistence.

#### Changed files
#### 5c54ee5 feat: review AI requests before ATS feedback and evidence extraction

e2e/ai-privacy.spec.ts
e2e/fixtures/review-workspace.ts
e2e/phase9-tailor-handoff.spec.ts
src/app/api/ai/extract-evidence/route.ts
src/app/api/ai/qualitative-review/route.ts
src/components/ai/request-preview.tsx
src/components/editor/editor-workspace.tsx
src/components/tailor/ats-score-panel.tsx
src/lib/ai/gateway.ts
src/lib/ai/providers/response-error.ts
src/lib/ai/request-preview.ts
tests/ai-provider-error-privacy.test.ts

#### Verification
- Final npm run lint, typecheck, test and build all exited 0. Vitest passed 1,246 cases in 167 files. The eight RF-31 cases cover provider request interception, destination checks and failures including transport errors and malformed output. No environment reads changed.
- Delegated production-build Chromium passed all 96 unique cases across four groups (33 discovery, 51 workspace including Tracker, 6 demo and 6 privacy and handoff). Reviewed 390 × 844 screenshot. Both actions fit. Synthetic requests only. Stopped both isolated servers after verification.
- Initial Chromium privacy run failed four cases because the guest fixture skipped the master. Three cases then failed when an incomplete synthetic user lacked account fields used for string trimming. Supplied a complete session fixture and all six privacy and handoff cases passed. Repeated repository checks after the fixture edits.
- An invalid-output unit fixture initially exercised normalizer removal of an incomplete bullet. Added bullet text to reach invalid verdict validation. The corrected case passed. Direct ESLint expected a flat configuration so verification used the repository Next lint script. A PowerShell brace glob failed during inspection and the directory-based search succeeded. Git whitespace checks passed.

#### Limits and next work
- Contact removal is best effort. Names, links and uncommon formats can remain. The reviewed destination uses an explicit provider URL or pinned built-in default. Custom services need a URL. No live AI provider, remote deployment, native screen reader or production database was used. No diagnostic export exists on these two surfaces. Browser checks covered page errors, UI, console and storage. Route tests checked provider errors do not reach draft persistence.
- Next, extend RF-31 to server-assembled requests such as patch generation and chat. Preview the final selected evidence and context and bind confirmation to that snapshot. Then tackle RF-33 claim-level evidence review.

### RF-31 · Server previews for patches and editor chat

Tailor, Editor and Tracker now review the exact selected patch data for regular and demo proposals. The preview uses the same limits and formatters as the provider prompt. Chat previews the messages and authorized context, then stops for a separate confirmation before sharing new tool results. The first cancellation retains the draft. Common contact formats are masked by default. Errors avoid displaying provider text. The dialog identifies the provider and origin, allows rereview with changed masking, and uses a fresh settings check before confirmation.

The app server receives input and provider configuration for preview. It does not call the provider or create proposal batches in preview mode. Preview requests omit the normal provider field so older routes reject them. The server recomputes the selected fields on send. The digest binds the user, displayed content, provider destination, model and contact choice. It detects stale data and does not replace authorization. Unreviewed direct API clients retain compatibility. No changes to private network protections or to DESIGN.md.

#### Changed files
#### b496247 feat: review patch inputs and chat lookups before provider dispatch

e2e/ai-privacy.spec.ts
e2e/critique-remediation-regression.spec.ts
e2e/fixtures/patch-review.ts
e2e/phase10-repair.spec.ts
e2e/release/release.spec.ts
e2e/suggestion-preview-verification.spec.ts
e2e/tailor-polish-verification.spec.ts
src/app/api/ai/chat/route.ts
src/app/api/ai/generate-patches/route.ts
src/app/api/demo/generate-patches/route.ts
src/components/ai/request-preview.tsx
src/components/ai/server-review.tsx
src/components/editor/ai-sidebar.tsx
src/components/editor/chat-panel.tsx
src/components/tailor/tailor-workspace.tsx
src/components/tracker/apply-sheet.tsx
src/lib/ai/chat-types.ts
src/lib/ai/gateway.ts
src/lib/ai/patch-review.ts
src/lib/ai/prompt-template.ts
src/lib/ai/request-preview.ts
src/lib/ai/review-response.ts
tests/ai-chat.test.ts
tests/patch-request-review.test.ts
tests/tailor-task-sequence.test.ts

#### Verification
- npm run lint, typecheck, test and build passed. 1,252 Vitest cases in 168 files. Reran lint and typecheck after final browser fixture changes. No environment reads changed. Git whitespace checks passed.
- Delegated Chromium on isolated production builds passed 18 regular and 7 demo tests, including 7 privacy cases. Checked the lookup dialog screenshot. Both local servers intentionally stopped. No live provider or deployment.
- First full Vitest run passed 1,251 cases and failed a test looking for the old inline patch URL. Updated it to check the review, cancellation and approved body in order. All 12 sequence tests and the full rerun passed. Initial focused patch assertions matched a guardrail word, corrected with a unique fixture marker. Direct ESLint expected flat config, repository lint and legacy-config checks passed. Corrected an invalid PowerShell range and reapplied a test edit with explicit context after the initial patch failed to match.
- Initial browser runs timed out on collapsed Editor controls, an unextracted job and old tab labels. The demo save wording also changed. Updated fixtures to expand the sidebar and extract skills, use current selectors and check current save confirmation. Interrupted the prior run for rebuild and reran both selected groups successfully.

#### Boundaries and next task
Masking is best effort. Raw input reaches ResumeForge for server-side selection before provider approval. Local browser suites used synthetic fixtures. Updated persistent-account browser tests were not run. No live provider or diagnostic export verification. Other AI flows such as cover letters and repair are outside this pass. Next handoff item is RF-33 claim-level evidence review.

## RF-33 · Claim review for résumé suggestions

Imported the walkthrough at `3bd4daf`, including the missing RF-17 hash. The import check caught a local temporary directory, now shown relative to %TEMP%. All 25 preceding commits have references.

Tailor, Editor and Tracker show source wording instead of an uncalibrated confidence percentage. Quoted wording ignores whitespace, a leading list marker and the final period. Other wording needs human review. Regular and demo routes reject unsupported numeric quantities and invalid citation pairs. Missing required skills become gaps. The server validates claims again during creation and application. Excerpts are derived for display and stay out of stored proposal batches.

- Lint, typecheck, production build and 1,270 Vitest tests in 170 files passed. The new test initially accessed a field deliberately absent from the provider schema. A property absence assertion fixed the type error. Standalone ESLint expected a flat configuration. Repository lint passed.
- Chromium passed 18 regular and 7 demo cases, with a separate repeat of the keyboard case for screenshot capture. The keyboard test rejected a paraphrase, applied only the accepted suggestion, verified the exported PDF and checked the frozen master. Mock database transactions exercised invalid pairs, archived evidence, stale sources and legacy metrics. The persistent account browser suite was not run.
- Quantities and skill tokens are deterministic checks. They cannot establish causal claims, ownership, equivalent units or every alias. Older batches with structured citations may require regeneration. No live provider, production deployment or rollout flag. Next is RF-36 provider recovery.

### 94acc13 feat: check cited quantities and show verified excerpts during patch review

- e2e/critique-remediation-regression.spec.ts
- e2e/suggestion-preview-verification.spec.ts
- src/app/api/ai/generate-patches/route.ts
- src/app/api/demo/generate-patches/route.ts
- src/components/ai/claim-sources.tsx
- src/components/editor/ai-sidebar.tsx
- src/components/tailor/patch-diff-review.tsx
- src/components/tailor/tailor-workspace.tsx
- src/components/tracker/apply-sheet.tsx
- src/lib/ai/claim-review.ts
- src/lib/ai/patch-batches.ts
- src/lib/ai/patch-schema.ts
- tests/ats-patch-review.test.ts
- tests/claim-review.test.ts
- tests/patch-batches.test.ts
- tests/patch-request-review.test.ts

## RF-36 · Cover-letter recovery and ATS feedback

The three letter routes classify rate limits, configuration problems, connectivity failures, invalid output and invalid citations. Invalid model responses do not receive filler paragraphs. Generation can be cancelled. Late results are ignored when a job changes. Existing letters survive provider failure. Draft without AI uses verified summaries. With no evidence, users can write a temporary letter, download a text file or open the Evidence Bank. ATS feedback distinguishes timeouts, validation failures and rate limits.

- Final lint, typecheck, production build and 1,298 Vitest tests across 171 files passed. The first run exposed legacy error-copy expectations, an incomplete success fixture and three exact-shape privacy assertions. Preserved safe error copy, supplied a complete synthetic letter, and required the new validation field only on the appropriate responses. Repeated all checks after a tool session reset.
- All 29 isolated Chromium cases passed (22 regular and 7 demo). Four cover-letter cases covered quota failure, verified-only fallback, manual writing, cancellation and switching jobs while a request completed. Provider tests used intercepted requests and checked call counts and storage. Local servers stopped intentionally. No deployment or live AI use.
- Manual text is temporary until downloaded. Cancelling cannot guarantee a provider will waive a charge for a request already received. These checks cover letters and targeted ATS handling. Other AI actions need separate verification. Next, verify RF-33-2 against isolated PostgreSQL before continuing to RF-06.

### 91f0533 fix: recover from cover letter provider failures without losing drafts

- e2e/cover-letter-recovery.spec.ts
- src/app/api/ai/generate-cover-letter/route.ts
- src/app/api/ai/qualitative-review/route.ts
- src/app/api/cover-letters/generate/route.ts
- src/app/api/demo/generate-cover-letter/route.ts
- src/components/tailor/ats-score-panel.tsx
- src/components/tailor/cover-letter-panel.tsx
- src/lib/ai/cover-letter-failure.ts
- src/lib/ai/cover-letter-verifier.ts
- src/lib/ai/gateway.ts
- tests/ai-provider-error-privacy.test.ts
- tests/cover-letter-recovery.test.ts
- tests/task-8.5-cover-letter.test.ts

## RF-33-2 · Database verification

Added assertions to the owner-bound proposal integration case. A mismatched pair and a fabricated 35% change leave the proposal count unchanged. Verified excerpts are returned for review and omitted from the stored proposal. Archiving evidence after preview prevents apply, leaves the batch open and creates no variant. Updated the [handoff](plans/resumeforge-audit-handoff.md) to record the database result.

- PostgreSQL 16.14 on loopback passed 12 integration tests in two files. The first launch waited for all child processes including the server, so the runner tried to connect only after shutdown. Waiting for the controller alone fixed the launch. A fresh isolated cluster passed, the runner removed its temporary schema and both servers stopped.
- Final lint, typecheck, 1,298 Vitest tests in 171 files and production build passed. The preceding 29 Chromium cases still apply because this follow-up only added test and documentation changes.
- Automatic execution policy rejected recursive cleanup of two stopped disposable clusters under %TEMP% (rf33-it-008ad065243f4e338f9f08b68adbb8de and rf33-it-5ef7bda4c76e4c7d95df14b3d7ced7c3). Both contain synthetic test data. No live provider or deployment.
- Next in the recommended sequence is RF-06. Check in-flight reuse, stale response handling and visible retry scope before adding usage budgets.

### 8122961 test: verify claim rejection and archival against PostgreSQL

- tests/integration/postgres-contract.test.ts

## RF-06 · In-flight AI requests

Signed-in ATS and patch requests share overlapping work in the same process, including one patch batch write. The identity covers the operation version, owner, destination, model and relevant inputs. Session and credential equality are checked separately using process-local keyed tags. Pending entries are released when the call settles. There is no durable response cache. Demo calls are isolated. Provider, evidence and workspace changes invalidate pending work. Unrelated local storage events are ignored. Failed or cancelled regeneration preserves prior Editor decisions. Retry notices explain the full request scope.

- All 1,302 Vitest cases in 172 files passed. All 32 isolated Chromium cases passed, 25 regular and 7 demo. Production build, lint, typecheck and whitespace checks passed. Repeated lint and typecheck after browser fixture changes. Standalone ESLint expected flat config. Project lint succeeded. A PowerShell range expression was corrected during test inspection.
- Delayed provider tests separated accounts, sessions, credentials, models, sources and evidence revisions. Browser tests checked reopening feedback, job edits with unchanged skills, model and verification changes and failed regeneration with accepted work. No fixture markers found in local check logs. Synthetic traffic only. No live billing or deployment.
- Separate server instances can still dispatch independently. Sharing ends at settlement. Next is RF-35 with provider-published pricing, visible verification dates and timeout-inclusive reservations.

### 32d72dd feat: share matching AI requests and preserve decisions on retry

- e2e/ai-efficiency.spec.ts
- src/app/api/ai/generate-patches/route.ts
- src/app/api/ai/qualitative-review/route.ts
- src/components/ai/server-review.tsx
- src/components/editor/ai-sidebar.tsx
- src/components/tailor/ats-score-panel.tsx
- src/components/tailor/cover-letter-panel.tsx
- src/components/tailor/tailor-workspace.tsx
- src/lib/ai/client-changes.ts
- src/lib/ai/share-ai-response.ts
- tests/ai-in-flight.test.ts
- tests/tailor-task-sequence.test.ts

## RF-35 · AI usage and request limits · 2026-12-13

Settings shows a monthly request count, optional warning and cap, and daily model totals with measured tokens and separately labeled estimates. The reviewed rate table links to OpenAI, Google, Anthropic and Groq and shows the date checked. Unknown rates, custom endpoints and incomplete token coverage stay Unknown. Usage records exclude free-form model names, endpoints, prompts, documents and credentials.

Browser Web Locks serialize reservations per workspace before each configured send. Timeouts stay counted and retries reserve a new slot. Confirmed RF-06 duplicates release a reservation. The UTC month rolls over independently of local history clearing. Late responses cannot repopulate cleared details. A blocked request offers manual editing and the no-key match score. Request-local server telemetry adds numeric counts to eleven JSON endpoints.

Local verification passed lint, typecheck, 1,329 Vitest tests in 175 files and production build. Both Chromium runs passed 27 regular and 8 demo cases each with mocked provider responses. Three BYOK fixtures initially lacked a bound workspace, Web Locks and browser events. A Tailor sequence assertion expected the previous fetch name. Updated the harness and asserted the metered dispatch after approval. Focused and full reruns passed. Direct ESLint expected flat config, so used the project lint command. Corrected temporary browser config inspection to use project URLs and read pricing search output as text. No live provider calls or deployment.

Limits are local to one browser workspace and depend on storage and Web Locks. Clearing site data resets them. These are dispatch counts, including failures, and exclude connection tests, server-only calls and spending elsewhere. Direct and streaming calls lack trusted usage headers. Prices are static standard text estimates with partial model coverage. Recheck rates and decide rollout controls before release. Next handoff item is RF-32 writing preferences.

### bab5c5f feat: track browser AI usage and enforce optional monthly limits

- e2e/ai-usage.spec.ts
- src/app/api/ai/extract-evidence/route.ts
- src/app/api/ai/generate-cover-letter/route.ts
- src/app/api/ai/generate-patches/route.ts
- src/app/api/ai/qualitative-review/route.ts
- src/app/api/ai/repair-typst/route.ts
- src/app/api/companies/[slug]/dossier/generate/route.ts
- src/app/api/cover-letters/generate/route.ts
- src/app/api/demo/generate-cover-letter/route.ts
- src/app/api/demo/generate-patches/route.ts
- src/app/api/jobs/extract/route.ts
- src/app/api/resumes/upload-pdf/route.ts
- src/components/ai/request-preview.tsx
- src/components/ai/server-review.tsx
- src/components/design-system/app-shell.tsx
- src/components/editor/ai-sidebar.tsx
- src/components/editor/chat-panel.tsx
- src/components/editor/editor-workspace.tsx
- src/components/landing/home-landing.tsx
- src/components/settings/settings-workspace.tsx
- src/components/settings/usage-settings.tsx
- src/components/tailor/ats-score-panel.tsx
- src/components/tailor/cover-letter-panel.tsx
- src/components/tailor/tailor-workspace.tsx
- src/components/tracker/apply-sheet.tsx
- src/components/tracker/company-intel-dossier-panel.tsx
- src/lib/ai-provider.ts
- src/lib/ai/pricing.ts
- src/lib/ai/providers/anthropic.ts
- src/lib/ai/providers/custom.ts
- src/lib/ai/providers/gemini.ts
- src/lib/ai/providers/openai.ts
- src/lib/ai/request-preview.ts
- src/lib/ai/share-ai-response.ts
- src/lib/ai/token-usage.ts
- src/lib/ai/usage.ts
- src/lib/workspace-storage.ts
- tests/ai-in-flight.test.ts
- tests/ai-pricing.test.ts
- tests/ai-token-usage.test.ts
- tests/ai-usage.test.ts
- tests/byok-vault.test.ts
- tests/tailor-task-sequence.test.ts

## RF-32 · Personal writing preferences · 2026-12-13

Added validated writing preferences (`spelling`: `us` | `uk` | `ca`, `bulletLength`: `concise` | `balanced` | `detailed`, `tone`: `direct` | `formal` | `conversational`) with independent enum fallback, scoped workspace defaults via `workspaceStorage`, and per-document overrides (`variant:<id>`, `resume:<id>`, `job:<id>`). Settings shows a live synthetic example preview before saving, and Tailor/Editor surfaces expose a compact Writing style override control without touching master resumes, saved cover letters, quoted evidence, product/technology names, quantities, or citation IDs.

Patch and cover-letter prompts append the resolved writing preferences instruction block, `selectPatchData` and `patchReviewSections` surface a `Writing preferences` section in RF-31 review dialogs when provided, and `/api/ai/generate-patches` includes `writingPreferencesVersion` (`wp:v1:...`) in `shareAiResponse` request identities so changing preferences invalidates prior in-flight/reusable matches. The no-key `buildCoverLetterTemplate` continues using verified summaries verbatim.

Local verification passed `npm run lint` (after fixing an `ai-sidebar.tsx` `useCallback` dependency warning), `npm run typecheck`, `npm run test` (1,332 tests across 176 files), and `npm run build` (64 routes). During initial verification, `tests/patch-request-review.test.ts` failed because `selectPatchData` emitted the new review section even when `writingPreferences` was omitted and `buildWritingPreferencesInstruction` did not echo the exact summary string; fixed both and re-verified. Playwright ran via a dedicated subagent: default `globalSetup` failed because local PostgreSQL on port 5432 was unreachable, so an isolated scratch config without `globalSetup`/`storageState` ran `e2e/writing-preferences.spec.ts`, `e2e/ai-usage.spec.ts`, `e2e/ai-efficiency.spec.ts`, and `e2e/ai-privacy.spec.ts` (15 passed, 0 failed, 0 skipped after fixing sidebar-expand timing in `e2e/writing-preferences.spec.ts`).

Preferences are browser-workspace scoped via `workspaceStorage` (no database migration or live provider calls). Next handoff item is RF-34 (compare alternate rewrites).

### RF-32 changed and created files

- src/lib/ai/writing-preferences.ts
- src/lib/ai/types.ts
- src/lib/ai/prompt-template.ts
- src/lib/ai/cover-letter-schema.ts
- src/lib/ai/cover-letter-prompt.ts
- src/lib/ai/gateway.ts
- src/app/api/ai/generate-patches/route.ts
- src/app/api/demo/generate-patches/route.ts
- src/app/api/ai/generate-cover-letter/route.ts
- src/app/api/cover-letters/generate/route.ts
- src/app/api/demo/generate-cover-letter/route.ts
- src/components/settings/writing-preferences-settings.tsx
- src/components/settings/settings-workspace.tsx
- src/components/ai/writing-preferences-override.tsx
- src/components/tailor/tailor-workspace.tsx
- src/components/tailor/cover-letter-panel.tsx
- src/components/editor/editor-workspace.tsx
- src/components/editor/ai-sidebar.tsx
- tests/writing-preferences.test.ts
- e2e/writing-preferences.spec.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md

## RF-34 · Compare alternate rewrites · 2026-12-13

Added optional single-bullet alternate rewrites on `PatchProposal` (`alternateOf?: string`) with server-side mutual exclusion in `applyPatchProposals` and `applyProposalBatch` (`Only one rewrite per bullet can be applied.`) plus `appendAlternateProposalToBatch` inside a `Serializable` transaction validating batch revision tokens, master/job/evidence fingerprints, and evidence citations/claims identically to primary patches.

`POST /api/ai/generate-alternate-patch` generates one alternate rewrite on explicit request only, deduplicates concurrent double-clicks via `shareAiResponse` (`generate-alternate-patch:v1`), rejects stale master edits (`409 stale_resume_or_job`), and blocks invalid citations (`422 evidence_unavailable`). In `PatchDiffReview` and `TailorWorkspace`, each `MODIFY_BULLET`/`TWEAK_SUMMARY` card offers an explicit `Compare alternate` button with a cost hint, displays Option A vs Option B side-by-side (wording, character length, sources, rationale) with mutual exclusion and `Reject both`, preserves previously accepted decisions on other bullets, and aborts in-flight alternate requests if inputs change.

Local verification passed `npm run lint`, `npm run typecheck`, `npm run test` (1,335 tests across 177 files), and `npm run build` (65 routes). Playwright ran via a dedicated subagent using the isolated scratch config (because local PostgreSQL on port 5432 was offline for `globalSetup`): `e2e/alternate-rewrites.spec.ts` (1), `e2e/writing-preferences.spec.ts` (3), `e2e/ai-usage.spec.ts` (2), `e2e/ai-efficiency.spec.ts` (3), and `e2e/ai-privacy.spec.ts` (7) passed **16 of 16** (after fixing `verifiedProviders`, `ResumeFacts` shape, and `Set` ordering in `e2e/alternate-rewrites.spec.ts`).

Alternate requests are enabled for signed-in batches in Tailor (not demo-local). Next handoff item is RF-07 (job intelligence).

### RF-34 changed and created files

- src/lib/ai/patch-schema.ts
- src/lib/ai/patch-application.ts
- src/lib/ai/patch-batches.ts
- src/lib/ai/share-ai-response.ts
- src/lib/ai/types.ts
- src/lib/ai/prompt-template.ts
- src/lib/ai/gateway.ts
- src/app/api/ai/generate-alternate-patch/route.ts
- src/components/tailor/patch-diff-review.tsx
- src/components/tailor/tailor-workspace.tsx
- tests/alternate-rewrites.test.ts
- e2e/alternate-rewrites.spec.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md

## RF-07 · Tracker job intelligence · 13 December 2026

Commit 1fde393 completes the inherited local changes. Tracker separates constraints and preferences, cites posting excerpts and links missing skills to a practice prompt. Corrections use the current workspace. Tracker has no authoritative source-check time, so it shows “Not checked yet”. A saved application edit is not a check. Aged listings stay accessible and only confirmed closure marks a role closed.

Lint, typecheck, 1,339 tests across 178 files and build passed. RF-07 passed production Chromium before and after edits. Final 28/28 related browser checks passed in regular and demo modes. The revised isolation fixture binds two owners against the same storage. No live provider calls. Devin declined access to the untrusted worktree. Its read-only assignments ran from the trusted checkout. Next, combine separately tested evidence reuse and job comparison locally.

Files
- src/lib/jobs/job-intelligence.ts
- src/components/tracker/job-detail-pane.tsx
- src/components/practice/practice-workspace.tsx
- tests/job-intelligence.test.ts
- e2e/job-intelligence.spec.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md

## RF-18 & RF-22 · Evidence reuse insights and Discover job comparison · 13 December 2026

Combined `codex/rf18-evidence-reuse` (`9742060`) and `codex/rf22-job-comparison` (`40539a8`) via `codex/rf07-18-22-verification` (`d022170`). RF-18 adds `/api/evidence/usage` (`getEvidenceUsage`) separating accepted variant citations from open pending suggestions with strict owner/job isolation and archive provenance retention. RF-22 adds `job-comparison.ts` and `JobComparison` in Discover comparing up to 4 unique requisitions while preserving original pay currency/period and rechecking listing availability via `GET /api/connectors/jobs?id=...`.

## RF-19, RF-37 & RF-20 · Posting changes, skill gap roadmap & practice progression · 13 December 2026

Merged `codex/rf19-posting-changes` (`f0826cc`), `codex/rf37-skill-gap-roadmap` (`3d872dd`), and `codex/rf20-practice-progression` (`041e058`) into `codex/rf19-20-37-verification`:

- **RF-19:** Semantic posting comparison ignoring markup/whitespace/tracking URLs, non-mutating `/api/jobs/[id]/posting-changes` route (rate-limited in `middleware.ts`, using `safeFetch`/Tier 2), explicit-closure-only availability, and `Keep saved` / `Review changes` / `Update working copy` UI in `job-detail-pane.tsx`.
- **RF-37:** Distinct eligible posting aggregation with dictionary synonym normalization, exact exclusion counts, verified-only coverage (`Covered`, `Planned — unverified`, `Learning need`), role/time filters, contributing-job drilldown, and `/practice?skill=...` links in `LibraryWorkspace` / `PracticeWorkspace`.
- **RF-20:** Owner-scoped (`workspaceStorage`) attempt records (`independent`, `with_hints`, `retry`), confidence, review scheduling with injectable clock, per-problem/language drafts & opt-in pausable timers, target role links without inflating global solved counts, and non-destructive code resets in `DsaWorkspace` / `InterviewHub` / `PracticeWorkspace`.

Combined verification on `codex/rf19-20-37-verification` passed `npm run lint` (0 warnings), `npm run typecheck`, focused Vitest (7 files, 36 tests: `job-intelligence`, `evidence-usage`, `job-comparison`, `posting-changes`, `skill-gap-roadmap`, `practice-progression`, `design-tokens`), and `npm run build` (66 routes). Individual feature branches passed their full Vitest suites and Chromium Playwright checks prior to merge. Next: orchestrate RF-08, RF-38, and RF-16.

## RF-08, RF-16 & RF-38 · Application event history, portable workspace backup & claim-grounded interview questions · 13 December 2026

Merged `codex/rf08-application-events` (`1924f82`), `codex/rf16-workspace-backup` (`6769382`), and `codex/rf38-claim-questions` (`d567d95`) into `codex/rf08-16-38-verification`:

- **RF-08 (`1924f82`):** Added strictly additive `ApplicationEvent` schema columns/indexes (`prisma/migrations/20261213120000_application_event_history/migration.sql`), transactional `GET`/`POST /api/jobs/[id]/events`, idempotent saved-to-applied transitions scoped per application, export-only PDF/DOCX/ZIP recording separated from explicit `Confirm submission as applied`, correction provenance & deterministic ordering (`occurredAt`, `recordedAt`, `id`), `ApplicationTimeline` in `JobDetailPane`/`ApplySheet`/`OutcomesPanel`, and `workspaceStorage`-scoped guest/demo event history. Local PostgreSQL was offline, so the additive migration remains unapplied locally and repository `globalSetup` DB tests require a running PostgreSQL instance.
- **RF-16 (`6769382`):** Added versioned portable workspace backup export/import (`src/lib/backup/workspace-backup.ts`) and Settings UI (`src/components/settings/workspace-backup-settings.tsx` in `SettingsWorkspace`) excluding all provider/API keys, tokens, and session markers, validating schema/citations/attachment limits/archive paths before any write, defaulting master conflicts to a separate draft, and rolling back staged writes cleanly on simulated quota errors.
- **RF-38 (`d567d95`, E2E updated in `8cec1f5`):** Added deterministic local claim-based interview prep (`src/lib/practice/claim-questions.ts`, `ClaimQuestionsPanel` in `PracticeWorkspace`) preferring saved submitted revisions over edited master drafts, opening original supporting evidence excerpts without invoking `/api/ai/*`, and persisting private notes in `workspaceStorage`. During combined verification, `e2e/claim-questions.spec.ts` initially failed in the authless environment because it directly imported `PrismaClient` (requiring `DATABASE_URL`/live PostgreSQL); converted `e2e/claim-questions.spec.ts` to mocked `/api/**` routes matching `e2e/application-events.spec.ts` and `e2e/workspace-backup.spec.ts`.

Combined verification on `codex/rf08-16-38-verification` passed `npm.cmd run lint` (0 warnings), `npm.cmd run typecheck`, `npm.cmd run test` (186 files, 1,388 tests including `application-events.test.ts`, `workspace-backup.test.ts`, `claim-questions.test.ts`, and `design-tokens.test.ts`), `npm.cmd run build` (66/66 static pages), and isolated Chromium Playwright verification (`e2e/application-events.spec.ts`, `e2e/workspace-backup.spec.ts`, `e2e/claim-questions.spec.ts`: 5/5 passed). All 36 unblocked audit items are now implemented and verified; only the 4 policy-gated items (`RF-10`, `RF-13`, `RF-15`, `RF-39`) plus checkbox reconciliation of earlier items remain.

## RF-10, RF-13, RF-15 & RF-39 · Guest migration, password recovery, archive & undo, and outcome insights · 13 December 2026

Recorded approved policies (`d5b4395`) and merged `codex/rf10-guest-migration` (`f3db9ea`), `codex/rf13-password-recovery` (`a04c4c9`), `codex/rf15-archive-undo` (`c0053a5`), and `codex/rf39-outcome-insights` (`dffa12c`) into `codex/rf10-13-15-39-verification`:

- **RF-10 (`f3db9ea`, E2E updated in `4cd683e`):** Full guest inventory and conflict preview (`src/lib/guest-migration-inventory.ts`), jobs-only migration prompting, default draft preservation requiring explicit master replacement confirmation (`guest-migration-modal.tsx`), scoped ID remapping, batched idempotent retry client (`guest-migration-client.ts`), account-switch rejection, concurrent requisition deduplication (`api/auth/migrate-guest-drafts/route.ts`), and correction-aware event migration.
- **RF-13 (`a04c4c9`, UI fixes in `4cd683e`):** Password recovery against legacy `User.passwordHash` preserving `Account_identity_only` CHECK and `prisma/schema.prisma` unchanged (`src/lib/auth/password-recovery.ts`), expiring hashed single-use `Verification` tokens with supersession and session revocation, loopback/non-prod `local-mail-sink.ts` + `/api/auth/local-mailbox`, keyboard-accessible `LoginForm` recovery + `/reset-password` (`ResetPasswordForm`).
- **RF-15 (`c0053a5`, E2E updated in `4cd683e`):** Replaced destructive Delete row actions with reversible Archive/Restore (`job-list-row.tsx`, `use-archive-undo.tsx`), persistent `/tracker/archived` route and sub-nav tab, shared-catalog user isolation and viewer-scoped authenticated undo (`api/jobs/bulk-archive/route.ts`, `bulk-archive.ts`), and failed-write row/focus restoration + live-region alerts.
- **RF-39 (`dffa12c`, E2E updated in `4cd683e`):** Submission-date cohort aggregation (`src/lib/applications/outcome-insights.ts`, `src/lib/db/stats.ts`, `api/stats/outcomes/route.ts`, `outcomes-panel.tsx`), explicit employer `response`/`rejected` normalization excluding exports/drafts/synthetic/other-user rows, exact `n/N` denominators, inspectable contributing rows + active date window, and `< 10` sample comparison suppression without causal claims.

During Chromium verification (`4cd683e`), caught and fixed two real RF-13 issues (`ResetPasswordForm` wiping `successMessage` when stripping `?token=` via `history.replaceState` triggered Next.js 15 `useSearchParams()`, and `LoginForm` checking `!navigator.onLine` only inside `catch`) plus three E2E mock/storage issues (`rf15_e2e_seeded` guard on reload, `rf:v2:guest:` prefix in `guest-migration.spec.ts`, and complete `SessionUser` mock in `outcome-insights.spec.ts`). Final verification on `codex/rf10-13-15-39-verification` passed `npm.cmd run lint` (0 warnings), `npm.cmd run typecheck`, `npm.cmd run check:env` (42 env names), `npm.cmd run test` (189 files / 1,420 tests), `npm.cmd run build` (70/70 static pages), and isolated Chromium Playwright (`11/11` passed across `guest-migration.spec.ts`, `password-recovery.spec.ts`, `archive-undo.spec.ts`, `outcome-insights.spec.ts`). **All 40 audit items in `docs/plans/resumeforge-audit-handoff.md` are now implemented and verified.**

## Final audit handoff reconciliation · 13 December 2026

Reconciled all remaining verified automated checks across `RF-01..05, 09, 11, 12, 14, 17, 21, 23..31, 40` in `docs/plans/resumeforge-audit-handoff.md` against prior `docs/implementation-log.md` verification entries, leaving **120 checked (`[x]`)** and **5 unchecked (`[ ]`)**:

- `RF-04-2 · I`: deferred because `Job` / `JobApplication` lacks a due/follow-up date field.
- `RF-21-3 · M`, `RF-26-3 · M`, `RF-28-3 · M`, `RF-40-4 · M`: manual assistive-technology, native print preview, physical mobile keyboard, and manual archive inspection checks not performed by automated suites.

Policy item `#40` (`User-controlled local export only until retention is agreed`) remains `Open` in `Decisions awaiting approval`, and the strictly additive RF-08 migration (`prisma/migrations/20261213120000_application_event_history/migration.sql`) remains unapplied locally until PostgreSQL (`localhost:5432`) is running.

## RF-38 and RF-40 · Submission provenance · 13 December 2026

Branch codex/submission-provenance from 712e461. Commit 06f92c7 captures the locked, verified title and excerpt at patch acceptance. Submitted Practice uses only saved excerpts. Drafts retain current evidence lookup. No speculative historical backfill. Apply the additive citation migration before running this version against an existing database. No existing database was migrated here.

Commit 9570667 requires a successfully recorded export before confirming submission. Changed document inputs or variant selection invalidate pending and completed exports. The browser test simulates a committed submission with a dropped response and checks the exact replay and downloaded SHA-256. This leaves durable archive retention under the existing RF-40 decision.

Passed lint, typecheck, environment parity, Prisma validation, 1,421 Vitest tests across 189 files, production build (70 static pages), 12 isolated PostgreSQL tests and 12 mocked Chromium cases across six specs. Repeated lint and typecheck after final edits. A standalone migration probe initially reused a cached SELECT * plan across ALTER TABLE. Explicit post-migration columns fixed the probe. The disposable database preserved legacy rows, checks and foreign keys. Standalone Prisma validation initially lacked DATABASE_URL and passed with a process-only unreachable loopback URL. No external providers or deployment. Next, address RF-04-2 and remaining manual checks separately.

Files
- prisma/schema.prisma
- prisma/migrations/20261213210000_citation_source_excerpt/migration.sql
- src/lib/ai/patch-batches.ts
- src/lib/practice/claim-questions.ts
- src/components/practice/claim-questions-panel.tsx
- tests/claim-questions.test.ts
- tests/integration/postgres-contract.test.ts
- e2e/claim-questions.spec.ts
- src/components/tracker/apply-sheet.tsx
- e2e/application-events.spec.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md

## RF-04-2 · Application dates · 2026-12-13 · a7ef5ad

Home and Tracker use the earliest applicable date per active row. Deadlines count while Saved. Follow-ups count until Archived or Rejected. No date means no applicable date. Home hides the schedule when there are no active dates. Date edits stay in the guest workspace or the viewer's own JobApplication and create no timeline events. Apply the additive 20261213220000_application_dates migration before running against an existing database. No persistent database was changed.

Local working tree verification including the concurrent Word fix passed lint, typecheck, 1,430 tests in 190 files, production build and 13 isolated PostgreSQL tests. A separate SQL probe preserved an existing applied row with both new values null. Three Chromium date cases passed in Los Angeles time across March 8–9 after the spring clock change, including filter totals, guest reload and clearing dates without losing notes. Account tests exercised API and PostgreSQL. Browser fixtures were guest-only. Two parallel workers exhausted their credits during the work. Remaining checks were completed locally. Next, finish the archive check.

Files
- prisma/schema.prisma
- src/app/api/jobs/[id]/route.ts
- src/app/api/jobs/route.ts
- src/components/landing/home-landing.tsx
- src/components/tracker/job-detail-pane.tsx
- src/components/tracker/job-types.ts
- src/components/tracker/tracker-feed.tsx
- src/lib/db/applications.ts
- src/lib/db/jobs.ts
- tests/integration/postgres-contract.test.ts
- tests/jobs-api.test.ts
- e2e/application-dates.spec.ts
- prisma/migrations/20261213220000_application_dates/migration.sql
- src/components/landing/application-schedule.tsx
- src/components/tracker/application-dates-editor.tsx
- src/components/tracker/use-local-day.ts
- src/lib/jobs/application-dates.ts
- tests/application-dates.test.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md

## RF-40-4 · Archive inspection and Word export · 2026-12-13 · d13b4ce

The first downloaded ZIP exposed a literal Typst pagebreak directive in Word. The fallback DOCX parser now separates paragraphs there and lets Word paginate. The source .typ remains intact. The rebuilt Example Studio Backend Engineer ZIP for Alex Rivera had eight payloads and a manifest. Verified exact names, role, prepared state, byte lengths and SHA-256 hashes. No seeded unrelated evidence or credential markers appeared, including in extracted PDF text and DOCX XML. ZIP SHA-256 was 9db9ca3989848dd3c649dbad33c5a5e76bbcadc1607bf5a58597837592408286. Read the inclusion toggle and session-only retention copy. The previous ZIP is held until closing the sheet or switching jobs. Durable retention remains out of scope.

Passed 21 focused tests and the shared final verification including lint, typecheck, 1,430 Vitest tests, production build, 13 PostgreSQL tests and four production Chromium cases including the regenerated ZIP. Five earlier Chromium probes covered the archive and accessibility checks. Devin SWE-2.1 High could not obtain interactive tool confirmation. A supplied-diff retry also stalled. Both sessions were stopped without a review result. Local inspection and tests supplied the evidence. No deployment.

Remaining manual work
- RF-21-3. Grayscale render preserved headings and bullets. PDF text extraction gave name, experience, bullets, dates, skills. Confirm actual spoken order and native grayscale print preview.
- RF-26-3. Reduced-motion Chromium at 320×568 and 320×300 showed exit and errors with stable 13px code text. Next verify overlap on a phone with the software keyboard open.
- RF-28-3. Keyboard focus restoration and accessibility tree labels passed. Confirm reading and dismissal using a real screen reader.

Files
- src/lib/export/docx.ts
- tests/docx-export.test.ts
- docs/plans/resumeforge-audit-handoff.md
- docs/implementation-log.md
