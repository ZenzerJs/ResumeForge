"use client";

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useDeferredValue } from "react";
import { PaperNavigation } from "./paper-navigation";
import type { PaperTarget } from "@/lib/editor/paper-targets";
import { createPortal } from "react-dom";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { useGroupRef, usePanelRef, type Layout, type LayoutChangedMeta } from "react-resizable-panels";
import {
  parsePersistedLayout,
  serializeLayoutState,
  EDITOR_LAYOUT_STORAGE_KEY,
  DEFAULT_EDITOR_LAYOUT,
  getDesktopPanelLayout,
  MIN_PANEL_SIZES,
  TWO_PANE_EDITOR_LAYOUT,
} from "@/lib/editor/layout-persistence";
import { handleSaveShortcut } from "@/lib/editor/shortcut-handler";
import {
  Code2,
  Eye,
  Bot,
  Save,
  BookOpen,
  Check,
  Loader2,
  ShieldCheck,
  Sparkles,
  FileText,
  AlertTriangle,
  ArrowLeft,
  RotateCcw,
  Undo2,
  Redo2,
  LayoutTemplate,
  X,
  MoreHorizontal,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  isDocumentPatched,
  markDocumentAsPatched,
  stripPatchedDocumentMarker,
} from "@/lib/guardrail/policy";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { AppShell } from "@/components/design-system/app-shell";
import { LoadingRegion } from "@/components/design-system/loading-region";
import { clearDemoSamplesForPersonalResume, getDemoContextFromBrowser, initializeDemoSamples } from "@/lib/demo-client";
import { fetchDemoConfig, fetchSessionPayload } from "@/components/auth/session-user";
import {
  fetchEvidenceCached,
  fetchResumesCached,
  invalidateResumesCache,
} from "@/lib/client-cache";
import {
  hasPendingGuestDraftInStorage,
  isCustomGuestDraftSource,
} from "@/lib/auth/guest-migration-check";
import { EditorWorkspaceSkeleton } from "@/components/editor/editor-workspace-skeleton";
import { EditorStatusBanner } from "@/components/editor/editor-status-banner";
import { resolveDefaultEditorMode, createBlankResumeTypst, parseTypstToStructuredModel, serializeStructuredModelToTypst, legacyFormToResumeDocument } from "@/lib/editor/mode-utils";
import { defaultDesign } from "@/lib/editor/resume-design";
import { isResumeLayoutV2Enabled } from "@/lib/typst/resume-document";
import {
  buildLibraryHref,
  normalizeEditorModeParam,
  parseTailorReturnContext,
  type ApplicationAccountScope,
} from "@/lib/tailor/application-context";

import { exampleSource, examples } from "@/lib/editor/examples";
const COMPILE_DEBOUNCE_MS = 400;
const SOURCE_PERSIST_MS = 500;

import { ResumeFacts } from "@/lib/facts/types";
import { extractResumeFacts } from "@/lib/facts/extract";
import { resolveClientProviderConfig } from "@/lib/byok-vault";

import { ConfirmMasterDialog } from "./confirm-master-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const AiAssistantWindow = dynamic(
  () => import("./ai-assistant-window").then((m) => m.AiAssistantWindow),
  { ssr: false }
);

const CodeEditor = dynamic(() => import("./code-editor").then((m) => ({ default: m.CodeEditor })), {
  ssr: false,
});
const PreviewPanel = dynamic(
  () => import("./preview-panel").then((m) => ({ default: m.PreviewPanel })),
  { ssr: false }
);
const AiSidebar = dynamic(() => import("./ai-sidebar").then((m) => ({ default: m.AiSidebar })), {
  ssr: false,
});

export type DocumentType = "MASTER_RESUME" | "RESUME_VARIANT" | "LOCAL_FALLBACK";

export interface DocumentMetadata {
  type: DocumentType;
  title: string;
  id?: string;
}

export function getEditorBannerVisibility(params: {
  docMetadata: DocumentMetadata;
  source: string;
  isConversionBannerDismissed: boolean;
}): {
  showConversionFallbackBanner: boolean;
  showConversionAiBanner: boolean;
  showSampleResumeBanner: boolean;
} {
  const { docMetadata, source, isConversionBannerDismissed } = params;
  const isMaster = docMetadata.type === "MASTER_RESUME";
  const showConversionFallbackBanner =
    !isMaster &&
    !isConversionBannerDismissed &&
    source.includes("// @conversion-path: fallback");
  const showConversionAiBanner =
    !isMaster &&
    !isConversionBannerDismissed &&
    source.includes("// @conversion-path: ai");
  const showSampleResumeBanner =
    !isMaster &&
    docMetadata.title !== "Blank Resume" &&
    (docMetadata.title === "Starter Template" ||
      source.includes("alex.morgan@example.com") ||
      source.includes("// Synthetic sample. This is not a real person's resume or experience."));

  return {
    showConversionFallbackBanner,
    showConversionAiBanner,
    showSampleResumeBanner,
  };
}

const WORKSPACE_PANEL_TABS = [
  { id: "editor", label: "Editor", icon: Code2 },
  { id: "preview", label: "Preview", icon: Eye },
  { id: "ai", label: "AI", icon: Bot },
] as const;

type WorkspacePanelTab = (typeof WORKSPACE_PANEL_TABS)[number]["id"];

interface EditorPaneHosts {
  code: HTMLDivElement;
  preview: HTMLDivElement;
  ai: HTMLDivElement;
}

function PortalSlot({
  host,
  className,
  inert,
  "aria-hidden": ariaHidden,
}: {
  host: HTMLDivElement | null;
  className?: string;
  inert?: boolean;
  "aria-hidden"?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !host) return;
    container.appendChild(host);
    return () => {
      if (host.parentNode === container) {
        container.removeChild(host);
      }
    };
  }, [host]);
  return (
    <div
      ref={containerRef}
      className={className}
      inert={inert || undefined}
      aria-hidden={ariaHidden || undefined}
    />
  );
}

export function EditorWorkspace() {
  const searchParams = useSearchParams();
  const variantIdParam = searchParams.get("variantId");
  const resumeIdParam = searchParams.get("resumeId");

  const requested = searchParams.get("example");
  const example = !variantIdParam && !resumeIdParam && requested && Object.hasOwn(examples, requested)
    ? requested as keyof typeof examples : null;
  const storageKey = example ? "resumeforge_editor_example_" + example : "resumeforge_typst_source";
  const [source, setSource] = useState<string>("");
  const [baselineSource, setBaselineSource] = useState<string>("");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; line?: number; column?: number } | null>(null);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [paperTarget, setPaperTarget] = useState<PaperTarget | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspacePanelTab>("editor");
  const modeParam = normalizeEditorModeParam(searchParams.get("mode"));
  const hasExplicitModeRef = useRef<boolean>(modeParam !== null);
  const hasResolvedDocModeRef = useRef<boolean>(false);
  const [editorMode, setEditorMode] = useState<"code" | "visual">(() =>
    modeParam === "code" ? "code" : "visual"
  );
  const handleEditorModeChange = useCallback((nextMode: "code" | "visual") => {
    if(nextMode==="code")setPaperTarget(null);
    hasExplicitModeRef.current = true;
    setEditorMode(nextMode);
  }, []);
  useEffect(() => {
    if (modeParam === "visual" || modeParam === "code") {
      hasExplicitModeRef.current = true;
      setEditorMode(modeParam);
    }
  }, [modeParam]);
  const tabRefs = useRef<Record<WorkspacePanelTab, HTMLButtonElement | null>>({
    editor: null,
    preview: null,
    ai: null,
  });

  // Task 10.5: Typst Repair Assist active error context state
  const [repairContext, setRepairContext] = useState<{
    compileError: string;
    line?: number;
    column?: number;
    sourceExcerpt?: string;
  } | null>(null);

  const [isSavingMaster, setIsSavingMaster] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  // Task 9.3: Ctrl+S / Cmd+S save & instant recompile shortcut state
  const [showShortcutSaveToast, setShowShortcutSaveToast] = useState<boolean>(false);

  // Task 7.9: Save as Master + Revert & Undo safety state
  const [showSaveConfirm, setShowSaveConfirm] = useState<boolean>(false);
  const [pendingRevertDoc, setPendingRevertDoc] = useState<{
    id: string | null;
    title: string;
  } | null>(null);
  const [lastSnapshotId, setLastSnapshotId] = useState<string | null>(null);
  const [isUndoing, setIsUndoing] = useState<boolean>(false);
  const [undoSuccess, setUndoSuccess] = useState<boolean>(false);
  const [draftEvidenceFromMaster, setDraftEvidenceFromMaster] = useState<boolean>(false);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [accountScope, setAccountScope] = useState<ApplicationAccountScope>({
    userId: null,
    demoMode: false,
    scopeResolved: false,
  });
  const [evidenceExtractToast, setEvidenceExtractToast] = useState<string | null>(null);
  const [, setIsExtractingEvidence] = useState<boolean>(false);
  // Phase 11: Master Fact Snapshot state (strictly from frozen Master Resume + verified Evidence Bank)
  const [masterFacts, setMasterFacts] = useState<ResumeFacts | null>(null);
  const [hasAiPatchedBuffer, setHasAiPatchedBuffer] = useState<boolean>(false);

  // Task B1: Canonical Document Loading & Metadata State
  const [isLoadingDocument, setIsLoadingDocument] = useState<boolean>(true);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [docMetadata, setDocMetadata] = useState<DocumentMetadata>({
    type: "LOCAL_FALLBACK",
    title: "Local Workspace",
  });
  const [activeJobContext, setActiveJobContext] = useState<{
    jobId?: string;
    roleTitle?: string;
    extractedRequirements: {
      requiredSkills: string[];
      preferredSkills: string[];
      domainTerms: string[];
    };
  } | null>(null);

  // Task 9.1: PDF Conversion Path status banner dismissal state with sessionStorage persistence
  const [isConversionBannerDismissed, setIsConversionBannerDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (docMetadata.id && typeof window !== "undefined") {
      const isDismissed = sessionStorage.getItem(`resumeforge_dismissed_banner_${docMetadata.id}`);
      if (isDismissed === "true") {
        setIsConversionBannerDismissed(true);
      }
    }
  }, [docMetadata.id]);

  const handleDismissConversionBanner = () => {
    setIsConversionBannerDismissed(true);
    if (docMetadata.id && typeof window !== "undefined") {
      sessionStorage.setItem(`resumeforge_dismissed_banner_${docMetadata.id}`, "true");
    }
  };

  // Task 9.2: Resizable 3-pane layout state & imperatively controlled AI collapse
  // Restore localStorage sizes only after mount to avoid SSR/client hydration mismatch.
  const aiPanelRef = usePanelRef();
  const panelGroupRef = useGroupRef();
  const aiToolbarButtonRef = useRef<HTMLButtonElement>(null);
  const saveMasterBtnRef = useRef<HTMLButtonElement>(null);
  const mobileActionsTriggerRef = useRef<HTMLButtonElement>(null);
  const masterReturnFocusRef = useRef<HTMLElement | null>(null);
  const [layout, setLayout] = useState<Record<string, number>>(DEFAULT_EDITOR_LAYOUT.sizes);
  const [isAiCollapsed, setIsAiCollapsed] = useState<boolean>(DEFAULT_EDITOR_LAYOUT.isAiCollapsed);
  const [isAiPoppedOut, setIsAiPoppedOut] = useState<boolean>(false);
  const [isAiSheetOpen, setIsAiSheetOpen] = useState<boolean>(false);
  const [aiMode, setAiMode] = useState<"chat" | "tailor">("chat");
  const [isDesktop, setIsDesktop] = useState(true);
  const [isXlDesktop, setIsXlDesktop] = useState(true);
  const [hosts, setHosts] = useState<EditorPaneHosts | null>(null);
  const isDesktopRef = useRef<boolean>(true);
  const isXlDesktopRef = useRef<boolean>(true);
  const isAiCollapsedRef = useRef<boolean>(isAiCollapsed);
  const isAiPoppedOutRef = useRef<boolean>(isAiPoppedOut);

  useEffect(() => {
    const mqLg = window.matchMedia("(min-width: 1024px)");
    const mqXl = window.matchMedia("(min-width: 1280px)");
    const sync = () => {
      isDesktopRef.current = mqLg.matches;
      isXlDesktopRef.current = mqXl.matches;
      setIsDesktop(mqLg.matches);
      setIsXlDesktop(mqXl.matches);
      if (mqXl.matches || !mqLg.matches) {
        setIsAiSheetOpen(false);
      }
    };
    sync();
    mqLg.addEventListener("change", sync);
    mqXl.addEventListener("change", sync);
    return () => {
      mqLg.removeEventListener("change", sync);
      mqXl.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const makeHost = () => {
      const el = document.createElement("div");
      el.className = "h-full w-full min-h-0";
      return el;
    };
    let cancelled = false;
    void Promise.all([fetchDemoConfig(), fetchSessionPayload()]).then(([demoConfig, session]) => {
      if (cancelled) return;
      const demoMode = Boolean(demoConfig?.demoMode);
      setAccountScope({
        userId: session?.data?.id ?? null,
        demoMode,
        scopeResolved: true,
      });
      let savedLayout = null;
      let isPoppedOut = false;
      try {
        savedLayout = localStorage.getItem(EDITOR_LAYOUT_STORAGE_KEY);
        isPoppedOut = localStorage.getItem("resumeforge_ai_popped_out") === "true";
      } catch {
        // Storage is optional for the editor layout.
      }
      const persisted = parsePersistedLayout(savedLayout, demoMode);
      setLayout(persisted.sizes);
      setIsAiCollapsed(persisted.isAiCollapsed);
      isAiCollapsedRef.current = persisted.isAiCollapsed;
      setIsAiPoppedOut(isPoppedOut);
      isAiPoppedOutRef.current = isPoppedOut;
      setIsDemoMode(demoMode);
      setHosts({ code: makeHost(), preview: makeHost(), ai: makeHost() });
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    isAiCollapsedRef.current = isAiCollapsed;
  }, [isAiCollapsed]);

  useEffect(() => {
    isAiPoppedOutRef.current = isAiPoppedOut;
  }, [isAiPoppedOut]);

  const updateAiCollapsedState = useCallback((collapsed: boolean) => {
    setIsAiCollapsed(collapsed);
    isAiCollapsedRef.current = collapsed;
  }, []);

  const persistLayoutState = (sizes: Record<string, number>, collapsed: boolean) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        EDITOR_LAYOUT_STORAGE_KEY,
        serializeLayoutState(sizes, collapsed)
      );
    } catch {
      // ignore write errors
    }
  };

  const saveDesktopLayout = (sizes: Layout) => {
    if (!isXlDesktopRef.current) return;
    const collapsed = sizes["panel-ai"] === 0;
    setLayout(sizes);
    updateAiCollapsedState(collapsed);
    persistLayoutState(sizes, collapsed);
  };

  const handleLayoutChanged = (sizes: Layout, { isUserInteraction }: LayoutChangedMeta) => {
    if (isUserInteraction) saveDesktopLayout(sizes);
  };

  const handleLayoutReset = () => {
    // The library runs the double-click reset before this event handler.
    const sizes = panelGroupRef.current?.getLayout();
    if (sizes) saveDesktopLayout(sizes);
  };

  const setDockCollapsed = useCallback((collapsed: boolean, persist: boolean) => {
    const panel = aiPanelRef.current;
    const group = panelGroupRef.current;
    if (!panel || !group || panel.isCollapsed() === collapsed) return;

    let sizes = group.getLayout();
    if (collapsed) {
      // Keep the open widths so toggling the dock or reloading restores them.
      panel.collapse();
    } else {
      panel.resize(`${layout["panel-ai"] || DEFAULT_EDITOR_LAYOUT.sizes["panel-ai"]}%`);
      sizes = group.getLayout();
    }
    const isCollapsed = panel.isCollapsed();
    setLayout(sizes);
    updateAiCollapsedState(isCollapsed);
    if (persist) persistLayoutState(sizes, isCollapsed);
  }, [aiPanelRef, layout, panelGroupRef, updateAiCollapsedState]);

  const handleToggleAiPopOut = useCallback(() => {
    const next = !isAiPoppedOutRef.current;
    setIsAiPoppedOut(next);
    isAiPoppedOutRef.current = next;
    try {
      localStorage.setItem("resumeforge_ai_popped_out", String(next));
    } catch {
      // Storage is optional for the editor layout.
    }
    if (isXlDesktopRef.current) setDockCollapsed(next, false);
  }, [setDockCollapsed]);

  const toggleAiSidebarCollapse = () => {
    const panel = aiPanelRef.current;
    if (!panel) return;
    const collapsed = !panel.isCollapsed();
    if (collapsed) aiToolbarButtonRef.current?.focus();
    setDockCollapsed(collapsed, true);
  };

  // Load initial starter template fallback
  const loadStarterTemplate = useCallback(async () => {
    try {
      const res = await fetch("/templates/starter-resume.typ");
      if (res.ok) {
        const starter = parseTypstToStructuredModel(await res.text());
        starter.design = defaultDesign;
        starter.fontSize = "10.5pt";
        if (isResumeLayoutV2Enabled()) {
          const { renderResumeDocument } = await import("@/lib/typst/resume-document");
          return renderResumeDocument(legacyFormToResumeDocument(starter));
        }
        return serializeStructuredModelToTypst(starter);
      }
    } catch {
      // Fallback
    }
    return "// Starter Typst Resume\n#set page(paper: \"us-letter\")\n= My Resume\n";
  }, []);

  /**
   * Task B1: Canonical Loading Priority Algorithm
   * 1. variantId: fetch GET /api/variants/[id]
   * 2. resumeId: fetch GET /api/resumes/[id]
   * 3. no param: fetch GET /api/resumes to load canonical PostgreSQL master resume
   * 4. fallback: localStorage or starter template only when no DB record exists
   */
  const loadGeneration = useRef(0);

  const loadFrozenMasterSnapshot = useCallback(async (prefetchedResumesJson?: unknown) => {
    try {
      const demoConfig = await fetchDemoConfig();
      setIsDemoMode(Boolean(demoConfig?.demoMode));
      if (demoConfig?.demoMode) {
        const rawSnapshot = localStorage.getItem("resumeforge_demo_master_facts");
        setMasterFacts(rawSnapshot ? JSON.parse(rawSnapshot) as ResumeFacts : null);
        return;
      }

      let resumesJson: unknown = prefetchedResumesJson ?? null;
      const evidJsonPromise = fetchEvidenceCached<{ data?: Parameters<typeof extractResumeFacts>[1] }>().catch(() => null);

      if (!resumesJson) {
        resumesJson = await fetchResumesCached().catch(() => null);
      }

      const evidJson = await evidJsonPromise;

      const resumesList = Array.isArray((resumesJson as { data?: unknown[] })?.data) ? (resumesJson as { data: Array<{ isMaster?: boolean; typstSource?: string }> }).data : [];
      const frozenMaster = resumesList.find((r) => r.isMaster && r.typstSource);
      const verifiedEvidence = Array.isArray(evidJson?.data) ? evidJson.data : [];

      if (frozenMaster?.typstSource) {
        setMasterFacts(extractResumeFacts(frozenMaster.typstSource, verifiedEvidence));
      } else {
        setMasterFacts(null);
      }
    } catch {
      setMasterFacts(null);
    }
  }, []);

  const loadCanonicalDocument = useCallback(async () => {
    const generation = ++loadGeneration.current;
    const current = () => generation === loadGeneration.current;
    hasResolvedDocModeRef.current = false;
    setPaperTarget(null);
    setIsLoadingDocument(true);
    setDocumentError(null);
    const persistedAiPatched =
      typeof window !== "undefined" &&
      sessionStorage.getItem("resumeforge_ai_patched_buffer") === "true";
    setHasAiPatchedBuffer(persistedAiPatched);
    try {
      const demoConfig = await fetchDemoConfig();
      if (current()) {
        setIsDemoMode(Boolean(demoConfig?.demoMode));
      }
      if (!current()) return;
      if (example) {
        setSource(localStorage.getItem(storageKey) || exampleSource(example));
        setDocMetadata({type:"LOCAL_FALLBACK", title:examples[example]});
        setIsLoadingDocument(false);
        return;
      }
      if (demoConfig?.demoMode) {
        initializeDemoSamples();
        const personalSource = localStorage.getItem(storageKey);
        if (personalSource?.trim()) clearDemoSamplesForPersonalResume(personalSource);
        await loadFrozenMasterSnapshot();
        const localSource = localStorage.getItem(storageKey);
        if (current()) {
          if (localSource?.trim()) {
            setSource(localSource);
            setDocMetadata({
              type: "LOCAL_FALLBACK",
              title: localSource.includes("// Synthetic sample.") ? "Synthetic Sample Draft" : "Local Draft",
            });
          } else {
            const starter = await loadStarterTemplate();
            if (!current()) return;
            setSource(starter);
            setDocMetadata({ type: "LOCAL_FALLBACK", title: "Local Draft" });
            localStorage.setItem(storageKey, starter);
            localStorage.setItem("resumeforge_has_guest_draft", "true");
          }
          setIsLoadingDocument(false);
        }
        return;
      }
      // Priority 1: variantId param
      if (variantIdParam && variantIdParam.trim().length > 0) {
        void loadFrozenMasterSnapshot();
        const res = await fetch(`/api/variants/${variantIdParam.trim()}`);
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          if (!current()) return;
          setSource(json.data.typstContent);
          setDocMetadata({
            type: "RESUME_VARIANT",
            title: json.data.variantTitle || "Tailored Variant",
            id: json.data.id,
          });
          if (json.data.job?.extractedRequirements) {
            const reqs = json.data.job.extractedRequirements;
            setActiveJobContext({
              jobId: json.data.job.id,
              roleTitle: json.data.job.roleTitle || undefined,
              extractedRequirements: {
                requiredSkills: Array.isArray(reqs.requiredSkills) ? reqs.requiredSkills : [],
                preferredSkills: Array.isArray(reqs.preferredSkills) ? reqs.preferredSkills : [],
                domainTerms: Array.isArray(reqs.domainTerms) ? reqs.domainTerms : [],
              },
            });
          } else {
            setActiveJobContext(null);
          }
          setIsLoadingDocument(false);
          return;
        } else {
          if (!current()) return;
          setDocumentError(json.error || `ResumeVariant not found: ${variantIdParam}`);
          setIsLoadingDocument(false);
          return;
        }
      }

      // Priority 2: resumeId param
      if (resumeIdParam && resumeIdParam.trim().length > 0) {
        void loadFrozenMasterSnapshot();
        const res = await fetch(`/api/resumes/${resumeIdParam.trim()}`);
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          if (!current()) return;
          setSource(json.data.typstSource);
          setDocMetadata({
            type: json.data.isMaster ? "MASTER_RESUME" : "LOCAL_FALLBACK",
            title: json.data.title || (json.data.isMaster ? "Master Resume" : "Resume"),
            id: json.data.id,
          });
          setIsLoadingDocument(false);
          return;
        } else {
          if (!current()) return;
          setDocumentError(json.error || `Resume not found: ${resumeIdParam}`);
          setIsLoadingDocument(false);
          return;
        }
      }

      // Priority 3: No param -> fetch canonical PostgreSQL master resume & evidence in parallel
      const [json] = await Promise.all([
        fetchResumesCached<{
          success?: boolean;
          data?: Array<{ id: string; isMaster: boolean; title?: string; typstSource: string }>;
        }>(),
        fetchEvidenceCached().catch(() => null),
      ]);
      // Share the response with loadFrozenMasterSnapshot to avoid a duplicate fetch
      void loadFrozenMasterSnapshot(json && Array.isArray(json.data) ? json : { data: [] });
      if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
        if (!current()) return;
        const master = json.data.find((r) => r.isMaster) || json.data[0];
        setSource(master.typstSource);
        setDocMetadata({
          type: master.isMaster ? "MASTER_RESUME" : "LOCAL_FALLBACK",
          title: master.title || "Master Resume",
          id: master.id,
        });

        // Sync localStorage with DB master content only when no un-migrated guest draft is pending
        if (typeof window !== "undefined" && !hasPendingGuestDraftInStorage(localStorage)) {
          localStorage.setItem(storageKey, master.typstSource);
          localStorage.setItem("resumeforge_draft_migrated", "true");
          localStorage.removeItem("resumeforge_has_guest_draft");
        }
        setIsLoadingDocument(false);
        return;
      }
    } catch (err) {
      console.error("Database document fetch error:", err);
    }

    if (!current()) return;
    // Priority 4: Fallback to localStorage or starter template only when no DB record exists
    const savedLocal = typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;
    if (savedLocal && savedLocal.trim().length > 0) {
      setSource(savedLocal);
      setDocMetadata({
        type: "LOCAL_FALLBACK",
        title: "Local Draft",
      });
    } else {
      const starter = await loadStarterTemplate();
      if (!current()) return;
      setSource(starter);
      setDocMetadata({
        type: "LOCAL_FALLBACK",
        title: "Starter Template",
      });
    }

    setIsLoadingDocument(false);
  }, [example, storageKey, variantIdParam, resumeIdParam, loadStarterTemplate, loadFrozenMasterSnapshot]);

  useEffect(() => {
    if (isLoadingDocument) return;
    setBaselineSource(source);
    // Capture the loaded buffer once loading completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingDocument]);

  const baselineSourceRef = useRef<string>(baselineSource);
  baselineSourceRef.current = baselineSource;

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (sourceRef.current !== baselineSourceRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    void import("@/lib/typst/compiler").then(({ warmupTypstCompiler }) => {
      warmupTypstCompiler();
    });
  }, []);

  useEffect(() => {
    void loadCanonicalDocument();
    return () => {
      loadGeneration.current += 1;
    };
  }, [loadCanonicalDocument]);

  useEffect(() => {
    if (isLoadingDocument) {
      hasResolvedDocModeRef.current = false;
      return;
    }
    if (!source || hasExplicitModeRef.current || hasResolvedDocModeRef.current) return;
    hasResolvedDocModeRef.current = true;
    const nextMode = resolveDefaultEditorMode(source, null);
    setEditorMode((prev) => (prev === nextMode ? prev : nextMode));
  }, [isLoadingDocument, source]);

  useEffect(() => {
    const onGuestDraftMigrated = () => {
      void loadCanonicalDocument();
    };
    window.addEventListener("resumeforge:guest-draft-migrated", onGuestDraftMigrated);
    return () => {
      window.removeEventListener("resumeforge:guest-draft-migrated", onGuestDraftMigrated);
    };
  }, [loadCanonicalDocument]);

  const compileGeneration = useRef(0);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uiTimers = useRef<Set<number>>(new Set());

  const scheduleUiTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      uiTimers.current.delete(id);
      fn();
    }, ms);
    uiTimers.current.add(id);
  };

  useEffect(() => {
    const timers = uiTimers.current;
    return () => {
      if (persistTimer.current) {
        clearTimeout(persistTimer.current);
        persistTimer.current = null;
        if (typeof window !== "undefined" && sourceRef.current) {
          try {
            localStorage.setItem(storageKey, sourceRef.current);
          } catch {
            // Storage is optional.
          }
        }
      }
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, [storageKey]);

  const hasCompiledInitialRef = useRef(false);

  const runCompile = useCallback(async (codeToCompile: string) => {
    if (!codeToCompile || codeToCompile.trim().length === 0) return;
    if (isResumeLayoutV2Enabled() && codeToCompile.includes("// ResumeForge layout v2")) {
      compileGeneration.current += 1;
      setIsCompiling(false);
      setSvg(null);
      setError(null);
      return;
    }
    const generation = ++compileGeneration.current;
    setIsCompiling(true);

    const { compileTypstToSvg } = await import("@/lib/typst/compiler");
    const result = await compileTypstToSvg(codeToCompile, {
      callerId: "editor-workspace",
      mode: "live",
    });
    if (generation !== compileGeneration.current || ("superseded" in result && result.superseded)) {
      return;
    }

    setIsCompiling(false);

    if (result.success) {
      setSvg(result.svg);
      setError(null);
    } else {
      setError(result.error);
    }
  }, []);

  useEffect(() => {
    if (!source) return;
    if (isResumeLayoutV2Enabled() && source.includes("// ResumeForge layout v2")) {
      compileGeneration.current += 1;
      hasCompiledInitialRef.current = true;
      setIsCompiling(false);
      setSvg(null);
      setError(null);
      return;
    }
    const delayMs = hasCompiledInitialRef.current ? COMPILE_DEBOUNCE_MS : 0;
    const timer = window.setTimeout(() => {
      hasCompiledInitialRef.current = true;
      void runCompile(source);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [source, runCompile]);

  // Task 9.3: Ctrl+S / Cmd+S save & instant recompile handler
  const isSavingShortcutRef = useRef<boolean>(false);
  const shortcutToastTimerRef = useRef<number | null>(null);
  const sourceRef = useRef<string>(source);
  sourceRef.current = source;
  const deferredSource = useDeferredValue(source);

  const handleShortcutSave = useCallback(async () => {
    const currentSource = sourceRef.current;
    const isEditingVariant = Boolean(variantIdParam);
    const isSavedNonMasterDbDoc =
      !isDemoMode &&
      Boolean(accountScope.userId) &&
      Boolean(docMetadata.id) &&
      docMetadata.type !== "MASTER_RESUME" &&
      !isEditingVariant;

    if (typeof window !== "undefined") {
      if (!isEditingVariant) {
        localStorage.setItem(storageKey, currentSource);
      }
      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
        shortcutToastTimerRef.current = null;
      }
    }

    if (isSavedNonMasterDbDoc && docMetadata.id) {
      try {
        const res = await fetch(`/api/resumes/${encodeURIComponent(docMetadata.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ typstSource: currentSource }),
        });
        if (!res.ok) {
          const json = await res.json().catch(() => null);
          setDocumentError(json?.error || `Failed to save document (HTTP ${res.status}).`);
        }
      } catch {
        setDocumentError("Network error while saving document.");
      }
    }

    setShowShortcutSaveToast(true);

    await runCompile(currentSource);

    if (typeof window !== "undefined") {
      const timerId = window.setTimeout(() => {
        uiTimers.current.delete(timerId);
        shortcutToastTimerRef.current = null;
        setShowShortcutSaveToast(false);
      }, 2200);
      shortcutToastTimerRef.current = timerId;
      uiTimers.current.add(timerId);
    }
  }, [accountScope.userId, docMetadata.id, docMetadata.type, isDemoMode, runCompile, variantIdParam, storageKey]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      handleSaveShortcut({
        event: e,
        onSave: handleShortcutSave,
        isLockedRef: isSavingShortcutRef,
      }).catch(console.error);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleShortcutSave]);

  const history = useRef({ past: [] as string[], future: [] as string[], current: "" });
  const handleSourceChange = useCallback(
    (newVal: string) => {
      if (newVal === sourceRef.current) return;
      const stack = history.current;
      if (stack.current !== sourceRef.current) stack.past = [];
      stack.past = [...stack.past.slice(-39),sourceRef.current];
      stack.future = [];
      stack.current = newVal;
      setSource(newVal);
      if (typeof window === "undefined") return;
      if (example) {
        try { localStorage.setItem(storageKey,newVal); } catch { setDocumentError("Could not save this example in your browser."); }
        return;
      }
      clearDemoSamplesForPersonalResume(newVal);
      if (!accountScope.demoMode && accountScope.scopeResolved && !accountScope.userId) {
        if (isCustomGuestDraftSource(newVal)) {
          localStorage.setItem("resumeforge_has_guest_draft", "true");
          localStorage.removeItem("resumeforge_draft_migrated");
          localStorage.removeItem("resumeforge_migration_dismissed");
        }
      }
      if (persistTimer.current) clearTimeout(persistTimer.current);
      persistTimer.current = setTimeout(() => {
        persistTimer.current = null;
        localStorage.setItem(storageKey, newVal);
      }, SOURCE_PERSIST_MS);
    },
    [accountScope.demoMode, accountScope.scopeResolved, accountScope.userId, example, storageKey]
  );

  const travel = (back: boolean) => {
    const {past,future,current} = history.current;
    const next = (back ? past : future).at(-1);
    if (current !== sourceRef.current || next === undefined) return;
    handleSourceChange(next);
    history.current = {
      current:next,
      past:back ? past.slice(0,-1) : [...past,current],
      future:back ? [...future,current] : future.slice(0,-1),
    };
  };

  const handleStartBlankResume = useCallback(() => {
    history.current = { past: [], future: [], current: "" };
    const blankSource = createBlankResumeTypst();
    setHasAiPatchedBuffer(false);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("resumeforge_ai_patched_buffer");
      } catch {
        // ignore
      }
      if (persistTimer.current) {
        clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
      localStorage.setItem(storageKey, blankSource);
      localStorage.removeItem("resumeforge_has_guest_draft");
    }
    setDocMetadata({
      type: "LOCAL_FALLBACK",
      title: "Blank Resume",
    });
    hasResolvedDocModeRef.current = false;
    setSource(blankSource);
    setBaselineSource(blankSource);
    setSvg(null);
    setError(null);
  }, [storageKey]);

  const handleExpandAiPanel = useCallback(() => {
    if (isXlDesktopRef.current && isAiCollapsedRef.current && !isAiPoppedOutRef.current) {
      setDockCollapsed(false, false);
    } else if (isDesktopRef.current && !isXlDesktopRef.current) {
      setIsAiSheetOpen(true);
    }
    setActiveTab("ai");
  }, [setDockCollapsed]);

  const handleTriggerRepair = useCallback(
    (context: { compileError: string; line?: number; column?: number; sourceExcerpt?: string }) => {
      setRepairContext(context);
      handleExpandAiPanel();
    },
    [handleExpandAiPanel]
  );

  const handleTabListKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const currentIndex = WORKSPACE_PANEL_TABS.findIndex((t) => t.id === activeTab);
      if (currentIndex === -1) return;
      let nextIndex: number | null = null;
      if (e.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % WORKSPACE_PANEL_TABS.length;
      } else if (e.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + WORKSPACE_PANEL_TABS.length) % WORKSPACE_PANEL_TABS.length;
      } else if (e.key === "Home") {
        nextIndex = 0;
      } else if (e.key === "End") {
        nextIndex = WORKSPACE_PANEL_TABS.length - 1;
      }
      if (nextIndex === null) return;
      e.preventDefault();
      const nextTab = WORKSPACE_PANEL_TABS[nextIndex].id;
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    },
    [activeTab]
  );

  const handleApplyRepair = useCallback(
    (newSource: string) => {
      const patchedSource = markDocumentAsPatched(newSource);
      setHasAiPatchedBuffer(true);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem("resumeforge_ai_patched_buffer", "true");
        } catch {
          // ignore
        }
      }
      handleSourceChange(patchedSource);
      runCompile(patchedSource);
    },
    [runCompile, handleSourceChange]
  );

  const [pendingResetTemplate, setPendingResetTemplate] = useState<boolean>(false);

  const handleResetTemplate = useCallback(() => {
    setPendingResetTemplate(true);
  }, []);

  const handleCloseAiSheet = useCallback(() => {
    setIsAiSheetOpen(false);
  }, []);

  const handleDismissRepair = useCallback(() => {
    setRepairContext(null);
  }, []);

  const handleApplyLayout = useCallback(
    (nextSource: string, expectedBaseSource?: string) => {
      if (expectedBaseSource !== undefined && sourceRef.current !== expectedBaseSource) {
        return;
      }
      handleSourceChange(nextSource);
    },
    [handleSourceChange],
  );

  const performResetTemplate = async () => {
    setPendingResetTemplate(false);
    setHasAiPatchedBuffer(false);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("resumeforge_ai_patched_buffer");
      } catch {
        // ignore
      }
    }
    const starter = await loadStarterTemplate();
    if (docMetadata.type === "LOCAL_FALLBACK") {
      setDocMetadata({ type: "LOCAL_FALLBACK", title: "Starter Template" });
    }
    hasResolvedDocModeRef.current = false;
    handleSourceChange(starter);
  };

  const handleSaveAsMaster = () => {
    setDraftEvidenceFromMaster(false);
    setShowSaveConfirm(true);
  };

  const runEvidenceExtractAfterSave = async (typstSource: string) => {
    try {
      setIsExtractingEvidence(true);
      const providerConfig = await resolveClientProviderConfig();
      if (!providerConfig) {
        setEvidenceExtractToast("Configure an AI provider in Settings to draft Evidence Bank items.");
        scheduleUiTimer(() => setEvidenceExtractToast(null), 8000);
        return;
      }

      const res = await fetch("/api/ai/extract-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typstSource, providerConfig }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const n = json.data?.persist?.createdCount ?? 0;
        const dup = json.data?.persist?.skippedDuplicateDraftCount ?? 0;
        const ver = json.data?.persist?.skippedVerifiedCount ?? 0;

        const msg =
          n > 0
            ? `${n} draft evidence item${n === 1 ? "" : "s"} created — review in Library`
            : dup > 0 || ver > 0
            ? `No new items — ${dup} already drafted, ${ver} verified (edit in Library)`
            : "No extractable evidence found in this resume.";

        setEvidenceExtractToast(msg);
      } else {
        const detailsStr = json.details ? ` (${JSON.stringify(json.details)})` : "";
        setEvidenceExtractToast((json.error || "Evidence extract failed.") + detailsStr);
      }
      scheduleUiTimer(() => setEvidenceExtractToast(null), 8000);
    } catch (err) {
      console.error("Evidence extract failed:", err);
      setEvidenceExtractToast("Evidence extract failed.");
      scheduleUiTimer(() => setEvidenceExtractToast(null), 6000);
    } finally {
      setIsExtractingEvidence(false);
    }
  };

  const handleConfirmSaveAsMaster = async () => {
    if (!source || source.trim().length === 0) {
      const msg = "Resume source is still loading. Try saving again in a moment.";
      setDocumentError(msg);
      throw new Error(msg);
    }
    const shouldExtractEvidence = draftEvidenceFromMaster;
    const cleanMasterSource = stripPatchedDocumentMarker(source);
    try {
      setIsSavingMaster(true);
      setSaveSuccess(false);
      setDocumentError(null);

      const [demoConfig, sessionPayload] = await Promise.all([
        fetchDemoConfig(),
        fetchSessionPayload(),
      ]);
      const isDemo = Boolean(demoConfig?.demoMode);
      const isSignedIn = Boolean(sessionPayload?.data) && !sessionPayload?.guest;
      setIsDemoMode(isDemo);
      if (isDemo || !isSignedIn) {
        const demoContext = isDemo ? getDemoContextFromBrowser() : null;
        let guestEvidenceItems = demoContext?.evidenceItems || [];
        if (!isDemo && typeof window !== "undefined") {
          try {
            const raw = localStorage.getItem("resumeforge_guest_evidence");
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) guestEvidenceItems = parsed;
          } catch {
            guestEvidenceItems = [];
          }
        }
        const facts = extractResumeFacts(cleanMasterSource, guestEvidenceItems);
        localStorage.setItem(
          isDemo ? "resumeforge_demo_master_facts" : "resumeforge_guest_master_facts",
          JSON.stringify(facts)
        );
        localStorage.setItem(storageKey, cleanMasterSource);
        localStorage.setItem("resumeforge_has_guest_draft", "true");
        setMasterFacts(facts);
        setSource(cleanMasterSource);
        setBaselineSource(cleanMasterSource);
        setDocMetadata({
          type: "MASTER_RESUME",
          title: "Local Master Resume",
          id: isDemo ? "demo-local-master" : "guest-local-master",
        });
        setHasAiPatchedBuffer(false);
        sessionStorage.removeItem("resumeforge_ai_patched_buffer");
        setShowSaveConfirm(false);
        setSaveSuccess(true);
        scheduleUiTimer(() => setSaveSuccess(false), 3000);
        return;
      }

      const res = await fetch("/api/resumes/save-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: docMetadata.id,
          title: "Master Resume",
          typstSource: cleanMasterSource,
          confirmOverwrite: true,
        }),
      });

      const json = await res.json().catch(() => null);

      if (res.ok && json?.success) {
        invalidateResumesCache();
        setSaveSuccess(true);
        setSource(cleanMasterSource);
        setBaselineSource(cleanMasterSource);
        if (json.snapshotId) {
          setLastSnapshotId(json.snapshotId);
        }
        setDocMetadata({
          type: "MASTER_RESUME",
          title: "Master Resume",
          id: json.data?.id,
        });
        setHasAiPatchedBuffer(false);
        void loadFrozenMasterSnapshot();
        if (typeof window !== "undefined") {
          localStorage.setItem("resumeforge_draft_migrated", "true");
          localStorage.removeItem("resumeforge_has_guest_draft");
          sessionStorage.removeItem("resumeforge_ai_patched_buffer");
        }
        setShowSaveConfirm(false);
        scheduleUiTimer(() => setSaveSuccess(false), 3000);

        if (shouldExtractEvidence) {
          await runEvidenceExtractAfterSave(source);
        }
      } else {
        throw new Error(json?.error || `Failed to save Master Resume (HTTP ${res.status}).`);
      }
    } catch (err) {
      console.error("Failed to save master resume:", err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Failed to save Master Resume.";
      setDocumentError(msg);
      throw err instanceof Error ? err : new Error(msg);
    } finally {
      setIsSavingMaster(false);
    }
  };

  const handleRevertToMaster = () => {
    setPendingRevertDoc({
      id: docMetadata.id ?? null,
      title: docMetadata.title || "current document",
    });
  };

  const performRevertToMaster = async (expectedDocId: string | null) => {
    if ((docMetadata.id ?? null) !== expectedDocId) {
      setPendingRevertDoc(null);
      return;
    }
    await loadCanonicalDocument();
    setLastSnapshotId(null);
    setPendingRevertDoc(null);
  };

  const handleUndoOverwrite = async () => {
    if (!lastSnapshotId) return;
    try {
      setIsUndoing(true);
      const res = await fetch("/api/resumes/undo-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId: lastSnapshotId }),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        invalidateResumesCache();
        const restoredSource = json.data.typstSource;
        setSource(restoredSource);
        setBaselineSource(restoredSource);
        if (typeof window !== "undefined") {
          localStorage.setItem(storageKey, restoredSource);
        }
        setLastSnapshotId(null);
        setUndoSuccess(true);
        scheduleUiTimer(() => setUndoSuccess(false), 3000);
      }
    } catch (err) {
      console.error("Failed to undo master overwrite:", err);
    } finally {
      setIsUndoing(false);
    }
  };

  const {
    showConversionFallbackBanner,
    showConversionAiBanner,
    showSampleResumeBanner,
  } = getEditorBannerVisibility({
    docMetadata,
    source,
    isConversionBannerDismissed,
  });

  const tailorReturnContext = useMemo(
    () =>
      parseTailorReturnContext(searchParams, {
        scope: accountScope,
        overrides: {
          variantId:
            variantIdParam ??
            (docMetadata.type === "RESUME_VARIANT" ? docMetadata.id ?? null : null),
          resumeId:
            resumeIdParam ??
            (!variantIdParam && docMetadata.type === "MASTER_RESUME" ? docMetadata.id ?? null : null),
          mode: normalizeEditorModeParam(searchParams.get("mode")),
        },
      }),
    [searchParams, accountScope, variantIdParam, resumeIdParam, docMetadata.type, docMetadata.id]
  );

  // Hydrate linked job requirements when opened from Tailor without a variant job payload
  useEffect(() => {
    const targetJobId = tailorReturnContext?.jobId;
    if (!targetJobId) return;
    if (activeJobContext?.jobId === targetJobId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(targetJobId)}`);
        if (!res.ok || cancelled) return;
        const json = await res.json();
        if (cancelled || !json?.success || !json?.data) return;
        const reqs = json.data.extractedRequirements;
        if (!reqs || typeof reqs !== "object") return;
        setActiveJobContext({
          jobId: json.data.id,
          roleTitle: json.data.roleTitle || undefined,
          extractedRequirements: {
            requiredSkills: Array.isArray(reqs.requiredSkills) ? reqs.requiredSkills : [],
            preferredSkills: Array.isArray(reqs.preferredSkills) ? reqs.preferredSkills : [],
            domainTerms: Array.isArray(reqs.domainTerms) ? reqs.domainTerms : [],
          },
        });
      } catch {
        // Non-blocking: editor remains usable without job metadata
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tailorReturnContext?.jobId, activeJobContext?.jobId]);

  return (
    <AppShell
      variant="editor"
      isCompiling={isCompiling}
      badge={
          <div className="flex min-w-0 items-center gap-2" data-testid="document-type-badge">
            {docMetadata.type === "MASTER_RESUME" && (
              <span
                data-testid="doc-badge-master"
                className="flex min-w-0 max-w-full items-center gap-2 text-[15px] font-semibold text-foreground [&_svg]:text-primary [&_svg]:size-4"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate max-w-[180px] sm:max-w-none">Master Resume</span>
              </span>
            )}
            {docMetadata.type === "RESUME_VARIANT" && (
              <span
                data-testid="doc-badge-variant"
                className="flex min-w-0 max-w-full items-center gap-2 text-[15px] font-semibold text-foreground [&_svg]:text-primary [&_svg]:size-4"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-status-info" />
                <span className="truncate max-w-[180px] sm:max-w-none">
                  Tailored Variant ({docMetadata.title})
                </span>
              </span>
            )}
            {docMetadata.type === "LOCAL_FALLBACK" && (
              <span
                data-testid="doc-badge-fallback"
                className="flex min-w-0 max-w-full items-center gap-2 text-[15px] font-semibold text-foreground [&_svg]:text-primary [&_svg]:size-4"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                <span className="truncate max-w-[180px] sm:max-w-none">{docMetadata.title}</span>
              </span>
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {tailorReturnContext && (
              <Link
                href={tailorReturnContext.href}
                onClick={() => {
                  if (persistTimer.current) {
                    clearTimeout(persistTimer.current);
                    persistTimer.current = null;
                  }
                  if (typeof window !== "undefined" && sourceRef.current) {
                    try {
                      localStorage.setItem(storageKey, sourceRef.current);
                    } catch {
                      // Storage is optional.
                    }
                  }
                }}
                data-testid="editor-back-to-tailor-link"
                title={tailorReturnContext.label}
                className={cn(
                  buttonVariants({ size: "sm", variant: "outline" }),
                  "min-h-10 xl:min-h-0 xl:h-7 px-2.5 text-xs border-outline/70 bg-transparent text-text-secondary hover:bg-elevated hover:text-foreground gap-1.5 max-w-[240px] focus-visible:ring-2 focus-visible:ring-ring"
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tailorReturnContext.label}</span>
              </Link>
            )}
            {showShortcutSaveToast && (
              <div
                data-testid="shortcut-save-toast"
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-0.5 bg-elevated border text-foreground text-xs font-semibold rounded transition-colors",
                  error ? "border-status-warning/60" : "border-status-success/60"
                )}
              >
                {error ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-status-warning" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5 text-status-success" aria-hidden="true" />
                )}
                <span>
                  {error
                    ? "Draft Saved — Fix syntax error to update preview"
                    : "Draft Saved & Recompiled"}
                </span>
              </div>
            )}
            {example ? <Link className="text-sm font-semibold text-primary" href="/editor">Back to draft</Link> : <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRevertToMaster}
              data-testid="revert-to-master-btn"
              className="hidden lg:inline-flex min-h-10 xl:min-h-0 xl:h-7 px-2.5 text-xs border-outline/70 bg-transparent text-text-secondary hover:bg-elevated hover:text-foreground gap-1.5 focus-visible:ring-2 focus-visible:ring-ring"
              title="Discard unsaved live buffer changes and reload persisted Master Resume"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Revert<span className="hidden sm:inline"> to Master</span>
              </span>
            </Button>

            <Button
              ref={saveMasterBtnRef}
              type="button"
              size="sm"
              onClick={() => {
                masterReturnFocusRef.current = saveMasterBtnRef.current;
                handleSaveAsMaster();
              }}
              disabled={isSavingMaster || isLoadingDocument}
              data-testid="save-as-master-btn"
              aria-label={saveSuccess ? "Saved as Master!" : "Save as Master Resume"}
              className={cn(
                "inline-flex min-h-10 xl:min-h-0 xl:h-7 px-2.5 sm:px-3 text-xs font-semibold gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                saveSuccess
                  ? "bg-status-success text-secondary-foreground hover:bg-status-success/90"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              )}
            >
              {isSavingMaster ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : saveSuccess ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {saveSuccess ? (
                <span>
                  Saved<span className="hidden sm:inline"> as Master!</span>
                </span>
              ) : (
                <span>
                  Save<span className="hidden sm:inline"> as Master Resume</span>
                </span>
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={mobileActionsTriggerRef}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Resume actions"
                  data-testid="editor-mobile-actions-trigger"
                  className="lg:hidden min-h-10 px-2.5 text-xs border-outline/70 bg-transparent text-text-secondary hover:bg-elevated hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[12rem] border-control bg-elevated text-foreground">
                <DropdownMenuItem
                  data-testid="mobile-save-as-master"
                  disabled={isSavingMaster || isLoadingDocument}
                  onSelect={() => {
                    masterReturnFocusRef.current = mobileActionsTriggerRef.current;
                    handleSaveAsMaster();
                  }}
                  className="min-h-10 gap-2 text-sm"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {saveSuccess ? "Saved as Master!" : "Save as Master Resume"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid="mobile-revert-to-master"
                  onSelect={() => handleRevertToMaster()}
                  className="min-h-10 gap-2 text-sm"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Revert to Master
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </>}
            <Button
              ref={aiToolbarButtonRef}
              type="button"
              size="sm"
              variant="outline"
              disabled={!hosts}
              aria-expanded={isXlDesktop ? isAiPoppedOut || !isAiCollapsed : isAiSheetOpen}
              onClick={() => {
                if (!isXlDesktop) {
                  setIsAiSheetOpen((prev) => !prev);
                } else if (isAiPoppedOut) {
                  handleToggleAiPopOut();
                } else if (isAiCollapsed) {
                  toggleAiSidebarCollapse();
                } else {
                  handleToggleAiPopOut();
                }
              }}
              data-testid={
                !isXlDesktop
                  ? isAiSheetOpen
                    ? "toggle-ai-assistant-btn"
                    : "expand-ai-sidebar-btn"
                  : isAiCollapsed
                    ? "expand-ai-sidebar-btn"
                    : "toggle-ai-assistant-btn"
              }
              className={cn(
                "h-7 shrink-0 gap-1.5 px-2.5 text-xs hidden lg:inline-flex transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                (isXlDesktop ? isAiPoppedOut || !isAiCollapsed : isAiSheetOpen)
                  ? "border-primary/60 bg-primary/15 text-primary hover:bg-primary/20"
                  : "border-outline/70 bg-elevated text-text-secondary hover:bg-muted hover:text-foreground"
              )}
              title={
                !isXlDesktop
                  ? isAiSheetOpen
                    ? "Close AI Assistant"
                    : "Open AI Assistant"
                  : isAiPoppedOut
                    ? "AI Assistant is popped out in floating window (Click to dock)"
                    : isAiCollapsed
                      ? "Expand AI Assistant"
                      : "Pop out AI Assistant into floating window"
              }
            >
              <Bot className="h-3.5 w-3.5 text-primary" />
              <span>AI Assistant</span>
              {isXlDesktop && isAiPoppedOut && (
                <span className="text-xs bg-primary/20 px-1 py-0.5 rounded font-mono text-primary">
                  POP-OUT
                </span>
              )}
            </Button>
          </div>
        }
      >

      {/* Task B1: Explicit Loading & Recoverable Error States */}
      <h1 className="sr-only">Resume Editor</h1>
      {isLoadingDocument && (
        <LoadingRegion
          data-testid="editor-loading-state"
          className="absolute inset-0 z-30"
          label="Loading document"
        >
          <EditorWorkspaceSkeleton showNav={false} announce={false} className="h-full max-h-none" />
        </LoadingRegion>
      )}

      <div data-testid="editor-banner-slot" className="shrink-0">
        <div
          data-testid="editor-live-region-assertive"
          aria-live="assertive"
          aria-relevant="additions text"
        >
          {documentError && (
            <EditorStatusBanner
              variant="error"
              data-testid="editor-error-state"
              icon={<AlertTriangle className="h-3.5 w-3.5 shrink-0 text-status-danger" aria-hidden="true" />}
              action={
                <button
                  type="button"
                  onClick={() => setDocumentError(null)}
                  className="px-2.5 py-0.5 bg-status-danger/15 hover:bg-status-danger/25 text-foreground border border-status-danger/30 rounded text-xs font-medium transition"
                >
                  Dismiss Error
                </button>
              }
            >
              {documentError}
            </EditorStatusBanner>
          )}
        </div>

        <div
          data-testid="editor-live-region-polite"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {/* Task 9.1: PDF Conversion Status Banners (suppressed on frozen Master Resume) */}
          {showConversionFallbackBanner && (
            <EditorStatusBanner
              variant="warning"
              data-testid="pdf-conversion-fallback-banner"
              icon={<AlertTriangle className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
              action={
                <button
                  type="button"
                  onClick={handleDismissConversionBanner}
                  aria-label="Dismiss conversion banner"
                  className="p-1 text-primary/80 hover:text-foreground transition inline-flex items-center justify-center rounded"
                  title="Dismiss banner"
                  data-testid="dismiss-conversion-banner-btn"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              }
            >
              AI conversion unavailable — used basic formatting
            </EditorStatusBanner>
          )}

          {showConversionAiBanner && (
            <EditorStatusBanner
              variant="success"
              data-testid="pdf-conversion-ai-banner"
              icon={<Sparkles className="h-3.5 w-3.5 shrink-0 text-status-success-soft" aria-hidden="true" />}
              action={
                <button
                  type="button"
                  onClick={handleDismissConversionBanner}
                  aria-label="Dismiss conversion banner"
                  className="p-1 text-status-success-soft hover:text-foreground transition inline-flex items-center justify-center rounded"
                  title="Dismiss banner"
                  data-testid="dismiss-conversion-banner-btn"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              }
            >
              AI-Converted Draft — Converted using BYOK AI provider
            </EditorStatusBanner>
          )}

          {/* Task 7.9: Undo Overwrite Notification Banner */}
          {lastSnapshotId && (
            <EditorStatusBanner
              variant="warning"
              className="text-foreground"
              data-testid="undo-overwrite-banner"
              icon={<ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />}
              action={
                <button
                  type="button"
                  onClick={handleUndoOverwrite}
                  disabled={isUndoing}
                  data-testid="undo-overwrite-btn"
                  className="flex items-center gap-1.5 px-2.5 py-0.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-xs font-semibold transition"
                >
                  {isUndoing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Undo Overwrite
                </button>
              }
            >
              Master Resume overwritten. A pre-save snapshot was saved to database history.
            </EditorStatusBanner>
          )}

          {undoSuccess && (
            <EditorStatusBanner
              variant="success"
              data-testid="undo-success-banner"
              icon={<Check className="h-3.5 w-3.5 text-status-success-soft" aria-hidden="true" />}
            >
              Restored Master Resume to pre-overwrite snapshot!
            </EditorStatusBanner>
          )}

          {evidenceExtractToast && (
            <EditorStatusBanner
              variant="info"
              data-testid="evidence-extract-toast"
              icon={<BookOpen className="h-3.5 w-3.5 text-status-success-soft shrink-0" aria-hidden="true" />}
              action={
                evidenceExtractToast.includes("Library") ? (
                  <Link
                    href={buildLibraryHref({
                      from: tailorReturnContext?.from ?? null,
                      jobId: tailorReturnContext?.jobId ?? null,
                      tab: tailorReturnContext?.tab ?? null,
                      variantId:
                        variantIdParam ??
                        (docMetadata.type === "RESUME_VARIANT" ? docMetadata.id ?? null : null),
                      resumeId:
                        resumeIdParam ??
                        (!variantIdParam && docMetadata.type === "MASTER_RESUME"
                          ? docMetadata.id ?? null
                          : null),
                      mode: normalizeEditorModeParam(searchParams.get("mode")),
                    })}
                    className="ml-auto text-status-success-soft underline underline-offset-2 hover:text-foreground"
                  >
                    Open Library
                  </Link>
                ) : undefined
              }
            >
              {evidenceExtractToast}
            </EditorStatusBanner>
          )}
        </div>
      </div>

      {/* Phase 11: Confirm-Before-Master Fact Freezing Dialog */}
      <ConfirmMasterDialog
        open={showSaveConfirm}
        onOpenChange={(open) => {
          setShowSaveConfirm(open);
          if (!open) {
            setDraftEvidenceFromMaster(false);
          }
        }}
        typstSource={source}
        priorSource={baselineSource}
        title={docMetadata.title}
        onConfirm={handleConfirmSaveAsMaster}
        isSaving={isSavingMaster}
        draftEvidence={draftEvidenceFromMaster}
        onDraftEvidenceChange={setDraftEvidenceFromMaster}
        showDraftEvidence={!isDemoMode}
        returnFocusRef={masterReturnFocusRef}
      />

      {/* Main Workspace Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden bg-canvas">
        {/* Desktop Resizable Layout (2-pane at >= lg, 3-pane at >= xl) vs Mobile/Tablet Tabbed View (< lg) */}
        {isDesktop ? (
          hosts ? (
            <ResizablePanelGroup
              key={isXlDesktop ? "3-pane" : "2-pane"}
              id="editor-resizable-panel-group"
              orientation="horizontal"
              groupRef={panelGroupRef}
              defaultLayout={
                isXlDesktop
                  ? getDesktopPanelLayout(layout, isAiCollapsed || isAiPoppedOut)
                  : TWO_PANE_EDITOR_LAYOUT
              }
              onLayoutChanged={handleLayoutChanged}
              className="hidden lg:flex h-full w-full"
              data-testid="editor-resizable-panel-group"
            >
              {/* Panel 1: CodeMirror Editor */}
              <ResizablePanel
                id="panel-code"
                defaultSize={`${isXlDesktop ? DEFAULT_EDITOR_LAYOUT.sizes["panel-code"] : TWO_PANE_EDITOR_LAYOUT["panel-code"]}%`}
                minSize={`${MIN_PANEL_SIZES["panel-code"]}%`}
                className="h-full overflow-hidden"
                data-testid="panel-code"
              >
                <PortalSlot host={hosts.code} className="h-full min-h-0" />
              </ResizablePanel>

              <ResizableHandle
                withHandle
                aria-label="Resize editor and preview panes"
                onDoubleClick={handleLayoutReset}
              />

              {/* Panel 2: Live Preview */}
              <ResizablePanel
                id="panel-preview"
                defaultSize={`${isXlDesktop ? DEFAULT_EDITOR_LAYOUT.sizes["panel-preview"] : TWO_PANE_EDITOR_LAYOUT["panel-preview"]}%`}
                minSize={`${MIN_PANEL_SIZES["panel-preview"]}%`}
                className="h-full overflow-hidden"
                data-testid="panel-preview"
              >
                <PortalSlot host={hosts.preview} className="h-full min-h-0" />
              </ResizablePanel>

              {isXlDesktop && (
                <>
                  <ResizableHandle
                    withHandle
                    disabled={isAiPoppedOut}
                    aria-label="Resize preview and AI assistant panes"
                    onDoubleClick={handleLayoutReset}
                  />

                  {/* Panel 3: AI Sidebar (Collapsible, >= xl) */}
                  <ResizablePanel
                    id="panel-ai"
                    panelRef={aiPanelRef}
                    defaultSize={`${DEFAULT_EDITOR_LAYOUT.sizes["panel-ai"]}%`}
                    minSize={`${MIN_PANEL_SIZES["panel-ai"]}%`}
                    collapsible
                    collapsed={isAiCollapsed || isAiPoppedOut}
                    className="h-full overflow-hidden"
                    data-testid="panel-ai"
                  >
                    {!isAiPoppedOut ? (
                      <PortalSlot
                        host={hosts.ai}
                        className={cn("h-full min-h-0", isAiCollapsed && "invisible")}
                        inert={isAiCollapsed}
                        aria-hidden={isAiCollapsed}
                      />
                    ) : (
                      <div className="h-full min-h-0" />
                    )}
                  </ResizablePanel>
                </>
              )}
            </ResizablePanelGroup>
          ) : (
            <div
              className="hidden lg:flex h-full w-full"
              data-testid="editor-resizable-panel-group-placeholder"
              aria-hidden
            />
          )
        ) : (
          <div className="flex h-full w-full flex-col lg:hidden" data-testid="editor-mobile-tabs">
            <div className="flex shrink-0 items-center border-b border-outline/70 bg-panel px-2 py-1">
              <div
                role="tablist"
                aria-label="Workspace panels"
                onKeyDown={handleTabListKeyDown}
                className="grid w-full grid-cols-3 gap-1 rounded-[6px] border border-outline/70 bg-inset p-0.5 sm:inline-flex sm:w-auto"
              >
                {WORKSPACE_PANEL_TABS.map(({ id, label, icon: Icon }) => {
                  const selected = activeTab === id;
                  return (
                    <button
                      key={id}
                      ref={(el) => {
                        tabRefs.current[id] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`workspace-tab-${id}`}
                      aria-selected={selected}
                      aria-controls={`workspace-tabpanel-${id}`}
                      tabIndex={selected ? 0 : -1}
                      data-state={selected ? "active" : "inactive"}
                      data-testid={`editor-tab-${id}`}
                      onClick={() => setActiveTab(id)}
                      className={cn(
                        "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[4px] px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8",
                        selected
                          ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                          : "font-medium text-text-secondary hover:bg-elevated/60 hover:text-foreground"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeTab === "editor" && editorMode === "code" && (
              <div
                data-testid="mobile-editor-orientation-bar"
                className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-outline/70 bg-inset px-3 py-2 text-xs"
              >
                <span className="min-w-0 truncate text-text-secondary">
                  Editing <strong className="font-semibold text-foreground">{docMetadata.title}</strong> (Typst source)
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="mobile-orientation-preview-btn"
                    onClick={() => setActiveTab("preview")}
                    className="inline-flex min-h-8 items-center rounded border border-primary/40 bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Preview Resume
                  </button>
                  <button
                    type="button"
                    data-testid="mobile-orientation-visual-btn"
                    onClick={() => handleEditorModeChange("visual")}
                    className="inline-flex min-h-8 items-center rounded border border-outline/70 bg-elevated px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Visual Form
                  </button>
                </div>
              </div>
            )}

            <div
              role="tabpanel"
              id="workspace-tabpanel-editor"
              aria-labelledby="workspace-tab-editor"
              hidden={activeTab !== "editor"}
              tabIndex={activeTab === "editor" ? 0 : -1}
              className={cn(
                "min-h-0 flex-1 overflow-hidden focus-visible:outline-none",
                activeTab !== "editor" && "hidden"
              )}
            >
              <PortalSlot host={hosts?.code ?? null} className="h-full w-full overflow-hidden" />
            </div>
            <div
              role="tabpanel"
              id="workspace-tabpanel-preview"
              aria-labelledby="workspace-tab-preview"
              hidden={activeTab !== "preview"}
              tabIndex={activeTab === "preview" ? 0 : -1}
              className={cn(
                "min-h-0 flex-1 overflow-hidden focus-visible:outline-none",
                activeTab !== "preview" && "hidden"
              )}
            >
              <PortalSlot host={hosts?.preview ?? null} className="h-full w-full overflow-hidden" />
            </div>
            <div
              role="tabpanel"
              id="workspace-tabpanel-ai"
              aria-labelledby="workspace-tab-ai"
              hidden={activeTab !== "ai"}
              tabIndex={activeTab === "ai" ? 0 : -1}
              className={cn(
                "min-h-0 flex-1 overflow-hidden focus-visible:outline-none",
                activeTab !== "ai" && "hidden"
              )}
            >
              <PortalSlot host={hosts?.ai ?? null} className="h-full w-full overflow-hidden" />
            </div>
          </div>
        )}
      </div>

      {/* AI Assistant Drawer (lg 1024px–1279px two-pane layout) */}
      {isDesktop && !isXlDesktop && hosts && (
        <Sheet open={isAiSheetOpen} onOpenChange={setIsAiSheetOpen}>
          <SheetContent
            side="right"
            data-testid="editor-ai-sheet"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              aiToolbarButtonRef.current?.focus();
            }}
            className="flex w-[400px] flex-col border-l border-outline bg-panel p-0 sm:max-w-[420px]"
          >
            <SheetTitle className="sr-only">AI Assistant</SheetTitle>
            <SheetDescription className="sr-only">
              AI Chat and Tailor Assistant
            </SheetDescription>
            <PortalSlot host={hosts.ai} className="h-full min-h-0 flex-1" />
          </SheetContent>
        </Sheet>
      )}

      {/* Floating Portaled AI Assistant Window (desktop >=1280px only) */}
      {isXlDesktop && isAiPoppedOut && hosts && (
        <AiAssistantWindow
          open={isAiPoppedOut}
          onDock={() => {
            setIsAiPoppedOut(false);
            isAiPoppedOutRef.current = false;
            if (typeof window !== "undefined") {
              try {
                localStorage.setItem("resumeforge_ai_popped_out", "false");
              } catch {
                // ignore
              }
            }
            if (isXlDesktopRef.current) {
              setDockCollapsed(false, false);
            }
            window.requestAnimationFrame(() => aiToolbarButtonRef.current?.focus());
          }}
          onOpenChange={(open) => {
            setIsAiPoppedOut(open);
            isAiPoppedOutRef.current = open;
            if (typeof window !== "undefined") {
              try {
                localStorage.setItem("resumeforge_ai_popped_out", String(open));
              } catch {
                // ignore
              }
            }
            if (!open && isXlDesktopRef.current) {
              setDockCollapsed(false, false);
              window.requestAnimationFrame(() => aiToolbarButtonRef.current?.focus());
            }
          }}
          title={aiMode === "chat" ? "AI Chat" : "AI Tailor"}
        >
          <PortalSlot host={hosts.ai} className="h-full w-full" />
        </AiAssistantWindow>
      )}

      {/* Persistent pane portals preserve CodeMirror selection/undo and AI state across tabs and resizes */}
      {hosts &&
        createPortal(
          <div className="flex h-full min-h-0 flex-col">
            {showSampleResumeBanner && !example && (
              <div
                data-testid="sample-resume-banner"
                className="order-last flex shrink-0 items-center justify-between gap-2 border-t border-hairline bg-panel px-3 py-1 text-xs text-foreground"
              >
                <span className="text-text-secondary">Fictional sample</span>
                <button
                  type="button"
                  onClick={handleStartBlankResume}
                  data-testid="start-blank-resume-btn"
                  className="shrink-0 rounded border border-primary/40 bg-elevated px-2 py-0.5 text-xs font-semibold text-foreground hover:bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Start Blank Resume
                </button>
              </div>
            )}
            <div className="order-1 flex shrink-0 items-center justify-between gap-1 border-t border-hairline bg-panel px-3 py-1">
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-1.5 py-0.5 text-xs font-semibold text-primary"><LayoutTemplate size={14}/> Try examples</DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {Object.entries(examples).map(([key,title])=><DropdownMenuItem asChild key={key}>
                    <a href={"/editor?example="+key} target="_blank" rel="noopener noreferrer">{title}</a>
                  </DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
              {example && <button type="button" className="text-xs text-text-secondary" onClick={()=>handleSourceChange(exampleSource(example))}>Reset sample</button>}
              {editorMode === "visual" && <div className="flex gap-0.5">
                {([["Undo",Undo2,"past"],["Redo",Redo2,"future"]] as const).map(([name,Icon,dir]) =>
                  <button type="button" key={name} title={name} aria-label={name} className="p-1 text-text-secondary hover:text-primary disabled:opacity-30"
                    disabled={history.current.current!==source || !history.current[dir].length}
                    onClick={()=>travel(dir==="past")}><Icon size={15}/></button>)}
              </div>}
            </div>
            <div className="min-h-0 flex-1">
              <PaperNavigation.Provider value={paperTarget}>
              <CodeEditor
                value={source}
                onChange={handleSourceChange}
                mode={editorMode}
                onModeChange={handleEditorModeChange}
              />
              </PaperNavigation.Provider>
            </div>
          </div>,
          hosts.code
        )}
      {hosts &&
        createPortal(
          <PreviewPanel
            onEditTarget={target => {
              handleEditorModeChange("visual");
              setActiveTab("editor");
              setPaperTarget({...target});
            }}
            svg={svg}
            error={error}
            source={deferredSource}
            liveSourceRef={sourceRef}
            isCompiling={isCompiling}
            masterFacts={masterFacts}
            extractedRequirements={activeJobContext?.extractedRequirements}
            roleTitle={activeJobContext?.roleTitle}
            allowUnfrozenMasterSelfExport={
              docMetadata.type === "MASTER_RESUME" ||
              (docMetadata.type === "LOCAL_FALLBACK" &&
                !hasAiPatchedBuffer &&
                !isDocumentPatched(deferredSource))
            }
            onApplyLayout={handleApplyLayout}
            onResetTemplate={handleResetTemplate}
            onTriggerRepair={handleTriggerRepair}
          />,
          hosts.preview
        )}
      {hosts &&
        createPortal(
          <AiSidebar
            source={deferredSource}
            isPublicDemo={isDemoMode}
            onApplyToBuffer={handleApplyRepair}
            isCollapsed={isXlDesktop ? (isAiPoppedOut ? false : isAiCollapsed) : false}
            isPoppedOut={isXlDesktop ? isAiPoppedOut : false}
            onPopOut={isXlDesktop ? handleToggleAiPopOut : undefined}
            masterFacts={masterFacts}
            onToggleCollapse={
              isXlDesktop && !isAiPoppedOut
                ? toggleAiSidebarCollapse
                : isDesktop && !isXlDesktop
                  ? handleCloseAiSheet
                  : undefined
            }
            repairContext={repairContext}
            onDismissRepair={handleDismissRepair}
            onModeChange={setAiMode}
            onRequestExpand={handleExpandAiPanel}
          />,
          hosts.ai
        )}

      <ConfirmDialog
        open={Boolean(pendingRevertDoc)}
        onOpenChange={(open) => {
          if (!open) setPendingRevertDoc(null);
        }}
        title="Revert to Master Resume"
        description={
          pendingRevertDoc
            ? `Revert "${pendingRevertDoc.title}" to the persisted Master Resume? Any unsaved edits in this live buffer will be discarded.`
            : ""
        }
        confirmLabel="Revert Buffer"
        tone="destructive"
        dialogTestId="revert-master-confirm-modal"
        confirmTestId="confirm-revert-master-btn"
        cancelTestId="cancel-revert-master-btn"
        onConfirm={() =>
          performRevertToMaster(pendingRevertDoc?.id ?? null)
        }
      />

      <ConfirmDialog
        open={pendingResetTemplate}
        onOpenChange={(open) => {
          if (!open) setPendingResetTemplate(false);
        }}
        title="Reset Template"
        description="Reset to the starter template? Your current edits will be replaced."
        confirmLabel="Reset Template"
        tone="destructive"
        dialogTestId="reset-template-confirm-modal"
        confirmTestId="confirm-reset-template-btn"
        cancelTestId="cancel-reset-template-btn"
        onConfirm={() => void performResetTemplate()}
      />
    </AppShell>
  );
}
