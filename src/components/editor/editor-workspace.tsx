"use client";

import { fetchWithUsage, UsageLimitError } from "@/lib/ai/usage";

import { workspaceStorage, workspaceSession, workspaceInvalidated, isGuestWorkspace } from "@/lib/workspace-storage";
import { recordRecent } from "@/lib/tailor/recent-items";

import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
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
  ASSISTANT_WINDOW_KEY,
  AI_POPPED_OUT_KEY,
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
  Settings,
  ShieldCheck,
  Sparkles,
  FileText,
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  RotateCcw,
  Undo2,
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
import { clearDemoSamplesForPersonalResume, getDemoContextFromBrowser, initializeDemoSamples } from "@/lib/demo-client";
import { fetchDemoConfig, fetchSessionPayload } from "@/components/auth/session-user";
import {
  isCustomGuestDraftSource,
} from "@/lib/auth/guest-migration-check";
import { EditorWorkspaceSkeleton } from "@/components/editor/editor-workspace-skeleton";
import { resolveDefaultEditorMode, createBlankResumeTypst } from "@/lib/editor/mode-utils";
import {
  buildLibraryHref,
  normalizeEditorModeParam,
  parseTailorReturnContext,
  type ApplicationAccountScope,
} from "@/lib/tailor/application-context";

const VersionComparison = dynamic(() => import("./version-comparison"), { ssr: false });

const STORAGE_KEY = "resumeforge_typst_source";
const COMPILE_DEBOUNCE_MS = 400;
const SOURCE_PERSIST_MS = 500;
const DRAFT_SAVE_ERROR = "This browser couldn’t save your draft. Copy your edits before leaving.";

import { ResumeFacts } from "@/lib/facts/types";
import { extractResumeFacts } from "@/lib/facts/extract";
import { resolveClientProviderConfig } from "@/lib/byok-vault";
import { useRequestPreview } from "@/components/ai/request-preview";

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
  company?: string;
  roleTitle?: string;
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

function PortalSlot({ host, className }: { host: HTMLDivElement | null; className?: string }) {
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
  return <div ref={containerRef} className={className} />;
}

export function EditorWorkspace() {
  const searchParams = useSearchParams();
  const variantIdParam = searchParams.get("variantId");
  const resumeIdParam = searchParams.get("resumeId");

  const [source, setSource] = useState<string>("");
  const [baselineSource, setBaselineSource] = useState<string>("");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; line?: number; column?: number } | null>(null);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<WorkspacePanelTab>("editor");
  const [focusView, setFocusView] = useState<"edit" | "preview" | null>(null);
  const [draftState, setDraftState] = useState<"pending" | "saved" | "failed">("pending");
  const focusTrigger = useRef<HTMLButtonElement>(null);
  const exitFocus = useRef<HTMLButtonElement>(null);
  const wasFocused = useRef(false);
  const modeParam = normalizeEditorModeParam(searchParams.get("mode"));
  const hasExplicitModeRef = useRef<boolean>(modeParam !== null);
  const hasResolvedDocModeRef = useRef<boolean>(false);
  const [editorMode, setEditorMode] = useState<"code" | "visual">(() =>
    modeParam === "code" ? "code" : "visual"
  );
  const handleEditorModeChange = useCallback((nextMode: "code" | "visual") => {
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
  const [isExtractingEvidence, setIsExtractingEvidence] = useState<boolean>(false);
  const privacy = useRequestPreview();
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
      const isDismissed = workspaceSession.getItem(`resumeforge_dismissed_banner_${docMetadata.id}`);
      if (isDismissed === "true") {
        setIsConversionBannerDismissed(true);
      }
    }
  }, [docMetadata.id]);

  const handleDismissConversionBanner = () => {
    setIsConversionBannerDismissed(true);
    if (docMetadata.id && typeof window !== "undefined") {
      workspaceSession.setItem(`resumeforge_dismissed_banner_${docMetadata.id}`, "true");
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
  const [twoPane, setTwoPane] = useState<Layout>(TWO_PANE_EDITOR_LAYOUT);
  const [resetMessage, setResetMessage] = useState("");
  const [isAiCollapsed, setIsAiCollapsed] = useState<boolean>(DEFAULT_EDITOR_LAYOUT.isAiCollapsed);
  const [isAiPoppedOut, setIsAiPoppedOut] = useState<boolean>(false);
  const [isAiSheetOpen, setIsAiSheetOpen] = useState<boolean>(false);
  const [aiMode, setAiMode] = useState<"chat" | "tailor">("chat");
  const [isDesktop, setIsDesktop] = useState(true);
  const [isXlDesktop, setIsXlDesktop] = useState(true);
  const [hosts, setHosts] = useState<EditorPaneHosts | null>(null);
  const editorScroll = useRef<{ node: HTMLElement; top: number; left: number }[]>([]);
  const changeFocusView = useCallback((next: "edit" | "preview" | null) => {
    if (hosts && focusView !== "preview") {
      editorScroll.current = Array.from(hosts.code.querySelectorAll<HTMLElement>(".cm-scroller, .overflow-auto, .overflow-y-auto"))
        .filter(node => node.scrollTop || node.scrollLeft)
        .map(node => ({ node, top: node.scrollTop, left: node.scrollLeft }));
    }
    setFocusView(next);
  }, [hosts, focusView]);

  useLayoutEffect(() => {
    if (focusView && !wasFocused.current) exitFocus.current?.focus({ preventScroll: true });
    if (!focusView && wasFocused.current) focusTrigger.current?.focus({ preventScroll: true });
    wasFocused.current = Boolean(focusView);
    if (focusView === "preview") return;
    for (const { node, top, left } of editorScroll.current) {
      node.scrollTop = top;
      node.scrollLeft = left;
    }
    editorScroll.current = [];
  }, [focusView]);

  useEffect(() => {
    if (!focusView) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"],dialog[open],.cm-tooltip-autocomplete')) return;
      event.preventDefault();
      changeFocusView(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [focusView, changeFocusView]);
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
        isPoppedOut = localStorage.getItem(AI_POPPED_OUT_KEY) === "true";
      } catch {
        // Storage is optional for the editor layout.
      }
      const persisted = parsePersistedLayout(savedLayout, demoMode);
      setLayout(persisted.sizes);
      setTwoPane(persisted.twoPane ?? TWO_PANE_EDITOR_LAYOUT);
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

  const persistLayoutState = useCallback((sizes: Record<string, number>, collapsed: boolean, narrow = twoPane) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        EDITOR_LAYOUT_STORAGE_KEY,
        serializeLayoutState(sizes, collapsed, narrow)
      );
    } catch {
      // ignore write errors
    }
  }, [twoPane]);

  const saveDesktopLayout = (sizes: Layout) => {
    if (!isDesktopRef.current) return;
    if (!isXlDesktopRef.current) {
      if ("panel-ai" in sizes) return;
      setTwoPane(sizes);
      persistLayoutState(layout, isAiCollapsed, sizes);
      return;
    }
    if (!("panel-ai" in sizes)) return;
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

  const resetEditorLayout = () => {
    const defaults = DEFAULT_EDITOR_LAYOUT;
    setLayout(defaults.sizes);
    setTwoPane(TWO_PANE_EDITOR_LAYOUT);
    updateAiCollapsedState(defaults.isAiCollapsed);
    setIsAiSheetOpen(false);
    setIsAiPoppedOut(false);
    isAiPoppedOutRef.current = false;
    panelGroupRef.current?.setLayout(isXlDesktopRef.current
      ? getDesktopPanelLayout(defaults.sizes, defaults.isAiCollapsed)
      : TWO_PANE_EDITOR_LAYOUT);
    let cleared = true;
    for (const key of [EDITOR_LAYOUT_STORAGE_KEY, AI_POPPED_OUT_KEY, ASSISTANT_WINDOW_KEY]) {
      try { localStorage.removeItem(key); } catch { cleared = false; }
    }
    setResetMessage(cleared ? "Editor layout reset." : "Layout reset for this session. Browser storage unavailable.");
    scheduleUiTimer(() => setResetMessage(""), 4000);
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
  }, [aiPanelRef, layout, panelGroupRef, updateAiCollapsedState, persistLayoutState]);

  const handleToggleAiPopOut = useCallback(() => {
    const next = !isAiPoppedOutRef.current;
    setIsAiPoppedOut(next);
    isAiPoppedOutRef.current = next;
    try {
      localStorage.setItem(AI_POPPED_OUT_KEY, String(next));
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
        const text = await res.text();
        if (process.env.NEXT_PUBLIC_RESUME_LAYOUT_V2 === "true") {
          const [{ parseTypstToStructuredModel, legacyFormToResumeDocument }, { renderResumeDocument }] = await Promise.all([
            import("@/lib/editor/mode-utils"), import("@/lib/typst/resume-document"),
          ]);
          return renderResumeDocument(legacyFormToResumeDocument(parseTypstToStructuredModel(text)));
        }
        return text;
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
        const rawSnapshot = workspaceStorage.getItem("resumeforge_demo_master_facts");
        setMasterFacts(rawSnapshot ? JSON.parse(rawSnapshot) as ResumeFacts : null);
        return;
      }

      let resumesJson = prefetchedResumesJson ?? null;
      const evidResPromise = fetch("/api/evidence").catch(() => null);

      if (!resumesJson) {
        const resumesRes = await fetch("/api/resumes").catch(() => null);
        resumesJson = resumesRes && resumesRes.ok ? await resumesRes.json().catch(() => null) : null;
      }

      const evidRes = await evidResPromise;
      const evidJson = evidRes && evidRes.ok ? await evidRes.json().catch(() => null) : null;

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
    setIsLoadingDocument(true);
    setDocumentError(null);
    const persistedAiPatched =
      typeof window !== "undefined" &&
      workspaceSession.getItem("resumeforge_ai_patched_buffer") === "true";
    setHasAiPatchedBuffer(persistedAiPatched);
    try {
      const demoConfig = await fetchDemoConfig();
      if (current()) {
        setIsDemoMode(Boolean(demoConfig?.demoMode));
      }
      if (demoConfig?.demoMode) {
        initializeDemoSamples();
        const personalSource = workspaceStorage.getItem(STORAGE_KEY);
        if (personalSource?.trim()) clearDemoSamplesForPersonalResume(personalSource);
        await loadFrozenMasterSnapshot();
        const localSource = workspaceStorage.getItem(STORAGE_KEY);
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
            workspaceStorage.setItem(STORAGE_KEY, starter);
            workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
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
          recordRecent("variant", json.data.id);
          setDocMetadata({
            type: "RESUME_VARIANT",
            title: json.data.variantTitle || "Tailored Variant",
            company: json.data.job?.company ?? undefined,
            roleTitle: json.data.job?.roleTitle ?? undefined,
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

      // Priority 3: No param -> fetch canonical PostgreSQL master resume
      const res = await fetch("/api/resumes");
      const json = await res.json();
      // Share the response with loadFrozenMasterSnapshot to avoid a duplicate fetch
      void loadFrozenMasterSnapshot(json && Array.isArray(json.data) ? json : { data: [] });
      if (res.ok && json.success && Array.isArray(json.data) && json.data.length > 0) {
        if (!current()) return;
        const master = json.data.find((r: { isMaster: boolean }) => r.isMaster) || json.data[0];
        setSource(master.typstSource);
        setDocMetadata({
          type: master.isMaster ? "MASTER_RESUME" : "LOCAL_FALLBACK",
          title: master.title || "Master Resume",
          id: master.id,
        });

        setIsLoadingDocument(false);
        return;
      }
    } catch (err) {
      console.error("Database document fetch error:", err);
    }

    if (!current()) return;
    // Priority 4: Fallback to localStorage or starter template only when no DB record exists
    const savedLocal = typeof window !== "undefined" ? workspaceStorage.getItem(STORAGE_KEY) : null;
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
  }, [variantIdParam, resumeIdParam, loadStarterTemplate, loadFrozenMasterSnapshot]);

  useEffect(() => {
    if (isLoadingDocument) return;
    setBaselineSource(source);
    // Capture the loaded buffer once loading completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingDocument]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!workspaceInvalidated() && source !== baselineSource) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [source, baselineSource]);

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
  const uiTimers = useRef<number[]>([]);

  const scheduleUiTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    uiTimers.current.push(id);
  };

  // Capture the edit itself. A later navigation can replace sourceRef with a master.
  const pendingDraft = useRef<string | null>(null);
  const persistDraft = useCallback((value: string) => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = null;
    pendingDraft.current = null;
    if (workspaceInvalidated()) return false;
    try {
      workspaceStorage.setItem(STORAGE_KEY, value);
      if (isGuestWorkspace()) {
        if (isCustomGuestDraftSource(value)) {
          workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
          workspaceStorage.removeItem("resumeforge_draft_migrated");
          workspaceStorage.removeItem("resumeforge_migration_dismissed");
        } else {
          workspaceStorage.removeItem("resumeforge_has_guest_draft");
        }
      }
      setDocumentError(previous => previous === DRAFT_SAVE_ERROR ? null : previous);
      setDraftState("saved");
      return true;
    } catch {
      setDraftState("failed");
      setShowShortcutSaveToast(false);
      setDocumentError(DRAFT_SAVE_ERROR);
      return false;
    }
  }, []);

  const flushDraft = useCallback(() => {
    if (pendingDraft.current !== null) persistDraft(pendingDraft.current);
  }, [persistDraft]);

  useEffect(() => {
    const timers = uiTimers.current;
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("resumeforge:leaving-workspace", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("resumeforge:leaving-workspace", flushDraft);
      flushDraft();
      for (const id of timers) window.clearTimeout(id);
    };
  }, [flushDraft]);

  const runCompile = useCallback(async (codeToCompile: string) => {
    if (!codeToCompile || codeToCompile.trim().length === 0) return;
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
    const timer = window.setTimeout(() => {
      void runCompile(source);
    }, COMPILE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [source, runCompile]);

  // Task 9.3: Ctrl+S / Cmd+S save & instant recompile handler
  const isSavingShortcutRef = useRef<boolean>(false);
  const shortcutToastTimerRef = useRef<number | null>(null);
  const sourceRef = useRef<string>(source);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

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
      if (!isEditingVariant && !persistDraft(currentSource)) return;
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
        shortcutToastTimerRef.current = null;
        setShowShortcutSaveToast(false);
      }, 2200);
      shortcutToastTimerRef.current = timerId;
      uiTimers.current.push(timerId);
    }
  }, [accountScope.userId, docMetadata.id, docMetadata.type, isDemoMode, persistDraft, runCompile, variantIdParam]);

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

  const handleSourceChange = useCallback(
    (newVal: string) => {
      setSource(newVal);
      if (typeof window === "undefined") return;
      clearDemoSamplesForPersonalResume(newVal);
      if (persistTimer.current) clearTimeout(persistTimer.current);
      pendingDraft.current = newVal;
      setDraftState("pending");
      persistTimer.current = setTimeout(flushDraft, SOURCE_PERSIST_MS);
    },
    [flushDraft]
  );

  const handleStartBlankResume = useCallback(() => {
    const blankSource = createBlankResumeTypst();
    setHasAiPatchedBuffer(false);
    if (typeof window !== "undefined") {
      try {
        workspaceSession.removeItem("resumeforge_ai_patched_buffer");
      } catch {
        // ignore
      }
      persistDraft(blankSource);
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
  }, [persistDraft]);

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
          workspaceSession.setItem("resumeforge_ai_patched_buffer", "true");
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

  const handleResetTemplate = () => {
    setPendingResetTemplate(true);
  };

  const performResetTemplate = async () => {
    setPendingResetTemplate(false);
    setHasAiPatchedBuffer(false);
    if (typeof window !== "undefined") {
      try {
        workspaceSession.removeItem("resumeforge_ai_patched_buffer");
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

      const decision = await privacy.review({ typstSource }, providerConfig,
        () => stripPatchedDocumentMarker(sourceRef.current) === typstSource);
      if (!decision) return;
      if ("error" in decision) {
        setEvidenceExtractToast(decision.error);
        scheduleUiTimer(() => setEvidenceExtractToast(null), 8000);
        return;
      }
      const res = await fetchWithUsage(decision.usage, "/api/ai/extract-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: decision.body,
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
        setEvidenceExtractToast("Evidence extract failed. Your saved master is unchanged.");
      }
      scheduleUiTimer(() => setEvidenceExtractToast(null), 8000);
    } catch (err) {
      setEvidenceExtractToast(err instanceof UsageLimitError ? err.message : "Evidence extract failed. Your saved master is unchanged.");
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
            const raw = workspaceStorage.getItem("resumeforge_guest_evidence");
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) guestEvidenceItems = parsed;
          } catch {
            guestEvidenceItems = [];
          }
        }
        const facts = extractResumeFacts(cleanMasterSource, guestEvidenceItems);
        workspaceStorage.setItem(
          isDemo ? "resumeforge_demo_master_facts" : "resumeforge_guest_master_facts",
          JSON.stringify(facts)
        );
        workspaceStorage.setItem(STORAGE_KEY, cleanMasterSource);
        workspaceStorage.setItem("resumeforge_has_guest_draft", "true");
        setMasterFacts(facts);
        setSource(cleanMasterSource);
        setBaselineSource(cleanMasterSource);
        setDocMetadata({
          type: "MASTER_RESUME",
          title: "Local Master Resume",
          id: isDemo ? "demo-local-master" : "guest-local-master",
        });
        setHasAiPatchedBuffer(false);
        workspaceSession.removeItem("resumeforge_ai_patched_buffer");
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
          workspaceSession.removeItem("resumeforge_ai_patched_buffer");
        }
        setShowSaveConfirm(false);
        scheduleUiTimer(() => setSaveSuccess(false), 3000);

        if (shouldExtractEvidence) {
          void runEvidenceExtractAfterSave(cleanMasterSource);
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
        const restoredSource = json.data.typstSource;
        setSource(restoredSource);
        setBaselineSource(restoredSource);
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
      hideNav={Boolean(focusView)}
      leaveGuard={!isLoadingDocument && source !== baselineSource ? {
        message: "Your résumé has changed. Save a draft in this browser before leaving? Existing autosaves may remain. Your master will stay unchanged.",
        save: () => persistDraft(source),
      } : undefined}
      isCompiling={isCompiling}
      badge={
          <div className="flex min-w-0 items-center gap-2" data-testid="document-type-badge">
            {docMetadata.type === "MASTER_RESUME" && (
              <span
                data-testid="doc-badge-master"
                className="text-xs font-semibold px-2 py-0.5 rounded bg-elevated text-foreground border border-primary/40 flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="truncate max-w-[180px] sm:max-w-none">Master Resume</span>
              </span>
            )}
            {docMetadata.type === "RESUME_VARIANT" && (
              <span
                data-testid="doc-badge-variant"
                className="text-xs font-semibold px-2 py-0.5 rounded bg-elevated text-foreground border border-status-info/40 flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap"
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
                className="text-xs font-semibold px-2 py-0.5 rounded bg-elevated text-text-secondary border border-outline/70 flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                <span className="truncate max-w-[180px] sm:max-w-none">{docMetadata.title}</span>
              </span>
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" ref={focusTrigger} variant="outline" size="sm"
              className="min-h-10 px-2.5 text-xs xl:h-7 xl:min-h-0" disabled={!hosts || isLoadingDocument}
              onClick={() => changeFocusView("edit")}>Focus mode</Button>
            {!isLoadingDocument && docMetadata.type === "RESUME_VARIANT" && docMetadata.id && (
              <VersionComparison key={docMetadata.id} variantId={docMetadata.id} source={source} onCorrect={handleSourceChange} />
            )}
            {tailorReturnContext && (
              <Link
                href={tailorReturnContext.href}
                onClick={flushDraft}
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
              className={cn(
                "hidden lg:inline-flex min-h-10 xl:min-h-0 xl:h-7 px-3 text-xs font-semibold gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring",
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
              {saveSuccess ? "Saved as Master!" : "Save as Master Resume"}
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

            <Button type="button" variant="outline" size="sm" disabled={!hosts}
              className="hidden h-7 shrink-0 gap-1.5 px-2.5 text-xs lg:inline-flex"
              onClick={resetEditorLayout} title="Restore default panel sizes and dock the assistant">
              Reset layout
            </Button>
            <span role="status" className={resetMessage ? "text-xs text-text-secondary" : "sr-only"}>{resetMessage}</span>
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
      {privacy.dialog}
      {focusView && (
        <div data-testid="focus-toolbar" className="shrink-0 border-b border-hairline bg-panel px-3 pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 py-1">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" title={docMetadata.title}>{docMetadata.title}</p>
              <p role="status" className="text-xs text-text-secondary">
                {draftState === "failed" ? "Draft save failed" : source === baselineSource ? "No changes"
                  : draftState === "saved" ? "Draft saved locally" : "Saving draft…"}
              </p>
            </div>
            <button type="button" className="min-h-11 rounded-md px-2 text-sm font-semibold text-primary hover:bg-elevated"
              onClick={() => changeFocusView(focusView === "edit" ? "preview" : "edit")}>
              {focusView === "edit" ? "Preview" : "Edit"}
            </button>
            <button type="button" ref={exitFocus} className="min-h-11 rounded-md px-2 text-sm font-semibold hover:bg-elevated"
              onClick={() => changeFocusView(null)}>Exit focus</button>
          </div>
          {error && focusView === "edit" &&
            <p role="alert" className="mx-auto max-h-[16dvh] max-w-5xl overflow-auto break-words pb-2 text-sm text-status-danger">
              {error.line ? "Line " + error.line + " · " : ""}{error.message}
            </p>}
        </div>
      )}
      {isLoadingDocument && (
        <div
          data-testid="editor-loading-state"
          className="absolute inset-0 z-30"
          aria-busy="true"
          aria-label="Loading document"
        >
          <EditorWorkspaceSkeleton showNav={false} className="h-full max-h-none" />
        </div>
      )}

      {(documentError ||
        showConversionFallbackBanner ||
        showConversionAiBanner ||
        lastSnapshotId ||
        undoSuccess ||
        evidenceExtractToast) && (
        <div data-testid="editor-banner-slot" className="shrink-0 divide-y divide-hairline">
          {documentError && (
            <div
              role="alert"
              data-testid="editor-error-state"
              className="flex items-center justify-between gap-2 px-4 py-1.5 bg-status-danger/10 border-b border-status-danger/30 text-xs text-status-danger"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-status-danger" />
                <span>{documentError}</span>
              </div>
              <button
                type="button"
                onClick={() => setDocumentError(null)}
                className="px-2.5 py-0.5 bg-status-danger/15 hover:bg-status-danger/25 text-foreground border border-status-danger/30 rounded text-xs font-medium transition"
              >
                Dismiss Error
              </button>
            </div>
          )}

          {/* Task 9.1: PDF Conversion Status Banners (suppressed on frozen Master Resume) */}
          {showConversionFallbackBanner && (
            <div
              data-testid="pdf-conversion-fallback-banner"
              className="flex items-center justify-between gap-2 px-4 py-1.5 bg-primary/10 border-b border-primary/30 text-xs text-primary"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span>AI conversion unavailable — used basic formatting</span>
              </div>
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
            </div>
          )}

          {showConversionAiBanner && (
            <div
              data-testid="pdf-conversion-ai-banner"
              className="flex items-center justify-between gap-2 px-4 py-1.5 bg-status-success/15 border-b border-status-success/35 text-xs text-status-success-soft"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-status-success-soft" />
                <span>AI-Converted Draft — Converted using BYOK AI provider</span>
              </div>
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
            </div>
          )}

          {/* Task 7.9: Undo Overwrite Notification Banner */}
          {lastSnapshotId && (
            <div
              data-testid="undo-overwrite-banner"
              className="flex items-center justify-between gap-2 px-4 py-1.5 bg-primary/10 border-b border-primary/30 text-xs text-foreground"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span>Master Resume overwritten. A pre-save snapshot was saved to database history.</span>
              </div>
              <button
                type="button"
                onClick={handleUndoOverwrite}
                disabled={isUndoing}
                data-testid="undo-overwrite-btn"
                className="flex items-center gap-1.5 px-2.5 py-0.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-xs font-semibold transition"
              >
                {isUndoing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                Undo Overwrite
              </button>
            </div>
          )}

          {undoSuccess && (
            <div
              data-testid="undo-success-banner"
              className="flex items-center gap-2 px-4 py-1.5 bg-status-success/15 border-b border-status-success/35 text-xs text-status-success-soft"
            >
              <Check className="h-3.5 w-3.5 text-status-success-soft" />
              <span>Restored Master Resume to pre-overwrite snapshot!</span>
            </div>
          )}

          {evidenceExtractToast && (
            <div
              data-testid="evidence-extract-toast"
              className="flex items-center gap-2 px-4 py-1.5 bg-status-info/10 border-b border-status-info/30 text-xs text-foreground"
            >
              <BookOpen className="h-3.5 w-3.5 text-status-success-soft shrink-0" />
              <span>{evidenceExtractToast}</span>
              {evidenceExtractToast.includes("Library") && (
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
              )}
            </div>
          )}
        </div>
      )}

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
      <div className="flex flex-1 min-h-0 overflow-hidden bg-canvas px-1.5 pb-1.5 pt-0">
        {/* Desktop Resizable Layout (2-pane at >= lg, 3-pane at >= xl) vs Mobile/Tablet Tabbed View (< lg) */}
        {focusView && hosts ? (
          <div className="mx-auto h-full w-full max-w-5xl min-w-0">
            <PortalSlot host={hosts.code} className={focusView === "edit" ? "h-full" : "hidden"} />
            <PortalSlot host={hosts.preview} className={focusView === "preview" ? "h-full" : "hidden"} />
          </div>
        ) : isDesktop ? (
          hosts ? (
            <ResizablePanelGroup
              key={isXlDesktop ? "3-pane" : "2-pane"}
              id="editor-resizable-panel-group"
              orientation="horizontal"
              groupRef={panelGroupRef}
              defaultLayout={
                isXlDesktop
                  ? getDesktopPanelLayout(layout, isAiCollapsed || isAiPoppedOut)
                  : twoPane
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
                    className="h-full overflow-hidden"
                    data-testid="panel-ai"
                  >
                    {!isAiPoppedOut ? (
                      <PortalSlot host={hosts.ai} className={cn("h-full min-h-0", isAiCollapsed && "invisible")} />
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
                          ? "bg-primary/15 font-semibold text-primary ring-1 ring-inset ring-primary/30"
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
      {!focusView && isDesktop && !isXlDesktop && hosts && (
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
      {!focusView && isXlDesktop && isAiPoppedOut && hosts && (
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
                localStorage.setItem(AI_POPPED_OUT_KEY, String(open));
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
            {showSampleResumeBanner && (
              <div
                data-testid="sample-resume-banner"
                className="flex shrink-0 items-center justify-between gap-2 border-x border-t border-primary/30 bg-primary/10 px-2.5 py-1 text-xs text-foreground"
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <FileText className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">
                    <strong className="font-semibold text-primary">Sample Resume Loaded</strong>
                    <span className="hidden sm:inline text-text-secondary">
                      {" "}
                      — Fictional placeholder example.
                    </span>
                  </span>
                </span>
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
            <div className="min-h-0 flex-1">
              <CodeEditor
                value={source}
                onChange={handleSourceChange}
                mode={editorMode}
                onModeChange={handleEditorModeChange}
              />
            </div>
          </div>,
          hosts.code
        )}
      {hosts &&
        createPortal(
          <PreviewPanel
            documentKey={docMetadata.id ?? docMetadata.title}
            loadingDocument={isLoadingDocument}
            company={docMetadata.company}
            variantTitle={docMetadata.type === "RESUME_VARIANT" ? docMetadata.title : undefined}
            svg={svg}
            error={error}
            source={source}
            isCompiling={isCompiling}
            masterFacts={masterFacts}
            extractedRequirements={activeJobContext?.extractedRequirements}
            roleTitle={activeJobContext?.roleTitle ?? docMetadata.roleTitle}
            allowUnfrozenMasterSelfExport={
              docMetadata.type === "MASTER_RESUME" ||
              (docMetadata.type === "LOCAL_FALLBACK" &&
                !hasAiPatchedBuffer &&
                !isDocumentPatched(source))
            }
            onApplyLayout={handleSourceChange}
            onResetTemplate={handleResetTemplate}
            onTriggerRepair={focusView ? undefined : handleTriggerRepair}
          />,
          hosts.preview
        )}
      {hosts &&
        createPortal(
          <AiSidebar
            source={source}
            isPublicDemo={isDemoMode}
            documentId={
              docMetadata.type === "RESUME_VARIANT" && docMetadata.id
                ? `variant:${docMetadata.id}`
                : docMetadata.type === "MASTER_RESUME" && docMetadata.id
                  ? `resume:${docMetadata.id}`
                  : variantIdParam
                    ? `variant:${variantIdParam}`
                    : resumeIdParam
                      ? `resume:${resumeIdParam}`
                      : "local-draft"
            }
            documentLabel={
              docMetadata.title ||
              (docMetadata.type === "RESUME_VARIANT" ? "Variant" : "Master Resume")
            }
            onApplyToBuffer={handleApplyRepair}
            isCollapsed={isXlDesktop ? (isAiPoppedOut ? false : isAiCollapsed) : false}
            isPoppedOut={isXlDesktop ? isAiPoppedOut : false}
            onPopOut={isXlDesktop ? handleToggleAiPopOut : undefined}
            masterFacts={masterFacts}
            onToggleCollapse={
              isXlDesktop && !isAiPoppedOut
                ? toggleAiSidebarCollapse
                : isDesktop && !isXlDesktop
                  ? () => setIsAiSheetOpen(false)
                  : undefined
            }
            repairContext={repairContext}
            onDismissRepair={() => setRepairContext(null)}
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
