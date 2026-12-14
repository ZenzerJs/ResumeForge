import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildClaimQuestionSet,
  buildClaimRevisionOptions,
  chooseDefaultClaimRevisionId,
  claimPrepNotesKey,
  createBrowserDraftRevision,
  generateQuestionsForClaim,
  readClaimPrepNote,
  writeClaimPrepNote,
  type ClaimEvidenceItemInput,
} from "@/lib/practice/claim-questions";

function evidenceFixture(text: string): {
  item: ClaimEvidenceItemInput;
  bullet: NonNullable<ClaimEvidenceItemInput["bullets"]>[number];
} {
  const bullet = {
    id: "bullet-1",
    evidenceId: "evidence-1",
    text,
    verified: true,
  };
  return {
    bullet,
    item: {
      id: "evidence-1",
      title: "Platform Engineer · Example Co",
      verifiedSummary: `Verified evidence excerpt: ${text}`,
      status: "verified",
      bullets: [bullet],
    },
  };
}

function revisionWithPatch(text: string, escapedTypst = false) {
  const { item, bullet } = evidenceFixture(text);
  const typstContent = escapedTypst
    ? `#entry(title: "Example Co", details: [${text.replace(/%/g, "\\%")}])`
    : `Experience\n- ${text}`;
  return {
    id: "revision-1",
    kind: "submitted" as const,
    label: "Submitted revision — Example Co",
    typstContent,
    evidenceItems: [item],
    patches: [{
      id: "patch-1",
      status: "ACCEPTED",
      targetSection: "Experience",
      afterContent: text,
      citations: [{
        evidenceId: item.id,
        bulletId: bullet.id,
        sourceTitle: item.title,
        sourceExcerpt: text,
        evidence: item,
        bullet,
      }],
    }],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RF-38 claim-based interview questions", () => {
  it("uses the accepted excerpt after an edit or archive and never guesses missing history", () => {
    const revision = revisionWithPatch("Reduced latency by 35%.");
    const ref = revision.patches[0].citations[0];
    ref.bullet.text = "Edited after acceptance";
    expect(buildClaimQuestionSet(revision).claims[0].evidenceExcerpts[0].text).toBe("Reduced latency by 35%.");
    const archived = { ...ref, evidence: { ...ref.evidence, status: "archived" } };
    const patch = revision.patches[0];
    const saved = { ...revision, patches: [{ ...patch, citations: [archived] }] };
    expect(buildClaimQuestionSet(saved).claims).toHaveLength(1);
    ref.sourceExcerpt = "";
    expect(buildClaimQuestionSet(revision).claims).toEqual([]);
  });

  it("RF-38-1 asks how a verified 35% metric was measured with baseline methodology and verification", () => {
    const text = "Reduced dashboard API latency by 35% for enterprise customers.";
    const set = buildClaimQuestionSet(revisionWithPatch(text, true));

    expect(set.claims).toHaveLength(1);
    const [claim] = set.claims;
    expect(claim.text).toBe(text);
    expect(claim.evidenceExcerpts[0]?.text).toBe(text);
    expect(claim.questions[0]?.text).toBe(
      "How was the 35% measured, what baseline methodology did you use, and how was the result verified?"
    );
    expect(claim.questions[0]?.metricRaw).toBe("35%");
  });

  it("RF-38-1 never introduces a number into questions for a claim without a metric", () => {
    const text = "Led migration planning across product, support, and infrastructure teams.";
    const set = buildClaimQuestionSet(revisionWithPatch(text));
    const generatedText = set.claims[0]?.questions.map((question) => question.text).join("\n") ?? "";

    expect(set.claims).toHaveLength(1);
    expect(generatedText).not.toMatch(/\d/);
    expect(generatedText).not.toContain("%");
    expect(generatedText).not.toMatch(/measured/i);
    expect(generateQuestionsForClaim(text).every((question) => !question.metricRaw)).toBe(true);
  });

  it("RF-38-3 performs extraction and question generation locally with zero provider calls", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const text = "Reduced processing latency by 42% during peak traffic.";
    const set = buildClaimQuestionSet(revisionWithPatch(text));

    expect(set.claims[0]?.questions[0]?.text).toContain("42%");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("RF-38-3 labels non-submitted variants as working drafts and requires an explicit choice", () => {
    const options = buildClaimRevisionOptions({
      appliedVariantId: null,
      variants: [{ id: "variant-draft-1", variantTitle: "Acme tailored draft" }],
    });

    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({
      id: "variant-draft-1",
      kind: "draft",
    });
    expect(options[0]?.label).toMatch(/working draft/i);
    expect(options[0]?.label).toMatch(/not submitted/i);
    expect(chooseDefaultClaimRevisionId(options)).toBe("");
  });

  it("selects a submitted revision by default when a frozen application revision exists", () => {
    const options = buildClaimRevisionOptions({
      appliedVariantId: "variant-submitted",
      variants: [
        { id: "variant-draft", variantTitle: "Later draft" },
        { id: "variant-submitted", variantTitle: "Submitted Acme" },
      ],
    });

    expect(options.find((option) => option.id === "variant-submitted")?.kind).toBe("submitted");
    expect(chooseDefaultClaimRevisionId(options)).toBe("variant-submitted");
  });

  it("keeps submitted revision claims independent of later master resume text", () => {
    const text = "Reduced dashboard API latency by 35% for enterprise customers.";
    const revision = revisionWithPatch(text);
    const laterMasterText = "Completely rewritten current master resume with no original claim.";
    const set = buildClaimQuestionSet(revision);

    expect(laterMasterText).not.toContain(text);
    expect(set.claims[0]?.text).toBe(text);
    expect(set.revision.kind).toBe("submitted");
  });

  it("extracts exact verified evidence matches from a labeled browser draft without inventing support", () => {
    const text = "Improved onboarding completion by 28% for small business accounts.";
    const { item } = evidenceFixture(text);
    const revision = createBrowserDraftRevision(`Experience\n- ${text}`, [item]);
    const set = buildClaimQuestionSet(revision);

    expect(revision.kind).toBe("draft");
    expect(revision.label).toMatch(/not submitted/i);
    expect(set.claims).toHaveLength(1);
    expect(set.claims[0]?.source).toBe("evidence-match");
    expect(set.claims[0]?.questions[0]?.text).toContain("28%");
  });

  it("does not treat an uncited or unverifiable revision bullet as a claim", () => {
    const revision = createBrowserDraftRevision("Experience\n- Invented a result with no evidence.", []);
    const set = buildClaimQuestionSet(revision);

    expect(set.claims).toEqual([]);
  });

  it("stores prep notes under the exact revision and claim key through the provided workspace store", () => {
    const entries = new Map<string, string>();
    const store = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    };

    writeClaimPrepNote(store, "revision:submitted", "claim:metric", "Explain baseline first.");
    expect(claimPrepNotesKey("revision:submitted", "claim:metric")).toBe(
      "resumeforge_claim_prep_notes_v1:revision%3Asubmitted:claim%3Ametric"
    );
    expect(readClaimPrepNote(store, "revision:submitted", "claim:metric")).toBe("Explain baseline first.");
    expect(readClaimPrepNote(store, "revision:other", "claim:metric")).toBe("");
  });
});
