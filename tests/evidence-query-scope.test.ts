import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { POST as match } from "@/app/api/jobs/match/route";
import { POST as generatePatches } from "@/app/api/ai/generate-patches/route";
import { POST as generateLetter } from "@/app/api/ai/generate-cover-letter/route";
import { POST as generateSavedLetter } from "@/app/api/cover-letters/generate/route";
import { generateCoverLetter, generatePatchProposals } from "@/lib/ai/gateway";

vi.mock("@/lib/security/auth-request", () => ({
  getRequestUserId: async () => "owner",
  requireUserId: async () => "owner",
}));
vi.mock("@/lib/ai/gateway", () => ({
  resolveServerProviderConfig: (config: unknown) => config,
  generateCoverLetter: vi.fn(async () => ({ success: false, error: "offline" })),
  generatePatchProposals: vi.fn(async () => ({ success: false, error: "offline" })),
}));

const jobId = "evidence-scope-job";
const requirements = { requiredSkills: ["Python"], preferredSkills: [], domainTerms: [] };
const providerConfig = { provider: "ollama" };
const letter = { jobId, providerConfig, rawDescription: "Engineering role requiring Python" };

describe("evidence read scope at API entry points", () => {
  beforeAll(async () => {
    await prisma.resume.create({ data: { userId: "owner", title: "Master", typstSource: "= Master", isMaster: true } });
    await prisma.job.create({ data: { id: jobId, userId: "owner", company: "Co", roleTitle: "Engineer", rawDescription: letter.rawDescription } });
    for (const [id, status, userId] of [
      ["verified", "verified", "owner"], ["draft", "draft", "owner"],
      ["archived", "archived", "owner"], ["other", "verified", "another-user"],
      ["legacy", "old-status", "owner"],
    ]) {
      await prisma.evidenceItem.create({ data: {
        id, status, userId, title: "Python", verifiedSummary: "Python", type: "project", tags: "[]",
      } });
    }
  });

  it.each([
    ["match", match, requirements, "verified"],
    ["patch fallback", generatePatches, { providerConfig, jobRequirements: requirements }, "verified"],
    ["cover-letter preview", generateLetter, letter, "active"],
    ["persisted cover letter", generateSavedLetter, letter, "active"],
  ] as const)("%s fetches only the signed-in user's eligible rows", async (name, route, body, scope) => {
    vi.clearAllMocks();
    const query = vi.spyOn(prisma.evidenceItem, "findMany");
    try {
      const response = await route(new NextRequest("http://localhost/test", { method: "POST", body: JSON.stringify(body) }));
      const payload = await response.json();
      if (name === "match") {
        expect(payload.data.map((row: { id: string }) => row.id)).toEqual(["verified"]);
      } else if (name === "patch fallback") {
        expect(vi.mocked(generatePatchProposals).mock.lastCall?.[0].evidenceItems.map(r => r.id)).toEqual(["verified"]);
      } else {
        expect(vi.mocked(generateCoverLetter).mock.lastCall?.[2].map(r => r.id).sort()).toEqual(["draft", "legacy", "verified"]);
      }
      expect(query).toHaveBeenCalledWith(expect.objectContaining({
        where: { userId: "owner", status: scope === "active" ? { not: "archived" } : "verified" },
      }));
    } finally {
      query.mockRestore();
    }
  });
});
