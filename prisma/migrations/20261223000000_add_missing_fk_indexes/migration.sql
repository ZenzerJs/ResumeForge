-- Additive foreign key B-tree indexes & live index drift healing
-- All statements use CREATE INDEX IF NOT EXISTS for idempotent replay safety.

-- CreateIndex (heals live drift if earlier migration index is missing)
CREATE INDEX IF NOT EXISTS "JobApplication_jobId_idx" ON "JobApplication"("jobId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobApplication_variantId_idx" ON "JobApplication"("variantId");

-- CreateIndex (heals live drift if earlier migration index is missing)
CREATE INDEX IF NOT EXISTS "PatchProposalBatch_jobId_idx" ON "PatchProposalBatch"("jobId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PatchProposalBatch_masterResumeId_idx" ON "PatchProposalBatch"("masterResumeId");
