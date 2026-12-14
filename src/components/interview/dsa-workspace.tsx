"use client";

import {
  formatPracticeTimer,
  getLatestAttemptForProblem,
  getTimerElapsedMs,
  getUniqueSolvedCount,
  hasUsedPracticeAid,
  listAttemptHistory,
  pauseTimer,
  readDraft,
  readTimer,
  recordAttempt,
  recordHintOpened,
  recordSolutionOpened,
  resetAttemptHistory,
  resetDraft,
  saveDraft,
  startTimer,
  type PracticeAttemptRecord,
  type PracticeConfidence,
  type PracticeOutcome,
  type PracticeTimerRecord,
} from "@/lib/practice/progression";

import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  recommendProblemsForJob,
  type DsaProblem,
  type DsaLanguage,
  type DsaRecommendation,
} from "@/lib/dsa-problems";
import { listSandboxProblems } from "@/lib/sandbox-problems";
import { executeDsaCode, type DsaExecutionSummary } from "@/lib/dsa-runner";
import {
  askSocraticCoach,
  auditDsaSubmission,
  type DsaChatMessage,
  type DsaInterviewStage,
  type DsaScorecard,
} from "@/lib/dsa-coach";
import {
  Play,
  RotateCcw,
  Sparkles,
  Lightbulb,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Terminal,
  ChevronDown,
  ChevronUp,
  Loader2,
  Bot,
  Send,
  Award,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const SANDBOX_PROBLEMS = listSandboxProblems();

const RUNNER_SECTIONS = [
  { id: "dsa-problem", label: "Problem" },
  { id: "dsa-code", label: "Code" },
  { id: "dsa-results", label: "Results" },
] as const;

const sectionHeadingClass = "scroll-mt-16 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const FILE_EXT: Record<DsaLanguage, string> = {
  javascript: "js",
  typescript: "ts",
  python: "py",
};

const selectClass =
  "min-h-11 sm:h-8 appearance-none rounded-md border border-hairline bg-elevated pl-2.5 pr-7 text-base sm:text-xs font-medium text-foreground transition-colors hover:border-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer";

const OUTCOME_OPTIONS: Array<{ value: PracticeOutcome; label: string; testId: string }> = [
  { value: "independent", label: "Solved independently", testId: "dsa-outcome-independent" },
  { value: "with_hints", label: "Solved with hints", testId: "dsa-outcome-with-hints" },
  { value: "retry", label: "Needs retry", testId: "dsa-outcome-retry" },
];

const CONFIDENCE_OPTIONS: Array<{ value: PracticeConfidence; label: string }> = [
  { value: 1, label: "Low" },
  { value: 2, label: "Medium" },
  { value: 3, label: "High" },
];

const OUTCOME_LABELS: Record<PracticeOutcome, string> = {
  independent: "Solved independently",
  with_hints: "Solved with hints",
  retry: "Needs retry",
};

const CONFIDENCE_LABELS: Record<PracticeConfidence, string> = {
  1: "Low",
  2: "Medium",
  3: "High",
};

export interface DsaTargetJobContext {
  id: string;
  company: string;
  roleTitle: string;
}

export function DsaWorkspace({
  embedded = false,
  targetJob = null,
}: {
  embedded?: boolean;
  targetJob?: DsaTargetJobContext | null;
}) {
  const searchParams = useSearchParams();
  const queryProblem = searchParams.get("problem") || searchParams.get("slug");
  const queryJd = searchParams.get("jd");
  const queryJobId = searchParams.get("jobId")?.trim() || "";
  const targetJobId = targetJob?.id || queryJobId;
  const selectedProblem =
    SANDBOX_PROBLEMS.find((problem) => problem.slug === queryProblem || problem.id === queryProblem) ??
    SANDBOX_PROBLEMS[0];

  const [selectedLanguage, setSelectedLanguage] = useState<DsaLanguage>("javascript");
  const [jdInput, setJdInput] = useState<string>(() => queryJd || "");
  const [recommendations, setRecommendations] = useState<DsaRecommendation[]>([]);
  const [isRecommenderOpen, setIsRecommenderOpen] = useState<boolean>(() => Boolean(queryJd));

  useEffect(() => {
    if (queryJd && !jdInput) {
      setJdInput(queryJd);
      setRecommendations(recommendProblemsForJob(queryJd, 5));
    }
  }, [queryJd, jdInput]);

  const handleSelectProblem = (slug: string) => {
    if (slug === selectedProblem.slug) return;
    const url = new URL(window.location.href);
    url.searchParams.set("problem", slug);
    url.searchParams.delete("slug");
    window.history.replaceState(null, "", url);
  };

  const handleRecommend = () => {
    if (!jdInput.trim()) return;
    setRecommendations(recommendProblemsForJob(jdInput, 5));
  };

  const difficultyBadgeStyle = (difficulty: DsaProblem["difficulty"]) => {
    switch (difficulty) {
      case "Easy":
        return "bg-status-success/10 text-status-success-soft border-status-success/25";
      case "Medium":
        return "bg-status-warning/15 text-status-warning border-status-warning/40";
      case "Hard":
        return "bg-status-danger/10 text-status-danger border-status-danger/30";
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col bg-rf-bg text-foreground",
        embedded ? "min-h-0 flex-1 overflow-y-auto overflow-x-hidden lg:overflow-hidden" : "min-h-screen overflow-x-hidden"
      )}
    >
      <nav aria-label="Runner sections" className="sticky top-0 z-20 grid shrink-0 grid-cols-3 gap-2 border-b border-hairline bg-rf-bg px-4 py-2 lg:hidden">
        {RUNNER_SECTIONS.map(({ id, label }) => (
          <a key={id} href={`#${id}`} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}>
            {label}
          </a>
        ))}
      </nav>

      {/* Toolbar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-hairline px-4 py-2.5 md:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 max-w-full">
            <label htmlFor="dsa-problem-select" className="sr-only">
              Select Problem
            </label>
            <select
              id="dsa-problem-select"
              name="dsaProblem"
              data-testid="dsa-problem-select"
              value={selectedProblem.slug}
              onChange={(e) => handleSelectProblem(e.target.value)}
              className={cn(selectClass, "w-full max-w-[16rem] truncate sm:w-auto sm:max-w-xs")}
            >
              {SANDBOX_PROBLEMS.map((problem) => (
                <option key={problem.slug} value={problem.slug}>
                  {problem.title} ({problem.difficulty})
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
          </div>

          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
              difficultyBadgeStyle(selectedProblem.difficulty)
            )}
          >
            {selectedProblem.difficulty}
          </span>
          <span className="rounded-full border border-hairline bg-panel px-2.5 py-0.5 text-xs font-medium text-text-secondary">
            {selectedProblem.pattern}
          </span>
          <span className="hidden font-mono text-xs tabular-nums text-muted-foreground xl:inline">
            Time {selectedProblem.optimalTimeComplexity} · Space {selectedProblem.optimalSpaceComplexity}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsRecommenderOpen((prev) => !prev)}
          aria-expanded={isRecommenderOpen}
          className="inline-flex min-h-11 sm:h-8 items-center gap-1.5 rounded-md border border-hairline bg-panel px-3 text-xs font-medium text-text-secondary transition-colors hover:border-control hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <Sparkles className="h-3.5 w-3.5 text-status-warning" aria-hidden />
          <span>Match with Job Description</span>
          {isRecommenderOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          )}
        </button>
      </header>

      {/* Collapsible JD recommender */}
      {isRecommenderOpen && (
        <section className="shrink-0 border-b border-hairline bg-panel/50 px-4 py-3 md:px-6">
          <div className="mx-auto max-w-5xl space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold text-foreground">Find problems for a target role</h2>
              <span className="text-xs text-muted-foreground">
                Ranks problems by keyword overlap with the job description
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                id="dsa-jd-filter-input"
                name="dsaJobDescription"
                data-testid="dsa-jd-filter-input"
                value={jdInput}
                onChange={(e) => setJdInput(e.target.value)}
                placeholder="Paste a job description snippet, e.g. backend systems, distributed caching…"
                aria-label="Target job description snippet"
                className="h-16 flex-1 resize-none rounded-lg border border-hairline bg-inset p-2.5 text-base sm:text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              />
              <button
                type="button"
                data-testid="dsa-jd-recommend-btn"
                onClick={handleRecommend}
                className="flex min-h-11 sm:min-h-0 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-44"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>Rank Problems</span>
              </button>
            </div>

            {recommendations.length > 0 && (
              <div className="grid grid-cols-1 gap-2 pt-1 md:grid-cols-2 lg:grid-cols-3">
                {recommendations.map((rec) => {
                  const isCurrent = rec.problem.slug === selectedProblem.slug;
                  return (
                    <button
                      type="button"
                      key={rec.problem.slug}
                      onClick={() => handleSelectProblem(rec.problem.slug)}
                      className={cn(
                        "flex flex-col justify-between gap-1.5 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                        isCurrent
                          ? "border-status-warning/40 bg-status-warning/15"
                          : "border-hairline bg-inset hover:border-control"
                      )}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {rec.problem.title}
                        </span>
                        <span className="shrink-0 rounded-full bg-status-warning/15 px-1.5 py-0.5 font-mono text-xs tabular-nums text-status-warning">
                          {rec.relevanceScore}% match
                        </span>
                      </span>
                      <span
                        data-testid="dsa-match-reason"
                        className="line-clamp-2 text-xs leading-relaxed text-text-secondary"
                      >
                        {rec.matchReason}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
      <DsaProblemWorkspace
        key={selectedProblem.slug}
        selectedProblem={selectedProblem}
        selectedLanguage={selectedLanguage}
        onLanguageChange={setSelectedLanguage}
        targetJobId={targetJobId}
        targetJobLabel={targetJob ? `${targetJob.roleTitle} · ${targetJob.company}` : null}
      />
    </div>
  );
}

function DsaProblemWorkspace({
  selectedProblem,
  selectedLanguage,
  onLanguageChange,
  targetJobId,
  targetJobLabel,
}: {
  selectedProblem: DsaProblem;
  selectedLanguage: DsaLanguage;
  onLanguageChange: (language: DsaLanguage) => void;
  targetJobId: string;
  targetJobLabel: string | null;
}) {
  const searchParams = useSearchParams();
  const queryProblem = searchParams.get("problem") || searchParams.get("slug");
  const [dismissedProblem, setDismissedProblem] = useState<string | null>(null);
  const missingProblemSlug = queryProblem && queryProblem !== dismissedProblem &&
    queryProblem !== selectedProblem.slug && queryProblem !== selectedProblem.id ? queryProblem : null;
  const [tabIndentMode, setTabIndentMode] = useState(true);
  const problemId = selectedProblem.slug;
  const [code, setCode] = useState(() =>
    readDraft(problemId, selectedLanguage, selectedProblem.starterCode[selectedLanguage])
  );
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [usedPracticeAid, setUsedPracticeAid] = useState(() => hasUsedPracticeAid(problemId));
  const [confidence, setConfidence] = useState<PracticeConfidence>(2);
  const [latestAttempt, setLatestAttempt] = useState<PracticeAttemptRecord | null>(() =>
    getLatestAttemptForProblem(problemId)
  );
  const [solvedCount, setSolvedCount] = useState(() => getUniqueSolvedCount());
  const [linkedTargetJobIds, setLinkedTargetJobIds] = useState<string[]>(() =>
    Array.from(new Set(listAttemptHistory(problemId).flatMap((attempt) => attempt.targetJobIds)))
  );
  const [timer, setTimer] = useState<PracticeTimerRecord | null>(() =>
    readTimer(problemId, selectedLanguage)
  );
  const [timerNow, setTimerNow] = useState(() => Date.now());
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isHistoryResetOpen, setIsHistoryResetOpen] = useState(false);
  const [executionSummary, setExecutionSummary] = useState<DsaExecutionSummary | null>(null);
  const [activeTestCaseIndex, setActiveTestCaseIndex] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [coachStage, setCoachStage] = useState<DsaInterviewStage>("CLARIFICATION");
  const [coachMessages, setCoachMessages] = useState<DsaChatMessage[]>([]);
  const [coachInput, setCoachInput] = useState<string>("");
  const [isAskingCoach, setIsAskingCoach] = useState<boolean>(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [scorecard, setScorecard] = useState<DsaScorecard | null>(null);
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const runAbortRef = useRef<AbortController | null>(null);
  const auditRequestRef = useRef<symbol | null>(null);

  useEffect(() => {
    return () => {
      runAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setTimer(readTimer(problemId, selectedLanguage));
    setTimerNow(Date.now());
  }, [problemId, selectedLanguage]);

  useEffect(() => {
    if (!timer?.running) return;
    const interval = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [timer?.running]);

  const clearExecution = () => {
    runAbortRef.current?.abort();
    runAbortRef.current = null;
    setIsRunning(false);
    setExecutionSummary(null);
    auditRequestRef.current = null;
    setIsAuditing(false);
    setScorecard(null);
    setAuditError(null);
  };

  const handleCodeChange = (nextCode: string) => {
    saveDraft(problemId, selectedLanguage, nextCode);
    setCode(nextCode);
    clearExecution();
  };

  const handleLanguageChange = (lang: DsaLanguage) => {
    if (lang === selectedLanguage) return;
    clearExecution();
    onLanguageChange(lang);
    setCode(readDraft(problemId, lang, selectedProblem.starterCode[lang]));
    setCoachError(null);
  };

  const handleReset = () => {
    resetDraft(problemId, selectedLanguage);
    setCode(selectedProblem.starterCode[selectedLanguage]);
    clearExecution();
    setCoachError(null);
    setIsResetOpen(false);
  };

  const refreshProgressState = () => {
    setSolvedCount(getUniqueSolvedCount());
    setLinkedTargetJobIds(
      Array.from(new Set(listAttemptHistory(problemId).flatMap((attempt) => attempt.targetJobIds)))
    );
  };

  const handleRecordOutcome = (outcome: PracticeOutcome) => {
    const record = recordAttempt(problemId, {
      outcome,
      confidence,
      usedHints: usedPracticeAid,
      targetJobIds: targetJobId ? [targetJobId] : [],
    });
    setLatestAttempt(record);
    refreshProgressState();
  };

  const handleResetAttemptHistory = () => {
    resetAttemptHistory(problemId);
    setLatestAttempt(null);
    refreshProgressState();
    setIsHistoryResetOpen(false);
  };

  const handleTimerStart = () => {
    setTimer(startTimer(problemId, selectedLanguage));
    setTimerNow(Date.now());
  };

  const handleTimerPause = () => {
    setTimer(pauseTimer(problemId, selectedLanguage));
    setTimerNow(Date.now());
  };

  const toggleHint = (index: number) => {
    const willReveal = !revealedHints[index];
    setRevealedHints((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
    if (willReveal) {
      recordHintOpened(problemId);
      setUsedPracticeAid(true);
    }
  };

  const toggleSolution = () => {
    const willOpen = !solutionOpen;
    setSolutionOpen(willOpen);
    if (willOpen) {
      recordSolutionOpened(problemId);
      setUsedPracticeAid(true);
    }
  };

  const handleAskCoach = async () => {
    const trimmed = coachInput.trim();
    if (!trimmed || isAskingCoach) return;
    setIsAskingCoach(true);
    setCoachError(null);
    const userMsg: DsaChatMessage = {
      role: "user",
      content: trimmed,
      stage: coachStage,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...coachMessages, userMsg];
    setCoachMessages(nextHistory);
    setCoachInput("");

    try {
      const turn = await askSocraticCoach({
        problem: selectedProblem,
        stage: coachStage,
        language: selectedLanguage,
        code,
        execution: executionSummary || undefined,
        messages: nextHistory,
        userMessage: trimmed,
      });
      const assistantMsg: DsaChatMessage = {
        role: "assistant",
        content: turn.reply,
        stage: turn.suggestedNextStage,
        timestamp: new Date().toISOString(),
      };
      setCoachMessages((prev) => [...prev, assistantMsg]);
      setCoachStage(turn.suggestedNextStage);
    } catch (err) {
      setCoachError(
        err instanceof Error && err.message
          ? err.message
          : "Unable to reach the Socratic Coach. Check your AI provider settings and try again."
      );
    } finally {
      setIsAskingCoach(false);
    }
  };

  const handleAuditScorecard = async () => {
    if (!executionSummary || auditRequestRef.current) return;
    const request = Symbol();
    auditRequestRef.current = request;
    setIsAuditing(true);
    setAuditError(null);
    try {
      const hintsUsed = Object.values(revealedHints).filter(Boolean).length;
      const result = await auditDsaSubmission({
        problem: selectedProblem,
        language: selectedLanguage,
        code,
        execution: executionSummary,
        hintsUsed,
      });
      if (auditRequestRef.current !== request) return;
      setScorecard(result);
      setCoachStage("SCORECARD");
    } catch (err) {
      if (auditRequestRef.current !== request) return;
      setAuditError(
        err instanceof Error && err.message
          ? err.message
          : "Unable to audit submission complexity. Check your AI provider settings and try again."
      );
    } finally {
      if (auditRequestRef.current === request) {
        auditRequestRef.current = null;
        setIsAuditing(false);
      }
    }
  };

  const handleRun = async () => {
    if (runAbortRef.current) return;
    clearExecution();
    const controller = new AbortController();
    runAbortRef.current = controller;
    setIsRunning(true);
    try {
      const summary = await executeDsaCode({
        problem: selectedProblem,
        language: selectedLanguage,
        code,
        timeoutMs: 2500,
        signal: controller.signal,
      });
      if (runAbortRef.current !== controller) return;
      setExecutionSummary(summary);
    } catch (err: unknown) {
      if (runAbortRef.current !== controller) return;
      setExecutionSummary({
        status: "Runtime Error",
        passedCount: 0,
        totalCount: selectedProblem.testCases.length,
        totalTimeMs: 0,
        results: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
        setIsRunning(false);
      }
    }
  };

  const statusBadgeStyle = (status: DsaExecutionSummary["status"]) => {
    switch (status) {
      case "Accepted":
        return "bg-status-success/15 text-status-success-soft border-status-success/35";
      case "Wrong Answer":
        return "bg-status-danger/10 text-status-danger border-status-danger/30";
      case "Time Limit Exceeded":
        return "bg-status-warning/15 text-status-warning border-status-warning/40";
      case "Runtime Error":
      case "Syntax Error":
        return "bg-status-danger/10 text-status-danger border-status-danger/30";
    }
  };

  const activeTestCase = selectedProblem.testCases[activeTestCaseIndex] || selectedProblem.testCases[0];
  const activeResult = executionSummary?.results[activeTestCaseIndex];
  const lineCount = Math.max(code.split("\n").length, 1);
  const timerElapsedMs = getTimerElapsedMs(timer, new Date(timerNow));
  const timerRunning = Boolean(timer?.running);
  const timerHasStarted = timerRunning || timerElapsedMs > 0;
  const nextReviewDate = latestAttempt?.nextReviewAt.slice(0,10) ?? null;
  const linkedTargetLabels = linkedTargetJobIds.map((id) =>
    id === targetJobId && targetJobLabel ? targetJobLabel : id
  );
  const solutionCode = selectedProblem.solution
    ? selectedProblem.solution.code[selectedLanguage] ??
      selectedProblem.solution.code.javascript ??
      selectedProblem.solution.code.typescript ??
      selectedProblem.solution.code.python ??
      null
    : null;

  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12 lg:overflow-hidden">
        {/* Problem pane */}
        <section className="min-w-0 space-y-6 break-words p-5 sm:p-7 lg:col-span-5 lg:border-r lg:border-hairline lg:overflow-y-auto">
          <div>
            <p className="mb-2 font-mono text-xs uppercase tracking-wider text-primary">
              {selectedProblem.pattern}
            </p>
            <h1 id="dsa-problem" tabIndex={-1} className={cn(sectionHeadingClass, "mb-3 text-balance text-3xl font-bold tracking-tight text-foreground")}>
              {selectedProblem.title}
            </h1>
            <div className="flex flex-wrap gap-1.5">
              {selectedProblem.categoryTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-hairline px-2 py-0.5 text-xs font-medium text-text-secondary"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="whitespace-pre-line text-base leading-relaxed text-text-secondary">
            {selectedProblem.description}
          </div>

          <div className="paper-reading rounded-sm px-5 py-4">
            <h2 className="text-lg font-bold tracking-tight">Examples</h2>
            {selectedProblem.examples.map((example, idx) => (
              <div
                key={idx}
                className="mt-3 space-y-1.5 border-t border-paper-ink/20 pt-3 font-mono text-[13px] [overflow-wrap:anywhere]"
              >
                <div>
                  <span className="font-semibold">Input: </span>
                  {example.input}
                </div>
                <div>
                  <span className="font-semibold">Output: </span>
                  <span className="font-semibold text-[rgb(var(--status-success-paper))]">{example.output}</span>
                </div>
                {example.explanation && (
                  <div className="pt-1 font-sans text-sm leading-relaxed">
                    {example.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Constraints</h2>
            <ul className="list-inside list-disc space-y-1 font-mono text-xs text-text-secondary">
              {selectedProblem.constraints.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 border-t border-hairline pt-5">
            <div className="flex items-center gap-1.5">
              <Lightbulb className="h-4 w-4 text-status-warning" aria-hidden />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Progressive Interview Hints
              </h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Try solving without peeking first. Reveal hints progressively if stuck.
            </p>

            <div className="space-y-2">
              {selectedProblem.hints.map((hintText, idx) => {
                const isRevealed = Boolean(revealedHints[idx]);
                const label =
                  idx === 0
                    ? "Hint 1: Conceptual Intuition"
                    : idx === 1
                    ? "Hint 2: Optimal Data Structure"
                    : "Hint 3: Algorithm & Invariants";

                return (
                  <div key={idx} className="overflow-hidden border-b border-hairline">
                    <button
                      type="button"
                      data-testid={`dsa-hint-btn-${idx}`}
                      onClick={() => toggleHint(idx)}
                      aria-expanded={isRevealed}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-text-secondary transition-colors hover:bg-elevated/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
                    >
                      <span className="flex items-center gap-2">
                        <Lightbulb
                          className={cn("h-3.5 w-3.5", isRevealed ? "text-status-warning" : "text-muted-foreground")}
                          aria-hidden
                        />
                        <span>{label}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{isRevealed ? "Hide" : "Reveal"}</span>
                    </button>
                    {isRevealed && (
                      <div
                        data-testid={`dsa-hint-content-${idx}`}
                        className="border-t border-hairline px-3 pb-3 pt-2 text-sm leading-relaxed text-text-secondary"
                      >
                        {hintText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {selectedProblem.solution && solutionCode ? (
            <div className="space-y-3 border-t border-hairline pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    Reference solution
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Opening the solution records aid use only; it never marks this problem solved.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="dsa-solution-toggle"
                  aria-expanded={solutionOpen}
                  onClick={toggleSolution}
                  className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-hairline bg-inset px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-control hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  {solutionOpen ? "Hide solution" : "View solution"}
                </button>
              </div>
              {solutionOpen ? (
                <div
                  data-testid="dsa-solution-panel"
                  className="space-y-3 rounded-lg border border-status-warning/35 bg-status-warning/10 p-3"
                >
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-status-warning">Approach</h3>
                    <p className="mt-1 text-sm leading-relaxed text-text-secondary">{selectedProblem.solution.approach}</p>
                  </div>
                  <p className="text-sm leading-relaxed text-text-secondary">{selectedProblem.solution.explanation}</p>
                  <pre className="max-h-64 overflow-auto rounded-md border border-hairline bg-inset p-3 font-mono text-xs leading-relaxed text-foreground">
                    <code>{solutionCode}</code>
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}

          <div
            data-testid="dsa-progress-panel"
            className="space-y-4 border-t border-hairline pt-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Practice progression
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Mark the outcome yourself. Drafts, timers, and review history stay scoped to this workspace.
                </p>
              </div>
              <span
                data-testid="dsa-global-solved-count"
                className="rounded-full border border-status-success/35 bg-status-success/10 px-2.5 py-1 font-mono text-xs font-semibold text-status-success-soft"
              >
                {solvedCount} solved
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-inset px-3 py-2">
              <Clock className="h-4 w-4 text-text-secondary" aria-hidden />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Timer</span>
              <span
                data-testid="dsa-timer-value"
                className="font-mono text-sm tabular-nums text-foreground"
                aria-live="polite"
              >
                {formatPracticeTimer(timerElapsedMs)}
              </span>
              {timerRunning ? (
                <button
                  type="button"
                  data-testid="dsa-timer-pause"
                  onClick={handleTimerPause}
                  className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-control/70 bg-elevated px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="dsa-timer-start"
                  onClick={handleTimerStart}
                  className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-control/70 bg-elevated px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  {timerHasStarted ? "Resume" : "Start timer"}
                </button>
              )}
              <span className="text-xs text-muted-foreground">
                Optional and independent for {selectedLanguage}
              </span>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Confidence
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Confidence">
                {CONFIDENCE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={`dsa-confidence-${option.label.toLowerCase()}`}
                    aria-pressed={confidence === option.value}
                    onClick={() => setConfidence(option.value)}
                    className={cn(
                      "min-h-11 sm:min-h-0 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      confidence === option.value
                        ? "border-primary/40 bg-primary/15 text-primary"
                        : "border-hairline bg-inset text-text-secondary hover:border-control hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Outcome
              </span>
              <div className="flex flex-wrap gap-1.5">
                {OUTCOME_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={option.testId}
                    onClick={() => handleRecordOutcome(option.value)}
                    className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-hairline bg-inset px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-control hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-hairline bg-inset p-3 text-sm">
              {latestAttempt ? (
                <div data-testid="dsa-latest-outcome" className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                        latestAttempt.outcome === "retry"
                          ? "border-status-warning/40 bg-status-warning/15 text-status-warning"
                          : "border-status-success/35 bg-status-success/10 text-status-success-soft"
                      )}
                    >
                      {OUTCOME_LABELS[latestAttempt.outcome]}
                    </span>
                    <span className="text-xs text-text-secondary">
                      Confidence: <strong className="font-semibold text-foreground">{CONFIDENCE_LABELS[latestAttempt.confidence]}</strong>
                    </span>
                    <span className="text-xs text-text-secondary">
                      Hints used: <strong className="font-semibold text-foreground">{latestAttempt.usedHints ? "Yes" : "No"}</strong>
                    </span>
                  </div>
                  <p data-testid="dsa-next-review" className="text-xs text-muted-foreground">
                    Next review: <span className="font-mono text-foreground">{nextReviewDate}</span>
                  </p>
                  {linkedTargetLabels.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>Linked targets:</span>
                      {linkedTargetLabels.map((label) => (
                        <span
                          key={label}
                          data-testid="dsa-target-link"
                          className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 font-medium text-foreground"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p data-testid="dsa-latest-outcome" className="text-xs text-muted-foreground">
                  No outcome recorded yet. Viewing hints or a solution does not solve this problem.
                </p>
              )}
            </div>

            <button
              type="button"
              data-testid="dsa-clear-history-btn"
              onClick={() => setIsHistoryResetOpen(true)}
              className="inline-flex min-h-11 sm:min-h-0 items-center rounded-md border border-status-danger/35 bg-status-danger/10 px-3 py-1.5 text-xs font-semibold text-status-danger transition-colors hover:bg-status-danger/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              Clear attempt history
            </button>
          </div>

          {/* Socratic AI Coach & Complexity Auditor */}
          <div
            data-testid="dsa-socratic-coach-panel"
            className="space-y-3 border-t border-hairline pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Bot className="h-4 w-4 text-status-warning" aria-hidden />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  Socratic Interview Coach
                </h2>
              </div>
              <span className="rounded-full border border-status-warning/40 bg-status-warning/15 px-2 py-0.5 font-mono text-xs font-semibold text-status-warning">
                Stage: {coachStage}
              </span>
            </div>

            <p className="text-sm text-text-secondary">
              Discuss constraints, walk through your Big-O approach, or request a Socratic nudge without spoiling the code.
            </p>

            {coachMessages.length > 0 && (
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-hairline bg-inset p-2.5 text-xs">
                {coachMessages.map((msg, i) => (
                  <div
                    key={i}
                    className={cn(
                      "rounded-md p-2 leading-relaxed",
                      msg.role === "user"
                        ? "ml-4 bg-elevated text-foreground"
                        : "mr-2 border border-status-warning/40 bg-status-warning/10 text-foreground"
                    )}
                  >
                    <span className="mb-0.5 block font-mono text-xs uppercase text-muted-foreground">
                      {msg.role === "user" ? "You" : "Socratic Coach"}
                    </span>
                    {msg.content}
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                id="dsa-coach-input"
                name="dsaCoachMessage"
                type="text"
                aria-label="Ask the Socratic interview coach"
                data-testid="dsa-coach-input"
                value={coachInput}
                onChange={(e) => setCoachInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAskCoach();
                  }
                }}
                placeholder="Explain your approach or ask a clarifying question…"
                className="min-h-11 sm:h-8 min-w-0 flex-1 rounded-md border border-hairline bg-inset px-2.5 text-base sm:text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              />
              <button
                type="button"
                data-testid="dsa-coach-send-btn"
                disabled={isAskingCoach || !coachInput.trim()}
                onClick={() => void handleAskCoach()}
                className="inline-flex min-h-11 sm:h-8 shrink-0 items-center gap-1 rounded-md bg-elevated px-3 text-xs font-semibold text-status-warning transition-colors hover:bg-panel disabled:opacity-50"
              >
                {isAskingCoach ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden />
                )}
                <span>Ask</span>
              </button>
            </div>

            {coachError && (
              <div
                role="alert"
                data-testid="dsa-coach-error"
                className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-danger" aria-hidden />
                <span>{coachError}</span>
              </div>
            )}

            {executionSummary && (
              <div className="pt-1">
                <button
                  type="button"
                  data-testid="dsa-audit-scorecard-btn"
                  disabled={isAuditing}
                  onClick={() => void handleAuditScorecard()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-status-warning/40 bg-status-warning/15 px-3 py-2 text-xs font-semibold text-status-warning transition-colors hover:bg-status-warning/25 disabled:opacity-50"
                >
                  {isAuditing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Award className="h-3.5 w-3.5" aria-hidden />
                  )}
                  <span>Audit Complexity &amp; Generate Scorecard</span>
                </button>
              </div>
            )}

            {auditError && (
              <div
                role="alert"
                data-testid="dsa-audit-error"
                className="flex items-start gap-2 rounded-lg border border-status-danger/30 bg-status-danger/10 px-3 py-2 text-xs text-status-danger"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-danger" aria-hidden />
                <span>{auditError}</span>
              </div>
            )}

            {scorecard && (
              <div
                data-testid="dsa-scorecard-panel"
                className="space-y-2.5 rounded-lg border border-status-success/30 bg-status-success/10 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground tabular-nums">
                    Interview Readiness Grade:{" "}
                    <span className="font-mono text-sm text-status-warning">{scorecard.grade}</span>{" "}
                    ({scorecard.overallScore}/100)
                  </span>
                  <span className="font-mono text-xs uppercase text-muted-foreground">
                    {scorecard.mode === "byok" ? "AI Audited" : "Heuristic Audit"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
                  <div className="rounded border border-hairline bg-inset p-2">
                    <span className="block text-xs text-muted-foreground">Time Complexity</span>
                    <span className={scorecard.complexityAudit.isTimeOptimal ? "text-status-success-soft" : "text-status-warning"}>
                      {scorecard.complexityAudit.detectedTimeComplexity} (target {scorecard.complexityAudit.optimalTimeComplexity})
                    </span>
                  </div>
                  <div className="rounded border border-hairline bg-inset p-2">
                    <span className="block text-xs text-muted-foreground">Space Complexity</span>
                    <span className={scorecard.complexityAudit.isSpaceOptimal ? "text-status-success-soft" : "text-status-warning"}>
                      {scorecard.complexityAudit.detectedSpaceComplexity} (target {scorecard.complexityAudit.optimalSpaceComplexity})
                    </span>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-text-secondary">
                  {scorecard.complexityAudit.actionableFeedback}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Editor + console */}
        <section className="flex min-h-0 min-w-0 flex-col lg:col-span-7 lg:overflow-y-auto">
          <div className="flex min-h-[340px] flex-1 flex-col lg:min-h-[260px] overflow-hidden border-t border-hairline bg-panel lg:border-t-0">
            <div className="flex flex-wrap shrink-0 items-center justify-between gap-2 sm:gap-3 border-b border-hairline px-3 py-2">
              <div className="flex min-w-0 items-center gap-3">
                <h2 id="dsa-code" tabIndex={-1} className={cn(sectionHeadingClass, "text-xs font-semibold text-foreground")}>
                  Code
                </h2>
                <span className="font-mono text-xs text-text-secondary">
                  solution.{FILE_EXT[selectedLanguage]}
                </span>
                <div className="relative">
                  <label htmlFor="dsa-language-select" className="sr-only">
                    Language
                  </label>
                  <select
                    id="dsa-language-select"
                    name="dsaLanguage"
                    data-testid="dsa-language-select"
                    value={selectedLanguage}
                    onChange={(e) => handleLanguageChange(e.target.value as DsaLanguage)}
                    className={selectClass}
                  >
                    <option value="javascript">JavaScript</option>
                    <option value="typescript">TypeScript</option>
                    <option value="python">Python 3</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="dsa-reset-btn"
                  onClick={() => {
                    if (code !== selectedProblem.starterCode[selectedLanguage]) setIsResetOpen(true);
                    else handleReset();
                  }}
                  title="Reset code to the starter template"
                  className="inline-flex min-h-11 sm:h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  <span>Reset</span>
                </button>

                <button
                  type="button"
                  data-testid="dsa-run-btn"
                  disabled={isRunning}
                  onClick={handleRun}
                  title="Run (Ctrl or ⌘ + Enter)"
                  aria-keyshortcuts="Control+Enter Meta+Enter"
                  className="inline-flex min-h-11 sm:h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted-foreground"
                >
                  {isRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                  )}
                  <span>{isRunning ? "Running…" : "Run Code"}</span>
                </button>
              </div>
            </div>

            {missingProblemSlug && (
              <div
                role="status"
                data-testid="dsa-missing-problem-notice"
                className="flex items-center justify-between gap-2 border-b border-status-warning/30 bg-status-warning/10 px-4 py-1.5 text-xs text-status-warning"
              >
                <span>
                  Problem &ldquo;{missingProblemSlug}&rdquo; is not available in the interactive Code Runner; loaded {selectedProblem.title} instead.
                </span>
                <button
                  type="button"
                  onClick={() => setDismissedProblem(missingProblemSlug)}
                  className="shrink-0 underline font-medium hover:text-foreground"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="relative flex min-h-0 flex-1 bg-inset">
              <div
                ref={gutterRef}
                aria-hidden
                className="select-none overflow-hidden border-r border-hairline bg-deep/40 py-4 pl-3 pr-3 text-right font-mono text-[13px] tabular-nums leading-relaxed text-muted-foreground"
              >
                {Array.from({ length: lineCount }, (_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <textarea
                id="dsa-code-editor"
                name="dsaSolutionCode"
                data-testid="dsa-code-editor"
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                onScroll={(e) => {
                  if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }}
                onKeyDown={(e) => {
                  if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleRun();
                    return;
                  }
                  if (e.key === "Escape") {
                    setTabIndentMode((prev) => !prev);
                    e.currentTarget.blur();
                    return;
                  }
                  if (e.key === "Tab" && !e.shiftKey && tabIndentMode) {
                    e.preventDefault();
                    const target = e.currentTarget;
                    const start = target.selectionStart;
                    const end = target.selectionEnd;
                    const nextCode = code.substring(0, start) + "  " + code.substring(end);
                    handleCodeChange(nextCode);
                    setTimeout(() => {
                      target.selectionStart = target.selectionEnd = start + 2;
                    }, 0);
                  }
                }}
                aria-label="Solution code editor. Press Escape or Shift+Tab to exit editor focus."
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                wrap="off"
                className="min-w-0 flex-1 resize-none whitespace-pre border-none bg-transparent p-4 font-mono text-[13px] leading-relaxed text-foreground caret-primary selection:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                placeholder="// Write your solution here…"
              />
            </div>
          </div>

          {/* Test console */}
          <div className="flex min-h-[260px] lg:h-[min(32vh,18rem)] lg:min-h-[210px] shrink-0 flex-col overflow-hidden border-t border-hairline bg-panel">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id="dsa-results" tabIndex={-1} className={cn(sectionHeadingClass, "text-xs font-semibold text-foreground")}>
                  Results
                </h2>

                <div data-testid="dsa-execution-status" aria-live="polite" className="flex items-center gap-2">
                  {executionSummary ? (
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                          statusBadgeStyle(executionSummary.status)
                        )}
                      >
                        {executionSummary.status === "Accepted" ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden />
                        ) : executionSummary.status === "Time Limit Exceeded" ? (
                          <Clock className="h-3 w-3" aria-hidden />
                        ) : (
                          <XCircle className="h-3 w-3" aria-hidden />
                        )}
                        <span>{executionSummary.status}</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums text-text-secondary">
                        {executionSummary.passedCount} / {executionSummary.totalCount} Passed
                      </span>
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        ({executionSummary.totalTimeMs}ms)
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Press <kbd className="rounded border border-hairline px-1 font-mono text-xs">Run Code</kbd>{" "}
                      to test your solution
                    </span>
                  )}
                </div>
              </div>

              {executionSummary?.errorMessage && (
                <div className="flex max-w-sm items-center gap-1 truncate font-mono text-xs text-status-danger">
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                  <span className="truncate">{executionSummary.errorMessage}</span>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-hairline px-3 py-2">
              {selectedProblem.testCases.map((tc, idx) => {
                const res = executionSummary?.results[idx];
                const isActive = activeTestCaseIndex === idx;

                return (
                  <button
                    key={tc.id}
                    type="button"
                    data-testid={`dsa-test-case-tab-${idx}`}
                    onClick={() => setActiveTestCaseIndex(idx)}
                    aria-pressed={isActive}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      isActive
                        ? "border-status-warning/40 bg-status-warning/15 text-status-warning"
                        : "border-hairline bg-inset text-text-secondary hover:border-control hover:text-foreground"
                    )}
                  >
                    <span className="tabular-nums">Case {idx + 1}</span>
                    {res &&
                      (res.passed ? (
                        <CheckCircle2 className="h-3 w-3 text-status-success" aria-label="Passed" />
                      ) : (
                        <XCircle className="h-3 w-3 text-status-danger" aria-label="Failed" />
                      ))}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3 font-mono text-xs text-text-secondary">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <span className="block font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Input
                  </span>
                  <div className="whitespace-pre-wrap rounded-md border border-hairline bg-inset p-2 text-text-secondary">
                    {JSON.stringify(activeTestCase.input, null, 2)}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Expected Output
                    </span>
                    <span className="text-status-success-soft">{JSON.stringify(activeTestCase.expected)}</span>
                  </div>

                  <span className="block pt-1 font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Actual Output
                  </span>
                  <div
                    data-testid="dsa-test-actual"
                    className={cn(
                      "whitespace-pre-wrap rounded-md border bg-inset p-2",
                      activeResult
                        ? activeResult.passed
                          ? "border-status-success/35 text-status-success-soft"
                          : "border-status-danger/30 text-status-danger"
                        : "border-hairline text-muted-foreground"
                    )}
                  >
                    {activeResult
                      ? typeof activeResult.actual === "object" && activeResult.actual !== null
                        ? JSON.stringify(activeResult.actual)
                        : String(activeResult.actual)
                      : "(Not run)"}
                  </div>
                </div>
              </div>

              <div className="space-y-1 pt-1">
                <span className="flex items-center gap-1.5 font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Terminal className="h-3 w-3 text-text-secondary" aria-hidden />
                  <span>Console output</span>
                </span>
                <pre
                  data-testid="dsa-stdout-output"
                  className="max-h-24 overflow-y-auto whitespace-pre-wrap rounded-md border border-hairline bg-inset p-2 text-xs leading-relaxed text-text-secondary"
                >
                  {activeResult?.stdout || "(no stdout captured)"}
                </pre>
              </div>
            </div>
          </div>
        </section>

      </div>
      <ConfirmDialog
        open={isResetOpen}
        onOpenChange={setIsResetOpen}
        title="Reset this solution?"
        description="This will discard your edits and restore the starter code for this problem and language. Attempt history, confidence, and review scheduling stay intact."
        confirmLabel="Reset code"
        confirmTestId="dsa-confirm-reset"
        tone="destructive"
        onConfirm={handleReset}
      />
      <ConfirmDialog
        open={isHistoryResetOpen}
        onOpenChange={setIsHistoryResetOpen}
        title="Clear attempt history?"
        description="This removes recorded outcomes, confidence, target links, and review scheduling for this problem. Code drafts and timers are not changed."
        confirmLabel="Clear history"
        confirmTestId="dsa-confirm-clear-history"
        tone="destructive"
        onConfirm={handleResetAttemptHistory}
      />
    </>
  );
}
