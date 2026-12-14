import { expect, it } from "vitest";
import { parseDiscoverFilters, serializeDiscoverFilters, changeDiscoverFilters } from "@/lib/jobs/discover-filters";

const parse = (query: string) => parseDiscoverFilters(new URLSearchParams(query));

it("RF-12-1 canonicalizes all filters, aliases and ampersands", () => {
  const filters = parse("search=R%26D+%2B+QA&company=sTrIpE&city=TorOnto&radiusKm=50&source=lever&workplace=hYbRiD&minSalary=80000&minScore=70&postedWithin=7D&canadianOnly=TRUE&sort=SALARY&page=3");
  expect(filters).toEqual({
    q: "R&D + QA", company: "Stripe", city: "toronto", radiusKm: "50", source: "LEVER",
    workplace: "HYBRID", minSalary: "80000", minScore: "70", postedWithin: "7d",
    canadianOnly: true, sort: "salary", page: 3,
  });
  const encoded = serializeDiscoverFilters(filters, new URLSearchParams("ref=mail&search=old&apiKey=private&evidence=secret"));
  expect(encoded.get("ref")).toBe("mail");
  expect(encoded.get("q")).toBe("R&D + QA");
  expect(encoded.toString()).not.toMatch(/private|secret|search=/);
  expect(parseDiscoverFilters(encoded)).toEqual(filters);
});

it("omits invalid combinations and defaults", () => {
  for (const page of ["0", "-1", "1.2", "1e3", "Infinity", "9007199254740992", "abc"]) {
    const filters = parse("city=unknown&radiusKm=50&minSalary=-1&source=bad&sort=none&postedWithin=9d&minScore=101&workplace=off&canadianOnly=no&page=" + page);
    expect(filters).toEqual(parse(""));
    expect(serializeDiscoverFilters(filters).toString()).toBe("");
  }
  expect(serializeDiscoverFilters(parse("city=ottawa&radiusKm=100&page=1&sort=blended")).toString()).toBe("city=ottawa");
});

it("only resets pagination on an actual normalized filter change", () => {
  const current = parse("city=toronto&radiusKm=50&page=2");
  expect(changeDiscoverFilters(current, { city: "TORONTO" })).toBe(current);
  expect(changeDiscoverFilters(current, { city: "ALL" })).toEqual(parse(""));
  expect(changeDiscoverFilters(current, { page: 3 })).toEqual({ ...current, page: 3 });
  expect(changeDiscoverFilters(current, { q: "QA" }).page).toBe(1);
});
