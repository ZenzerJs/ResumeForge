import React, { Suspense } from "react";
import { PracticeWorkspace } from "@/components/practice/practice-workspace";
import { PageSkeleton } from "@/components/design-system/page-skeleton";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata = buildPageMetadata({
  path: "/practice",
  title: "Technical Interview & OA Practice",
  description:
    "Master core algorithmic patterns, study blueprints and worked examples, and solve real company assessment problems in an interactive workspace.",
});

export default function PracticePage() {
  return (
    <Suspense fallback={<PageSkeleton variant="practice" />}>
      <PracticeWorkspace />
    </Suspense>
  );
}
