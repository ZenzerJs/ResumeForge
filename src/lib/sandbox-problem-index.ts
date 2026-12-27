import type { DsaDifficulty, DsaPattern, DsaProblem } from "@/lib/dsa-problems";

export interface SandboxProblemMeta {
  id: string;
  slug: string;
  title: string;
  difficulty: DsaDifficulty;
  pattern: DsaPattern;
  source: "dsa" | "practice";
}

export const SANDBOX_PROBLEM_INDEX: ReadonlyArray<SandboxProblemMeta> = [
  {
    id: "dsa-1",
    slug: "two-sum",
    title: "Two Sum",
    difficulty: "Easy",
    pattern: "Hash Map & Sets",
    source: "dsa",
  },
  {
    id: "dsa-2",
    slug: "longest-substring-without-repeating-characters",
    title: "Longest Substring Without Repeating Characters",
    difficulty: "Medium",
    pattern: "Sliding Window",
    source: "dsa",
  },
  {
    id: "dsa-3",
    slug: "merge-intervals",
    title: "Merge Intervals",
    difficulty: "Medium",
    pattern: "Intervals & Greedy",
    source: "dsa",
  },
  {
    id: "dsa-4",
    slug: "number-of-islands",
    title: "Number of Islands",
    difficulty: "Medium",
    pattern: "Trees & Graphs",
    source: "dsa",
  },
  {
    id: "dsa-5",
    slug: "valid-parentheses",
    title: "Valid Parentheses",
    difficulty: "Easy",
    pattern: "Stack & Monotonic Stack",
    source: "dsa",
  },
  {
    id: "dsa-6",
    slug: "top-k-frequent-elements",
    title: "Top K Frequent Elements",
    difficulty: "Medium",
    pattern: "Heap / Priority Queue",
    source: "dsa",
  },
  {
    id: "dsa-7",
    slug: "coin-change",
    title: "Coin Change",
    difficulty: "Medium",
    pattern: "Dynamic Programming",
    source: "dsa",
  },
  {
    id: "dsa-8",
    slug: "container-with-most-water",
    title: "Container With Most Water",
    difficulty: "Medium",
    pattern: "Two Pointers",
    source: "dsa",
  },
  {
    id: "valid-palindrome",
    slug: "valid-palindrome",
    title: "Valid Palindrome",
    difficulty: "Easy",
    pattern: "Two Pointers",
    source: "practice",
  },
  {
    id: "best-time-to-buy-stock",
    slug: "best-time-to-buy-stock",
    title: "Best Time to Buy and Sell Stock",
    difficulty: "Easy",
    pattern: "Sliding Window",
    source: "practice",
  },
  {
    id: "climbing-stairs",
    slug: "climbing-stairs",
    title: "Climbing Stairs",
    difficulty: "Easy",
    pattern: "Dynamic Programming",
    source: "practice",
  },
  {
    id: "binary-search",
    slug: "binary-search",
    title: "Binary Search",
    difficulty: "Easy",
    pattern: "Intervals & Greedy",
    source: "practice",
  },
];

export const SANDBOX_PROBLEM_SLUGS: ReadonlySet<string> = new Set(
  SANDBOX_PROBLEM_INDEX.map((p) => p.slug)
);

export function findSandboxProblemMeta(slugOrId: string): SandboxProblemMeta | undefined {
  return SANDBOX_PROBLEM_INDEX.find((p) => p.slug === slugOrId || p.id === slugOrId);
}

const loadedProblemsCache = new Map<string, DsaProblem>();

/**
 * Dynamically loads a single sandbox problem's full definition (starter code,
 * description, test cases, hints) on demand so `/practice` initial load never
 * bundles the coding catalogs.
 */
export async function loadSandboxProblemBySlug(slugOrId: string): Promise<DsaProblem | null> {
  const meta = findSandboxProblemMeta(slugOrId);
  if (!meta) return null;

  const cached = loadedProblemsCache.get(meta.slug);
  if (cached) return cached;

  if (meta.source === "dsa") {
    const { DSA_PROBLEMS } = await import("@/lib/dsa-problems");
    const match = DSA_PROBLEMS.find((p) => p.slug === meta.slug || p.id === meta.id) ?? null;
    if (match) {
      loadedProblemsCache.set(meta.slug, match);
    }
    return match;
  }

  const { listSandboxProblems } = await import("@/lib/sandbox-problems");
  const match = listSandboxProblems().find((p) => p.slug === meta.slug || p.id === meta.id) ?? null;
  if (match) {
    loadedProblemsCache.set(meta.slug, match);
  }
  return match;
}
