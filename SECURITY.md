# SECURITY.md — Security Model & Data Privacy Specification

## 1. Overview & Threat Model

ResumeForge is a self-hostable **BYOK** workspace backed by PostgreSQL. Guests can try the editor and local Typst WASM compilation without an account. Saved resumes, evidence, and jobs require an authenticated session and are scoped per user. In normal hosted mode, browser-proxied BYOK calls likewise require authentication; explicit demo mode has a separately rate-limited exception.

Resumes contain PII. LLM API keys have monetary value. The hosted threat model assumes a public origin: unauthenticated persist APIs, open relays, SSRF, ephemeral disks, and missing rate limits are treated as blockers.

---

## 2. Hosted Access Control

- **Accounts & Sessions**: Email + password (`scrypt`). HttpOnly `rf_session` is HMAC-SHA256 signed with `APP_ACCESS_SECRET` and verified against the user's `sessionVersion` in PostgreSQL.
- **Guest Mode vs. Authenticated Endpoints**: Pages are public so guests can try the Typst editor and local preview. Persistence mutations require an authenticated session. In normal hosted mode, `/api/ai/byok-proxy` also returns **401** when unauthenticated; explicit demo mode permits same-origin visitor-key requests with its own rate limit.
- **Origin Enforcement**: Mutation requests (`POST`/`PUT`/`PATCH`/`DELETE`) require a same-origin `Origin`/`Referer` matching the request host. `POST /api/ai/byok-proxy` strictly requires a same-origin `Origin` header (`403` when missing or cross-origin).
- **Rate Limits**: In-memory per-IP rate limits apply to `/api/ai/*`, bulk-import, PDF upload, and auth signup/login.
- **Job Sync Secret**: `JOB_SYNC_SECRET` is required for `/api/jobs/sync-pittcsc`; unauthenticated calls without it return `401`.

---

## 3. Bring-Your-Own-Key (BYOK) Security Policy & Relay Hardening

### Key Storage & Transmission

1. **Browser vault and session boundaries**:
   - Default: a key is kept in the current tab's memory, not Web Storage or IndexedDB. A full reload, closing the tab, or signing out locks it. Guests cannot opt into persistence.
   - Signed-in users can explicitly remember a key on this device. IndexedDB stores an AES-GCM ciphertext and a non-extractable Web Crypto key. Account ownership is checked with the session endpoint, not taken from localStorage. A saved credential matches one provider and normalized endpoint; editing the endpoint does not transfer the credential. Settings never shows saved plaintext and Clear has no secret-bearing Undo.
   - **Shared device:** leave “remember” unchecked. Same-origin script execution, a malicious extension, or a compromised browser/device can still obtain a credential during use. Browser encryption is not protection from XSS or other users with access to the browser profile. Sign-out locks remembered keys; it does not revoke them at the provider.
   - Old unscoped IndexedDB/localStorage entries cannot be safely assigned to an account. They are left untouched and are never read as credentials by the new vault. Re-enter a key in Settings; on a shared/previously compromised device revoke the old one with the provider. Browser “clear site data” removes old and new vaults **and other local drafts**; export needed drafts first.
2. **BYOK Relay (`/api/ai/byok-proxy`)**:
   - Browser calls to official OpenAI, Anthropic, and Groq endpoints can use the server relay for CORS bypass. The relay requires a same-origin `Origin` header and exports only a `POST` handler (no custom preflight handler or wildcard cross-origin allowance). Normal hosted mode requires an authenticated user session (`requireUserId`); explicit demo mode applies a separate limit of eight requests per client per minute.
   - Targets are limited to these exact HTTPS origins and exact paths, with no URL credentials, query parameters, fragments, non-default ports, or redirects:
     - `https://api.openai.com` (`/v1/chat/completions`, `/v1/models`, `/v1/responses`)
     - `https://api.anthropic.com` (`/v1/messages`, `/v1/models`)
     - `https://api.groq.com` (`/openai/v1/chat/completions`, `/openai/v1/models`)
   - Target and key details are supplied in dedicated headers; the relay derives provider-specific upstream authentication from the allowed destination, never ambient application authorization or session cookies. Only provider authentication, a fixed Anthropic API version where applicable, and JSON content type are forwarded.
   - Request bodies are bounded to 256 KiB, including chunked uploads; responses are bounded to 8 MiB. Request-body and upstream-header reads each have a 30-second limit; JSON response reads have a 30-second limit and event streams a 120-second limit. Once streaming starts, limit or timeout failures terminate the stream rather than changing its HTTP status.
   - Responses use `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. The relay does not log request bodies or key headers, but the server and TLS-terminating infrastructure handle plaintext credentials in use. See [BYOK relay and deployment logging](docs/byok-relay.md) for alternate endpoint compatibility and operator responsibilities; managed-host logging cannot be verified from source alone.
3. **Never in the Application Database**:
   - API keys are never written to PostgreSQL (verified by `tests/db-security.test.ts`).
4. **Key Redaction Policy**:
   - Provider failure responses are mapped to local messages and status codes, rather than echoing upstream error bodies, status text, diagnostic headers, SDK exception details, or raw error frames. The connection-test endpoint likewise uses bounded input, neutral errors, and `Cache-Control: no-store`.
   - `sanitizeError()` / `redactKeys()` (`src/lib/ai/redact.ts`) provide defense in depth for diagnostics: known key patterns, sensitive authentication fields and supplied exact credential values are redacted. Successful provider content is still application data; these controls are not a guarantee against deliberate disclosure by a chosen provider, an unrecognized secret format outside these boundaries, or infrastructure logging.

---

## 4. Network Isolation & SSRF Firewall

- Outbound fetches use `assertSafePublicUrl` / `safeFetch` (`src/lib/security/safe-fetch.ts`): HTTPS-only (localhost HTTP allowed only in non-production when explicitly enabled), blocked private/loopback/link-local/metadata IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fe80::`, `fc00::/7`), and manual redirect handling.
- Production database fallback is fail-closed (`src/lib/prisma.ts`): if PostgreSQL is unreachable in `NODE_ENV=production`, the app throws `RESUMEFORGE_DB_UNAVAILABLE` rather than falling back to the in-memory mock store, and setting `RESUME_FORGE_ALLOW_MOCK_DB=1` in production throws at startup unless `RESUME_FORGE_E2E=1` is also set.

---

## 5. Master Resume Data Integrity

- Master resumes are created with `isProtected: true`.
- `PUT /api/resumes/[id]` and `updateResume` reject protected records with **403**. Edits must go through **Save as Master** (`confirmOverwrite`).
- Public `POST /api/resumes` cannot set `isMaster`.
- `POST /api/ai/generate-patches` returns **404** when no master exists (it does not auto-create one).

---

## 6. Mechanical Guardrail & AI Evidence Grounding

- **Deterministic Fact Snapshots (`src/lib/facts/extract.ts`)**: Extracts verified employers, job titles, date ranges, rendered bullet metrics (with trailing subject nouns), and skills section items from both `#entry(title:, role:, location:, date:, details:)` and `#resume-entry(...)` formats, ignoring Typst layout constants.
- **Fail-Closed Verification (`src/lib/guardrail/check.ts` & `policy.ts`)**:
  - **Employers (`HARD`)**: Exact match after corporate suffix normalization (`normalizeEmployer`), plus verified Evidence Bank aliases. No substring matching.
  - **Job Titles (`HARD`)**: Candidate title tokens must be a subset of master title tokens (blocking added seniority/scope tokens like `Senior`, `Staff`, `Principal`, `Lead`), and level markers (`Intern`, `Co-op`, `Junior`, `Associate`) present in the master title cannot be dropped.
  - **Date Ranges (`HARD`)**: Candidate date ranges must be contained within the master date range at ISO month granularity (`startIso >= master.startIso` and `endIso <= master.endIso`), falling back to year-level containment only when the candidate omits explicit months (e.g. `2022 - 2023`). Shifting start months/years earlier or extending `Present` beyond a bounded master end date is hard-blocked.
  - **Metrics (`HARD` / `SOFT`)**: Non-trivial metrics must match master value and unit. When both sides carry a trailing subject noun (after singularization, e.g., `10M requests` vs `10M users`), subject mismatches are hard-blocked (`HARD`); when only one side carries a trailing subject, a `SOFT` warning is emitted.
  - **Skills (`SOFT` + Patch Gate)**: Unverified skills in a document emit a `SOFT` warning, and `assertCanApplyPatches` blocks AI patches that introduce unverified skills without explicit per-skill acknowledgement.
  - **Fail-Closed Export (`assertCanExport`)**: Exporting a derived or AI-patched variant without a frozen Master Resume snapshot throws `GuardrailBlockError` (`"Freeze your master resume first..."`), while untailored starter/master self-export remains allowed for first-run guest evaluation.
