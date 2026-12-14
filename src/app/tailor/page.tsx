import { Suspense } from "react";
import { Metadata } from "next";
import { TailorWorkspace } from "@/components/tailor/tailor-workspace";
import { PageSkeleton } from "@/components/design-system/page-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchResumesAndEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  path: "/tailor",
  title: "Job Tailoring & Requirement Matcher",
  description: "Deterministic JD requirement extraction and Evidence Bank matching workspace",
  noIndex: true,
});

async function TailorPageContent() {
  const entries = await prefetchResumesAndEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <TailorWorkspace />
    </WorkspaceCacheSeeder>
  );
}

export default function TailorPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="tailor" />}>
      <TailorPageContent />
    </Suspense>
  );
}
