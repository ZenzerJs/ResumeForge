"use client";

import React, { useMemo, useRef, useState } from "react";
import { extractCandidateNameFromTypst } from "@/lib/export/resume-text";
import { exportFilenames, suggestedExportName } from "@/lib/export/filename";
import { downloadBlob } from "@/lib/utils";
import { workspaceInvalidated } from "@/lib/workspace-storage";

interface ExportContext {
  source: string;
  documentKey?: string;
  company?: string;
  roleTitle?: string;
  variantTitle?: string;
  suggest: boolean;
  unavailable?: boolean;
  packageRevision?: object;
  active?: boolean;
}

export function useResumeExport({
  source, documentKey, company, roleTitle, variantTitle, suggest, unavailable, packageRevision, active = true,
}: ExportContext) {
  const [previous, setPrevious] = useState<{ blob: Blob; name: string }>();
  React.useLayoutEffect(() => { setPrevious(undefined); }, [documentKey, active]);
  const [custom, setCustom] = useState<{ key?: string; name?: string; version?: string; generic?: boolean }>({});
  const edits = custom.key === documentKey ? custom : {};
  const suggestion = useMemo(() => suggest
    ? suggestedExportName(extractCandidateNameFromTypst(source), company, roleTitle)
    : "resume", [suggest, source, company, roleTitle]);
  const exportName = edits.generic ? "resume" : edits.name ?? suggestion;
  const versionLabel = edits.generic ? "" : edits.version ?? variantTitle ?? "";
  const filenames = exportFilenames(exportName, versionLabel);

  // Invalidate pending downloads on document switches, edits and unmounts.
  const generation = useMemo(
    () => ({ documentKey, source, unavailable, packageRevision, active, custom, company, roleTitle, variantTitle }),
    [documentKey, source, unavailable, packageRevision, active, custom, company, roleTitle, variantTitle]
  );
  const exportGeneration = useRef<typeof generation | null>(null);
  React.useLayoutEffect(() => {
    exportGeneration.current = generation;
    return () => { exportGeneration.current = null; };
  }, [generation]);
  const saveExport = (blob: Blob, format: keyof typeof filenames) => {
    if (!active || workspaceInvalidated() || generation !== exportGeneration.current) {
      throw new Error("The document changed during export. Review the current draft and try again.");
    }
    downloadBlob(blob, filenames[format]);
    if (format === "zip") setPrevious({ blob, name: filenames.zip });
  };

  const nameFields = (
    <div className="mb-2 grid grid-cols-[2fr_1fr] gap-2 text-xs border-b border-outline pb-3">
      <label className="min-w-0">File name
        <input id="export-name" name="export-name" data-testid="export-name" value={exportName} disabled={edits.generic}
          onChange={event => setCustom({ ...edits, key: documentKey, name: event.target.value })}
          className="mt-1 h-8 w-full rounded-md border border-outline bg-inset px-2 disabled:opacity-60" />
      </label>
      <label className="min-w-0">Version
        <input id="export-version" name="export-version" data-testid="export-version" value={versionLabel} disabled={edits.generic} placeholder="Optional"
          onChange={event => setCustom({ ...edits, key: documentKey, version: event.target.value })}
          className="mt-1 h-8 w-full rounded-md border border-outline bg-inset px-2 disabled:opacity-60" />
      </label>
      <label className="col-span-2 flex items-center gap-2">
        <input id="export-generic" name="export-generic" type="checkbox" data-testid="export-generic" checked={!!edits.generic}
          onChange={event => setCustom({ ...edits, key: documentKey, generic: event.target.checked })} />
        Use generic filenames
      </label>
      {active && previous && (
        <div className="col-span-2 min-w-0 border-t border-hairline pt-2">
          <button type="button" className="min-h-10 font-semibold text-primary underline"
            onClick={() => {
              if (!workspaceInvalidated()) downloadBlob(previous.blob, previous.name);
            }}>Download previous ZIP</button>
          <p className="break-all text-text-secondary">{previous.name}</p>
          <p>Exact copy from this session. Excludes later edits.</p>
        </div>
      )}
    </div>
  );
  return { nameFields, exportName, versionLabel, filenames, saveExport };
}
