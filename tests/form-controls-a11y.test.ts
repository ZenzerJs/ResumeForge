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
