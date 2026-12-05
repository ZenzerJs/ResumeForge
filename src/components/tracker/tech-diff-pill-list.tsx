"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { BrandIcon, hasBrandIcon } from "@/components/design-system/brand-icon";
import { cn } from "@/lib/utils";

export interface TechDiffItem {
  skill: string;
  verified: boolean;
  matchType?: "exact" | "alias" | "missing";
  aliasChain?: string[];
  evidenceTitle?: string;
}

interface TechDiffPillListProps {
  items?: TechDiffItem[];
  allRequiredSkills?: string[];
  verifiedSkillNames?: string[];
  missingSkillNames?: string[];
  maxDisplay?: number;
  className?: string;
}

export function TechDiffPillList({
  items: directItems,
  allRequiredSkills = [],
  verifiedSkillNames = [],
  missingSkillNames = [],
  maxDisplay = 8,
  className,
}: TechDiffPillListProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const sortedItems = useMemo(() => {
    let items: TechDiffItem[] = [];

    if (directItems && directItems.length > 0) {
      items = directItems;
    } else {
      const verifiedSet = new Set(verifiedSkillNames.map((s) => s.toLowerCase().trim()));

      // Case-insensitive deduplication preserving original casing
      const seen = new Set<string>();
      const uniqueSkills: string[] = [];
      for (const raw of [...allRequiredSkills, ...verifiedSkillNames, ...missingSkillNames]) {
        const norm = raw.toLowerCase().trim();
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          uniqueSkills.push(raw.trim());
        }
      }

      items = uniqueSkills.map((skill) => {
        const lower = skill.toLowerCase().trim();
        const isVerified = verifiedSet.has(lower);

        return {
          skill,
          verified: isVerified,
          matchType: isVerified ? "exact" : "missing",
        };
      });
    }

    // Sort: verified first, then missing
    return [...items].sort((a, b) => {
      if (a.verified === b.verified) return a.skill.localeCompare(b.skill);
      return a.verified ? -1 : 1;
    });
  }, [directItems, allRequiredSkills, verifiedSkillNames, missingSkillNames]);

  const displayedItems = isExpanded
    ? sortedItems
    : sortedItems.slice(0, maxDisplay);
  const hiddenCount = sortedItems.length - maxDisplay;

  if (sortedItems.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-testid="tech-diff-pill-list">
      {displayedItems.map((item, index) => {
        const showBrand = hasBrandIcon(item.skill);
        if (item.verified) {
          return (
            <span
              key={`${item.skill}-${index}`}
              className="inline-flex items-center gap-1 rounded border border-signal/35 bg-signal/10 px-2 py-0.5 font-mono text-xs font-medium text-status-success-soft transition-colors hover:bg-signal/20"
              title={
                item.evidenceTitle
                  ? `Verified via Evidence Bank: ${item.evidenceTitle}`
                  : item.aliasChain
                  ? `Inferred via ${item.aliasChain.join(" → ")}`
                  : "Verified in Evidence Bank"
              }
              data-testid={`tech-pill-verified-${item.skill}`}
            >
              <CheckCircle2 className="h-3 w-3 shrink-0 text-signal" />
              {showBrand && <BrandIcon name={item.skill} className="h-3.5 w-3.5 shrink-0" />}
              <span>{item.skill}</span>
            </span>
          );
        }

        return (
          <span
            key={`${item.skill}-${index}`}
            className="inline-flex items-center gap-1 rounded border border-dashed border-status-warning/40 bg-status-warning/15 px-2 py-0.5 font-mono text-xs font-medium text-status-warning transition-colors hover:bg-status-warning/25"
            title="Requirement missing from candidate Evidence Bank"
            data-testid={`tech-pill-missing-${item.skill}`}
          >
            <AlertTriangle className="h-3 w-3 shrink-0 text-status-warning" />
            {showBrand && <BrandIcon name={item.skill} className="h-3.5 w-3.5 shrink-0" />}
            <span>{item.skill}</span>
          </span>
        );
      })}

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="inline-flex items-center gap-0.5 rounded border border-hairline bg-inset px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:bg-elevated hover:text-foreground transition-colors"
          data-testid="tech-diff-expand-btn"
        >
          {isExpanded ? (
            <>
              <span>Less</span>
              <ChevronUp className="h-2.5 w-2.5" />
            </>
          ) : (
            <>
              <span>+{hiddenCount} more</span>
              <ChevronDown className="h-2.5 w-2.5" />
            </>
          )}
        </button>
      )}
    </div>
  );
}
