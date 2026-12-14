-- Do not backfill from editable evidence. Only new acceptances have historical text.
ALTER TABLE "PatchCitation"
    ADD COLUMN "sourceTitle" TEXT,
    ADD COLUMN "sourceExcerpt" TEXT;
