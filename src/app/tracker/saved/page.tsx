import { Suspense } from "react";
import { TrackerFeed } from "@/components/tracker/tracker-feed";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchTrackerResumesAndEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/tracker/saved",
  title: "Saved Jobs — Tracker",
  description: "Your saved job postings you haven't applied to yet.",
  noIndex: true,
});

async function TrackerSavedPageContent() {
  const entries = await prefetchTrackerResumesAndEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <TrackerFeed filterStatuses={["SAVED"]} />
    </WorkspaceCacheSeeder>
  );
}

export default function TrackerSavedPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="tracker" />}>
      <TrackerSavedPageContent />
    </Suspense>
  );
}
