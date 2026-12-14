import { expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/jobs/bulk-archive/route";
import { authedRequest, createTestUser } from "../helpers/auth";

it("archives only tracked jobs, records one event per transition and rejects stale undo", async () => {
  const { user, cookie } = await createTestUser();
  const { user: other } = await createTestUser();
  const job = (userId: string | null) => prisma.job.create({
    data: { userId, rawDescription: "Synthetic role" },
  });
  const [owned, shared, foreign, untracked] = await Promise.all([
    job(user.id), job(null), job(other.id), job(null),
  ]);
  const appliedAt = new Date("2026-01-01");
  const app = await prisma.jobApplication.create({
    data: { userId: user.id, jobId: shared.id, status: "APPLIED", appliedAt },
  });
  const post = async (action: string, items: unknown[]) => {
    const response = await POST(authedRequest("http://localhost/api/jobs/bulk-archive", {
      method: "POST", body: JSON.stringify({ action, items }),
    }, cookie));
    expect(response.status).toBe(200);
    return (await response.json()).results;
  };
  const first = { id: owned.id, status: "SAVED", applicationUpdatedAt: null };
  const tracked = { id: shared.id, status: app.status, applicationUpdatedAt: app.updatedAt };
  const results = await post("archive", [first, tracked, tracked, { ...first, id: foreign.id }, { ...first, id: untracked.id }]);
  expect(results.map((r: { ok: boolean }) => r.ok)).toEqual([true, true, false, false]);
  expect(await prisma.jobApplication.count({ where: { userId: user.id } })).toBe(2);
  expect((await post("archive", [first, tracked])).every((r: { ok: boolean }) => !r.ok)).toBe(true);
  await prisma.jobApplication.update({
    where: { userId_jobId: { userId: user.id, jobId: owned.id } },
    data: { status: "INTERVIEWING" },
  });
  const undo = await post("undo", results.slice(0, 2));
  expect(undo[0]).toMatchObject({ ok: false, reason: "unavailable" });
  expect(undo[1]).toMatchObject({ ok: true, status: "APPLIED" });
  expect((await post("undo", [results[1]]))[0].ok).toBe(false);
  expect(await prisma.jobApplication.findUnique({ where: { id: app.id } })).toMatchObject({
    status: "APPLIED", appliedAt,
  });
  expect(await prisma.applicationEvent.count({ where: { applicationId: app.id } })).toBe(2);
}, 15000);
