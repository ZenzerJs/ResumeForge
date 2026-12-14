import { expect, test } from "vitest";
import { compareVersions } from "@/lib/editor/compare-versions";

test("reports an adjacent swap even when the other bullet was edited", () => {
  expect(compareVersions("== Work\n- Built API\n- Added logs", "== Work\n- Added alert logs\n- Built API"))
    .toEqual([
      { section: "Work", kind: "Edited", before: "Added logs", after: "Added alert logs" },
      { section: "Work", kind: "Moved", before: "Built API", after: "Built API", from: 1, to: 2 },
    ]);
});

test("RF-05-1 separates a move and an edit while keeping duplicate text in other sections local", () => {
  const before = '#section("Experience")\n- Built API\n- Added logs\n- Fixed jobs\n- Tested\n#section("Projects")\n- Built API';
  const after = '#section("Experience")\n- Added logs\n- Fixed jobs\n- Built API\n- Tested retries\n#section("Projects")\n- Built API';
  expect(compareVersions(before, after)).toEqual([
    { section: "Experience", kind: "Moved", before: "Built API", after: "Built API", from: 1, to: 3 },
    { section: "Experience", kind: "Edited", before: "Tested", after: "Tested retries" },
  ]);
});

test("new sections, deletions and duplicate bullets preserve multiplicity without spurious moves", () => {
  expect(compareVersions("== Work\n- A\n- A\n- B\n== Other\n- A", "== Work\n- A\n- B\n== Projects\n- A")).toEqual([
    { section: "Work", kind: "Removed", before: "A" },
    { section: "Other", kind: "Removed", before: "A" },
    { section: "Projects", kind: "Added", after: "A" },
  ]);
  expect(compareVersions("== Work\n- A\n- B", "== Work\n- New\n- A\n- B")).toEqual([
    { section: "Work", kind: "Added", after: "New" },
  ]);
});
