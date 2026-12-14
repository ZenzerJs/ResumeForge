import { expect, it } from "vitest";
import { localDay, isCalendarDate, scheduleCounts } from "@/lib/jobs/application-dates";

it("counts each active job by its first actionable date across local midnight", () => {
  const rows = [
    { id: "one", deadline: "2026-03-08", followUp: "2026-03-09" },
    { id: "two", status: "APPLIED", deadline: "2026-03-07", followUp: "2026-03-09" },
    { id: "three", status: "OFFER" },
    { id: "four", status: "ARCHIVED", deadline: "2026-03-08" },
    { id: "five", status: "REJECTED", followUp: "2026-03-08" },
  ];
  expect(scheduleCounts(rows, localDay(new Date(2026, 2, 8, 23, 59)))).toEqual({
    today: 1, overdue: 0, upcoming: 1, undated: 1,
  });
  expect(scheduleCounts(rows, localDay(new Date(2026, 2, 9)))).toEqual({
    today: 1, overdue: 1, upcoming: 0, undated: 1,
  });
});

it("validates real calendar days without converting timestamps", () => {
  expect(isCalendarDate("2028-02-29")).toBe(true);
  for (const invalid of [null, "2026-02-29", "2027-02-30", "2026-02-01T00:00:00Z"]) {
    expect(isCalendarDate(invalid)).toBe(false);
  }
});
