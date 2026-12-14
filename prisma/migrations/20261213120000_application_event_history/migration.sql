ALTER TABLE "ApplicationEvent"
    ADD COLUMN "actor" TEXT,
    ADD COLUMN "eventType" TEXT,
    ADD COLUMN "jobId" TEXT,
    ADD COLUMN "occurredAt" TIMESTAMP(3),
    ADD COLUMN "recordedAt" TIMESTAMP(3),
    ADD COLUMN "snapshotRef" JSONB,
    ADD COLUMN "idempotencyKey" TEXT,
    ADD COLUMN "correctedFromEventId" TEXT,
    ADD COLUMN "correction" JSONB;

CREATE UNIQUE INDEX "ApplicationEvent_applicationId_idempotencyKey_key"
    ON "ApplicationEvent"("applicationId", "idempotencyKey");

CREATE INDEX "ApplicationEvent_jobId_occurredAt_idx"
    ON "ApplicationEvent"("jobId", "occurredAt");

CREATE INDEX "ApplicationEvent_correctedFromEventId_idx"
    ON "ApplicationEvent"("correctedFromEventId");
