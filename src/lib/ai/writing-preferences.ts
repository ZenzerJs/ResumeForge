import { z } from "zod";
import { workspaceStorage } from "@/lib/workspace-storage";

export const WRITING_PREFERENCES_STORAGE_KEY = "writing-preferences";
export const WRITING_PREFERENCES_CHANGED_EVENT = "rf-writing-preferences-change";

export const SpellingConventionSchema = z.enum(["us", "uk", "ca"]);
export type SpellingConvention = z.infer<typeof SpellingConventionSchema>;

export const BulletLengthSchema = z.enum(["concise", "balanced", "detailed"]);
export type BulletLength = z.infer<typeof BulletLengthSchema>;

export const WritingToneSchema = z.enum(["direct", "formal", "conversational"]);
export type WritingTone = z.infer<typeof WritingToneSchema>;

export const WritingPreferencesSchema = z.object({
  spelling: SpellingConventionSchema,
  bulletLength: BulletLengthSchema,
  tone: WritingToneSchema,
});
export type WritingPreferences = z.infer<typeof WritingPreferencesSchema>;

export const DEFAULT_WRITING_PREFERENCES: WritingPreferences = {
  spelling: "us",
  bulletLength: "balanced",
  tone: "direct",
};

export const SPELLING_LABELS: Record<SpellingConvention, string> = {
  us: "US English",
  uk: "UK English",
  ca: "Canadian English",
};

export const BULLET_LENGTH_LABELS: Record<BulletLength, string> = {
  concise: "Concise",
  balanced: "Balanced",
  detailed: "Detailed",
};

export const WRITING_TONE_LABELS: Record<WritingTone, string> = {
  direct: "Direct",
  formal: "Formal",
  conversational: "Conversational",
};

/**
 * Safely parses unknown preference input, coercing any missing or invalid
 * enum field independently back to its safe default. Never throws.
 */
export function parseWritingPreferences(raw: unknown): WritingPreferences {
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const spelling = SpellingConventionSchema.safeParse(record.spelling);
  const bulletLength = BulletLengthSchema.safeParse(record.bulletLength);
  const tone = WritingToneSchema.safeParse(record.tone);

  return {
    spelling: spelling.success ? spelling.data : DEFAULT_WRITING_PREFERENCES.spelling,
    bulletLength: bulletLength.success
      ? bulletLength.data
      : DEFAULT_WRITING_PREFERENCES.bulletLength,
    tone: tone.success ? tone.data : DEFAULT_WRITING_PREFERENCES.tone,
  };
}

/**
 * Deterministic preference version string for RF-06 request identity and
 * client-side cache invalidation.
 */
export function writingPreferencesVersion(prefs: WritingPreferences): string {
  const safe = parseWritingPreferences(prefs);
  return `wp:v1:${safe.spelling}:${safe.bulletLength}:${safe.tone}`;
}

export function formatWritingPreferencesSummary(prefs: WritingPreferences): string {
  const safe = parseWritingPreferences(prefs);
  return `Spelling: ${SPELLING_LABELS[safe.spelling]} · Length: ${BULLET_LENGTH_LABELS[safe.bulletLength]} · Tone: ${WRITING_TONE_LABELS[safe.tone]} (${writingPreferencesVersion(safe)})`;
}

export interface WritingPreferencesStore {
  hasWorkspaceDefault: boolean;
  defaults: WritingPreferences;
  overrides: Record<string, WritingPreferences>;
}

function emptyStore(): WritingPreferencesStore {
  return {
    hasWorkspaceDefault: false,
    defaults: { ...DEFAULT_WRITING_PREFERENCES },
    overrides: {},
  };
}

export function readWritingPreferencesStore(): WritingPreferencesStore {
  if (typeof window === "undefined") return emptyStore();
  try {
    const raw = workspaceStorage.getItem(WRITING_PREFERENCES_STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return emptyStore();
    }
    const obj = parsed as Record<string, unknown>;
    const hasWorkspaceDefault = obj.defaults !== undefined && obj.defaults !== null;
    const defaults = parseWritingPreferences(obj.defaults);
    const overrides: Record<string, WritingPreferences> = {};
    if (obj.overrides && typeof obj.overrides === "object" && !Array.isArray(obj.overrides)) {
      for (const [docId, value] of Object.entries(obj.overrides as Record<string, unknown>)) {
        const cleanId = docId.trim();
        if (!cleanId) continue;
        overrides[cleanId] = parseWritingPreferences(value);
      }
    }
    return { hasWorkspaceDefault, defaults, overrides };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: WritingPreferencesStore): void {
  const payload: {
    defaults?: WritingPreferences;
    overrides: Record<string, WritingPreferences>;
  } = {
    overrides: store.overrides,
  };
  if (store.hasWorkspaceDefault) {
    payload.defaults = store.defaults;
  }
  workspaceStorage.setItem(WRITING_PREFERENCES_STORAGE_KEY, JSON.stringify(payload));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WRITING_PREFERENCES_CHANGED_EVENT));
  }
}

export interface ResolvedWritingPreferences {
  preferences: WritingPreferences;
  source: "document" | "workspace" | "default";
  version: string;
}

export function resolveWritingPreferences(
  documentId?: string | null
): ResolvedWritingPreferences {
  const store = readWritingPreferencesStore();
  const cleanId = documentId?.trim() || "";
  if (cleanId && Object.prototype.hasOwnProperty.call(store.overrides, cleanId)) {
    const preferences = store.overrides[cleanId];
    return {
      preferences,
      source: "document",
      version: writingPreferencesVersion(preferences),
    };
  }
  if (store.hasWorkspaceDefault) {
    return {
      preferences: store.defaults,
      source: "workspace",
      version: writingPreferencesVersion(store.defaults),
    };
  }
  const fallback = { ...DEFAULT_WRITING_PREFERENCES };
  return {
    preferences: fallback,
    source: "default",
    version: writingPreferencesVersion(fallback),
  };
}

export function saveWorkspaceWritingPreferences(raw: unknown): WritingPreferences {
  const store = readWritingPreferencesStore();
  const nextDefaults = parseWritingPreferences(raw);
  writeStore({
    hasWorkspaceDefault: true,
    defaults: nextDefaults,
    overrides: store.overrides,
  });
  return nextDefaults;
}

/**
 * Resets workspace-level writing defaults back to DEFAULT_WRITING_PREFERENCES.
 * Leaves saved cover letters, master resumes, and per-document overrides untouched.
 */
export function resetWorkspaceWritingPreferences(): WritingPreferences {
  const store = readWritingPreferencesStore();
  writeStore({
    hasWorkspaceDefault: false,
    defaults: { ...DEFAULT_WRITING_PREFERENCES },
    overrides: store.overrides,
  });
  return { ...DEFAULT_WRITING_PREFERENCES };
}

export function saveDocumentWritingOverride(
  documentId: string,
  raw: unknown
): WritingPreferences {
  const cleanId = documentId.trim();
  if (!cleanId) {
    throw new Error("A document ID is required to save a writing style override.");
  }
  const store = readWritingPreferencesStore();
  const nextOverride = parseWritingPreferences(raw);
  writeStore({
    ...store,
    overrides: {
      ...store.overrides,
      [cleanId]: nextOverride,
    },
  });
  return nextOverride;
}

export function clearDocumentWritingOverride(documentId: string): void {
  const cleanId = documentId.trim();
  if (!cleanId) return;
  const store = readWritingPreferencesStore();
  if (!Object.prototype.hasOwnProperty.call(store.overrides, cleanId)) return;
  const nextOverrides = { ...store.overrides };
  delete nextOverrides[cleanId];
  writeStore({
    ...store,
    overrides: nextOverrides,
  });
}

const SPELLING_INSTRUCTIONS: Record<SpellingConvention, string> = {
  us: "Use US English spelling for proposed prose (e.g., optimize, analyze, organization, center, behavior).",
  uk: "Use UK English spelling for proposed prose (e.g., optimise, analyse, organisation, centre, behaviour).",
  ca: "Use Canadian English spelling for proposed prose (e.g., organize, analyze, colour, centre, behaviour).",
};

const LENGTH_INSTRUCTIONS: Record<BulletLength, string> = {
  concise:
    "Prefer concise, punchy phrasing with minimal filler while keeping every resume patch within the 1-page character budget.",
  balanced:
    "Use balanced, clear phrasing with moderate context while staying within the 1-page character budget.",
  detailed:
    "Include fuller contextual phrasing where helpful, while strictly respecting the 1-page character budget on resume patches.",
};

const TONE_INSTRUCTIONS: Record<WritingTone, string> = {
  direct: "Adopt a direct, action-oriented tone focused on concrete engineering/work impact.",
  formal: "Adopt a formal, executive tone suitable for structured corporate or institutional audiences.",
  conversational: "Adopt a warm, conversational yet professional tone suitable for collaborative teams.",
};

/**
 * Builds the system prompt instruction block for personal writing preferences.
 * Explicitly protects quoted evidence, proper nouns, technology/product names,
 * metrics/quantities, and citation IDs from modification.
 */
export function buildWritingPreferencesInstruction(prefs: WritingPreferences): string {
  const safe = parseWritingPreferences(prefs);
  return `## WRITING PREFERENCES — ${formatWritingPreferencesSummary(safe)}

- **Spelling**: ${SPELLING_INSTRUCTIONS[safe.spelling]}
- **Length**: ${LENGTH_INSTRUCTIONS[safe.bulletLength]}
- **Tone**: ${TONE_INSTRUCTIONS[safe.tone]}
- **Protected Terms (NON-NEGOTIABLE)**: Apply these preferences ONLY to newly proposed wording. NEVER alter quoted evidence excerpts, proper nouns, company or product names, technology names, metrics or quantities, or evidence/bullet citation IDs.`;
}

export interface SyntheticWritingExample {
  label: string;
  before: string;
  after: string;
  preservedTerms: string[];
}

const SPELLING_WORD_MAP: Record<
  SpellingConvention,
  { optimize: string; center: string; behavior: string }
> = {
  us: { optimize: "optimized", center: "centralized", behavior: "behavior" },
  uk: { optimize: "optimised", center: "centralised", behavior: "behaviour" },
  ca: { optimize: "optimized", center: "centralised", behavior: "behaviour" },
};

/**
 * Generates a short synthetic preview example before saving.
 * Demonstrates spelling, length, and tone changes while keeping product names,
 * metrics/quantities, and citation IDs verbatim.
 */
export function buildSyntheticWritingExample(
  rawPrefs: WritingPreferences
): SyntheticWritingExample {
  const prefs = parseWritingPreferences(rawPrefs);
  const words = SPELLING_WORD_MAP[prefs.spelling];
  const preservedTerms = ["PostgreSQL", "42%", "180 ms", "ev-sample-1"];

  const before =
    "Worked on PostgreSQL query indexing and cache behavior, improving p95 response time by 42% (down to 180 ms) [ev-sample-1].";

  let after: string;
  if (prefs.bulletLength === "concise") {
    if (prefs.tone === "formal") {
      after = `Standardized and ${words.optimize} PostgreSQL indexing and ${words.behavior}, reducing p95 latency by 42% to 180 ms [ev-sample-1].`;
    } else if (prefs.tone === "conversational") {
      after = `Tuned PostgreSQL indexing and ${words.behavior}, cutting p95 latency by 42% down to 180 ms [ev-sample-1].`;
    } else {
      after = `${capitalize(words.optimize)} PostgreSQL indexing and ${words.behavior}, cutting p95 latency by 42% to 180 ms [ev-sample-1].`;
    }
  } else if (prefs.bulletLength === "detailed") {
    if (prefs.tone === "formal") {
      after = `${capitalize(words.center)} and ${words.optimize} PostgreSQL query indexing alongside caching ${words.behavior}, achieving a verified 42% reduction in p95 response time to 180 ms [ev-sample-1].`;
    } else if (prefs.tone === "conversational") {
      after = `${capitalize(words.center)} and ${words.optimize} our PostgreSQL query indexing and cache ${words.behavior}, bringing p95 response time down by 42% to 180 ms [ev-sample-1].`;
    } else {
      after = `${capitalize(words.center)} and ${words.optimize} PostgreSQL query indexing and cache ${words.behavior}, cutting p95 latency by 42% to 180 ms [ev-sample-1].`;
    }
  } else {
    if (prefs.tone === "formal") {
      after = `${capitalize(words.center)} and ${words.optimize} PostgreSQL indexing ${words.behavior}, reducing p95 latency by 42% to 180 ms [ev-sample-1].`;
    } else if (prefs.tone === "conversational") {
      after = `Streamlined and ${words.optimize} PostgreSQL indexing and cache ${words.behavior}, bringing p95 latency down 42% to 180 ms [ev-sample-1].`;
    } else {
      after = `${capitalize(words.center)} and ${words.optimize} PostgreSQL indexing and cache ${words.behavior}, cutting p95 latency by 42% to 180 ms [ev-sample-1].`;
    }
  }

  return {
    label: `${SPELLING_LABELS[prefs.spelling]} · ${BULLET_LENGTH_LABELS[prefs.bulletLength]} · ${WRITING_TONE_LABELS[prefs.tone]}`,
    before,
    after,
    preservedTerms,
  };
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
