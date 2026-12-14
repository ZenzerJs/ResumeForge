export interface StorageReadOnlyLike {
  getItem(key: string): string | null;
}

export interface StorageReadWriteLike extends StorageReadOnlyLike {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isCustomGuestDraftSource(source: string | null | undefined): boolean {
  if (!source || source.trim().length <= 30) return false;
  if (source.includes("// Starter Typst Resume")) return false;
  if (source.includes("// Synthetic sample. This is not a real person's resume or experience.")) {
    return false;
  }
  if (
    source.includes("alex.morgan@example.com") &&
    source.includes("TechCorp Systems") &&
    source.includes("WebScale Labs")
  ) {
    return false;
  }
  return true;
}

export function hasPendingGuestEvidence(rawEvidence: string | null | undefined): boolean {
  if (!rawEvidence) return false;
  try {
    const parsed: unknown = JSON.parse(rawEvidence);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

export function hasPendingGuestJobs(rawJobs: string | null | undefined): boolean {
  if (!rawJobs) return false;
  try {
    const parsed: unknown = JSON.parse(rawJobs);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

export function hasPendingGuestDraftInStorage(storage: StorageReadOnlyLike | null | undefined): boolean {
  if (!storage) return false;
  const hasGuestDraftFlag = storage.getItem("resumeforge_has_guest_draft") === "true";
  const stored = storage.getItem("resumeforge_typst_source");
  const isCustomDraft = isCustomGuestDraftSource(stored);
  const hasEvidence = hasPendingGuestEvidence(storage.getItem("resumeforge_guest_evidence"));
  const hasJobs = hasPendingGuestJobs(storage.getItem("resumeforge_guest_jobs"));

  if (hasGuestDraftFlag && isCustomDraft) return true;
  if (hasEvidence || hasJobs) return true;
  return false;
}

export function evaluateGuestMigrationState(
  storage: StorageReadWriteLike | null | undefined,
  opts: { isAuthUser: boolean; isGuest: boolean; demoMode: boolean }
): {
  shouldPrompt: boolean;
  hasCustomResumeDraft: boolean;
  hasGuestEvidence: boolean;
  hasGuestJobs: boolean;
  hasPendingInventory: boolean;
  draftSource: string | null;
} {
  const empty = {
    shouldPrompt: false,
    hasCustomResumeDraft: false,
    hasGuestEvidence: false,
    hasGuestJobs: false,
    hasPendingInventory: false,
    draftSource: null,
  };
  if (!storage || opts.demoMode) return empty;

  const stored = storage.getItem("resumeforge_typst_source");
  const isCustomDraft = isCustomGuestDraftSource(stored);
  const hasGuestEvidence = hasPendingGuestEvidence(storage.getItem("resumeforge_guest_evidence"));
  const hasGuestJobs = hasPendingGuestJobs(storage.getItem("resumeforge_guest_jobs"));

  if (opts.isGuest) {
    if (isCustomDraft || hasGuestEvidence || hasGuestJobs) {
      storage.setItem("resumeforge_has_guest_draft", "true");
      storage.removeItem("resumeforge_draft_migrated");
    }
    return {
      ...empty,
      hasCustomResumeDraft: isCustomDraft,
      hasGuestEvidence,
      hasGuestJobs,
      hasPendingInventory: isCustomDraft || hasGuestEvidence || hasGuestJobs,
    };
  }

  if (!opts.isAuthUser) return empty;

  const hasGuestDraftFlag = storage.getItem("resumeforge_has_guest_draft") === "true";
  const hasPendingCustomDraft = hasGuestDraftFlag && isCustomDraft;
  const hasPendingInventory = hasPendingCustomDraft || hasGuestEvidence || hasGuestJobs;
  const draftSource = hasPendingCustomDraft && stored && stored.trim().length > 0 ? stored : null;
  const isDismissed = storage.getItem("resumeforge_migration_dismissed") === "true";

  return {
    shouldPrompt: hasPendingInventory && !isDismissed,
    hasCustomResumeDraft: hasPendingCustomDraft,
    hasGuestEvidence,
    hasGuestJobs,
    hasPendingInventory,
    draftSource,
  };
}
