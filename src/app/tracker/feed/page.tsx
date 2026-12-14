import { Suspense } from "react";
import { DiscoverFeed } from "@/components/tracker/discover-feed";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchLibraryEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/tracker/feed",
  title: "Job Feed",
  description: "Browse Pitt CSC / Simplify internship listings and save roles into your tracker.",
});

async function TrackerFeedPageContent() {
  const entries = await prefetchLibraryEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <DiscoverFeed />
    </WorkspaceCacheSeeder>
  );
}

export default function TrackerFeedPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="discover" />}>
      <TrackerFeedPageContent />
    </Suspense>
  );
}
