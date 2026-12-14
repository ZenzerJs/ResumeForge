import { extractMetricsFromText } from "@/lib/facts/normalize";
import type { FactMetric } from "@/lib/facts/types";

export type ClaimRevisionKind = "submitted" | "draft";

export interface ClaimEvidenceBulletInput {
  id: string;
  evidenceId?: string | null;
  text: string;
  verified?: boolean;
}

export interface ClaimEvidenceItemInput {
  id: string;
  title?: string | null;
  verifiedSummary?: string | null;
  status?: string | null;
  bullets?: readonly ClaimEvidenceBulletInput[];
}

export type ClaimCitationInput =
  | string
  | {
      sourceTitle?: string | null;
      sourceExcerpt?: string | null;
      evidenceId?: string | null;
      bulletId?: string | null;
      evidence?: ClaimEvidenceItemInput | null;
      bullet?: ClaimEvidenceBulletInput | null;
      title?: string | null;
      text?: string | null;
    };

export interface ClaimPatchInput {
  id?: string | null;
  status?: string | null;
  targetSection?: string | null;
  beforeContent?: string | null;
  afterContent?: string | null;
  citations?: readonly ClaimCitationInput[] | null;
  evidenceCitations?: string | readonly string[] | null;
}

export interface ClaimRevisionInput {
  id: string;
  kind: ClaimRevisionKind;
  label: string;
  typstContent: string;
  patches?: readonly ClaimPatchInput[] | null;
  evidenceItems?: readonly ClaimEvidenceItemInput[] | null;
}

export interface ClaimRevisionOption {
  id: string;
  kind: ClaimRevisionKind;
  label: string;
  title: string;
  source: "saved-variant" | "browser-draft";
  createdAt?: string | null;
}

export interface ClaimRevisionJobInput {
  appliedVariantId?: string | null;
  variants?: ReadonlyArray<{
    id: string;
    variantTitle?: string | null;
    status?: string | null;
    createdAt?: string | Date | null;
  }> | null;
}

export interface ClaimEvidenceExcerpt {
  id: string;
  evidenceId?: string;
  bulletId?: string;
  title: string;
  text: string;
}

export interface GeneratedClaimQuestion {
  id: string;
  text: string;
  metricRaw?: string;
}

export interface VerifiableClaim {
  id: string;
  revisionId: string;
  text: string;
  section: string;
  source: "accepted-patch" | "evidence-match";
  patchId?: string;
  evidenceExcerpts: ClaimEvidenceExcerpt[];
  questions: GeneratedClaimQuestion[];
}

export interface ClaimQuestionSet {
  revision: {
    id: string;
    kind: ClaimRevisionKind;
    label: string;
  };
  claims: VerifiableClaim[];
}

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function stableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

/** Cleans the small Typst/string escaping layer needed for display without interpreting resume content. */
export function normalizeClaimText(text: string): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\\(.)/g, "$1")
    .replace(/^\s*[-•*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function comparisonKey(text: string): string {
  return normalizeClaimText(text)
    .replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~•‘’“”–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function textAppearsInRevision(typstContent: string, claimText: string): boolean {
  const revisionKey = comparisonKey(typstContent);
  const claimKey = comparisonKey(claimText);
  if (!revisionKey || !claimKey) return false;
  return revisionKey.includes(claimKey);
}

function verifiedItem(item: ClaimEvidenceItemInput | undefined | null): boolean {
  return Boolean(item && (!item.status || item.status === "verified"));
}

function parseLegacyCitationIds(value: ClaimPatchInput["evidenceCitations"]): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((id): id is string => typeof id === "string" && id.length > 0);
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
  } catch {
    return [];
  }
}

function citationReferences(patch: ClaimPatchInput): readonly ClaimCitationInput[] {
  if (patch.citations && patch.citations.length > 0) return patch.citations;
  return parseLegacyCitationIds(patch.evidenceCitations);
}

function findEvidenceIndexes(evidenceItems: readonly ClaimEvidenceItemInput[]) {
  const itemsById = new Map<string, ClaimEvidenceItemInput>();
  const bulletsById = new Map<string, { bullet: ClaimEvidenceBulletInput; item: ClaimEvidenceItemInput }>();
  for (const item of evidenceItems) {
    itemsById.set(item.id, item);
    for (const bullet of item.bullets ?? []) {
      bulletsById.set(bullet.id, { bullet, item });
    }
  }
  return { itemsById, bulletsById };
}

function excerptForEvidenceSummary(
  item: ClaimEvidenceItemInput,
  explicitText?: string | null,
  explicitTitle?: string | null
): ClaimEvidenceExcerpt | null {
  if (!verifiedItem(item)) return null;
  const text = (explicitText ?? item.verifiedSummary ?? "").trim();
  if (!text) return null;
  return {
    id: `evidence:${item.id}`,
    evidenceId: item.id,
    title: (explicitTitle ?? item.title ?? "Verified evidence").trim() || "Verified evidence",
    text,
  };
}

function excerptForBullet(
  bullet: ClaimEvidenceBulletInput,
  item: ClaimEvidenceItemInput | undefined,
  explicitTitle?: string | null
): ClaimEvidenceExcerpt | null {
  if (bullet.verified === false) return null;
  if (item && !verifiedItem(item)) return null;
  if (item && bullet.evidenceId && bullet.evidenceId !== item.id) return null;
  const text = bullet.text.trim();
  if (!text) return null;
  const evidenceId = bullet.evidenceId ?? item?.id;
  return {
    id: `bullet:${bullet.id}`,
    ...(evidenceId ? { evidenceId } : {}),
    bulletId: bullet.id,
    title: (explicitTitle ?? item?.title ?? "Verified evidence").trim() || "Verified evidence",
    text,
  };
}

function resolveStringCitation(
  id: string,
  indexes: ReturnType<typeof findEvidenceIndexes>
): ClaimEvidenceExcerpt | null {
  const item = indexes.itemsById.get(id);
  if (item) return excerptForEvidenceSummary(item);
  const bulletMatch = indexes.bulletsById.get(id);
  if (bulletMatch) return excerptForBullet(bulletMatch.bullet, bulletMatch.item);
  return null;
}

function resolveObjectCitation(
  citation: Exclude<ClaimCitationInput, string>,
  indexes: ReturnType<typeof findEvidenceIndexes>
): ClaimEvidenceExcerpt | null {
  const nestedEvidence = citation.evidence ?? undefined;
  const explicitEvidenceId = citation.evidenceId ?? nestedEvidence?.id;
  const nestedBullet = citation.bullet ?? undefined;
  const explicitBulletId = citation.bulletId ?? nestedBullet?.id;

  if (explicitBulletId) {
    const indexed = indexes.bulletsById.get(explicitBulletId);
    const bullet = nestedBullet ?? indexed?.bullet;
    const parent =
      nestedEvidence ??
      indexed?.item ??
      (bullet?.evidenceId ? indexes.itemsById.get(bullet.evidenceId) : undefined) ??
      (explicitEvidenceId ? indexes.itemsById.get(explicitEvidenceId) : undefined);

    if (explicitEvidenceId && bullet?.evidenceId && bullet.evidenceId !== explicitEvidenceId) {
      return null;
    }
    if (explicitEvidenceId && parent?.id && parent.id !== explicitEvidenceId) {
      return null;
    }
    if (bullet) return excerptForBullet(bullet, parent, citation.title);

    // Some callers pass a frozen excerpt directly with only the citation IDs. Accept that
    // excerpt as data, while still rejecting evidence explicitly marked unverified.
    if (citation.text?.trim() && nestedEvidence?.status !== "draft" && nestedEvidence?.status !== "archived") {
      return {
        id: `bullet:${explicitBulletId}`,
        ...(explicitEvidenceId ? { evidenceId: explicitEvidenceId } : {}),
        bulletId: explicitBulletId,
        title: (citation.title ?? nestedEvidence?.title ?? "Verified evidence").trim() || "Verified evidence",
        text: citation.text.trim(),
      };
    }
    return null;
  }

  const item = nestedEvidence ?? (explicitEvidenceId ? indexes.itemsById.get(explicitEvidenceId) : undefined);
  if (item) return excerptForEvidenceSummary(item, citation.text, citation.title);
  if (citation.text?.trim()) {
    return {
      id: `evidence:${explicitEvidenceId ?? stableHash(citation.text)}`,
      ...(explicitEvidenceId ? { evidenceId: explicitEvidenceId } : {}),
      title: (citation.title ?? "Verified evidence").trim() || "Verified evidence",
      text: citation.text.trim(),
    };
  }
  return null;
}

function resolveExcerpts(
  references: readonly ClaimCitationInput[],
  evidenceItems: readonly ClaimEvidenceItemInput[]
): ClaimEvidenceExcerpt[] {
  const indexes = findEvidenceIndexes(evidenceItems);
  const excerpts: ClaimEvidenceExcerpt[] = [];
  const seen = new Set<string>();
  for (const reference of references) {
    const excerpt = typeof reference === "string"
      ? resolveStringCitation(reference, indexes)
      : resolveObjectCitation(reference, indexes);
    if (!excerpt) continue;
    const key = `${excerpt.evidenceId ?? ""}:${excerpt.bulletId ?? ""}:${excerpt.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    excerpts.push(excerpt);
  }
  return excerpts;
}

function measurementMetrics(claimText: string): FactMetric[] {
  return extractMetricsFromText(normalizeClaimText(claimText)).filter((metric) => {
    const unit = metric.unit.trim();
    return Boolean(unit) || metric.value > 10 || !Number.isInteger(metric.value);
  });
}

export function extractClaimMetrics(claimText: string): FactMetric[] {
  return measurementMetrics(claimText);
}

export function generateQuestionsForClaim(
  claimText: string,
  seed = "claim"
): GeneratedClaimQuestion[] {
  const metrics = measurementMetrics(claimText);
  const primaryMetric = metrics[0];
  const templates = primaryMetric
    ? [
        `How was the ${primaryMetric.raw} measured, what baseline methodology did you use, and how was the result verified?`,
        `What decision or trade-off most contributed to the ${primaryMetric.raw}, and how would you explain it without overstating your role?`,
        `If an interviewer challenges the ${primaryMetric.raw}, which evidence excerpt would you use to explain its scope and verification?`,
      ]
    : [
        "What was your personal role in this claim, and what trade-offs did you navigate?",
        "Which part of the supporting evidence best verifies this claim, and what context would you add aloud?",
        "What constraint or decision behind this claim would you expect an interviewer to probe?",
      ];

  return templates.map((text, index) => ({
    id: `q_${stableHash(`${seed}:${index}:${text}`)}`,
    text,
    ...(primaryMetric ? { metricRaw: primaryMetric.raw } : {}),
  }));
}

function makeClaim(input: {
  revisionId: string;
  text: string;
  section?: string | null;
  source: VerifiableClaim["source"];
  patchId?: string;
  evidenceExcerpts: ClaimEvidenceExcerpt[];
}): VerifiableClaim {
  const text = normalizeClaimText(input.text);
  const id = `claim_${stableHash([
    input.revisionId,
    input.patchId ?? "",
    input.source,
    text,
    input.evidenceExcerpts.map((excerpt) => excerpt.id).join(","),
  ].join("\n"))}`;
  return {
    id,
    revisionId: input.revisionId,
    text,
    section: input.section?.trim() || "Resume",
    source: input.source,
    ...(input.patchId ? { patchId: input.patchId } : {}),
    evidenceExcerpts: input.evidenceExcerpts,
    questions: generateQuestionsForClaim(text, id),
  };
}

export function extractVerifiableClaims(revision: ClaimRevisionInput): VerifiableClaim[] {
  const evidenceItems = revision.evidenceItems ?? [];
  const claims: VerifiableClaim[] = [];
  const claimKeys: string[] = [];

  for (const patch of revision.patches ?? []) {
    if (patch.status && patch.status.toUpperCase() !== "ACCEPTED") continue;
    const text = normalizeClaimText(patch.afterContent ?? "");
    if (!text || !textAppearsInRevision(revision.typstContent, text)) continue;
    // A current Evidence Bank match cannot establish what supported an older submission.
    const excerpts = revision.kind === "submitted"
      ? resolveExcerpts((patch.citations ?? []).flatMap(ref => {
          if (typeof ref === "string" || !ref.sourceExcerpt?.trim()) return [];
          return [{ evidenceId: ref.evidenceId, bulletId: ref.bulletId,
            title: ref.sourceTitle, text: ref.sourceExcerpt }];
        }), [])
      : resolveExcerpts(citationReferences(patch), evidenceItems);
    if (excerpts.length === 0) continue;
    const key = comparisonKey(text);
    claimKeys.push(key);
    claims.push(makeClaim({
      revisionId: revision.id,
      text,
      section: patch.targetSection,
      source: "accepted-patch",
      patchId: patch.id ?? undefined,
      evidenceExcerpts: excerpts,
    }));
  }

  if (revision.kind === "submitted") return claims;

  // A draft may predate normalized patch rows. Exact verified
  // Evidence Bank bullet matches are still verifiable claims, but partial or
  // edited text is deliberately not treated as verified.
  for (const item of evidenceItems) {
    if (!verifiedItem(item)) continue;
    for (const bullet of item.bullets ?? []) {
      if (bullet.verified === false) continue;
      const text = normalizeClaimText(bullet.text);
      if (text.length < 12 || !textAppearsInRevision(revision.typstContent, text)) continue;
      const key = comparisonKey(text);
      const alreadyCovered = claimKeys.some((existing) =>
        existing.includes(key) || key.includes(existing)
      );
      if (alreadyCovered) continue;
      const excerpt = excerptForBullet(bullet, item);
      if (!excerpt) continue;
      claimKeys.push(key);
      claims.push(makeClaim({
        revisionId: revision.id,
        text,
        section: "Resume",
        source: "evidence-match",
        evidenceExcerpts: [excerpt],
      }));
    }
  }

  return claims;
}

export function buildClaimQuestionSet(revision: ClaimRevisionInput): ClaimQuestionSet {
  return {
    revision: {
      id: revision.id,
      kind: revision.kind,
      label: revision.label,
    },
    claims: extractVerifiableClaims(revision),
  };
}

function revisionTitle(title?: string | null): string {
  return title?.trim() || "Untitled revision";
}

export function buildClaimRevisionOptions(job: ClaimRevisionJobInput | null | undefined): ClaimRevisionOption[] {
  return (job?.variants ?? []).map((variant) => {
    const submitted = Boolean(job?.appliedVariantId && variant.id === job.appliedVariantId);
    const title = revisionTitle(variant.variantTitle);
    return {
      id: variant.id,
      kind: submitted ? "submitted" : "draft",
      label: submitted
        ? `Submitted revision — ${title}`
        : `Working draft — ${title} (not submitted)`,
      title,
      source: "saved-variant",
      createdAt: variant.createdAt instanceof Date ? variant.createdAt.toISOString() : variant.createdAt ?? null,
    };
  });
}

export function chooseDefaultClaimRevisionId(options: readonly ClaimRevisionOption[]): string {
  return options.find((option) => option.kind === "submitted")?.id ?? "";
}

export function createBrowserDraftRevision(
  typstContent: string,
  evidenceItems: readonly ClaimEvidenceItemInput[] = []
): ClaimRevisionInput {
  const content = typstContent.trim();
  return {
    id: `browser-draft-${stableHash(content)}`,
    kind: "draft",
    label: "Working draft — current browser revision (not submitted)",
    typstContent,
    patches: [],
    evidenceItems,
  };
}

export function claimPrepNotesKey(revisionId: string, claimId: string): string {
  return `resumeforge_claim_prep_notes_v1:${encodeURIComponent(revisionId)}:${encodeURIComponent(claimId)}`;
}

export function readClaimPrepNote(store: KeyValueStore, revisionId: string, claimId: string): string {
  return store.getItem(claimPrepNotesKey(revisionId, claimId)) ?? "";
}

export function writeClaimPrepNote(
  store: KeyValueStore,
  revisionId: string,
  claimId: string,
  note: string
): void {
  store.setItem(claimPrepNotesKey(revisionId, claimId), note);
}
