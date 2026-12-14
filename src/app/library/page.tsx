import { Suspense } from "react";
import { LibraryWorkspace } from "@/components/library/library-workspace";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchLibraryEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/library",
  title: "Evidence Bank Library",
  description: "Manage verified experiences, projects, skills, and bullets",
  noIndex: true,
});

async function LibraryPageContent() {
  const entries = await prefetchLibraryEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <LibraryWorkspace />
    </WorkspaceCacheSeeder>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="library" />}>
      <LibraryPageContent />
    </Suspense>
  );
}
