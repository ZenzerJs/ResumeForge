import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EvidencePaper,
  ImportPanel,
} from "@/components/library/evidence-paper";

describe("Evidence Bank paper preview", () => {
  it("offers examples only for a first visit and keeps the real importer available", () => {
    for (const empty of [true, false]) {
      const html = renderToStaticMarkup(
        h(ImportPanel, { empty, children: "PDF importer" }),
      );
      expect(html).toContain("PDF importer");
      expect(html.includes("Explore the sample library")).toBe(empty);
      expect(html.includes("Campus Course Planner")).toBe(empty);
    }
  });

  it("shows only the selected record's content and status", () => {
    const html = renderToStaticMarkup(
      h(EvidencePaper, {
        item: {
          title: "Accessibility project",
          type: "project",
          status: "draft",
          verifiedSummary: "Added keyboard support.",
          organization: "Campus lab",
          bullets: [{ text: "Tested <dialog> focus" }],
          tags: ["Testing"],
        },
      }),
    );
    for (const text of [
      "Campus lab",
      "Added keyboard support.",
      "Tested &lt;dialog&gt; focus",
      "Testing",
      "draft",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).not.toContain("Student resume.pdf");
    expect(html).not.toContain("verified");
  });
});
