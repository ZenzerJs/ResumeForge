import { describe, expect, it, vi } from "vitest";
import { buildCoverLetterTemplate } from "@/lib/ai/cover-letter-template";
import { buildCoverLetterUserPrompt } from "@/lib/ai/cover-letter-prompt";
import { buildCoverLetterEvidenceContext, verifyCoverLetterGrounding } from "@/lib/ai/cover-letter-verifier";
import { POST } from "@/app/api/ai/generate-cover-letter/route";
import { generateCoverLetter } from "@/lib/ai/gateway";

vi.mock("@/lib/security/auth-request", () => ({ requireUserId: async () => "owner" }));
vi.mock("@/lib/db/evidence", () => ({ getEvidenceItems: async () => [] }));
vi.mock("@/lib/db/resumes", () => ({ getMasterResume: async () => null }));
vi.mock("@/lib/ai/gateway", () => ({
  generateCoverLetter: vi.fn(),
  resolveServerProviderConfig: (config: unknown) => config,
}));

const target = {
  jobId: "job",
  roleTitle: "Platform Engineer",
  company: "Northwind",
  candidateName: "Jordan Example",
  activeRoleProfile: "Backend",
  rawDescription: "Build a Kubernetes platform with Go.",
};
const verified = {
  id: "project-one", type: "project", title: "Dashboard", organization: null, dates: null,
  verifiedSummary: "I built a dashboard with TypeScript and PostgreSQL.",
  tags: [], status: "verified",
  bullets: [
    { id: "approved", text: "Built a dashboard.", technologies: [], verified: true },
    { id: "pending", text: "Unconfirmed bullet", technologies: [], verified: false },
  ],
};
const draft = { ...verified, id: "draft", status: "draft", verifiedSummary: "Unconfirmed summary" };
const archived = { ...draft, id: "archived", status: "archived" };

describe("Evidence-only cover letters", () => {
  it("uses only verified wording, ranks by the job and cites each selected item once", () => {
    const other = { ...verified, id: "other", verifiedSummary: "I designed a new onboarding flow." };
    const letter = buildCoverLetterTemplate({
      ...target,
      requirements: { requiredSkills: ["typescript", "Kubernetes"] },
      evidence: [other, draft, archived, verified, { ...verified, id: "duplicate" }],
    });
    expect(letter?.bodyParagraphs).toEqual([verified.verifiedSummary, other.verifiedSummary]);
    expect(letter?.evidenceCitations).toEqual(["project-one", "other"]);
    expect(letter?.fullMarkdown).toContain("Platform Engineer position at Northwind");
    expect(letter?.fullMarkdown).toContain("Sincerely,\nJordan Example");
    expect(letter?.fullMarkdown).not.toContain("Kubernetes");
  });

  it("returns no template when verified summaries are unavailable", () => {
    const planned = { ...verified, verifiedSummary: "[PLANNED] Trial project" };
    expect(buildCoverLetterTemplate({ evidence: [draft, archived, planned, { ...verified, verifiedSummary: " " }] })).toBeNull();
    expect(buildCoverLetterEvidenceContext([planned]).activeEvidenceIds).toEqual([]);
    expect(verifyCoverLetterGrounding({ evidenceCitations: [] }, []).verified).toBe(false);
  });

  it("keeps the provider prompt and allowed citations limited to verified evidence", () => {
    const items = [verified, draft, archived];
    const context = buildCoverLetterEvidenceContext(items);
    expect(context.activeEvidenceIds).toEqual(["project-one", "approved"]);
    expect(verifyCoverLetterGrounding({ evidenceCitations: ["pending"] }, context.activeEvidenceIds).verified).toBe(false);
    const prompt = buildCoverLetterUserPrompt(target, items);
    expect(prompt).not.toContain("Unconfirmed");
    expect(prompt.match(/project-one/g)).toHaveLength(1);
    expect(prompt.match(/approved/g)).toHaveLength(1);
  });

  it("skips the provider when no verified evidence exists", async () => {
    const response = await POST(new Request("http://localhost/api/ai/generate-cover-letter", {
      method: "POST",
      body: JSON.stringify({ ...target, providerConfig: { provider: "ollama" } }),
    }));
    expect(response.status).toBe(422);
    expect(generateCoverLetter).not.toHaveBeenCalled();
  });
});
