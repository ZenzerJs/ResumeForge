# User Foreign-Key & Identity Cutover Map

Per Sprint 1 decisions in [`AGENTS.md`](../AGENTS.md), Better Auth introduces `AuthUser`, `Session`, `Account`, and `Verification` with the invariant `AuthUser.id === User.id`. Legacy `User` rows **must not be deleted** while domain tables reference `User(id)`.

## Direct Foreign Keys Referencing `User.id`

| Model | Column | Nullable | `onDelete` Behavior | Notes |
|---|---|---|---|---|
| `Resume` | `userId` | Yes | `Cascade` | Legacy seed/shared rows may use `null`; user-owned resumes delete with `User`. |
| `EvidenceItem` | `userId` | Yes | `Cascade` | Referenced by `PatchCitation` (`onDelete: Restrict`); hard-deleting a `User` fails if `PatchCitation` points to their `EvidenceItem` or `Bullet`. |
| `Job` | `userId` | Yes | `SetNull` | Deleting a `User` preserves shared/anonymous `Job` rows (`userId -> NULL`), though `PatchProposalBatch` / `JobApplication` must still be handled carefully. |
| `CoverLetter` | `userId` | Yes | `Cascade` | User-owned cover letters cascade on `User` delete. |
| `JobApplication` | `userId` | No | `Cascade` | Pipeline stage & timeline per `(userId, jobId)`. |
| `PatchProposalBatch` | `userId` | No | `Cascade` | Ephemeral AI tailoring proposal batches (`jobId` uses `onDelete: Restrict`). |

## Transitive Relations Under `User`-Owned Tables

| Child Model | Parent Model | Column | `onDelete` Behavior |
|---|---|---|---|
| `Bullet` | `EvidenceItem` | `evidenceId` | `Cascade` (blocked if referenced by `PatchCitation`) |
| `ResumeVariant` | `Resume` | `masterResumeId` | `Cascade` (references `Job` without explicit cascade on `jobId`) |
| `MasterHistory` | `Resume` | `resumeId` | `Cascade` |
| `Patch` | `ResumeVariant` | `variantId` | `Cascade` |
| `PatchCitation` | `Patch` | `patchId` | `Cascade` |
| `PatchCitation` | `EvidenceItem` | `evidenceId` | `Restrict` (archive in app logic instead of hard delete) |
| `PatchCitation` | `Bullet` | `bulletId` | `Restrict` (archive in app logic instead of hard delete) |
| `ApplicationEvent` | `JobApplication` | `applicationId` | `Cascade` |
| `CoverLetter` | `ResumeVariant` | `variantId` | `SetNull` |
| `CoverLetter` | `Job` | `jobId` | `Cascade` |
| `JobApplication` | `Job` | `jobId` | `Cascade` |
| `JobApplication` | `ResumeVariant` | `variantId` | `SetNull` |

## Better Auth Identity Table FKs (`AuthUser.id === User.id`)

| Model | Column | Parent Model | `onDelete` Behavior |
|---|---|---|---|
| `Session` | `userId` | `AuthUser` | `Cascade` |
| `Account` | `userId` | `AuthUser` | `Cascade` |

## Dual-Write / Sync Guarantees

1. **SSO / Better Auth signup (`databaseHooks.user.create`)**: Normalizes email, checks whether a legacy `User` exists with that email, reuses `legacyUser.id` if present, and ensures a matching `User` row with `id === AuthUser.id` exists after creation.
2. **Legacy `/api/auth/login` & `/api/auth/signup`**: Ensures a mirrored `AuthUser` + credential `Account` exists with `id === user.id` so legacy users can immediately use Forgot Password, Magic Link, and SSO linking.
3. **Password reset & `/api/auth/security` password change**: Updates both the Better Auth credential `Account.password` and `User.passwordHash`, and increments `User.sessionVersion` to revoke prior `rf_session` cookies.
