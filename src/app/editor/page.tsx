import { Suspense } from "react";
import { EditorWorkspace } from "@/components/editor/editor-workspace";
import { EditorWorkspaceSkeleton } from "@/components/editor/editor-workspace-skeleton";
import { WorkspaceCacheSeeder } from "@/components/workspace/workspace-cache-seeder";
import { prefetchResumesAndEvidence } from "@/lib/workspace/server-prefetch";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/editor",
  title: "Typst Workspace",
  description: "Live Typst resume preview and source workspace",
  noIndex: true,
});

async function EditorPageContent() {
  const entries = await prefetchResumesAndEvidence();
  return (
    <WorkspaceCacheSeeder entries={entries}>
      <EditorWorkspace />
    </WorkspaceCacheSeeder>
  );
}

export default function EditorPage() {
  return (
    <Suspense fallback={<EditorWorkspaceSkeleton />}>
      <EditorPageContent />
    </Suspense>
  );
}
