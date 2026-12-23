import { afterAll, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { POST as migrate } from "@/app/api/auth/migrate-guest-drafts/route";
import { POST as sync } from "@/app/api/jobs/sync-pittcsc/route";
import { createSessionToken, getSessionCookieName } from "@/lib/security/session";
import { authedRequest } from "../helpers/auth";

afterAll(() => prisma.$disconnect());

it("keeps bullet parents and order intact after a bulk import and repeat", async () => {
  // This is a cookie-authenticated import, not a password-login test.
  const suffix = crypto.randomUUID();
  const user = await prisma.user.create({ data: {
    email: `bulk-${suffix}@example.invalid`, username: `bulk-${suffix}`, passwordHash: "integration-only",
  } });
  const token = await createSessionToken(user.id);
  if (!token) throw new Error("Integration session signing is not configured");
  const cookie = `${getSessionCookieName()}=${encodeURIComponent(token)}`;
  const items = [
    { title: "Compiler", bullets: ["Parse", "Emit"] },
    { title: "Queue", bullets: ["Schedule"] },
  ];
  const request = () => migrate(authedRequest("http://localhost/api/auth/migrate-guest-drafts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ evidenceOnly: true, evidenceItems: [...items, items[0]] }),
  }, cookie));
  expect(await (await request()).json()).toMatchObject({ success: true, data: { evidenceCount: 2, skippedDuplicateCount: 1 } });
  expect(await (await request()).json()).toMatchObject({ success: true, data: { evidenceCount: 0, skippedDuplicateCount: 3 } });
  const rows = await prisma.evidenceItem.findMany({
    where: { userId: user.id }, orderBy: { title: "asc" },
    include: { bullets: { orderBy: { orderIndex: "asc" } } },
  });
  expect(rows.map(r => [r.title, r.bullets.map(b => [b.text, b.orderIndex])])).toEqual([
    ["Compiler", [["Parse", 0], ["Emit", 1]]],
    ["Queue", [["Schedule", 0]]],
  ]);
}, 20_000);

it("converges on first import and leaves a duplicate listing unchanged on replay", async () => {
  const company = `Fixture-${crypto.randomUUID()}`;
  const markdown = [
    "| Company | Role | Location | Application Link | Date Posted |", "| --- | --- | --- | --- | --- |",
    `| ${company} | Intern | Waterloo | [Apply](https://example.com/apply) | 2 days ago |`,
    `| ${company} | Intern | Toronto | [Apply](https://example.com/apply) | 1 day ago |`,
  ].join("\n");
  const request = () => sync(new Request("http://localhost/api/jobs/sync-pittcsc", {
    method: "POST", headers: { Authorization: `Bearer ${process.env.JOB_SYNC_SECRET}`, "Content-Type": "application/json" },
    body: JSON.stringify({ rawMarkdown: markdown }),
  }));
  expect(await (await request()).json()).toEqual({ success: true, processed: 2 });
  const stored = await prisma.discoveredJob.findMany({ where: { company } });
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ location: "Toronto", datePosted: "2 days ago" });
  // A fixed timestamp makes any gratuitous replay write observable, even on fast runners.
  const marker = new Date("2020-01-01T00:00:00Z");
  await prisma.discoveredJob.update({ where: { id: stored[0].id }, data: { updatedAt: marker } });
  expect(await (await request()).json()).toEqual({ success: true, processed: 2 });
  const again = await prisma.discoveredJob.findUniqueOrThrow({ where: { id: stored[0].id } });
  expect(again.updatedAt).toEqual(marker);
  expect(again.datePostedAt).toEqual(stored[0].datePostedAt);
}, 20_000);
