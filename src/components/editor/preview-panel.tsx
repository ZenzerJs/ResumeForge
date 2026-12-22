"use client";

import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { assertLayoutExportReady, isResumeLayoutV2Enabled, parseManagedResume } from "@/lib/typst/resume-document";
import styles from "./studio.module.css";
import {
  DEFAULT_FIT_PAGE_WIDTH_PX,
  paperEditControls,
  paperTargets,
  type PaperTarget,
} from "@/lib/editor/paper-targets";
import { sanitizeTypstSvg } from "@/lib/typst/svg-sanitize";
import { Plus, Minus, Maximize, Minimize, Download, RefreshCw, AlertCircle, Loader2, BarChart3, Sparkles, FileText, ChevronDown, Package, MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import { cn, downloadBlob } from "@/lib/utils";
import { assertCanExport } from "@/lib/guardrail/policy";
import { ResumeFacts } from "@/lib/facts/types";
import { AtsEvaluationResult, type RoleProfile } from "@/lib/ats-evaluator/types";
import { evaluateAtsScore } from "@/lib/ats-evaluator/evaluator";
import { getAtsDisplayState } from "@/lib/ats-evaluator/display-state";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const AtsScorePanel = dynamic(
  () => import("@/components/tailor/ats-score-panel").then((m) => ({ default: m.AtsScorePanel })),
  {
    ssr: false,
    loading: () => (
      <div
        data-testid="ats-panel-chunk-loading"
        role="status"
        aria-live="polite"
        className="flex items-center gap-3 rounded-[10px] border border-hairline bg-panel px-4 py-5 text-xs text-text-secondary"
      >
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <span>Loading ATS Grade rubric…</span>
      </div>
    ),
  }
);

const APPROVAL_LINE = /^\/\/ @layout-(two-pages|review)-approved: ([a-f0-9]{64})\r?\n/gm;
const EMPTY_EXTRACTED_REQUIREMENTS = {
  requiredSkills: [] as string[],
  preferredSkills: [] as string[],
  domainTerms: [] as string[],
};
const BLANK_PAGE_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 850 1100'%3E%3C/svg%3E";
const MAX_SETTLED_MEASUREMENTS = 4;
function approvalBase(source: string) { return source.replace(APPROVAL_LINE, ""); }
async function approvalHash(source: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(approvalBase(source)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function formatTypstDiagnosticMessage(rawMessage: string): string {
  if (!rawMessage) return "Failed to compile Typst document.";
  const unescapeRustStr = (val: string) =>
    val
      .replace(/\\"/g, '"')
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "  ")
      .replace(/\\\\/g, "\\")
      .trim();

  if (rawMessage.includes("SourceDiagnostic")) {
    const messages: string[] = [];
    const msgRegex = /\bmessage:\s*"((?:[^"\\]|\\.)*)"/g;
    let match: RegExpExecArray | null;
    while ((match = msgRegex.exec(rawMessage)) !== null) {
      const text = unescapeRustStr(match[1]);
      if (text && !messages.includes(text)) messages.push(text);
    }

    const hints: string[] = [];
    const hintsBlockRegex = /\bhints:\s*\[([\s\S]*?)\]/g;
    let hintBlock: RegExpExecArray | null;
    while ((hintBlock = hintsBlockRegex.exec(rawMessage)) !== null) {
      const strRegex = /"((?:[^"\\]|\\.)*)"/g;
      let hMatch: RegExpExecArray | null;
      while ((hMatch = strRegex.exec(hintBlock[1])) !== null) {
        const hint = unescapeRustStr(hMatch[1]);
        if (hint && !hints.includes(hint)) hints.push(`Hint: ${hint}`);
      }
    }

    if (messages.length > 0) {
      return [...messages, ...hints].join("\n");
    }

    const stripped = rawMessage
      .replace(/\[?\s*SourceDiagnostic\s*\(?/g, "")
      .replace(/\b(?:severity|span|trace|hints):\s*(?:\[[\s\S]*?\]|Span\([^)]*\)|[^,}\]]+),?\s*/g, "")
      .replace(/[{}[\]()]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return stripped || "Typst syntax error — check document markup.";
  }

  return rawMessage.replace(/^error:\s*/i, "").trim() || "Failed to compile Typst document.";
}

interface PreviewPanelProps {
  onEditTarget?: (target:PaperTarget)=>void;
  svg: string | null;
  error: { message: string; line?: number; column?: number } | null;
  source: string;
  liveSourceRef?: React.RefObject<string>;
  isCompiling: boolean;
  onResetTemplate: () => void;
  onApplyLayout?: (source: string, expectedBaseSource?: string) => void;
  masterFacts?: ResumeFacts | null;
  allowUnfrozenMasterSelfExport?: boolean;
  extractedRequirements?: {
    requiredSkills: string[];
    preferredSkills: string[];
    domainTerms: string[];
  };
  roleTitle?: string;
  onTriggerRepair?: (context: {
    compileError: string;
    line?: number;
    column?: number;
    sourceExcerpt?: string;
  }) => void;
}

export const PreviewPanel = React.memo(function PreviewPanel({
  onEditTarget,
  svg,
  error,
  source,
  liveSourceRef,
  isCompiling,
  onResetTemplate,
  onApplyLayout,
  masterFacts,
  allowUnfrozenMasterSelfExport,
  extractedRequirements,
  roleTitle,
  onTriggerRepair,
}: PreviewPanelProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const getLiveSource = useCallback(
    () => liveSourceRef?.current ?? sourceRef.current,
    [liveSourceRef],
  );
  const v2 = isResumeLayoutV2Enabled() && source.includes("// ResumeForge layout v2");
  const [measurement, setMeasurement] = useState<{ source: string; pages: number; pdf: Uint8Array } | null>(null);
  const [pageImages, setPageImages] = useState<{ source: string; pages: Record<number, string> } | null>(null);
  const [visiblePages, setVisiblePages] = useState<number[]>([1]);
  const settledCacheRef = useRef<Map<string, { source: string; pages: number; pdf: Uint8Array }>>(new Map());
  const activeBlobUrlsRef = useRef<Set<string>>(new Set());
  const hasMeasuredInitialRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageSlotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [measurementError, setMeasurementError] = useState<string | null>(null);
  const [measurementErrorDetail, setMeasurementErrorDetail] = useState<{ message: string; line?: number } | null>(null);
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [isFitting, setIsFitting] = useState(false);
  const [twoPageApproval, setTwoPageApproval] = useState<string | null>(null);
  const [reviewApproval, setReviewApproval] = useState<string | null>(null);
  const [sanitizedSvg, setSanitizedSvg] = useState<{
    raw: string;
    clean: string | null;
    error: string | null;
  } | null>(null);

  const replacePageImages = useCallback(
    (next: { source: string; pages: Record<number, string> } | null) => {
      const nextUrls = new Set<string>(next ? Object.values(next.pages) : []);
      const toRevoke: string[] = [];
      for (const existingUrl of activeBlobUrlsRef.current) {
        if (!nextUrls.has(existingUrl)) {
          toRevoke.push(existingUrl);
        }
      }
      activeBlobUrlsRef.current.clear();
      for (const url of nextUrls) {
        if (url.startsWith("blob:")) {
          activeBlobUrlsRef.current.add(url);
        }
      }
      if (toRevoke.length > 0 && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        for (const url of toRevoke) {
          URL.revokeObjectURL(url);
        }
      }
      setPageImages(next);
    },
    [],
  );

  const mergePageImages = useCallback(
    (targetSource: string, rendered: Record<number, string>) => {
      for (const url of Object.values(rendered)) {
        if (url.startsWith("blob:")) {
          activeBlobUrlsRef.current.add(url);
        }
      }
      setPageImages((prev) => {
        if (prev && prev.source !== targetSource) {
          const toRevoke = Object.values(prev.pages).filter((url) => url.startsWith("blob:"));
          for (const url of toRevoke) {
            activeBlobUrlsRef.current.delete(url);
            if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
              URL.revokeObjectURL(url);
            }
          }
          return { source: targetSource, pages: { ...rendered } };
        }
        const base = prev ? prev.pages : {};
        return {
          source: targetSource,
          pages: { ...base, ...rendered },
        };
      });
    },
    [],
  );

  useEffect(() => {
    const activeUrls = activeBlobUrlsRef.current;
    return () => {
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        for (const url of activeUrls) {
          URL.revokeObjectURL(url);
        }
      }
      activeUrls.clear();
    };
  }, []);

  useEffect(() => {
    if (v2 || !svg) {
      setSanitizedSvg(null);
      return;
    }
    const result = sanitizeTypstSvg(svg);
    if (result.ok) {
      setSanitizedSvg({ raw: svg, clean: result.svg, error: null });
    } else {
      setSanitizedSvg({ raw: svg, clean: null, error: result.error });
    }
  }, [svg, v2]);
  const cacheSettledMeasurement = (entry: { source: string; pages: number; pdf: Uint8Array }) => {
    const cache = settledCacheRef.current;
    if (cache.has(entry.source)) cache.delete(entry.source);
    cache.set(entry.source, entry);
    while (cache.size > MAX_SETTLED_MEASUREMENTS) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!source.trim()) {
      setMeasurement(null);
      replacePageImages(null);
      setVisiblePages([1]);
      setMeasurementError(null);
      setMeasurementErrorDetail(null);
      setTwoPageApproval(null);
      setReviewApproval(null);
      setIsMeasuring(false);
      return () => { cancelled = true; };
    }

    const cached = settledCacheRef.current.get(source);
    if (cached) {
      hasMeasuredInitialRef.current = true;
      setMeasurement(cached);
      setMeasurementError(null);
      setMeasurementErrorDetail(null);
      setIsMeasuring(false);
      if (v2) {
        void approvalHash(source).then((hash) => {
          if (cancelled || sourceRef.current !== source) return;
          setTwoPageApproval(source.includes(`// @layout-two-pages-approved: ${hash}\n`) ? source : null);
          setReviewApproval(source.includes(`// @layout-review-approved: ${hash}\n`) ? source : null);
        }).catch(() => { /* No saved approval can be trusted without a digest. */ });
      } else {
        setTwoPageApproval(null);
        setReviewApproval(null);
      }
      return () => { cancelled = true; };
    }

    const debounceMs = hasMeasuredInitialRef.current ? 400 : 0;
    const timer = window.setTimeout(() => {
      hasMeasuredInitialRef.current = true;
      if (v2) setIsMeasuring(true);
      void (async () => {
        try {
          const [compilerModule, hash] = await Promise.all([
            import("@/lib/typst/compiler"),
            v2 ? approvalHash(source) : Promise.resolve(""),
          ]);
          if (cancelled || sourceRef.current !== source) return;

          const { measureAndRenderTypstPages, measureTypstPageCount, revokePdfPageUrls } = compilerModule;
          const hasTwoPageApproval = v2 && source.includes(`// @layout-two-pages-approved: ${hash}\n`);
          const hasReviewApproval = v2 && source.includes(`// @layout-review-approved: ${hash}\n`);

          let current: { source: string; pageCount: number; pdf: Uint8Array };
          let initialRenderedPages: Record<number, string> | null = null;
          if (v2) {
            const rendered = await measureAndRenderTypstPages(source, [1], {
              callerId: "editor-preview-measure",
              mode: "live",
            });
            current = rendered;
            initialRenderedPages = rendered.renderedPages;
          } else {
            current = await measureTypstPageCount(source, {
              callerId: "editor-preview-measure",
              mode: "live",
            });
          }
          if (cancelled || sourceRef.current !== source) {
            if (initialRenderedPages) {
              revokePdfPageUrls(Object.values(initialRenderedPages));
            }
            return;
          }

          const currentEntry = { source: current.source, pages: current.pageCount, pdf: current.pdf };
          cacheSettledMeasurement(currentEntry);

          // Fit additional profiles only when the current settled source exceeds the 1-page budget.
          if (v2 && current.pageCount > 1 && onApplyLayout && !hasTwoPageApproval && parseManagedResume(source)) {
            const { fitManagedLayout } = await import("@/lib/typst/layout-fit");
            const measuredInPass = new Map<string, { source: string; pages: number; pdf: Uint8Array }>([
              [source, currentEntry],
            ]);
            const fitted = await fitManagedLayout(source, 1, async (candidate) => {
              if (cancelled || sourceRef.current !== source) {
                throw new Error("Superseded layout measurement");
              }
              const existing = measuredInPass.get(candidate) || settledCacheRef.current.get(candidate);
              if (existing) return existing.pages;
              const measured = await measureTypstPageCount(candidate, { callerId: "editor-preview-measure", mode: "live" });
              const entry = { source: measured.source, pages: measured.pageCount, pdf: measured.pdf };
              measuredInPass.set(candidate, entry);
              cacheSettledMeasurement(entry);
              return measured.pageCount;
            });
            if (cancelled || sourceRef.current !== source) {
              if (initialRenderedPages) {
                revokePdfPageUrls(Object.values(initialRenderedPages));
              }
              return;
            }
            if (fitted.status === "fit" && fitted.source !== source) {
              if (initialRenderedPages) {
                revokePdfPageUrls(Object.values(initialRenderedPages));
              }
              onApplyLayout(fitted.source, source);
              return;
            }
          }

          if (!cancelled && sourceRef.current === source) {
            setMeasurement(currentEntry);
            setVisiblePages([1]);
            setMeasurementError(null);
            setMeasurementErrorDetail(null);
            setTwoPageApproval(hasTwoPageApproval ? source : null);
            setReviewApproval(hasReviewApproval ? source : null);
            setIsMeasuring(false);
            if (initialRenderedPages) {
              replacePageImages({ source: current.source, pages: initialRenderedPages });
            }
          } else if (initialRenderedPages) {
            revokePdfPageUrls(Object.values(initialRenderedPages));
          }
        } catch (err) {
          if (
            v2 &&
            !cancelled &&
            sourceRef.current === source &&
            !(err instanceof Error && (err.name === "SupersededCompileError" || err.message === "Superseded layout measurement"))
          ) {
            const rawMessage = err instanceof Error ? err.message : "Could not measure the compiled document.";
            setMeasurementError(rawMessage);
            setIsMeasuring(false);
            void import("@/lib/typst/compiler").then(({ parseTypstError }) => {
              if (!cancelled && sourceRef.current === source) {
                setMeasurementErrorDetail(parseTypstError(err));
              }
            });
          } else if (!cancelled && sourceRef.current === source) {
            setIsMeasuring(false);
          }
        }
      })();
    }, debounceMs);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [source, v2, onApplyLayout, replacePageImages]);

  useEffect(() => {
    if (!v2 || !measurement || measurement.source !== source) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pageAttr = (entry.target as HTMLElement).dataset.pageSlot;
          const pageNumber = pageAttr ? Number(pageAttr) : NaN;
          if (Number.isInteger(pageNumber) && pageNumber >= 1) {
            newlyVisible.push(pageNumber);
          }
        }
        if (newlyVisible.length > 0) {
          setVisiblePages((prev) => {
            const merged = new Set(prev);
            let changed = false;
            for (const pageNumber of newlyVisible) {
              if (!merged.has(pageNumber)) {
                merged.add(pageNumber);
                changed = true;
              }
            }
            return changed ? Array.from(merged).sort((a, b) => a - b) : prev;
          });
        }
      },
      { root: scrollContainerRef.current, rootMargin: "40px 0px", threshold: 0.01 },
    );

    for (let pageNumber = 1; pageNumber <= measurement.pages; pageNumber++) {
      const el = pageSlotRefs.current.get(pageNumber);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [v2, measurement, source, focused]);

  useEffect(() => {
    if (!v2 || !measurement || measurement.source !== source) return;
    const currentImages = pageImages?.source === measurement.source ? pageImages.pages : {};
    const missingPages = visiblePages.filter(
      (pageNumber) => pageNumber >= 1 && pageNumber <= measurement.pages && !currentImages[pageNumber],
    );
    if (missingPages.length === 0) return;

    let cancelled = false;
    void (async () => {
      try {
        const { renderPdfPages, revokePdfPageUrls } = await import("@/lib/typst/compiler");
        const rendered = await renderPdfPages(measurement.pdf, missingPages);
        if (cancelled || sourceRef.current !== measurement.source) {
          revokePdfPageUrls(Object.values(rendered));
          return;
        }
        mergePageImages(measurement.source, rendered);
      } catch (err) {
        if (!cancelled && sourceRef.current === measurement.source) {
          setMeasurementError(err instanceof Error ? err.message : "Could not render document preview.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [v2, measurement, source, visiblePages, pageImages, mergePageImages]);

  const resolveMeasuredExport = async (activeSource: string) => {
    const activeV2 = isResumeLayoutV2Enabled() && activeSource.includes("// ResumeForge layout v2");
    if (!activeV2) return undefined;
    if (getLiveSource() !== activeSource) throw new Error("The document changed. Try again.");

    let currentMeasurement =
      measurement?.source === activeSource
        ? measurement
        : settledCacheRef.current.get(activeSource) || null;
    let currentTwoPageApproval = twoPageApproval;
    let currentReviewApproval = reviewApproval;

    if (!currentMeasurement) {
      const [{ measureTypstPageCount }, hash] = await Promise.all([
        import("@/lib/typst/compiler"),
        approvalHash(activeSource),
      ]);
      if (getLiveSource() !== activeSource) throw new Error("The document changed during export. Try again.");
      const measured = await measureTypstPageCount(activeSource, {
        callerId: "editor-preview-measure",
        mode: "export",
      });
      if (getLiveSource() !== activeSource) throw new Error("The document changed during export. Try again.");
      currentMeasurement = { source: measured.source, pages: measured.pageCount, pdf: measured.pdf };
      cacheSettledMeasurement(currentMeasurement);
      setMeasurement(currentMeasurement);
      if (activeSource.includes(`// @layout-two-pages-approved: ${hash}\n`)) {
        currentTwoPageApproval = activeSource;
        setTwoPageApproval(activeSource);
      }
      if (activeSource.includes(`// @layout-review-approved: ${hash}\n`)) {
        currentReviewApproval = activeSource;
        setReviewApproval(activeSource);
      }
    }

    assertLayoutExportReady(activeSource, currentMeasurement, currentTwoPageApproval, currentReviewApproval);
    return {
      pdf: currentMeasurement.pdf,
      measurement: currentMeasurement,
      twoPageApproval: currentTwoPageApproval,
      reviewApproval: currentReviewApproval,
    };
  };

  const approve = async (kind: "two-pages" | "review") => {
    if (!onApplyLayout) return;
    const baseSource = getLiveSource();
    try {
      if (
        sourceRef.current !== baseSource ||
        measurement?.source !== baseSource ||
        pageImages?.source !== baseSource
      ) {
        throw new Error("The preview is still updating. Try again.");
      }
      let approvedSource = baseSource;
      let approvedMeasurement: { source: string; pages: number; pdf: Uint8Array } | null = null;
      if (kind === "two-pages" && parseManagedResume(baseSource)) {
        const [{ fitManagedLayout }, { measureTypstPageCount }] = await Promise.all([
          import("@/lib/typst/layout-fit"), import("@/lib/typst/compiler"),
        ]);
        const result = await fitManagedLayout(baseSource, 2, async (candidate) => {
          const existing = settledCacheRef.current.get(candidate);
          if (existing) {
            approvedMeasurement = existing;
            return existing.pages;
          }
          const measured = await measureTypstPageCount(candidate, { callerId: "editor-preview-fit", mode: "live" });
          const entry = { source: measured.source, pages: measured.pageCount, pdf: measured.pdf };
          cacheSettledMeasurement(entry);
          approvedMeasurement = entry;
          return measured.pageCount;
        });
        if (result.status !== "fit") throw new Error("Could not find a readable two-page layout.");
        approvedSource = result.source;
      }
      const hash = await approvalHash(approvedSource);
      if (getLiveSource() !== baseSource) throw new Error("The document changed. Review it again.");
      const existing = kind === "two-pages" ? /^\/\/ @layout-two-pages-approved: [a-f0-9]{64}\r?\n/gm : /^\/\/ @layout-review-approved: [a-f0-9]{64}\r?\n/gm;
      const finalSource = `// @layout-${kind}-approved: ${hash}\n${approvedSource.replace(existing, "")}`;
      if (approvedMeasurement) {
        const currentMeasurement = approvedMeasurement as { source: string; pages: number; pdf: Uint8Array };
        cacheSettledMeasurement({ source: finalSource, pages: currentMeasurement.pages, pdf: currentMeasurement.pdf });
      }
      onApplyLayout(finalSource, baseSource);
    } catch (err) { setExportError(err instanceof Error ? err.message : "Could not record approval."); }
  };

  const fitToOnePage = async () => {
    if (!onApplyLayout) return;
    const baseSource = getLiveSource();
    setIsFitting(true);
    setExportError(null);
    try {
      const { fitManagedLayout } = await import("@/lib/typst/layout-fit");
      const { measureTypstPageCount } = await import("@/lib/typst/compiler");
      const result = await fitManagedLayout(baseSource, 1, async (candidate) => {
        const existing = settledCacheRef.current.get(candidate);
        if (existing) return existing.pages;
        const measured = await measureTypstPageCount(candidate, { callerId: "editor-preview-fit", mode: "live" });
        cacheSettledMeasurement({ source: measured.source, pages: measured.pageCount, pdf: measured.pdf });
        return measured.pageCount;
      });
      if (getLiveSource() !== baseSource) throw new Error("The document changed while fitting. Try again.");
      if (result.status === "fit") {
        const cleanedSource = result.source.replace(
          /^\/\/ @layout-two-pages-approved: [a-f0-9]{64}\r?\n/gm,
          ""
        );
        onApplyLayout(cleanedSource, baseSource);
      }
      else if (result.status === "no-fit") throw new Error("This resume does not fit on one page with the readable profiles. Review content or use two pages.");
      else if (result.status === "unmanaged") throw new Error("This source has custom settings and cannot be fitted automatically.");
      else throw new Error("Could not compile and measure the layout profiles.");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not fit the document.");
    } finally { setIsFitting(false); }
  };

  // Task 9.5: Unified ATS Grade view state ("closed" | "summary" | "full")
  const [gradeView, setGradeView] = useState<"closed" | "summary" | "full">("closed");
  const returnToSummaryRef = useRef(false);
  const [roleProfile, setRoleProfile] = useState<RoleProfile>("Backend");
  const showGrade = gradeView === "full";
  const showDockedGrade = gradeView === "summary";
  const clip = <svg aria-hidden="true" viewBox="472 390 154 289" className="pointer-events-none absolute left-[4.7%] top-[-1.3%] z-10 w-[6.8%] rotate-4 drop-shadow-md"><image width="2048" height="2048" href="/landing/match-15.webp" /></svg>;
  const [previewView, setPreviewView] = useState<"fit" | "actual">("fit");
  const [navigation, setNavigation] = useState<{source:string;targets:ReturnType<typeof paperTargets>}|null>(null);
  const editable = Boolean(onEditTarget);
  useEffect(()=>{
    if (!measurement || !editable || measurement.source !== source) return;
    let cancelled = false;
    void import("@/lib/typst/compiler")
      .then(({readPdfReview})=>readPdfReview(measurement.pdf))
      .then(({items})=>{
        if(!cancelled)setNavigation({source,targets:paperTargets(source,items)});
      }).catch(()=>{if(!cancelled)setNavigation(null);});
    return ()=>{cancelled=true;};
  }, [measurement, source, editable]);

  const [manualWidth, setManualWidth] = useState<number | null>(null);
  const [sheetWidth, setSheetWidth] = useState(0);
  const savedScrollPosRef = useRef<{ top: number; left: number }>({ top: 0, left: 0 });
  const hasToggledFocusRef = useRef(false);
  const focusToggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const closingForEditTargetRef = useRef(false);

  const handleFocusedChange = useCallback((nextFocused: boolean) => {
    if (scrollContainerRef.current) {
      savedScrollPosRef.current = {
        top: scrollContainerRef.current.scrollTop,
        left: scrollContainerRef.current.scrollLeft,
      };
    }
    hasToggledFocusRef.current = true;
    setFocused(nextFocused);
  }, []);

  useLayoutEffect(() => {
    if (!hasToggledFocusRef.current) return;
    const { top, left } = savedScrollPosRef.current;
    const restore = () => {
      const container = scrollContainerRef.current;
      if (!container) return;
      container.scrollTop = top;
      container.scrollLeft = left;
    };
    restore();
    if (typeof requestAnimationFrame === "function") {
      const rafId = requestAnimationFrame(restore);
      return () => cancelAnimationFrame(rafId);
    }
  }, [focused]);

  const paperWidth = manualWidth ?? (previewView === "actual" ? 816 : undefined);
  const sheetStyle = {width: paperWidth ?? "min(100%,clamp(320px,calc(77cqh - 2px),816px))"};

  function paperEdits(page?: number) {
    if (!onEditTarget || !measurement || navigation?.source !== source || isCompiling || error) {
      return { overlay: null, fallback: null };
    }

    const pages = page === undefined ? measurement.pages : 1;
    const effectiveWidth = sheetWidth > 0 ? sheetWidth : (paperWidth ?? DEFAULT_FIT_PAGE_WIDTH_PX);
    const pageHeightPx = (effectiveWidth * 11) / 8.5;
    const targets = page === undefined
      ? navigation.targets
      : navigation.targets.filter((target) => target.page === page);
    const { overlays, fallback } = paperEditControls(targets, pageHeightPx);
    const choose = (target: PaperTarget) => {
      if (getLiveSource() !== source) return;
      if (focused) {
        closingForEditTargetRef.current = true;
        handleFocusedChange(false);
      }
      onEditTarget(target);
    };
    return {
      overlay: overlays.map((target, index) => (
        <button
          key={`${target.page}-${target.field}-${index}`}
          type="button"
          aria-label={`Edit ${target.label}`}
          className={styles.paperEdit}
          style={{
            top: ((page === undefined ? target.page * 100 : 0) + target.top) / pages + "%",
            height: target.height / pages + "%",
          }}
          onClick={() => choose(target)}
        />
      )),
      fallback: fallback.length ? (
        <div
          role="group"
          aria-label={page === undefined ? "Preview editing shortcuts" : `Page ${page + 1} editing shortcuts`}
          className={styles.paperEditList}
        >
          {fallback.map((target, index) => (
            <button
              key={`${target.page}-${target.field}-${index}`}
              type="button"
              onClick={() => choose(target)}
            >
              Edit {target.label}
            </button>
          ))}
        </div>
      ) : null,
    };
  }
  const legacyPaperEdits = v2 ? null : paperEdits();
  useEffect(() => {
    const sheet = scrollContainerRef.current?.querySelector<HTMLElement>("[data-paper]");
    if (!sheet) return;
    setSheetWidth(sheet.offsetWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setSheetWidth(sheet.offsetWidth));
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [svg, sanitizedSvg, measurement, showGrade, v2, focused]);
  const [statusNeedsOwnRow, setStatusNeedsOwnRow] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const leftToolbarGroupRef = useRef<HTMLDivElement>(null);
  const statusBarRef = useRef<HTMLDivElement>(null);
  const rightControlsRef = useRef<HTMLDivElement>(null);

  const measureToolbarFit = useCallback(() => {
    if (typeof window === "undefined") return;
    const width = window.innerWidth;
    if (!v2 || width < 640) {
      setStatusNeedsOwnRow(false);
      return;
    }
    const toolbar = toolbarRef.current;
    const leftGroup = leftToolbarGroupRef.current;
    const statusEl = statusBarRef.current;
    const rightGroup = rightControlsRef.current;
    if (!toolbar || !leftGroup || !statusEl || !rightGroup) {
      setStatusNeedsOwnRow(false);
      return;
    }
    const children = Array.from(statusEl.children) as HTMLElement[];
    const statusIntrinsicWidth =
      children.reduce((total, child) => total + child.offsetWidth, 0) +
      Math.max(0, children.length - 1) * 8;
    const available = toolbar.clientWidth - 20;
    const required = leftGroup.offsetWidth + statusIntrinsicWidth + rightGroup.offsetWidth + 24;
    setStatusNeedsOwnRow(required > available);
  }, [v2]);

  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureToolbarFit());
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [measureToolbarFit, focused]);

  const measuredPageCount = measurement?.pages ?? 0;
  const hasMeasurementError = Boolean(measurementError);
  const hasTwoPageApproval = Boolean(twoPageApproval);
  const hasReviewApproval = Boolean(reviewApproval);
  const effectiveError = error ?? (v2 ? measurementErrorDetail : null);
  const effectiveIsCompiling = isCompiling || (v2 && isMeasuring);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const width = window.innerWidth;
    if (!v2 || width < 640 || width >= 1024) {
      setStatusNeedsOwnRow(false);
      return;
    }
    const rafId = window.requestAnimationFrame(() => measureToolbarFit());
    return () => window.cancelAnimationFrame(rafId);
  }, [
    v2,
    measureToolbarFit,
    measuredPageCount,
    hasMeasurementError,
    isFitting,
    hasTwoPageApproval,
    hasReviewApproval,
    effectiveIsCompiling,
    showGrade,
    previewView,
  ]);

  const openFullGrade = useCallback((fromSummary = false) => {
    returnToSummaryRef.current = fromSummary;
    setGradeView("full");
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // One Grade toggle: on xl+ the grade docks beside the paper so the sheet stays visible;
  // narrower stages have no room for a column and show the full rubric instead.
  const handleToggleGrade = useCallback(() => {
    const canDock =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 1280px)").matches;
    // A summary left open after the stage narrowed below xl is hidden, so treat it as closed.
    if (gradeView === "full" || (gradeView === "summary" && canDock)) {
      returnToSummaryRef.current = false;
      setGradeView("closed");
      return;
    }
    if (canDock) setGradeView("summary");
    else openFullGrade(false);
  }, [gradeView, openFullGrade]);

  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const effectiveRequirements = extractedRequirements || EMPTY_EXTRACTED_REQUIREMENTS;
  const measuredPages = measurement?.source === source ? measurement.pages : undefined;

  // Deferred client-side Ember Ink ATS Grade computation for the docked Editor grade rail
  const deferredSource = useDeferredValue(source);
  const liveAtsGrade = useMemo<AtsEvaluationResult | null>(() => {
    if (!showDockedGrade || !hasMounted || deferredSource.trim().length === 0) return null;
    const deferredMeasuredPages = measurement?.source === deferredSource ? measurement.pages : undefined;
    return evaluateAtsScore(
      deferredSource,
      effectiveRequirements,
      roleProfile,
      { measuredPages: deferredMeasuredPages }
    );
  }, [deferredSource, effectiveRequirements, hasMounted, measurement, roleProfile, showDockedGrade]);

  const dockedDisplayState = useMemo(
    () => (liveAtsGrade ? getAtsDisplayState(liveAtsGrade, effectiveRequirements, roleTitle) : null),
    [effectiveRequirements, liveAtsGrade, roleTitle]
  );

  const [canDirectExport, setCanDirectExport] = useState(false);

  const evaluateCanDirectExport = useCallback(() => {
    try {
      assertCanExport(getLiveSource(), masterFacts, { allowUnfrozenMasterSelfExport });
      setCanDirectExport(true);
    } catch {
      setCanDirectExport(false);
    }
  }, [getLiveSource, masterFacts, allowUnfrozenMasterSelfExport]);

  const handleExportPdf = async () => {
    evaluateCanDirectExport();
    const activeSource = getLiveSource();
    try {
      setIsExporting(true);
      setExportError(null);

      // Phase 11.2 Mechanical Guardrail Gate
      assertCanExport(activeSource, masterFacts, { allowUnfrozenMasterSelfExport });

      const resolvedExport = await resolveMeasuredExport(activeSource);
      const { compileTypstToPdf } = await import("@/lib/typst/compiler");
      const pdfBytes = resolvedExport?.pdf || await compileTypstToPdf(activeSource, { mode: "export" });
      if (getLiveSource() !== activeSource) throw new Error("The document changed during export. Try again.");
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
      downloadBlob(blob, "resume.pdf");
    } catch (err) {
      evaluateCanDirectExport();
      setExportError(err instanceof Error ? err.message : "Failed to export PDF");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportDocx = async () => {
    evaluateCanDirectExport();
    const activeSource = getLiveSource();
    try {
      setIsExporting(true);
      setExportError(null);

      // Phase 11.2 Mechanical Guardrail Gate
      assertCanExport(activeSource, masterFacts, { allowUnfrozenMasterSelfExport });

      const { generateAtsDocx } = await import("@/lib/export/docx");
      const docxBytes = await generateAtsDocx(activeSource, { facts: masterFacts || undefined });
      const blob = new Blob([docxBytes.buffer as ArrayBuffer], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      downloadBlob(blob, "resume.docx");
    } catch (err) {
      evaluateCanDirectExport();
      setExportError(err instanceof Error ? err.message : "Failed to export DOCX");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportTypst = () => {
    try {
      const blob = new Blob([getLiveSource()], { type: "text/plain;charset=utf-8" });
      downloadBlob(blob, "resume.typ");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to export Typst source");
    }
  };

  const handleExportTxt = async () => {
    try {
      const { cleanTypstToText } = await import("@/lib/export/resume-text");
      const cleanTxt = cleanTypstToText(getLiveSource());

      const blob = new Blob([cleanTxt], { type: "text/plain;charset=utf-8" });
      downloadBlob(blob, "resume.txt");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to export Text resume");
    }
  };

  const handleExportJson = async () => {
    try {
      const { exportJsonResume } = await import("@/lib/export/json-resume");
      const jsonResume = exportJsonResume(getLiveSource());
      const blob = new Blob([JSON.stringify(jsonResume, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      downloadBlob(blob, "resume.json");
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to export JSON resume");
    }
  };

  const handleExportZip = async () => {
    evaluateCanDirectExport();
    const activeSource = getLiveSource();
    const activeV2 = isResumeLayoutV2Enabled() && activeSource.includes("// ResumeForge layout v2");
    try {
      setIsExporting(true);
      setExportError(null);

      const resolvedExport = await resolveMeasuredExport(activeSource);
      const { generateApplicationPackageZip, sanitizeZipFilename } = await import("@/lib/export/zip");
      const zipBytes = await generateApplicationPackageZip({
        typstSource: activeSource,
        compiledPdf: resolvedExport?.pdf,
        layoutMeasurement: activeV2 ? (resolvedExport?.measurement ?? measurement) : undefined,
        twoPageApproval: resolvedExport ? resolvedExport.twoPageApproval : twoPageApproval,
        reviewApproval: resolvedExport ? resolvedExport.reviewApproval : reviewApproval,
        masterFacts: masterFacts || undefined,
        allowUnfrozenMasterSelfExport,
        job: roleTitle
          ? {
              company: "Target Company",
              roleTitle: roleTitle,
              requirements: extractedRequirements,
            }
          : null,
      });

      if (getLiveSource() !== activeSource) throw new Error("The document changed during export. Try again.");
      const blob = new Blob([zipBytes.buffer as ArrayBuffer], {
        type: "application/zip",
      });
      downloadBlob(blob, sanitizeZipFilename("Target_Company", roleTitle || "Resume"));
    } catch (err) {
      evaluateCanDirectExport();
      setExportError(
        err instanceof Error
          ? err.message
          : "Package creation failed. You can try again or download individual PDF / DOCX files below."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const previewBody = (
    <>
      {/* 32px Pane Toolbar on lg+, compact multi-row status bar on narrow screens */}
      <div
        ref={toolbarRef}
        data-testid="preview-pane-toolbar"
        className={cn(styles.previewTools,"flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-outline/70 bg-panel px-3 py-1 text-xs text-text-secondary lg:h-8 lg:flex-nowrap lg:py-0 lg:overflow-hidden")}
      >
        <div
          ref={leftToolbarGroupRef}
          className="order-1 flex min-w-0 shrink-0 items-center gap-x-2 overflow-hidden"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-status-success" />
          <button
            type="button"
            data-testid="preview-mode-pdf"
            onClick={() => {
              if (gradeView === "full") {
                setGradeView(returnToSummaryRef.current ? "summary" : "closed");
                returnToSummaryRef.current = false;
              }
            }}
            aria-pressed={!showGrade}
            className="font-semibold text-foreground shrink-0 hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            title="Show live paper preview"
          >
            Preview
          </button>
          {!v2 && navigation?.source === source && navigation.targets.length>0 && <span className="hidden xl:inline text-text-secondary">· Click a section to edit</span>}
          {effectiveIsCompiling && !effectiveError && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />}
        </div>

        {v2 && (
          <div
            ref={statusBarRef}
            className={cn(
              "order-3 flex basis-full flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-outline/50 pt-1.5 pb-0.5 text-xs font-mono tabular-nums text-text-secondary",
              !statusNeedsOwnRow && "sm:order-2 sm:basis-auto sm:w-auto sm:min-w-0 sm:flex-1 sm:flex-nowrap sm:overflow-hidden sm:border-t-0 sm:py-0"
            )}
            role="status"
            data-testid="layout-page-status"
          >
            <span className="whitespace-nowrap">
              {measurementError
                ? `Measurement failed: ${formatTypstDiagnosticMessage(measurementError)}`
                : !measurement || measurement.source !== source
                ? effectiveError
                  ? "Syntax error — preview paused"
                  : "Measuring…"
                : `${measurement.pages} ${measurement.pages === 1 ? "page" : "pages"} measured`}
            </span>
            {onApplyLayout && (
              <button
                type="button"
                className="shrink-0 whitespace-nowrap underline font-semibold text-primary hover:text-primary/80 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm py-0.5 lg:py-0"
                disabled={isFitting}
                title="Adjust layout spacing so the resume fits on one page"
                onClick={() => void fitToOnePage()}
              >
                {isFitting ? "Fitting…" : "Fit to one page"}
              </button>
            )}
            {source.includes("// @layout-v2-link-placement-required") && (
              <span className="shrink-0 whitespace-nowrap text-status-warning">· Place links in Visual Form</span>
            )}
            {source.includes("// @layout-v2-review-required") && (
              <span className="shrink-0 whitespace-nowrap">
                · <button type="button" className="underline font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm py-0.5 lg:py-0" onClick={() => void approve("review")}>I reviewed this content</button>
                {reviewApproval === source && " ✓"}
              </span>
            )}
            {measurement?.source === source && measurement.pages === 2 && (
              <span className="shrink-0 whitespace-nowrap">
                <button type="button" className="underline font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm py-0.5 lg:py-0" onClick={() => void approve("two-pages")}>Use two pages</button>
                {twoPageApproval === source && " ✓"}
              </span>
            )}
            {measurement?.source === source && measurement.pages > 2 && (
              <span className="shrink-0 whitespace-nowrap text-text-muted">· Trim to ≤2 pages</span>
            )}
          </div>
        )}

        <div
          ref={rightControlsRef}
          className={cn(
            "order-2 flex items-center gap-1.5 shrink-0",
            v2 && !statusNeedsOwnRow && "sm:order-3"
          )}
        >
          <button
            type="button"
            onClick={() => {setManualWidth(null); setPreviewView((v) => (v === "fit" ? "actual" : "fit"));}}
            data-testid="preview-view-toggle-btn"
            aria-label={previewView === "fit" ? "Show actual size" : "Fit page"}
            aria-pressed={previewView === "actual"}
            className="inline-flex h-7 lg:h-6 items-center rounded border border-outline/70 bg-elevated px-1.5 sm:px-2 text-xs font-mono tabular-nums text-text-secondary hover:bg-muted hover:text-foreground transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Toggle preview zoom (Fit page or 100% actual size)"
          >
            {previewView === "fit" ? "Actual size" : "Fit page"}
          </button>

          <button
            type="button"
            onClick={handleToggleGrade}
            data-testid="grade-resume-btn"
            aria-pressed={gradeView !== "closed"}
            className={`inline-flex h-7 lg:h-6 items-center gap-1 rounded border px-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              gradeView !== "closed"
                ? "border-primary/60 bg-primary/15 text-primary"
                : "border-outline/70 bg-elevated text-foreground hover:bg-muted"
            }`}
            title="Grade current draft against ATS evaluation engine"
          >
            <BarChart3 className="h-3 w-3 text-signal" />
            Grade
          </button>

          <DropdownMenu onOpenChange={(open) => { if (open) evaluateCanDirectExport(); }}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={isExporting}
                data-testid="export-dropdown-btn"
                className="inline-flex h-7 lg:h-6 items-center gap-1 rounded bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isExporting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Download className="h-3 w-3" />
                )}
                Export
                <ChevronDown className="h-3 w-3 opacity-80" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 bg-popover border-outline/70 text-popover-foreground">
              <DropdownMenuItem
                onClick={handleExportPdf}
                data-testid="export-pdf-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <Download className="size-3.5 text-primary" />
                <span>Compiled PDF (.pdf)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportDocx}
                data-testid="export-docx-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <FileText className="size-3.5 text-status-info" />
                <span>Word ATS (.docx)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportTypst}
                data-testid="export-typst-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <FileText className="size-3.5 text-primary" />
                <span>Typst Source (.typ)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportTxt}
                data-testid="export-txt-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <FileText className="size-3.5 text-status-success" />
                <span>Plain Text ATS (.txt)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportJson}
                data-testid="export-json-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <FileText className="size-3.5 text-text-secondary" />
                <span>JSON Resume (.json)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleExportZip}
                data-testid="export-zip-menu-item"
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <Package className="size-3.5 text-primary" />
                <span>Application Package (.zip)</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu onOpenChange={(open) => { if (open) evaluateCanDirectExport(); }}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="More preview actions"
                title="More preview actions"
                data-testid="preview-more-actions-btn"
                className="inline-flex h-7 w-7 lg:h-6 lg:w-6 items-center justify-center rounded border border-outline/70 bg-elevated text-text-secondary hover:bg-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 bg-popover border-outline/70 text-popover-foreground">
              <DropdownMenuItem
                onClick={onResetTemplate}
                className="cursor-pointer text-xs flex items-center gap-2"
              >
                <RefreshCw className="size-3.5 text-text-secondary" />
                <span>Reset Template</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Main Preview Body: Paper Stage + Docked Ember Ink ATS Grade Column */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div
          ref={scrollContainerRef}
          style={{backgroundColor:"#1c1816",backgroundImage:"radial-gradient(#d2a77b20 0.7px,transparent 0.9px),radial-gradient(ellipse at top,#302722,transparent 80%)",backgroundSize:"15px 15px,100% 100%"}}
          className="relative flex-1 min-w-0 min-h-0 overflow-auto px-4 pb-[68px] pt-3 sm:px-6 lg:pt-2 flex flex-col [align-items:safe_center] [container-type:size]"
        >
        {/* Task 9.5: Dark ATS Grade Overlay Breakdown */}
        {showGrade && (
          <div data-testid="editor-ats-score-overlay" className="w-full max-w-[850px] mb-4">
            {!source || !source.trim() ? (
              <div
                data-testid="editor-grade-error"
                className="p-4 bg-panel border border-status-danger/60 rounded-[10px] flex items-center justify-between gap-3 text-xs text-foreground"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-status-danger shrink-0" />
                  <span>Cannot grade an empty document. Please enter valid Typst source.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGradeView("closed");
                    returnToSummaryRef.current = false;
                  }}
                  className="text-text-secondary hover:text-foreground text-xs underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Dismiss
                </button>
              </div>
            ) : (
              <AtsScorePanel
                typstContent={source}
                extractedRequirements={effectiveRequirements}
                roleTitle={roleTitle}
                measuredPages={measuredPages}
                initialProfile={roleProfile}
                onProfileChange={setRoleProfile}
              />
            )}
          </div>
        )}

        {/* Error Banner overlay at top if present */}
        {effectiveError && (
          <div
            data-testid="typst-error-banner"
            className="w-full max-w-[clamp(350px,calc(77cqh_-_32px),816px)] mb-3 rounded-[10px] border border-status-danger/60 bg-panel p-3 text-xs text-foreground"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-status-danger shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="flex items-center gap-2 font-semibold">
                  <span>Compilation Error</span>
                  {typeof effectiveError.line === "number" && (
                    <span className="rounded bg-status-danger/20 border border-status-danger/40 px-1.5 py-0.5 text-xs font-bold text-status-danger tabular-nums">
                      Line {effectiveError.line}
                    </span>
                  )}
                </div>
                <p className="mt-1 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-text-secondary">
                  {formatTypstDiagnosticMessage(effectiveError.message)}
                </p>
                {(Boolean(svg) || Boolean(measurement) || Boolean(onTriggerRepair)) && (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {Boolean(svg) || Boolean(measurement) ? (
                      <p className="text-xs text-text-muted">
                        Showing last valid compilation preview below.
                      </p>
                    ) : (
                      <span />
                    )}
                    {onTriggerRepair && (
                      <button
                        type="button"
                        onClick={() => {
                          const lineNum = typeof effectiveError.line === "number" ? effectiveError.line : undefined;
                          const colNum =
                            "column" in effectiveError && typeof effectiveError.column === "number"
                              ? effectiveError.column
                              : undefined;
                          let excerpt: string | undefined = undefined;
                          if (source && lineNum) {
                            const lines = source.split("\n");
                            excerpt = lines.slice(Math.max(0, lineNum - 3), lineNum + 2).join("\n");
                          }
                          onTriggerRepair({
                            compileError: formatTypstDiagnosticMessage(effectiveError.message),
                            line: lineNum,
                            column: colNum,
                            sourceExcerpt: excerpt,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="fix-typst-ai-btn"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Fix with AI
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {exportError && (
          <div
            data-testid="export-error-recovery-banner"
            className="w-full max-w-[clamp(350px,calc(77cqh_-_32px),816px)] mb-3 rounded-[10px] border border-status-warning/60 bg-panel p-3 text-xs text-foreground space-y-2"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-status-warning">
                Export Notice: {exportError}
              </p>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="text-text-secondary hover:text-foreground text-xs underline font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                Dismiss
              </button>
            </div>
            {canDirectExport && (
              <div className="flex items-center gap-2 pt-1 border-t border-outline/60">
                <span className="text-xs text-text-secondary font-semibold">Fallback direct downloads:</span>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  data-testid="fallback-download-pdf-btn"
                  className="px-2 py-0.5 rounded bg-elevated border border-outline/70 text-primary hover:bg-muted font-semibold text-xs inline-flex items-center gap-1"
                >
                  <Download className="size-3" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDocx}
                  data-testid="fallback-download-docx-btn"
                  className="px-2 py-0.5 rounded bg-elevated border border-outline/70 text-status-info hover:bg-muted font-semibold text-xs inline-flex items-center gap-1"
                >
                  <FileText className="size-3" />
                  <span>DOCX</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* White Paper Sheet Preview Container (1px edge + 1 restrained shadow) */}
        {v2 && measurement ? (
          <div
            className="relative shrink-0 flex flex-col gap-5" data-paper="" style={sheetStyle}
            data-testid="layout-page-preview"
          >
            {clip}
            {Array.from({ length: measurement.pages }, (_, index) => {
              const pageNumber = index + 1;
              const renderedImage =
                pageImages?.source === measurement.source ? pageImages.pages[pageNumber] : undefined;
              const edits = renderedImage ? paperEdits(index) : null;
              return (
                <React.Fragment key={pageNumber}>
                  <div
                    data-page-slot={pageNumber}
                    ref={(el) => {
                      if (el) pageSlotRefs.current.set(pageNumber, el);
                      else pageSlotRefs.current.delete(pageNumber);
                    }}
                    className="relative overflow-hidden border border-hairline bg-paper text-paper-ink shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
                  >
                    {edits?.overlay}
                    {/* Browser-rendered pages reflect the same PDF bytes used for export. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={renderedImage || BLANK_PAGE_PLACEHOLDER}
                      alt={`Resume page ${pageNumber}`}
                      width={816}
                      height={1056}
                      data-page-number={pageNumber}
                      data-page-rendered={renderedImage ? "true" : "false"}
                      className={renderedImage ? "block h-auto w-full" : "block h-auto w-full aspect-[8.5/11]"}
                    />
                  </div>
                  {edits?.fallback}
                </React.Fragment>
              );
            })}
          </div>
        ) : svg ? (
          sanitizedSvg?.raw === svg && sanitizedSvg.error ? (
            <div
              data-testid="typst-preview-sanitize-error"
              role="alert"
              className="w-full max-w-[clamp(350px,calc(77cqh_-_32px),816px)] rounded-[10px] border border-status-danger/60 bg-panel p-4 text-xs text-foreground"
            >
              <p className="font-semibold text-status-danger">Unsafe or invalid preview blocked</p>
              <p className="mt-1 text-text-secondary">{sanitizedSvg.error}</p>
            </div>
          ) : sanitizedSvg?.raw === svg && sanitizedSvg.clean ? (
            <div data-paper="" style={sheetStyle} className="shrink-0">
              <div
                data-testid="typst-paper-sheet"
                className="relative rounded-[2px] bg-paper text-paper-ink border border-hairline shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
              >
                {clip}
                {legacyPaperEdits?.overlay}
                <div
                  data-testid="typst-preview-svg"
                  className="typst-preview-svg w-full overflow-hidden [&_svg]:w-full [&_svg]:h-auto [&_svg]:max-w-full"
                  dangerouslySetInnerHTML={{ __html: sanitizedSvg.clean }}
                />
              </div>
              {legacyPaperEdits?.fallback}
            </div>
          ) : (
            <div data-testid="paper-placeholder" className={`${previewView === "actual" ? "w-[816px] shrink-0" : "w-full max-w-[clamp(350px,calc(77cqh_-_32px),816px)]"} aspect-[17/22] flex flex-col items-center justify-center rounded-[2px] border border-hairline bg-panel text-text-muted`}>
              <Loader2 className="h-6 w-6 animate-spin mb-2 text-primary" />
              <p className="text-xs">Verifying SVG preview…</p>
            </div>
          )
        ) : effectiveError ? (
          <div
            data-testid="typst-preview-error-empty"
            className="flex flex-col items-center justify-center h-64 text-center px-4"
          >
            <AlertCircle className="h-7 w-7 mb-2 text-status-danger/80" aria-hidden="true" />
            <p className="text-xs text-text-secondary">
              Preview unavailable until syntax errors are resolved.
            </p>
          </div>
        ) : (
          <div data-testid="paper-placeholder" className={`${previewView === "actual" ? "w-[816px] shrink-0" : "w-full max-w-[clamp(350px,calc(77cqh_-_32px),816px)]"} aspect-[17/22] flex flex-col items-center justify-center rounded-[2px] border border-hairline bg-panel text-text-muted`}>
            <Loader2 className="h-8 w-8 animate-spin mb-2 text-primary" />
            <p className="text-xs">Initializing Typst WASM compiler…</p>
          </div>
        )}
        </div>

        {!showGrade && !showDockedGrade && sheetWidth > 0 && (
          <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[#59483a] bg-panel px-2 py-1 text-[13px] font-semibold shadow-xl [&_button]:grid [&_button]:size-9 [&_button]:place-items-center [&_button]:rounded-md [&_button:hover]:bg-elevated">
            {measurement && <span className="whitespace-nowrap border-r border-outline px-2">{measurement.pages} {measurement.pages === 1 ? "page" : "pages"}</span>}
            <button type="button" aria-label="Zoom out" onClick={()=>setManualWidth(Math.max(240,sheetWidth-82))}><Minus size={16} aria-hidden="true"/></button>
            <span className="tabular-nums">{Math.round(sheetWidth / 8.16)}%</span>
            <button type="button" aria-label="Zoom in" onClick={()=>setManualWidth(Math.min(1632,sheetWidth+82))}><Plus size={16} aria-hidden="true"/></button>
            <button type="button" onClick={()=>{setManualWidth(null);setPreviewView("fit")}}>Fit</button>
            <button ref={focusToggleButtonRef} type="button" aria-label={focused ? "Exit focus" : "Focus preview"} onClick={()=>handleFocusedChange(!focused)}>{focused ? <Minimize size={16} aria-hidden="true"/> : <Maximize size={16} aria-hidden="true"/>}</button>
          </div>
        )}
        {/* Docked Right-Hand ATS Grade Column matching palette-lab.html#ember Section 03 */}
        {showDockedGrade && (
          <aside
            data-testid="editor-ats-grade-aside"
            aria-label="ATS Grade summary"
            className="hidden xl:flex w-[248px] 2xl:w-[268px] shrink-0 flex-col gap-3.5 border-l border-hairline bg-panel p-4 overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">ATS Grade</h2>
              <button
                type="button"
                data-testid="preview-mode-grade"
                onClick={() => openFullGrade(true)}
                className="font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                Full Rubric ▸
              </button>
            </div>

            {liveAtsGrade && dockedDisplayState ? (
              <>
                <div className="flex items-center gap-3.5">
                  <div
                    data-testid="editor-docked-ats-ring"
                    className="relative grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full"
                    style={{
                      background: `conic-gradient(rgb(var(--accent-contrast)) ${dockedDisplayState.overallRingPct}%, rgb(var(--border-hairline)) 0)`,
                      filter: dockedDisplayState.hasJobRequirements
                        ? "drop-shadow(0 0 14px rgb(var(--accent-contrast) / 0.35))"
                        : undefined,
                    }}
                  >
                    <div className="grid h-[58px] w-[58px] place-items-center rounded-full bg-panel font-sans text-heading-lg tracking-[-0.03em] tabular-nums text-foreground">
                      {dockedDisplayState.overallRingText}
                    </div>
                  </div>
                  <div className="min-w-0">
                    {dockedDisplayState.hasJobRequirements ? (
                      <>
                        <strong className="block text-sm font-semibold text-foreground">
                          {liveAtsGrade.overallScore >= 80
                            ? "Strong"
                            : liveAtsGrade.overallScore >= 60
                            ? "Solid"
                            : "Developing"}
                        </strong>
                        <p className="mt-0.5 text-xs text-muted-foreground truncate">
                          {roleTitle ? `vs. ${roleTitle}` : `vs. ${roleProfile} profile`}
                        </p>
                      </>
                    ) : (
                      <>
                        <strong className="block text-sm font-semibold text-foreground">
                          Base Health
                        </strong>
                        <p className="mt-0.5 text-xs text-muted-foreground leading-snug">
                          {dockedDisplayState.overallScoreSubtext}
                        </p>
                      </>
                    )}
                  </div>
                </div>

            <div className="flex flex-col gap-2.5 text-xs">
              <div className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1">
                <span className="text-text-secondary">Required keywords</span>
                <span
                  data-testid="editor-docked-keywords-value"
                  className="font-mono font-semibold tabular-nums text-foreground"
                >
                  {dockedDisplayState.hasRequiredSkills ? `${liveAtsGrade.requiredMatch.percentage}%` : "—"}
                </span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-hairline/70">
                  <i
                    className={`block h-full rounded-full ${
                      dockedDisplayState.requiredMatchPct >= 75 ? "bg-signal" : "bg-primary"
                    }`}
                    style={{ width: `${dockedDisplayState.requiredMatchPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1">
                <span className="text-text-secondary">Base health</span>
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {liveAtsGrade.baseHealth.percentage}%
                </span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-hairline/70">
                  <i
                    className={`block h-full rounded-full ${
                      liveAtsGrade.baseHealth.percentage >= 75 ? "bg-signal" : "bg-primary"
                    }`}
                    style={{ width: `${liveAtsGrade.baseHealth.percentage}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1">
                <span className="text-text-secondary">Role evidence</span>
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {liveAtsGrade.roleEvidence.percentage}%
                </span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-hairline/70">
                  <i
                    className={`block h-full rounded-full ${
                      liveAtsGrade.roleEvidence.percentage >= 75 ? "bg-signal" : "bg-primary"
                    }`}
                    style={{ width: `${liveAtsGrade.roleEvidence.percentage}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {liveAtsGrade.gaps.length > 0 ? (
                liveAtsGrade.gaps.slice(0, 2).map((issueText, idx) => {
                  const isUrgent = idx === 0;
                  return (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 rounded-[8px] border border-hairline bg-inset p-2.5 text-xs text-text-secondary"
                    >
                      <span
                        className={`shrink-0 rounded-[5px] border px-1.5 py-0.5 text-xs font-semibold ${
                          isUrgent
                            ? "border-status-danger/40 bg-status-danger/10 text-status-danger"
                            : "border-primary/40 bg-primary/10 text-primary"
                        }`}
                      >
                        {isUrgent ? "Urgent" : "Non-urgent"}
                      </span>
                      <span className="leading-snug">
                        {issueText.replace(/^Warning:\s*/i, "").replace(/^Penalized:\s*/i, "")}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="flex items-start gap-2.5 rounded-[8px] border border-hairline bg-inset p-2.5 text-xs text-text-secondary">
                  <span className="shrink-0 rounded-[5px] border border-signal/40 bg-signal/10 px-1.5 py-0.5 text-xs font-semibold text-status-success-soft">
                    Ready
                  </span>
                  <span className="leading-snug">
                    No baseline ATS gaps detected. Open Full Rubric to score against a job posting.
                  </span>
                </div>
              )}
            </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Waiting for resume source…
              </p>
            )}
          </aside>
        )}
      </div>
    </>
  );

  return (
    <>
      <div className="flex h-full flex-col overflow-hidden border-l border-hairline bg-inset">
        {!focused && previewBody}
      </div>
      <Dialog open={focused} onOpenChange={handleFocusedChange}>
        <DialogContent
          hideCloseButton
          aria-modal="true"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (closingForEditTargetRef.current) {
              closingForEditTargetRef.current = false;
              return;
            }
            const restore = () => {
              if (focusToggleButtonRef.current?.isConnected) {
                focusToggleButtonRef.current.focus({ preventScroll: true });
              }
            };
            restore();
            if (typeof requestAnimationFrame === "function") {
              requestAnimationFrame(restore);
            }
          }}
          className="fixed inset-0 left-0 top-0 z-50 flex h-screen w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-inset p-0 shadow-none data-[state=closed]:slide-out-to-left-0 data-[state=closed]:slide-out-to-top-0 data-[state=open]:slide-in-from-left-0 data-[state=open]:slide-in-from-top-0 data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100"
        >
          <DialogTitle className="sr-only">Full-screen resume preview</DialogTitle>
          {focused && (
            <div className="flex h-full flex-col overflow-hidden bg-inset">
              {previewBody}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
});
