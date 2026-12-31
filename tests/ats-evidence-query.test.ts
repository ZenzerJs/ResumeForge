import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/ats/evaluate/route";
import { augmentTypstWithEvidenceBank } from "@/lib/ats-evaluator/evidence-augment";
import { evaluateAtsScore } from "@/lib/ats-evaluator/evaluator";
import { createEvidenceItem, getEvidenceItems } from "@/lib/db/evidence";
import { prisma } from "@/lib/prisma";
import { authedNextRequest, createTestUser } from "./helpers/auth";

const endpoint = "http://localhost:3000/api/ats/evaluate";
const typstContent = "= Candidate\n== Experience\n- Built JavaScript services.";
const extractedRequirements = {
  requiredSkills: ["Rust", "PostgreSQL", "GraphQL", "Kubernetes", "Redis", "Elixir"],
  preferredSkills: [],
  domainTerms: [],
};

function request(cookie?: string, includeEvidenceBank = true) {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      typstContent,
      extractedRequirements,
      roleProfile: "Backend",
      includeEvidenceBank,
    }),
  };
  return cookie
    ? authedNextRequest(endpoint, init, cookie)
    : new NextRequest(endpoint, init);
}

describe("ATS evidence query", () => {
  it("queries only the owner's verified evidence while retaining the previous score", async () => {
    const { user, cookie } = await createTestUser();
    const another = await createTestUser();
    const create = (
      status: string,
      title: string,
      owner = user.id,
      bullets: Array<{ text: string; verified: boolean }> = [],
    ) => createEvidenceItem({
      userId: owner,
      type: "project",
      title,
      status,
      verifiedSummary: "Built a service",
      bullets,
    });
    await create("verified", "Rust service", user.id, [
      { text: "Shipped PostgreSQL integration", verified: true },
      { text: "Proposed GraphQL migration", verified: false },
    ]);
    await create("draft", "Kubernetes service");
    await create("archived", "Redis service");
    await create("legacy", "Elixir service");
    await create("verified", "Elixir service", another.user.id);

    // Prior route implementation fetched all active items and then relied on
    // the production augmenter to exclude additional non-verified evidence.
    const originalActive = await getEvidenceItems("active", user.id);
    expect(originalActive).toHaveLength(3);
    const prior = evaluateAtsScore(
      augmentTypstWithEvidenceBank(typstContent, originalActive),
      extractedRequirements,
      "Backend",
    );
    const skills = Object.fromEntries(prior.skillEvaluations.map((s) => [s.skill, s.status]));
    expect(skills.Rust).not.toBe("UNSUPPORTED_GAP");
    expect(skills.PostgreSQL).not.toBe("UNSUPPORTED_GAP");
    for (const gap of ["GraphQL", "Kubernetes", "Redis", "Elixir"]) {
      expect(skills[gap]).toBe("UNSUPPORTED_GAP");
    }

    const query = vi.spyOn(prisma.evidenceItem, "findMany");
    try {
      const response = await POST(request(cookie));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, data: prior });
      expect(query).toHaveBeenCalledExactlyOnceWith({
        where: { userId: user.id, status: "verified" },
        include: { bullets: { orderBy: { orderIndex: "asc" } } },
        orderBy: { createdAt: "desc" },
      });
    } finally {
      query.mockRestore();
    }
  });

  it("never fetches the evidence bank for guests or when the caller disables it", async () => {
    const { cookie } = await createTestUser();
    const query = vi.spyOn(prisma.evidenceItem, "findMany");
    const expected = {
      success: true,
      data: evaluateAtsScore(typstContent, extractedRequirements, "Backend"),
    };
    try {
      for (const req of [request(), request(cookie, false)]) {
        const res = await POST(req);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual(expected);
      }
      expect(query).not.toHaveBeenCalled();
    } finally {
      query.mockRestore();
    }
  });
});
