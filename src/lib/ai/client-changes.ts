import { BYOK_UPDATED_EVENT } from "@/lib/byok-vault";

type Change = "provider" | "evidence" | "workspace";

// This is an invalidation hint, never an authorization or freshness proof.
export function evidenceRevision() {
  try {
    const value = window.localStorage.getItem("resumeforge_evidence_revision");
    return value && /^\d{1,16}$/.test(value) ? value : "0";
  } catch {
    return "0";
  }
}

/** Listen to same-document updates and the corresponding cross-tab events.
 * Unrelated draft autosaves must not cancel paid work. */
export function subscribeAiChanges(onChange: (change: Change) => void) {
  const provider = () => onChange("provider");
  const evidence = () => onChange("evidence");
  const workspace = () => onChange("workspace");
  const storage = ({ key }: StorageEvent) => {
    if (key === null) workspace();
    else if (key === "resumeforge_ai_settings") provider();
    else if (key === "resumeforge_evidence_revision" || key === "resumeforge_guest_evidence" ||
        key === "rf:v2:demo:resumeforge_guest_evidence") evidence();
  };
  window.addEventListener("storage", storage);
  window.addEventListener(BYOK_UPDATED_EVENT, provider);
  window.addEventListener("resumeforge:evidence-changed", evidence);
  window.addEventListener("resumeforge:leaving-workspace", workspace);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(BYOK_UPDATED_EVENT, provider);
    window.removeEventListener("resumeforge:evidence-changed", evidence);
    window.removeEventListener("resumeforge:leaving-workspace", workspace);
  };
}
