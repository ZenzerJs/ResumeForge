import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPosting, comparisonRows, toggleComparison, type ComparisonJob } from "@/lib/jobs/job-comparison";

const role = (id: string): ComparisonJob => ({
  id, externalId: id, companyName: "Dockside", title: "Engineer", location: "Ontario",
  salaryMin: null, salaryMax: null, salaryCurrency: null, workplaceType: "REMOTE",
  applyUrl: "https://boards.greenhouse.io/dockside/jobs/" + id, postedAt: null, createdAt: "2026-12-10",
});

describe("RF-22 comparison", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retains the selected order and the original units without ranking pay", () => {
    const texts = ["USD 47 per hour", "CAD 120,000 per year", "Pay undisclosed"];
    expect(texts.map(text => comparisonRows(role("101"), { state: "available", text }).Pay))
      .toEqual([texts[0], texts[1], "Unknown"]);
    expect(comparisonRows({ ...role("101"), salaryMin: 67, salaryCurrency: "USD" }).Pay)
      .toBe("From 67 USD · period unknown");
  });

  it("uses verified required skills only and keeps unavailable dimensions unknown", () => {
    const job = { ...role("101"), compatibility: { matchedSkills: ["SQL"], missingSkills: ["Python"] } };
    expect(comparisonRows(job)["Verified coverage"]).toBe("Unknown");
    expect(comparisonRows({ ...job, fitStatus: "scored" }, {
      state: "available", text: "Remote — must reside in Ontario. Apply by January 10.",
    })).toMatchObject({
      "Verified coverage": "1 of 2 required skills", Deadline: "Apply by January 10.",
      Workplace: expect.stringContaining("Residency restricted"),
    });
  });

  it("limits the selection to four unique requisitions even with tracking copies", () => {
    const first = role("101");
    const copy = { ...first, id: "another", applyUrl: first.applyUrl + "?utm_source=social" };
    expect(toggleComparison([first, role("102")], copy)).toEqual([role("102")]);
    const selected = [first, role("102"), role("103"), role("104")];
    expect(toggleComparison(selected, role("105"))).toEqual(selected);
  });

  it("rechecks availability separately and removes only the comparison column", async () => {
    const saved = [role("101"), role("102"), role("103")];
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { id: "103", description: "Remote" } }));
    vi.stubGlobal("fetch", fetchMock);
    const results = await Promise.all(saved.map(async job =>
      comparisonRows(job, await checkPosting(job.id, new AbortController().signal)).Listing));
    expect(results).toEqual(["Expired or removed", "Could not verify availability", "Listed in Discover"]);
    expect(toggleComparison(saved, saved[0])).toEqual(saved.slice(1));
    expect(saved).toHaveLength(3);
    expect(fetchMock.mock.calls.every(([, options]) => !options.method || options.method === "GET")).toBe(true);
  });
});
