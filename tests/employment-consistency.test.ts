import { describe, expect, it } from "vitest";
import { employmentIssues } from "@/lib/facts/employment-consistency";

function job(date: string, company = "Acme", role = "Engineer") {
  return `#entry(title: "${company}", role: "${role}", date: "${date}")\n`;
}

describe("employment consistency", () => {
  it.each([
    ["2021–2023", "Mar 2021 – Nov 2023"],
    ["2021-07 to 2023-09", "07/2021 -- Sept. 2023"],
    ["2021 to Present", "June 2021 - Current"],
    ["Dec 2023 - 2023", "2023 - Jan 2023"],
    ["2023", "May 2023"],
  ])("accepts compatible dates %s and %s", (a, b) => {
    expect(employmentIssues(job(a), job(b))).toEqual([]);
  });

  it.each([
    ["2021–2023", "2022–2023"],
    ["Jan 2021 - Present", "Feb 2021 - Present"],
    ["2021 to Present", "2021 - 2024"],
    ["2021 to Dec 2024", "2021 to 2024-10"],
  ])("reports both conflicting sources %s and %s", (a, b) => {
    expect(employmentIssues(job(a), job(b))).toMatchObject([
      { severity: "warning", master: a, draft: b, message: expect.stringContaining("Acme") },
    ]);
  });

  it.each(["2024 - 2022", "Oct 2024 – Feb 2024"])("warns on reversed dates %s", draft => {
    expect(employmentIssues("", job(draft))).toMatchObject([{ severity: "warning", draft }]);
  });

  it("treats concurrent jobs as informational even with an ongoing role", () => {
    const source = job("2021 - Present") + job("2022 to 2024", "Beta");
    expect(employmentIssues(source, source)).toMatchObject([{ severity: "info", message: /overlap/ }]);
  });

  it("avoids guessing which of several employment periods changed", () => {
    expect(employmentIssues(job("2012–2014") + job("2019–2021"), job("2019–2022"))).toEqual([]);
  });

  it("normalizes titles and only compares them within one employer", () => {
    const master = job("2024", "Acme", "Sr. Engineer");
    expect(employmentIssues(master, job("2024", "Acme", "Senior Engineer"))).toEqual([]);
    expect(employmentIssues(master, job("2022", "Beta"))).toEqual([]);
    expect(employmentIssues(master, job("2024"))).toMatchObject([
      { severity: "info", master: "Sr. Engineer", draft: "Engineer" },
    ]);
  });
});
