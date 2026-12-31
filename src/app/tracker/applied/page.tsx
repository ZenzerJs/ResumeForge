import { Suspense } from "react";
import { TrackerFeed } from "@/components/tracker/tracker-feed";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchTrackerResumesAndEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/tracker/applied",
  title: "Applied Jobs — Tracker",
  description: "Track your applied, interviewing, and offer-stage job applications.",
  noIndex: true,
});

async function TrackerAppliedPageContent() {
  const entries = await prefetchTrackerResumesAndEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <TrackerFeed filterStatuses={["APPLIED", "INTERVIEWING", "OFFER", "REJECTED"]} />
    </WorkspaceCacheSeeder>
  );
}

export default function TrackerAppliedPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="tracker" />}>
      <TrackerAppliedPageContent />
    </Suspense>
  );
}
