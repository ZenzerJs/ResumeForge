-- Calendar dates belong to the viewer's application, independent of time zones.
ALTER TABLE "JobApplication"
    ADD COLUMN "deadline" TEXT,
    ADD COLUMN "followUp" TEXT;
