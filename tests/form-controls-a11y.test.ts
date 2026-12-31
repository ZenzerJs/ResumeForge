import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "..");

function walkTsxFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsxFiles(fullPath, out);
    } else if (entry.name.endsWith(".tsx")) {
      out.push(fullPath);
    }
  }
  return out;
}

describe("Form controls accessibility guard (id and name attributes)", () => {
  it("ensures every native input, select, and textarea across src/components and src/app declares id and name", () => {
    const files = [
      ...walkTsxFiles(path.join(repoRoot, "src", "components")),
      ...walkTsxFiles(path.join(repoRoot, "src", "app")),
    ];

    const violations: string[] = [];
    const tagRe = /<(input|select|textarea)\b([\s\S]*?)(\/?>)/g;

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      tagRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = tagRe.exec(src))) {
        const tag = match[1];
        const attrs = match[2];
        const hasSpread = /\.\.\./.test(attrs);
        const hasId = hasSpread || /\bid\s*=/.test(attrs);
        const hasName = hasSpread || /\bname\s*=/.test(attrs);
        if (!hasId || !hasName) {
          const line = src.slice(0, match.index).split("\n").length;
          const rel = path.relative(repoRoot, file).replace(/\\/g, "/");
          const missing = [!hasId ? "id" : null, !hasName ? "name" : null].filter(Boolean).join("+");
          violations.push(`${rel}:${line} <${tag}> missing ${missing}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

describe("Control border contrast and inline link underline guards (WCAG 1.4.11 & 1.4.1)", () => {
  it("uses --border-control for Studio Panel inputs, textareas, and selects", () => {
    const css = fs.readFileSync(
      path.join(repoRoot, "src", "components", "editor", "studio.module.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.body input,\s*\.body textarea,\s*\.options select\s*\{[\s\S]*?border:\s*1px solid rgb\(var\(--border-control\)\);/,
    );
    expect(css).not.toContain("#50423b");
  });

  it("uses border-control on DSA workspace selects, job description textarea, and coach input", () => {
    const src = fs.readFileSync(
      path.join(repoRoot, "src", "components", "interview", "dsa-workspace.tsx"),
      "utf8",
    );
    expect(src).toMatch(
      /const selectClass\s*=\s*"[^"]*\bborder-control\b[^"]*\bhover:border-foreground\/60\b/,
    );
    expect(src).toMatch(
      /id="dsa-jd-filter-input"[\s\S]*?className="[^"]*\bborder-control\b/,
    );
    expect(src).toMatch(
      /id="dsa-coach-input"[\s\S]*?className="[^"]*\bborder-control\b/,
    );
  });

  it("uses border-control on SettingsWorkspace API key input", () => {
    const src = fs.readFileSync(
      path.join(repoRoot, "src", "components", "settings", "settings-workspace.tsx"),
      "utf8",
    );
    expect(src).toMatch(
      /data-testid="api-key-input"[\s\S]*?className="[^"]*\bborder-control\b/,
    );
  });

  it("provides shared Input, Textarea, and Select primitives defaulting to opaque border-control with focus-visible rings", () => {
    for (const file of ["input.tsx", "textarea.tsx", "select.tsx"]) {
      const src = fs.readFileSync(
        path.join(repoRoot, "src", "components", "ui", file),
        "utf8",
      );
      expect(src).toContain("React.forwardRef");
      expect(src).toMatch(/\bborder-control\b/);
      expect(src).not.toMatch(/\bborder-control\/\d+/);
      expect(src).toContain(
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      );
    }
  });

  it("uses --border-control for Tailor .studioPaper controls, Library search input, and Tracker saved status select", () => {
    const tailorCss = fs.readFileSync(
      path.join(repoRoot, "src", "components", "tailor", "tailor-studio.css"),
      "utf8",
    );
    expect(tailorCss).toMatch(
      /\.studioPaper\s+:is\(select,\s*input,\s*textarea\)\s*\{[\s\S]*?border-color:\s*rgb\(var\(--border-control\)\);/,
    );

    const libraryCss = fs.readFileSync(
      path.join(repoRoot, "src", "components", "library", "library.module.css"),
      "utf8",
    );
    expect(libraryCss).toMatch(
      /\.catalog\s+input\[type="search"\]\s*\{[\s\S]*?border:\s*1px solid rgb\(var\(--border-control\)\);/,
    );

    const jobListRow = fs.readFileSync(
      path.join(repoRoot, "src", "components", "tracker", "job-list-row.tsx"),
      "utf8",
    );
    expect(jobListRow).toMatch(/SAVED:\s*"[^"]*\bborder-control\b/);
    expect(jobListRow).not.toMatch(/SAVED:\s*"[^"]*\bborder-outline\/\d+/);
  });

  it("forbids border-hairline, border-outline-variant, and translucent border-control/outline modifiers on form controls across src/components and src/app", () => {
    function extractJsxOpeningTags(
      src: string,
      tagNames: string[],
    ): Array<{ tag: string; index: number; attrs: string }> {
      const results: Array<{ tag: string; index: number; attrs: string }> = [];
      const startRe = new RegExp(`<(${tagNames.join("|")})(?=[\\s/>])`, "g");
      let match: RegExpExecArray | null;
      while ((match = startRe.exec(src))) {
        const tag = match[1];
        let i = match.index + match[0].length;
        let braceDepth = 0;
        let inStr: string | null = null;
        while (i < src.length) {
          const ch = src[i];
          if (inStr) {
            if (ch === "\\") {
              i += 2;
              continue;
            }
            if (ch === inStr) inStr = null;
          } else {
            if (ch === "\"" || ch === "'" || ch === "`") {
              inStr = ch;
            } else if (ch === "{") {
              braceDepth++;
            } else if (ch === "}") {
              braceDepth = Math.max(0, braceDepth - 1);
            } else if (ch === ">" && braceDepth === 0) {
              results.push({
                tag,
                index: match.index,
                attrs: src.slice(match.index + match[0].length, i),
              });
              break;
            }
          }
          i++;
        }
      }
      return results;
    }

    const files = [
      ...walkTsxFiles(path.join(repoRoot, "src", "components")),
      ...walkTsxFiles(path.join(repoRoot, "src", "app")),
    ];

    const forbiddenBorderRe =
      /\b(?:border-hairline|border-outline-variant|border-control\/\d+|border-outline\/\d+)\b/g;
    const violations: string[] = [];

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const tags = extractJsxOpeningTags(src, [
        "input",
        "select",
        "textarea",
        "Input",
        "Select",
        "Textarea",
      ]);

      for (const item of tags) {
        if (
          (item.tag === "input" || item.tag === "Input") &&
          /\btype\s*=\s*["']hidden["']/.test(item.attrs)
        ) {
          continue;
        }
        const matches = item.attrs.match(forbiddenBorderRe);
        if (matches) {
          const line = src.slice(0, item.index).split("\n").length;
          const rel = path.relative(repoRoot, file).replace(/\\/g, "/");
          violations.push(
            `${rel}:${line} <${item.tag}> uses forbidden low-contrast border class: ${Array.from(new Set(matches)).join(", ")}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("renders persistent underlines on LandingFooter inline links", () => {
    const src = fs.readFileSync(
      path.join(repoRoot, "src", "components", "landing", "landing-footer.tsx"),
      "utf8",
    );
    expect(src).toMatch(
      /href="https:\/\/github\.com\/ZenzerJs\/ResumeForge"[\s\S]*?className="[^"]*\bunderline\b[^"]*\bunderline-offset-4\b/,
    );
    expect(src).toMatch(
      /href="https:\/\/github\.com\/ZenzerJs\/ResumeForge\/issues"[\s\S]*?className="[^"]*\bunderline\b[^"]*\bunderline-offset-4\b/,
    );
    expect(src).not.toContain("hover:underline");
  });
});
