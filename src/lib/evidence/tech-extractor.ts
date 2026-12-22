/**
 * Pure technology extraction helper module.
 * Separated from pdfExtractor to prevent pulling pdfjs-dist into initial page bundles.
 */

export const COMMON_TECH_CATALOG = [
  "TypeScript", "JavaScript", "Python", "Golang", "Go", "Rust", "Java", "C++", "C#", "Ruby", "PHP", "Swift", "Kotlin", "SQL", "HTML", "CSS", "Sass", "SCSS", "Bash", "Shell",
  "React", "Next.js", "Vue", "Vue.js", "Nuxt", "Angular", "Svelte", "SvelteKit", "Tailwind CSS", "Tailwind", "Bootstrap", "Redux", "Zustand", "GraphQL", "Vite", "Webpack",
  "Node.js", "Express", "FastAPI", "Django", "Flask", "NestJS", "Spring Boot", "Ruby on Rails", "ASP.NET",
  "PostgreSQL", "Postgres", "MySQL", "MongoDB", "SQLite", "Redis", "Cassandra", "DynamoDB", "Supabase", "Firebase", "Prisma", "TypeORM", "Drizzle", "SQLAlchemy",
  "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Vercel", "Netlify", "Cloudflare", "Terraform", "Ansible", "CI/CD", "GitHub Actions", "Linux", "Nginx", "Git", "REST", "gRPC", "Kafka", "RabbitMQ",
  "PyTorch", "TensorFlow", "Keras", "LangChain", "OpenAI", "LLM", "RAG",
];

const PRESERVED_SLASH_COMPOUNDS =
  /^(?:CI\/CD|TCP\/IP|UI\/UX|HTML\/CSS|C\/C\+\+|AI\/ML|ML\/AI|I\/O|HTTP\/HTTPS|REST\/GraphQL|SQL\/NoSQL|OS\/2)$/i;

const SKILL_NOISE_WORDS = /^(?:and|or|the|with|etc|confirm|usage|only)$/i;

function balanceParentheses(token: string): string {
  let out = token.replace(/^[•\-\*\s]+/, "").replace(/[.;,\s]+$/, "").trim();
  // Strip outer enclosing parentheses only if the entire token is wrapped in a single matching pair
  while (out.startsWith("(") && out.endsWith(")")) {
    let depth = 0;
    let wrapsEntire = true;
    for (let i = 0; i < out.length; i++) {
      if (out[i] === "(") depth++;
      else if (out[i] === ")") {
        depth--;
        if (depth === 0 && i < out.length - 1) {
          wrapsEntire = false;
          break;
        }
      }
    }
    if (wrapsEntire && depth === 0) {
      out = out.slice(1, -1).trim();
    } else {
      break;
    }
  }
  // Remove stray unmatched leading/trailing parens or brackets
  const openParens = (out.match(/\(/g) || []).length;
  const closeParens = (out.match(/\)/g) || []).length;
  if (openParens > closeParens) {
    out = out.replace(/^\(+/, "").trim();
  } else if (closeParens > openParens) {
    out = out.replace(/\)+$/, "").trim();
  }
  return out;
}

/**
 * Splits a raw skills line while tracking parenthesis/bracket depth so
 * parenthetical tool lists like "DCIM (Sunbird dcTrack, NetBox)" stay intact
 * and compound slash terms like "CI/CD" are never fragmented.
 */
export function splitSkillList(raw: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let parenDepth = 0;
  let bracketDepth = 0;

  const pushBuf = () => {
    const cleaned = balanceParentheses(buf);
    buf = "";
    if (!cleaned || SKILL_NOISE_WORDS.test(cleaned)) return;
    parts.push(cleaned);
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "(") {
      parenDepth++;
      buf += ch;
      continue;
    }
    if (ch === ")") {
      if (parenDepth > 0) parenDepth--;
      buf += ch;
      continue;
    }
    if (ch === "[") {
      bracketDepth++;
      buf += ch;
      continue;
    }
    if (ch === "]") {
      if (bracketDepth > 0) bracketDepth--;
      buf += ch;
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0) {
      if (ch === "," || ch === "•" || ch === "|" || ch === "–" || ch === "—" || ch === ";") {
        pushBuf();
        continue;
      }
      if (ch === "/") {
        // Keep known slash compounds intact (e.g., CI/CD, UI/UX, TCP/IP, C/C++)
        const leftMatch = buf.match(/([A-Za-z0-9+#.-]+)$/);
        const rightMatch = raw.slice(i + 1).match(/^([A-Za-z0-9+#.-]+)/);
        const candidate = `${leftMatch?.[1] ?? ""}/${rightMatch?.[1] ?? ""}`;
        if (PRESERVED_SLASH_COMPOUNDS.test(candidate)) {
          buf += ch;
          continue;
        }
        // Only split on slash when surrounded by spaces or distinct multi-word phrases
        const prevChar = raw[i - 1] ?? "";
        const nextChar = raw[i + 1] ?? "";
        if (prevChar === " " || nextChar === " ") {
          pushBuf();
          continue;
        }
      }
    }

    buf += ch;
  }
  pushBuf();

  return parts;
}

export function joinSummaryUpToLimit(parts: string[], maxLen = 200): string {
  let out = "";
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const candidate = out ? `${out}, ${trimmed}` : trimmed;
    if (candidate.length > maxLen) {
      if (!out) {
        // Single item longer than maxLen: truncate on word boundary
        const cut = trimmed.slice(0, maxLen).replace(/\s+\S*$/, "").trim();
        return cut || trimmed.slice(0, maxLen);
      }
      break;
    }
    out = candidate;
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface CompiledTechMatcher {
  regex: RegExp;
  lookupMap: Map<string, readonly number[]>;
  caseSensitiveKeys: ReadonlyMap<string, string>;
}

function buildTechMatcher(catalog: readonly string[]): CompiledTechMatcher {
  const indexByTech = new Map<string, number>();
  catalog.forEach((tech, idx) => {
    indexByTech.set(tech, idx);
  });

  const lookupMap = new Map<string, number[]>();
  const addMapping = (key: string, techName: string) => {
    const idx = indexByTech.get(techName);
    if (idx === undefined) return;
    const existing = lookupMap.get(key);
    if (existing) {
      if (!existing.includes(idx)) existing.push(idx);
    } else {
      lookupMap.set(key, [idx]);
    }
  };

  const wordBoundaryPatterns: Array<{ pattern: string; sortLength: number }> = [];
  const symbolBoundaryPatterns: Array<{ pattern: string; sortLength: number }> = [];
  const seenPatterns = new Set<string>();

  const addWordPattern = (pattern: string, sortLength: number) => {
    if (seenPatterns.has(pattern)) return;
    seenPatterns.add(pattern);
    wordBoundaryPatterns.push({ pattern, sortLength });
  };

  const addSymbolPattern = (pattern: string, sortLength: number) => {
    if (seenPatterns.has(pattern)) return;
    seenPatterns.add(pattern);
    symbolBoundaryPatterns.push({ pattern, sortLength });
  };

  for (const tech of catalog) {
    if (tech === "C++") {
      addSymbolPattern("C\\+\\+", tech.length);
      addMapping("c++", tech);
    } else if (tech === "C#") {
      addSymbolPattern("C#", tech.length);
      addMapping("c#", tech);
    } else if (tech === "Go") {
      addWordPattern("Go", tech.length);
      addMapping("go", tech);
    } else if (tech === "Next.js") {
      addWordPattern("Next(?:\\.js)?", tech.length);
      addMapping("next", tech);
      addMapping("next.js", tech);
    } else if (tech === "Node.js") {
      addWordPattern("Node(?:\\.js)?", tech.length);
      addMapping("node", tech);
      addMapping("node.js", tech);
    } else if (tech === "Vue" || tech === "Vue.js") {
      addWordPattern("Vue(?:\\.js)?", "Vue.js".length);
      addMapping("vue", tech);
      addMapping("vue.js", tech);
    } else if (tech === "PostgreSQL" || tech === "Postgres") {
      addWordPattern("Postgres(?:QL)?", "PostgreSQL".length);
      addMapping("postgres", tech);
      addMapping("postgresql", tech);
    } else if (tech === "Tailwind CSS" || tech === "Tailwind") {
      // Match "Tailwind" or "TailwindCSS" without consuming whitespace-separated "CSS"
      // so standalone "\bCSS\b" still matches "Tailwind CSS" while "TailwindCSS" does not.
      addWordPattern("Tailwind(?:CSS)?", "TailwindCSS".length);
      addMapping("tailwind", tech);
      addMapping("tailwindcss", tech);
    } else if (tech === "GitHub Actions") {
      addWordPattern("GitHub\\s+Actions", tech.length);
      addMapping("github actions", tech);
    } else if (tech === "CI/CD") {
      addWordPattern("CI\\/CD", tech.length);
      addMapping("ci/cd", tech);
    } else if (tech === "Ruby on Rails") {
      addWordPattern(escapeRegExp(tech), tech.length);
      addMapping("ruby on rails", "Ruby");
      addMapping("ruby on rails", tech);
    } else {
      addWordPattern(escapeRegExp(tech), tech.length);
      addMapping(tech.toLowerCase(), tech);
    }
  }

  // Order longer alternatives before shorter prefixes (e.g., "Ruby on Rails" before "Ruby")
  wordBoundaryPatterns.sort((a, b) => b.sortLength - a.sortLength);
  symbolBoundaryPatterns.sort((a, b) => b.sortLength - a.sortLength);

  const branches: string[] = [];
  if (wordBoundaryPatterns.length > 0) {
    branches.push(`(?:${wordBoundaryPatterns.map((p) => p.pattern).join("|")})\\b`);
  }
  if (symbolBoundaryPatterns.length > 0) {
    branches.push(`(?:${symbolBoundaryPatterns.map((p) => p.pattern).join("|")})(?=[^\\w]|$)`);
  }

  // Leading \b applies to all branches (every catalog entry starts with a \w character),
  // matching both start-of-string and non-word boundaries without consuming preceding chars.
  const regex = new RegExp(`\\b(?:${branches.join("|")})`, "gi");
  const caseSensitiveKeys = new Map<string, string>([["go", "Go"]]);

  return { regex, lookupMap, caseSensitiveKeys };
}

const PRECOMPILED_TECH_MATCHER = buildTechMatcher(COMMON_TECH_CATALOG);

export function extractTechnologies(text: string, additionalSkills: string[] = []): string[] {
  const found = new Set<string>();

  if (text) {
    const { regex, lookupMap, caseSensitiveKeys } = PRECOMPILED_TECH_MATCHER;
    regex.lastIndex = 0;

    let matchedMask: Uint8Array | null = null;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const raw = match[0];
      const lower = raw.toLowerCase();
      const exactRequired = caseSensitiveKeys.get(lower);
      if (exactRequired !== undefined && raw !== exactRequired) {
        continue;
      }

      const indices = lookupMap.get(lower) ?? lookupMap.get(lower.replace(/\s+/g, " "));
      if (!indices) continue;

      if (!matchedMask) {
        matchedMask = new Uint8Array(COMMON_TECH_CATALOG.length);
      }
      for (let i = 0; i < indices.length; i++) {
        matchedMask[indices[i]] = 1;
      }
    }

    if (matchedMask) {
      for (let i = 0; i < COMMON_TECH_CATALOG.length; i++) {
        if (matchedMask[i]) {
          found.add(COMMON_TECH_CATALOG[i]);
        }
      }
    }
  }

  for (const skillLine of additionalSkills) {
    const colonIdx = skillLine.indexOf(":");
    const content = colonIdx > 0 && colonIdx < 35 ? skillLine.slice(colonIdx + 1) : skillLine;
    const tokens = splitSkillList(content);
    for (const token of tokens) {
      if (token.length > 1 && token.length < 45 && !/\s{3,}/.test(token)) {
        found.add(token);
      }
    }
  }

  return Array.from(found);
}
