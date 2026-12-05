"use client";

import React from "react";
import { ShieldCheck, ShieldAlert, AlertTriangle, CheckCircle2, RotateCcw, AlertOctagon } from "lucide-react";
import { GuardrailResult, GuardrailStatus, GuardrailViolation } from "@/lib/guardrail/types";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface GuardrailFeedbackProps {
  result: GuardrailResult | null;
  className?: string;
  onAlignWithMaster?: () => void;
  onAlignViolation?: (v: GuardrailViolation) => void;
}

export function GuardrailFeedback({
  result,
  className,
  onAlignWithMaster,
  onAlignViolation,
}: GuardrailFeedbackProps) {
  if (!result) return null;

  const { status, passed, violations, hasHardViolations, hasSoftViolations } = result;

  const renderBadge = (status: GuardrailStatus) => {
    switch (status) {
      case "clean":
        return (
          <Badge variant="outline" className="border-status-success/40 text-status-success-soft bg-status-success/15 gap-1">
            <CheckCircle2 className="size-3 text-status-success" />
            Clean — Guardrail Passed
          </Badge>
        );
      case "retried":
        return (
          <Badge variant="outline" className="border-status-warning/40 text-status-warning bg-status-warning/15 gap-1">
            <RotateCcw className="size-3 text-status-warning" />
            Retried &amp; Cleared
          </Badge>
        );
      case "fell_back":
        return (
          <Badge variant="destructive" className="gap-1">
            <AlertTriangle className="size-3" />
            Fell Back to Verified Master
          </Badge>
        );
      case "blocked":
        return (
          <Badge variant="destructive" className="gap-1">
            <ShieldAlert className="size-3" />
            Export Blocked
          </Badge>
        );
    }
  };

  return (
    <div className={className} data-testid="guardrail-feedback-container">
      {passed && !hasSoftViolations ? (
        <Alert className="border-status-success/40 bg-status-success/10 text-status-success-soft">
          <ShieldCheck className="size-4 text-status-success" />
          <div className="flex items-center justify-between w-full">
            <div>
              <AlertTitle className="text-status-success-soft font-semibold">Mechanical Guardrail Verified</AlertTitle>
              <AlertDescription className="text-sm text-status-success-soft mt-0.5">
                All claims, metrics, and employers conform strictly to frozen master facts.
              </AlertDescription>
            </div>
            {renderBadge(status)}
          </div>
        </Alert>
      ) : hasHardViolations ? (
        <Alert variant="destructive" className="border-status-danger/30 bg-status-danger/10 space-y-3">
          <AlertOctagon className="size-4" />
          <div className="w-full">
            <div className="flex items-center justify-between">
              <AlertTitle className="font-semibold text-status-danger">Mechanical Guardrail Violation</AlertTitle>
              {renderBadge(status)}
            </div>
            <AlertDescription className="text-sm text-status-danger/90 mt-1">
              Unverified claims detected. Hard violations disable document export until corrected.
            </AlertDescription>

            <div className="mt-3 rounded-md border border-status-danger/30 bg-black/40 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="border-status-danger/30 hover:bg-transparent">
                    <TableHead className="text-xs text-status-danger h-8">Kind</TableHead>
                    <TableHead className="text-xs text-status-danger h-8">Severity</TableHead>
                    <TableHead className="text-xs text-status-danger h-8">Message</TableHead>
                    {onAlignViolation && <TableHead className="text-xs text-status-danger h-8 w-16">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {violations.map((v, i) => (
                    <TableRow key={i} className="border-status-danger/25 text-xs hover:bg-status-danger/10">
                      <TableCell className="font-mono text-xs text-status-danger py-1.5 uppercase">{v.kind}</TableCell>
                      <TableCell className="py-1.5">
                        <Badge variant={v.severity === "HARD" ? "destructive" : "secondary"} className="text-xs py-0 px-1.5">
                          {v.severity}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-status-danger py-1.5">{v.message}</TableCell>
                      {onAlignViolation && (
                        <TableCell className="py-1.5">
                          <button
                            type="button"
                            onClick={() => onAlignViolation(v)}
                            data-testid={`align-violation-btn-${i}`}
                            className="text-xs text-status-warning hover:underline inline-flex items-center gap-1 font-semibold cursor-pointer"
                          >
                            Align
                          </button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {onAlignWithMaster && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onAlignWithMaster}
                  data-testid="guardrail-align-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-colors cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Align with Master Baseline</span>
                </button>
              </div>
            )}
          </div>
        </Alert>
      ) : (
        <Alert className="border-status-warning/40 bg-status-warning/15 text-status-warning space-y-2">
          <AlertTriangle className="size-4 text-status-warning" />
          <div className="w-full">
            <div className="flex items-center justify-between">
              <AlertTitle className="text-status-warning font-semibold">Guardrail Advisory</AlertTitle>
              {renderBadge(status)}
            </div>
            <AlertDescription className="text-sm text-status-warning/90 mt-1">
              Soft advisories found (unverified skills). Export remains permitted.
            </AlertDescription>

            {onAlignWithMaster && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={onAlignWithMaster}
                  data-testid="guardrail-align-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm transition-colors cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Align with Master Baseline</span>
                </button>
              </div>
            )}
          </div>
        </Alert>
      )}
    </div>
  );
}
