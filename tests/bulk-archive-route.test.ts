import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/jobs/bulk-archive/route";

const { tx, transaction, auth } = vi.hoisted(() => {
  const tx = {
    job: { findFirst: vi.fn() },
    jobApplication: { updateManyAndReturn: vi.fn(), createManyAndReturn: vi.fn() },
    applicationEvent: { create: vi.fn(), findFirst: vi.fn() },
  };
  return {
    tx,
    transaction: vi.fn((fn: (db: typeof tx) => Promise<unknown>) => fn(tx)),
    auth: vi.fn(),
  };
});
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: transaction } }));
vi.mock("@/lib/security/auth-request", () => ({ requireUserId: auth }));

const applicationUpdatedAt = "2026-01-01T00:00:00.000Z";
const item = { id: "job", status: "APPLIED", applicationUpdatedAt };
const archived = { ...item, status: "ARCHIVED", eventId: "archive-event" };
const scope = {
  userId: "viewer",
  jobId: "job",
  job: { OR: [{ userId: null }, { userId: "viewer" }] },
};

function post(items: unknown[], action = "archive") {
  return POST(new Request("http://localhost/api/jobs/bulk-archive", {
    method: "POST", body: JSON.stringify({ action, items }),
  }));
}

describe("bulk archive", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.mockResolvedValue("viewer");
    tx.jobApplication.updateManyAndReturn.mockResolvedValue([{ id: "app" }]);
    tx.applicationEvent.create.mockResolvedValue({ id: "new-event" });
  });

  it("requires authentication and a bounded valid request before touching jobs", async () => {
    auth.mockResolvedValueOnce(NextResponse.json({}, { status: 401 }));
    expect((await post([])).status).toBe(401);
    expect((await post([])).status).toBe(400);
    expect((await post(Array(41).fill(item))).status).toBe(400);
    expect((await post([{ ...item, applicationUpdatedAt: "bad" }])).status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("isolates failures across ten mixed jobs and processes duplicate ids once", async () => {
    const items = ["APPLIED", "SAVED", "INTERVIEWING", "OFFER", "REJECTED", "SAVED",
      "SAVED", "SAVED", "ARCHIVED", "APPLIED"].map((status, index) => ({
      id: String(index), status, applicationUpdatedAt: [5, 6, 7].includes(index) ? null : applicationUpdatedAt,
    }));
    tx.job.findFirst.mockResolvedValueOnce({ id: "5" }).mockResolvedValue(null);
    tx.jobApplication.createManyAndReturn.mockResolvedValue([{ id: "private-app" }]);
    tx.applicationEvent.create.mockRejectedValueOnce(new Error("private DB error"));
    const { results } = await (await post([...items, items[1]])).json();
    expect(results).toHaveLength(10);
    expect(results[0]).toEqual({ id: "0", ok: false, reason: "failed" });
    for (const index of [6, 7, 8]) {
      expect(results[index]).toEqual({ id: String(index), ok: false, reason: "unavailable" });
    }
    for (const index of [1, 2, 3, 4, 5, 9]) {
      expect(results[index]).toMatchObject({ id: String(index), ok: true, status: "ARCHIVED" });
    }
    expect(tx.job.findFirst).toHaveBeenCalledWith({
      where: { id: "6", userId: "viewer" }, select: { id: true },
    });
    expect(tx.jobApplication.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(tx.jobApplication.updateManyAndReturn).toHaveBeenCalledTimes(6);
  });

  it("guards the write by viewer, job visibility, status and revision, leaving other fields alone", async () => {
    const { results: [result] } = await (await post([item])).json();
    const updatedAt = new Date(result.applicationUpdatedAt);
    expect(tx.jobApplication.updateManyAndReturn).toHaveBeenCalledWith({
      where: { ...scope, status: "APPLIED", updatedAt: new Date(applicationUpdatedAt) },
      data: { status: "ARCHIVED", updatedAt }, select: { id: true },
    });
    expect(tx.applicationEvent.create).toHaveBeenCalledWith({
      data: { applicationId: "app", fromStatus: "APPLIED", toStatus: "ARCHIVED", at: updatedAt },
      select: { id: true },
    });
    expect(result.eventId).toBe("new-event");
  });

  it("does not overwrite a concurrent first save or a changed application", async () => {
    tx.job.findFirst.mockResolvedValue({ id: "private" });
    tx.jobApplication.createManyAndReturn.mockResolvedValue([]);
    tx.jobApplication.updateManyAndReturn.mockResolvedValue([]);
    const { results } = await (await post([item, {
      id: "private", status: "SAVED", applicationUpdatedAt: null,
    }])).json();
    expect(results.map((r: { reason: string }) => r.reason)).toEqual(["unavailable", "unavailable"]);
    expect(tx.jobApplication.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
    }));
    expect(tx.applicationEvent.create).not.toHaveBeenCalled();
  });

  it("restores only the server event's previous status on the archived revision", async () => {
    tx.applicationEvent.findFirst.mockResolvedValue({ applicationId: "app", fromStatus: "OFFER" });
    const { results } = await (await post([{ ...archived, fromStatus: "APPLIED" }], "undo")).json();
    expect(results[0]).toMatchObject({ ok: true, status: "OFFER" });
    expect(tx.applicationEvent.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        id: "archive-event", application: scope, toStatus: "ARCHIVED", at: new Date(applicationUpdatedAt),
      },
    }));
    expect(tx.jobApplication.updateManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({
      where: { ...scope, id: "app", status: "ARCHIVED", updatedAt: new Date(applicationUpdatedAt) },
    }));
  });

  it("rejects unmatched archive events and stale undo without appending history", async () => {
    tx.applicationEvent.findFirst.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ applicationId: "app", fromStatus: "SAVED" });
    tx.jobApplication.updateManyAndReturn.mockResolvedValue([]);
    const { results } = await (await post([archived, { ...archived, id: "changed" }], "undo")).json();
    expect(results).toEqual([
      { id: "job", ok: false, reason: "unavailable" },
      { id: "changed", ok: false, reason: "unavailable" },
    ]);
    expect(tx.jobApplication.updateManyAndReturn).toHaveBeenCalledTimes(1);
    expect(tx.applicationEvent.create).not.toHaveBeenCalled();
  });
});
