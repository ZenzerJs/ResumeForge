export const EDITOR_LAYOUT_STORAGE_KEY = "resumeforge_editor_layout";
export const ASSISTANT_WINDOW_KEY = "resumeforge_assistant_window";
export const AI_POPPED_OUT_KEY = "resumeforge_ai_popped_out";
const VERSION = 1;

export interface EditorLayoutState {
  sizes: Record<string, number>;
  isAiCollapsed: boolean;
  twoPane?: Record<string, number>;
}

export const DEFAULT_EDITOR_LAYOUT: EditorLayoutState = {
  sizes: {
    "panel-code": 30,
    "panel-preview": 50,
    "panel-ai": 20,
  },
  isAiCollapsed: true,
};

export const MIN_PANEL_SIZES: Record<string, number> = {
  "panel-code": 20,
  "panel-preview": 25,
  "panel-ai": 15,
};

const DEFAULT_DEMO_EDITOR_LAYOUT = { ...DEFAULT_EDITOR_LAYOUT, isAiCollapsed: true };

export const TWO_PANE_EDITOR_LAYOUT = { "panel-code": 35, "panel-preview": 65 };

function validSizes(input: unknown, collapsed: boolean, twoPane = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const values = input as Record<string, unknown>;
  const sizes: Record<string, number> = {};
  let total = 0;
  for (const key of Object.keys(twoPane ? TWO_PANE_EDITOR_LAYOUT : DEFAULT_EDITOR_LAYOUT.sizes)) {
    const value = values[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value > 100) return;
    if (value < MIN_PANEL_SIZES[key] && !(collapsed && key === "panel-ai" && value === 0)) return;
    sizes[key] = value;
    total += value;
  }
  if (Math.abs(total - 100) < 0.01) return sizes;
}

/**
 * Parses and validates persisted editor layout state from localStorage.
 * Uses the deployment's default only when no valid preference was stored.
 */
export function parsePersistedLayout(rawStorage: string | null, demoMode = false): EditorLayoutState {
  const defaults = demoMode ? DEFAULT_DEMO_EDITOR_LAYOUT : DEFAULT_EDITOR_LAYOUT;
  if (!rawStorage) return defaults;
  try {
    const parsed = JSON.parse(rawStorage);
    // Keep the original unversioned preferences until the next user resize.
    if (!parsed || (parsed.version !== undefined && parsed.version !== VERSION)) return defaults;
    const isAiCollapsed = parsed.isAiCollapsed;
    const sizes = typeof isAiCollapsed === "boolean" && validSizes(parsed.sizes, isAiCollapsed);
    const twoPane = validSizes(parsed.twoPane, false, true);
    const desktop = sizes ? { sizes, isAiCollapsed } : defaults;
    return twoPane ? { ...desktop, twoPane } : desktop;
  } catch {
    return defaults;
  }
}

export function getDesktopPanelLayout(sizes: EditorLayoutState["sizes"], isAiCollapsed: boolean) {
  if (!isAiCollapsed) return sizes;
  return {
    "panel-code": sizes["panel-code"],
    "panel-preview": sizes["panel-preview"] + sizes["panel-ai"],
    "panel-ai": 0,
  };
}

/**
 * Serializes layout sizes and collapsed state into JSON for localStorage.
 */
export function serializeLayoutState(sizes: Record<string, number>, isAiCollapsed: boolean, twoPane?: Record<string, number>): string {
  return JSON.stringify({ version: VERSION, sizes, isAiCollapsed, twoPane });
}
