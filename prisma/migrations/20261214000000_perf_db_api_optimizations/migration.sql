-- Additive performance optimization migration (Audit Items 1, 2, 12, 23)
-- Idempotent statements (IF NOT EXISTS) for safe replay.

-- ============================================================================
-- 1. Promoted indexed columns on Job (Audit Item 1) & DiscoveredJob (Item 23)
-- ============================================================================
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "postedAt" TIMESTAMP(3);
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "workplaceType" "WorkplaceType" NOT NULL DEFAULT 'UNSPECIFIED';
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "isPlaceholder" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "salaryLabel" TEXT;
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "dedupeKey" TEXT;

ALTER TABLE "DiscoveredJob" ADD COLUMN IF NOT EXISTS "datePostedAt" TIMESTAMP(3);

-- Safe ISO date parser for migration backfill (returns NULL on invalid calendar dates)
CREATE OR REPLACE FUNCTION pg_temp.try_parse_iso_timestamp(val TEXT)
RETURNS TIMESTAMP(3) AS $$
BEGIN
  IF val IS NULL OR val = '' THEN
    RETURN NULL;
  END IF;
  RETURN val::timestamp(3);
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Backfill promoted columns on existing Job rows aligned with computeJobDerivedColumns / isPlaceholderDescription
UPDATE "Job"
SET
  "isPlaceholder" = (
    btrim(COALESCE("rawDescription", ''), E' \t\r\n') = ''
    OR COALESCE("rawDescription", '') LIKE '[Pending Import]%'
    OR COALESCE("rawDescription", '') ~* '(tier 1 bulk import|full job description not yet imported|apply at company site|view full details on company site)'
    OR (
      strpos(COALESCE("rawDescription", ''), 'Markdown Content:') > 0
      AND length(
        btrim(
          substring(
            COALESCE("rawDescription", '')
            FROM strpos(COALESCE("rawDescription", ''), 'Markdown Content:') + 17
          ),
          E' \t\r\n'
        )
      ) < 60
    )
  ),
  "workplaceType" = CASE
    WHEN COALESCE("notes", '') ~* 'Location:[^|]*\mremote\M' THEN 'REMOTE'::"WorkplaceType"
    WHEN COALESCE("notes", '') ~* 'Location:[^|]*\mhybrid\M' THEN 'HYBRID'::"WorkplaceType"
    WHEN COALESCE("notes", '') ~* 'Location:\s*[^|]+' THEN 'ON_SITE'::"WorkplaceType"
    ELSE 'UNSPECIFIED'::"WorkplaceType"
  END,
  "salaryLabel" = NULLIF(
    trim(substring(COALESCE("notes", '') FROM '(?i)Salary:\s*([^|]+)')),
    ''
  ),
  "postedAt" = COALESCE(
    pg_temp.try_parse_iso_timestamp(
      substring(COALESCE("notes", '') FROM '(?i)Posted:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})')
    ),
    "createdAt"
  ),
  "dedupeKey" = COALESCE(
    NULLIF(trim(substring(COALESCE("notes", '') FROM '(?i)Apply(?:\s+(?:URL|Link))?:\s*(https?://[^|\s]+)')), ''),
    lower(trim(COALESCE("company", ''))) || '::' || lower(trim(COALESCE("roleTitle", '')))
  )
WHERE "postedAt" IS NULL OR "dedupeKey" IS NULL;

-- Backfill datePostedAt on existing DiscoveredJob rows
UPDATE "DiscoveredJob"
SET "datePostedAt" = COALESCE(
  pg_temp.try_parse_iso_timestamp(
    substring(COALESCE("datePosted", '') FROM '^([0-9]{4}-[0-9]{2}-[0-9]{2})')
  ),
  "createdAt"
)
WHERE "datePostedAt" IS NULL;

-- ============================================================================
-- 2. Missing & corrected Postgres B-tree indexes (Audit Item 12 & Item 1/23)
-- ============================================================================
CREATE INDEX IF NOT EXISTS "JobApplication_jobId_idx"
  ON "JobApplication"("jobId");

CREATE INDEX IF NOT EXISTS "ResumeVariant_masterResumeId_createdAt_idx"
  ON "ResumeVariant"("masterResumeId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "ResumeVariant_masterResumeId_updatedAt_idx"
  ON "ResumeVariant"("masterResumeId", "updatedAt" DESC);

CREATE INDEX IF NOT EXISTS "EvidenceItem_userId_updatedAt_idx"
  ON "EvidenceItem"("userId", "updatedAt" DESC);

CREATE INDEX IF NOT EXISTS "Patch_variantId_createdAt_idx"
  ON "Patch"("variantId", "createdAt" ASC);

CREATE INDEX IF NOT EXISTS "Job_userId_status_createdAt_idx"
  ON "Job"("userId", "status", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "Job_postedAt_createdAt_idx"
  ON "Job"("postedAt" DESC NULLS LAST, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "Job_workplaceType_idx"
  ON "Job"("workplaceType");

CREATE INDEX IF NOT EXISTS "Job_dedupeKey_idx"
  ON "Job"("dedupeKey");

CREATE INDEX IF NOT EXISTS "DiscoveredJob_isClosed_datePostedAt_createdAt_idx"
  ON "DiscoveredJob"("isClosed", "datePostedAt" DESC NULLS LAST, "createdAt" DESC);

-- Match connectors/jobs ORDER BY postedAt DESC NULLS LAST, createdAt DESC
CREATE INDEX IF NOT EXISTS "IngestedJob_postedAt_nulls_last_createdAt_idx"
  ON "IngestedJob"("postedAt" DESC NULLS LAST, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "IngestedJob_eligible_workplace_postedAt_nulls_last_idx"
  ON "IngestedJob"("isCanadianEligible", "workplaceType", "postedAt" DESC NULLS LAST, "createdAt" DESC);

-- ============================================================================
-- 3. pg_trgm GIN trigram indexes & stored tsvector FTS (Audit Item 2)
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Short-field GIN trigram indexes for fast ILIKE '%q%'
CREATE INDEX IF NOT EXISTS "Job_company_trgm_idx"
  ON "Job" USING gin ("company" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Job_roleTitle_trgm_idx"
  ON "Job" USING gin ("roleTitle" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Job_notes_trgm_idx"
  ON "Job" USING gin ("notes" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "IngestedJob_companyName_trgm_idx"
  ON "IngestedJob" USING gin ("companyName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "IngestedJob_title_trgm_idx"
  ON "IngestedJob" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "IngestedJob_location_trgm_idx"
  ON "IngestedJob" USING gin ("location" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "DiscoveredJob_company_trgm_idx"
  ON "DiscoveredJob" USING gin ("company" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "DiscoveredJob_roleTitle_trgm_idx"
  ON "DiscoveredJob" USING gin ("roleTitle" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "DiscoveredJob_location_trgm_idx"
  ON "DiscoveredJob" USING gin ("location" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "ResumeVariant_variantTitle_trgm_idx"
  ON "ResumeVariant" USING gin ("variantTitle" gin_trgm_ops);

-- Stored generated tsvector columns & GIN indexes for full-text description search
ALTER TABLE "Job"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce("company", '') || ' ' ||
      coalesce("roleTitle", '') || ' ' ||
      coalesce("notes", '') || ' ' ||
      coalesce("rawDescription", '')
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS "Job_searchVector_gin_idx"
  ON "Job" USING gin ("searchVector");

ALTER TABLE "IngestedJob"
  ADD COLUMN IF NOT EXISTS "searchVector" tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'english',
      coalesce("companyName", '') || ' ' ||
      coalesce("title", '') || ' ' ||
      coalesce("location", '') || ' ' ||
      coalesce("description", '')
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS "IngestedJob_searchVector_gin_idx"
  ON "IngestedJob" USING gin ("searchVector");
