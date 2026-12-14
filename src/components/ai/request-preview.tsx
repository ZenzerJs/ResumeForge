"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BYOK_UPDATED_EVENT, resolveClientProviderConfig, type ClientProviderConfig } from "@/lib/byok-vault";
import { workspaceInvalidated } from "@/lib/workspace-storage";
import { prepareReview, reviewDestination, type ReviewInput } from "@/lib/ai/request-preview";

export const REVIEW_CHANGED = "Settings or content changed. Review the request again.";
type Decision = { body: string; usage: Pick<ClientProviderConfig, "provider" | "model" | "baseUrl"> } | { error: string } | null;
type RequestReview = {
  input: ReviewInput;
  config: ClientProviderConfig;
  current: () => boolean;
  signal?: AbortSignal;
  finish: (decision: Decision) => void;
};

export function useRequestPreview() {
  const [request, setRequest] = useState<RequestReview | null>(null);
  const pending = useRef<RequestReview | null>(null);
  useEffect(() => {
    const cancel = () => pending.current?.finish(null);
    window.addEventListener("resumeforge:leaving-workspace", cancel);
    return () => {
      window.removeEventListener("resumeforge:leaving-workspace", cancel);
      cancel();
    };
  }, []);

  const review = useCallback((input: ReviewInput, config: ClientProviderConfig, current: () => boolean, signal?: AbortSignal) => {
    return new Promise<Decision>(resolve => {
      if (signal?.aborted || workspaceInvalidated() || pending.current) return resolve(null);
      try { reviewDestination(config); } catch {
        return resolve({ error: "Check the AI provider address in Settings before sending." });
      }
      const cancel = () => finish(null);
      function finish(decision: Decision) {
        if (pending.current?.finish !== finish) return;
        pending.current = null;
        signal?.removeEventListener("abort", cancel);
        setRequest(null);
        resolve(decision);
      }
      signal?.addEventListener("abort", cancel, { once: true });
      pending.current = { input, config, current, signal, finish };
      setRequest(pending.current);
    });
  }, []);
  return { review, dialog: request && <RequestPreview request={request} /> };
}

function RequestPreview({ request }: { request: RequestReview }) {
  const { config, input, current, signal, finish } = request;
  const [removeContact, setRemoveContact] = useState(true);
  const [includePosting, setIncludePosting] = useState(true);
  const [checking, setChecking] = useState(false);
  const changed = useRef(false);
  useEffect(() => {
    const invalidate = () => { changed.current = true; };
    window.addEventListener(BYOK_UPDATED_EVENT, invalidate);
    return () => window.removeEventListener(BYOK_UPDATED_EVENT, invalidate);
  }, []);
  const destination = reviewDestination(config);
  const fields = prepareReview(input, config, removeContact, includePosting);
  const extraction = "typstSource" in fields;
  const hasPosting = "rawDescription" in input && Boolean(input.rawDescription);
  const sections = extraction ? [["Saved résumé", fields.typstSource]] : [
    ["Résumé", fields.typstContent],
    ["Job requirements", JSON.stringify(fields.jobRequirements, null, 2)],
    ["ATS scores and skill matches", JSON.stringify(fields.deterministicResult, null, 2)],
    ...(fields.rawDescription ? [["Job posting", fields.rawDescription]] : []),
  ];

  async function confirm() {
    if (checking) return;
    setChecking(true);
    const latest = await resolveClientProviderConfig().catch(() => null);
    if (signal?.aborted || workspaceInvalidated()) return finish(null);
    if (changed.current || !current() || !latest || latest.provider !== config.provider ||
        latest.baseUrl !== config.baseUrl || latest.model !== config.model || latest.apiKey !== config.apiKey) {
      return finish({ error: REVIEW_CHANGED });
    }
    finish({
      usage: { provider: latest.provider, model: latest.model, baseUrl: destination.baseUrl },
      body: JSON.stringify({ ...fields, providerConfig: { ...latest, baseUrl: destination.baseUrl } }),
    });
  }

  return <ReviewDialog destination={destination} sections={sections}
    description={extraction ? "Your master is saved. Sending this copy creates draft evidence for you to review." :
      "Get writing feedback. Your ATS score is available even if you cancel."}
    exclusions={extraction ? "Job details, chat history and separate Evidence Bank records." :
      (hasPosting && !includePosting ? "Full posting, " : "") + "chat history and separate Evidence Bank records."}
    removeContact={removeContact} setRemoveContact={setRemoveContact}
    includePosting={includePosting} setIncludePosting={hasPosting ? setIncludePosting : undefined}
    checking={checking} cancel={() => finish(null)} confirm={confirm} />;
}

export function ReviewDialog({
  destination, sections, description, exclusions, removeContact, setRemoveContact,
  includePosting, setIncludePosting, checking, cancel, confirm, loading, error,
}: {
  destination: ReturnType<typeof reviewDestination>;
  sections: string[][];
  description: string;
  exclusions: string;
  removeContact: boolean;
  setRemoveContact: (value: boolean) => void;
  includePosting?: boolean;
  setIncludePosting?: (value: boolean) => void;
  checking: boolean;
  loading?: boolean;
  error?: string;
  cancel: () => void;
  confirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={open => { if (!open) cancel(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl gap-0 overflow-hidden p-0 grid-rows-[auto_minmax(0,1fr)_auto]">
        <div className="border-b border-hairline py-4 pl-5 pr-12">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <ShieldCheck className="size-5 text-primary" aria-hidden />Review AI request
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-text-secondary">
            {description}
          </DialogDescription>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4 text-sm">
          <p className="font-semibold">{destination.name} · {destination.local ? "Local to the server" : "Remote service"}</p>
          <p className="break-all font-mono text-xs text-text-secondary">{destination.origin}</p>
          <p className="mt-2 text-text-secondary">ResumeForge forwards the selected data and authenticates the request with your provider.</p>
          <fieldset disabled={checking} className="my-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input id="remove-contact" name="remove-contact" type="checkbox" className="size-4 shrink-0 accent-primary" checked={removeContact}
                onChange={event => setRemoveContact(event.target.checked)} />
              Remove emails and phone numbers
            </label>
            {setIncludePosting && <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input id="include-posting" name="include-posting" type="checkbox" className="size-4 shrink-0 accent-primary" checked={includePosting}
                onChange={event => setIncludePosting(event.target.checked)} />
              Include full job posting
            </label>}
          </fieldset>
          <p className="mb-2 font-semibold">Included data</p>
          {loading && <p role="status">Preparing preview…</p>}
          {error && <p role="alert">{error}</p>}
          {sections.map(([title, value]) => (
            <details key={title} className="border-t border-hairline">
              <summary className="cursor-pointer py-3 font-medium hover:text-primary">{title}</summary>
              <pre tabIndex={0} className="mb-3 max-h-48 overflow-auto whitespace-pre-wrap break-words bg-inset p-3 font-mono text-xs leading-relaxed">{value}</pre>
            </details>
          ))}
          <p className="mt-3 text-text-secondary">
            Excluded from this request · {exclusions}
          </p>
          <p className="mt-2 text-text-secondary">Check the text before sending. Names, links, addresses and unusual contact formats can remain. Only this copy changes.</p>
        </div>
        <div className="flex justify-end gap-3 border-t border-hairline px-5 py-3 text-sm font-semibold">
          <button type="button" className="min-h-11 rounded-md px-3 hover:bg-elevated" onClick={cancel}>Cancel</button>
          <button type="button" className="min-h-11 rounded-md bg-primary px-4 text-primary-foreground disabled:opacity-60"
            disabled={checking || loading || Boolean(error)} onClick={confirm}>{checking ? "Checking…" : "Send to AI"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
