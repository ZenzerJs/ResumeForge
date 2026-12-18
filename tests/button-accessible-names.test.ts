import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JobListRow } from "@/components/tracker/job-list-row";
import { TrackerRefreshButton } from "@/components/tracker/tracker-sub-nav";
import type { JobItem } from "@/components/tracker/job-types";

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

function extractButtonHtml(html: string, testId: string): string {
  const escaped = testId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp(`<button[^>]*data-testid="${escaped}"[^>]*>[\\s\\S]*?<\\/button>`));
  expect(match, `Expected to find button with data-testid="${testId}"`).toBeTruthy();
  return match![0];
}

function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

describe("WCAG 2.5.3 & 4.1.2 native visible button text and phrasing markup", () => {
  it("DiscoverFeed sync-connectors-btn uses visible label without aria-label override and preserves mobile accessible name", () => {
    const src = readProjectFile("src/components/tracker/discover-feed.tsx");
    const buttonBlock = src.match(/<CommandButton[\s\S]*?data-testid="sync-connectors-btn"[\s\S]*?<\/CommandButton>/);
    expect(buttonBlock).toBeTruthy();

    const block = buttonBlock![0];
    expect(block).not.toContain("aria-label=");
    expect(block).toContain('className="sr-only sm:not-sr-only"');
    expect(block).not.toContain("hidden sm:inline");
    expect(block).toContain('<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />');
    expect(block).toContain('<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />');
    expect(block).toContain('{isSyncing ? "Syncing…" : "Sync feeds"}');
  });

  it("TrackerRefreshButton uses native visible text, sr-only sm:not-sr-only, and renders lastSyncAt outside the button", () => {
    const lastSyncAt = "2026-11-17T15:30:00.000Z";
    const idleHtml = renderToStaticMarkup(
      React.createElement(TrackerRefreshButton, {
        onClick: () => {},
        isImporting: false,
        lastSyncAt,
      }),
    );

    const idleButton = extractButtonHtml(idleHtml, "refresh-from-source-btn");
    expect(idleButton).not.toContain("aria-label=");
    expect(idleButton).toContain("sr-only sm:not-sr-only");
    expect(idleButton).not.toContain("hidden sm:inline");
    expect(idleButton).toContain('aria-hidden="true"');
    expect(stripHtmlTags(idleButton)).toBe("Refresh from Source");

    // Timestamp must be rendered as a sibling outside <button>
    const afterButton = idleHtml.slice(idleHtml.indexOf("</button>") + "</button>".length);
    const formattedTime = new Date(lastSyncAt).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
    expect(idleButton).not.toContain(formattedTime);
    expect(afterButton).toContain(formattedTime);

    const importingHtml = renderToStaticMarkup(
      React.createElement(TrackerRefreshButton, {
        onClick: () => {},
        isImporting: true,
        lastSyncAt,
      }),
    );
    const importingButton = extractButtonHtml(importingHtml, "refresh-from-source-btn");
    expect(importingButton).not.toContain("aria-label=");
    expect(stripHtmlTags(importingButton)).toBe("Refreshing…");
  });

  it("JobListRow selection button omits aria-label override, preserves aria-pressed, and contains only phrasing span elements", () => {
    const job: JobItem = {
      id: "job-a11y-1",
      company: "Acme Corp",
      roleTitle: "Staff Frontend Engineer",
      source: "greenhouse",
      status: "SAVED",
      createdAt: "2026-11-17T00:00:00.000Z",
      notes: "Location: Toronto, ON | Posted: 2d ago | Apply Link: https://boards.greenhouse.io/acme/jobs/101",
      extractedRequirements: { requiredSkills: [], preferredSkills: [], domainTerms: [] },
    };

    const html = renderToStaticMarkup(
      React.createElement(JobListRow, {
        job,
        isSelected: true,
        isUpdatingStatus: false,
        isFetchingFullText: false,
        disambiguator: "Req #101",
        onSelect: () => {},
        onStatusChange: () => {},
        onFetchFullText: () => {},
        onDelete: () => {},
        onToggleNotes: () => {},
      }),
    );

    const selectButton = extractButtonHtml(html, "job-select-btn-job-a11y-1");
    expect(selectButton).not.toContain("aria-label=");
    expect(selectButton).toContain('aria-pressed="true"');
    expect(selectButton).not.toMatch(/<h[1-6]\b/i);
    expect(selectButton).not.toMatch(/<p\b/i);
    expect(selectButton).toContain("text-body-dense");
    expect(selectButton).toContain('<span class="sr-only"> at </span>');

    const buttonText = stripHtmlTags(selectButton);
    expect(buttonText.startsWith("Staff Frontend Engineer")).toBe(true);
    expect(buttonText).toContain("at Acme Corp");
    expect(buttonText).toContain("Toronto, ON");
    expect(buttonText).toContain("Req #101");
  });
});
