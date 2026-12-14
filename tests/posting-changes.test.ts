import { describe, expect, it } from "vitest";
import {
  classifyPostingAvailability,
  detectPostingChanges,
  mergePostingNotesForWorkingCopy,
  normalizePostingTextForComparison,
} from "@/lib/jobs/posting-changes";

const checkedAt = "2026-12-13T12:00:00.000Z";
const previousSuccessfulCheck = "2026-12-12T09:30:00.000Z";

describe("RF-19 · Posting change detection", () => {
  it("RF-19-1 · markup-only and tracking URL differences produce no content warning", () => {
    const baseline = `# Backend Engineer

Company: Northwind
Location: Remote

## Job description

Build APIs with Python and PostgreSQL.
Apply by January 15, 2027.
Apply: https://boards.greenhouse.io/northwind/jobs/101
`;

    const markupCopy = `<article>
  <h1>Backend Engineer</h1>
  <p>Company: Northwind</p>
  <p>Location: Remote</p>
  <h2>Job description</h2>
  <p>Build APIs with <strong>Python</strong> and <strong>PostgreSQL</strong>.</p>
  <p>Apply by January 15, 2027.</p>
  <p>Apply: <a href="https://boards.greenhouse.io/northwind/jobs/101?utm_source=linkedin&gh_src=share123">https://boards.greenhouse.io/northwind/jobs/101?utm_source=linkedin&gh_src=share123</a></p>
</article>`;

    expect(normalizePostingTextForComparison(markupCopy)).toBe(
      normalizePostingTextForComparison(baseline)
    );

    const result = detectPostingChanges(
      { rawDescription: baseline },
      { rawDescription: markupCopy },
      { checkedAt }
    );

    expect(result.hasMeaningfulChange).toBe(false);
    expect(result.changes).toEqual([]);
    expect(result.availabilityState).toBe("available");
  });

  it("RF-19-1 · removed remote eligibility, moved deadline, compensation, and skill edits include old and new values", () => {
    const baselineDescription = `# Backend Engineer

Location: Remote

Build APIs with Python and PostgreSQL.
Docker is preferred.
Apply by January 15, 2027.
Salary: $90,000 - $110,000
`;
    const candidateDescription = `# Backend Engineer

Location: Toronto, ON

This is an on-site role. Build APIs with Python and Go.
Kubernetes is preferred.
Applications close on February 2, 2027.
Salary: $100,000 - $120,000
`;

    const result = detectPostingChanges(
      {
        rawDescription: baselineDescription,
        notes: "Location: Remote | Apply Link: https://boards.greenhouse.io/northwind/jobs/101",
        requiredSkills: ["Python", "PostgreSQL"],
        preferredSkills: ["Docker"],
      },
      {
        rawDescription: candidateDescription,
        requiredSkills: ["Python", "Go"],
        preferredSkills: ["Kubernetes"],
      },
      { checkedAt }
    );

    expect(result.hasMeaningfulChange).toBe(true);

    const required = result.changes.find((change) => change.field === "requiredSkills");
    expect(required?.before).toContain("PostgreSQL");
    expect(required?.after).toContain("Go");
    expect(required?.removed).toEqual(["PostgreSQL"]);
    expect(required?.added).toEqual(["Go"]);

    const preferred = result.changes.find((change) => change.field === "preferredSkills");
    expect(preferred?.before).toContain("Docker");
    expect(preferred?.after).toContain("Kubernetes");

    const compensation = result.changes.find((change) => change.field === "compensation");
    expect(compensation?.before).toContain("90,000");
    expect(compensation?.after).toContain("100,000");

    const location = result.changes.find((change) => change.field === "location");
    expect(location?.before).toContain("Remote");
    expect(location?.after).toContain("Toronto");
    expect(location?.after).toContain("On-site");
    expect(location?.after).not.toContain("Remote");

    const deadline = result.changes.find((change) => change.field === "deadline");
    expect(deadline?.before).toContain("January 15, 2027");
    expect(deadline?.after).toContain("February 2, 2027");

    const explicitRemoteRemoval = detectPostingChanges(
      { rawDescription: "Location: Remote\n\nBuild APIs." },
      {
        rawDescription:
          "Location: Toronto, ON\n\nRemote work is no longer available for this role. Build APIs.",
      },
      { checkedAt }
    );
    expect(explicitRemoteRemoval.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "location", after: "Toronto, ON · On-site" }),
      ])
    );
  });

  it("detects notes-only compensation and location changes even when body markup is unchanged", () => {
    const rawDescription = "Build APIs with Python and PostgreSQL.";
    const result = detectPostingChanges(
      {
        rawDescription,
        notes: "Location: Remote | Salary: $90,000 | Apply Link: https://example.com/jobs/1",
      },
      {
        rawDescription,
        notes: "Location: Toronto, ON | Salary: $100,000 | Apply Link: https://example.com/jobs/1",
      },
      { checkedAt }
    );

    expect(result.hasMeaningfulChange).toBe(true);
    expect(result.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "compensation", before: "$90,000", after: "$100,000" }),
        expect.objectContaining({ field: "location" }),
      ])
    );
  });

  it("RF-19-2 · timeout, rate limit, and unavailable checks retain prior content and keep the last successful check", () => {
    const baseline = {
      rawDescription:
        "Location: Remote\n\nBuild APIs with Python and PostgreSQL. Apply by January 15, 2027.",
      requiredSkills: ["Python", "PostgreSQL"],
    };

    for (const availabilityState of ["timeout", "rate_limited", "unavailable"] as const) {
      const result = detectPostingChanges(
        baseline,
        {
          rawDescription: "Location: Toronto\n\nGo only. Applications close tomorrow.",
          requiredSkills: ["Go"],
          availabilityState,
        },
        {
          checkedAt,
          previousLastSuccessfulCheckAt: previousSuccessfulCheck,
        }
      );

      expect(result.hasMeaningfulChange).toBe(false);
      expect(result.changes).toEqual([]);
      expect(result.availabilityState).toBe(availabilityState);
      expect(result.lastSuccessfulCheckAt).toBe(previousSuccessfulCheck);
      expect(baseline.rawDescription).toContain("PostgreSQL");
    }

    expect(classifyPostingAvailability({ statusCode: 429 })).toBe("rate_limited");
    expect(classifyPostingAvailability({ failureCode: "timeout" })).toBe("timeout");
    expect(classifyPostingAvailability({ statusCode: 503 })).toBe("unavailable");
  });

  it("RF-19-2 · only reliable closure evidence changes availability to closed", () => {
    const baseline = {
      rawDescription: "Location: Remote\n\nBuild APIs with Python. Apply by January 15, 2027.",
    };

    for (const unreliable of [
      { statusCode: 404 },
      { statusCode: 503 },
      { failureCode: "timeout" },
    ]) {
      expect(classifyPostingAvailability(unreliable)).not.toBe("closed");
    }

    expect(classifyPostingAvailability({ statusCode: 410 })).toBe("closed");
    expect(classifyPostingAvailability({ closedEvidence: true })).toBe("closed");
    expect(
      classifyPostingAvailability({ rawDescription: "This job is no longer available." })
    ).toBe("closed");

    const result = detectPostingChanges(
      baseline,
      { rawDescription: "This job is no longer available." },
      {
        checkedAt,
        previousLastSuccessfulCheckAt: previousSuccessfulCheck,
      }
    );

    expect(result.availabilityState).toBe("closed");
    expect(result.lastSuccessfulCheckAt).toBe(checkedAt);
    expect(result.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: "availability",
          before: "available",
          after: "closed",
        }),
      ])
    );
  });

  it("preserves apply links and user-authored note segments when rebuilding working-copy notes", () => {
    const merged = mergePostingNotesForWorkingCopy(
      "Location: Remote\nApply Link: https://boards.greenhouse.io/northwind/jobs/101\nPosted: 2026-12-10\nUser note: keep this",
      {
        rawDescription: "Location: Toronto, ON\n\nThis is an on-site role. Salary: $100,000",
      }
    );

    expect(merged).toContain("Location: Toronto, ON");
    expect(merged).toContain("Apply Link: https://boards.greenhouse.io/northwind/jobs/101");
    expect(merged).toContain("Posted: 2026-12-10");
    expect(merged).toContain("User note: keep this");
    expect(merged).not.toContain("Location: Remote");
  });
});
