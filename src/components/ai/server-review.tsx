"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { BYOK_UPDATED_EVENT, resolveClientProviderConfig, type ClientProviderConfig } from "@/lib/byok-vault";
import { workspaceInvalidated } from "@/lib/workspace-storage";
import { reviewDestination } from "@/lib/ai/request-preview";
import { ReviewDialog, REVIEW_CHANGED } from "./request-preview";

const previewSchema = z.object({
  success: z.literal(true),
  digest: z.string().min(1),
  sections: z.array(z.object({ title: z.string(), value: z.string() })).min(1),
});
type Decision = { body: string; usage: Pick<ClientProviderConfig, "provider" | "model" | "baseUrl"> } | null;
type Review = {
  kind: "patches" | "chat" | "lookup";
  url: string;
  payload: string;
  destination: ReturnType<typeof reviewDestination>;
  config: ClientProviderConfig;
  current: () => boolean;
  finish: (decision: Decision, error?: string) => void;
};

export function useServerReview() {
  const [request, setRequest] = useState<Review | null>(null);
  const pending = useRef<Review | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const cancel = () => pending.current?.finish(null);
    const invalidate = () => pending.current?.finish(null, REVIEW_CHANGED);
    window.addEventListener("resumeforge:leaving-workspace", cancel);
    window.addEventListener(BYOK_UPDATED_EVENT, invalidate);
    return () => {
      mounted.current = false;
      window.removeEventListener("resumeforge:leaving-workspace", cancel);
      window.removeEventListener(BYOK_UPDATED_EVENT, invalidate);
      cancel();
    };
  }, []);

  const review = useCallback(<T extends { providerConfig: ClientProviderConfig },>(
    kind: Review["kind"], url: string, body: T, current: () => boolean, signal?: AbortSignal,
  ) => new Promise<Decision>((resolve, reject) => {
    if (!mounted.current || pending.current || workspaceInvalidated() || signal?.aborted) return resolve(null);
    const config = body.providerConfig;
    let destination;
    try { destination = reviewDestination(config); } catch {
      return reject(new Error("Check your AI provider address in Settings."));
    }
    const payload = JSON.stringify({ ...body, providerConfig: { ...config, baseUrl: destination.baseUrl } });
    const cancel = () => finish(null);
    function finish(decision: Decision, error?: string) {
      if (pending.current?.finish !== finish) return;
      pending.current = null;
      signal?.removeEventListener("abort", cancel);
      setRequest(null);
      if (error) reject(new Error(error));
      else resolve(decision);
    }
    signal?.addEventListener("abort", cancel, { once: true });
    pending.current = { kind, url, payload, destination, config, current, finish };
    setRequest(pending.current);
  }), []);

  return { review, dialog: request && <ServerReview request={request} /> };
}

function ServerReview({ request }: { request: Review }) {
  const { kind, url, payload, destination, config, current, finish } = request;
  const [removeContact, setRemoveContact] = useState(true);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<z.infer<typeof previewSchema>>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const { providerConfig, ...fields } = JSON.parse(payload);
        const response = await fetch(url, {
          method: "POST", headers: { "Content-Type": "application/json" }, signal,
          body: JSON.stringify({ ...fields, previewProvider: providerConfig, review: { mode: "preview", removeContact } }),
        });
        if (!response.ok) {
          if (signal.aborted) return;
          if (response.status === 401) return setError("Sign in again to prepare this preview.");
          if (response.status === 413) return setError("This request is too large. Shorten the text and try again.");
          if (response.status === 422 && kind === "patches") return setError("Check your saved résumé and verified evidence before generating edits.");
          throw new Error();
        }
        const data = previewSchema.parse(await response.json());
        if (!signal.aborted) setPreview(data);
      } catch {
        if (!signal.aborted) setError("Could not prepare a preview. Cancel and try again. Nothing was sent to the provider.");
      }
    })();
    return () => controller.abort();
  }, [url, payload, removeContact, kind]);

  async function confirm() {
    if (!preview || checking) return;
    setChecking(true);
    const latest = await resolveClientProviderConfig().catch(() => null);
    if (workspaceInvalidated()) return finish(null);
    if (!current() || !latest || latest.provider !== config.provider || latest.apiKey !== config.apiKey ||
        latest.model !== config.model || latest.baseUrl !== config.baseUrl) return finish(null, REVIEW_CHANGED);
    finish({
      usage: { provider: latest.provider, model: latest.model, baseUrl: destination.baseUrl },
      body: JSON.stringify({ ...JSON.parse(payload), review: { mode: "send", removeContact, digest: preview.digest } }),
    });
  }

  return <ReviewDialog destination={destination}
    description={kind === "patches" ? "Each send generates the full set of suggestions. Retrying may cost another full request. A successful response replaces your current review." :
      kind === "lookup" ? "The assistant requested more information. Review the results before sharing them." :
      "Review the conversation. You’ll be asked again before any lookup results are shared."}
    exclusions={kind === "patches" ? "Chat history and unselected evidence." : "Workspace records outside the messages shown."}
    sections={preview?.sections.map(({ title, value }) => [title, value]) ?? []}
    loading={!preview && !error} error={error} checking={checking} removeContact={removeContact}
    setRemoveContact={value => { setPreview(undefined); setError(""); setRemoveContact(value); }}
    cancel={() => finish(null)} confirm={confirm} />;
}
