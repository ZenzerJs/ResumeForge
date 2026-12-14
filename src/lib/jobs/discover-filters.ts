import type { PostedWithin } from "./posted-within";

export const SOURCES: { value: string; label: string }[] = [
  { value: "ALL", label: "All Sources" },
  { value: "GREENHOUSE", label: "Greenhouse" },
  { value: "LEVER", label: "Lever" },
  { value: "ASHBY", label: "Ashby" },
  { value: "ADZUNA_CA", label: "Adzuna CA" },
  { value: "JOBICY", label: "Jobicy" },
  { value: "REMOTIVE", label: "Remotive" },
  { value: "REMOTEOK", label: "RemoteOK" },
];

export const CANADIAN_CITIES: { value: string; label: string }[] = [
  { value: "ALL", label: "All Locations" },
  { value: "toronto", label: "Toronto, ON" },
  { value: "vancouver", label: "Vancouver, BC" },
  { value: "montreal", label: "Montreal, QC" },
  { value: "ottawa", label: "Ottawa, ON" },
  { value: "calgary", label: "Calgary, AB" },
  { value: "waterloo", label: "Waterloo / Kitchener, ON" },
  { value: "edmonton", label: "Edmonton, AB" },
  { value: "victoria", label: "Victoria, BC" },
  { value: "halifax", label: "Halifax, NS" },
  { value: "quebec", label: "Quebec City, QC" },
];

export const RADIUS_OPTIONS: { value: string; label: string }[] = [
  { value: "10", label: "Within 10 km" },
  { value: "25", label: "Within 25 km" },
  { value: "50", label: "Within 50 km" },
  { value: "100", label: "Within 100 km" },
  { value: "250", label: "Within 250 km" },
  { value: "9999", label: "Any distance" },
];

export const MIN_SALARY_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "Any Salary" },
  { value: "60000", label: "$60k+" },
  { value: "80000", label: "$80k+" },
  { value: "100000", label: "$100k+" },
  { value: "120000", label: "$120k+" },
  { value: "150000", label: "$150k+" },
];

export const MIN_SCORE_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "All Match Tiers" },
  { value: "50", label: "50%+ Match" },
  { value: "70", label: "70%+ Match" },
  { value: "80", label: "80%+ High Match" },
];

export const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "blended", label: "Blended Match" },
  { value: "newest", label: "Newest First" },
  { value: "ats", label: "Highest ATS Match" },
  { value: "salary", label: "Salary: High to Low" },
];

export const WORKPLACE_OPTIONS: { value: string; label: string }[] = [
  { value: "ALL", label: "Any workplace" },
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "ON_SITE", label: "On-site" },
];

export const POSTED_OPTIONS: { value: PostedWithin; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "1d", label: "Last 24h" },
  { value: "3d", label: "Last 3 days" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

export const CURATED_COMPANIES: { label: string; query: string }[] = [
  { label: "All Companies", query: "" },
  { label: "Stripe", query: "Stripe" },
  { label: "Shopify", query: "Shopify" },
  { label: "Linear", query: "Linear" },
  { label: "Vercel", query: "Vercel" },
  { label: "Anthropic", query: "Anthropic" },
  { label: "OpenAI", query: "OpenAI" },
  { label: "Cloudflare", query: "Cloudflare" },
  { label: "Datadog", query: "Datadog" },
  { label: "Wealthsimple", query: "Wealthsimple" },
  { label: "Cohere", query: "Cohere" },
  { label: "Tailscale", query: "Tailscale" },
];

function choice<T extends string>(options: { value: T }[], value: string | null, fallback: T): T {
  const key = value?.trim().toLowerCase();
  return options.find(option => option.value.toLowerCase() === key)?.value ?? fallback;
}

export function parseDiscoverFilters(params: URLSearchParams) {
  const city = choice(CANADIAN_CITIES, params.get("city"), "ALL");
  const company = params.get("company")?.trim() ?? "";
  const page = params.get("page") ?? "";
  return {
    q: (params.get("q") ?? params.get("search") ?? "").trim(),
    company: CURATED_COMPANIES.find(c => c.query.toLowerCase() === company.toLowerCase())?.query ?? company,
    city,
    radiusKm: city === "ALL" ? "100" : choice(RADIUS_OPTIONS, params.get("radiusKm"), "100"),
    source: choice(SOURCES, params.get("source"), "ALL"),
    workplace: choice(WORKPLACE_OPTIONS, params.get("workplace"), "ALL"),
    minSalary: choice(MIN_SALARY_OPTIONS, params.get("minSalary"), "0"),
    minScore: choice(MIN_SCORE_OPTIONS, params.get("minScore"), "0"),
    postedWithin: choice(POSTED_OPTIONS, params.get("postedWithin"), "all"),
    canadianOnly: params.get("canadianOnly")?.trim().toLowerCase() === "true",
    sort: choice(SORT_OPTIONS, params.get("sort"), "blended"),
    page: /^[1-9]\d*$/.test(page) && Number.isSafeInteger(Number(page)) ? Number(page) : 1,
  };
}

export type DiscoverFilters = ReturnType<typeof parseDiscoverFilters>;
export const defaults = parseDiscoverFilters(new URLSearchParams());
const keys = Object.keys(defaults) as (keyof DiscoverFilters)[];

export function serializeDiscoverFilters(filters: DiscoverFilters, existing = new URLSearchParams()) {
  const params = new URLSearchParams();
  for (const [key, value] of existing) {
    if (key === "search" || Object.hasOwn(defaults, key)) continue;
    if (/evidence|skills?|api[_-]?key|secret|token|password|credential|^key$/i.test(key)) continue;
    params.append(key, value);
  }
  for (const key of keys) {
    if (filters[key] !== defaults[key]) params.set(key, String(filters[key]));
  }
  return params;
}

export function changeDiscoverFilters(current: DiscoverFilters, patch: Partial<DiscoverFilters>) {
  const next = parseDiscoverFilters(serializeDiscoverFilters({ ...current, ...patch }));
  if (keys.some(key => key !== "page" && current[key] !== next[key])) next.page = 1;
  else if (next.page === current.page) return current;
  return next;
}
