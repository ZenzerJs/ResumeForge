import { Suspense } from "react";
import { TrackerFeed } from "@/components/tracker/tracker-feed";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchTrackerResumesAndEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/tracker",
  title: "Application Tracker",
  description: "Track job applications, tailored resume variants, cover letters, and application lifecycle status.",
  noIndex: true,
});

async function TrackerPageContent() {
  const entries = await prefetchTrackerResumesAndEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <TrackerFeed />
    </WorkspaceCacheSeeder>
  );
}

export default function TrackerPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="tracker" />}>
      <TrackerPageContent />
    </Suspense>
  );
}
