import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SHOWCASE_TSX_PATH = path.resolve(
  process.cwd(),
  "src/components/landing/landing-showcase.tsx",
);
const SHOWCASE_MOTION_PATH = path.resolve(
  process.cwd(),
  "src/components/landing/showcase-motion.js",
);

interface FakeElement {
  tagName: string;
  id: string;
  className: string;
  hidden: boolean;
  textContent: string;
  title: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  attributes: Record<string, string>;
  listeners: Record<string, Array<(event?: unknown) => void>>;
  classList: {
    toggle: (name: string, force?: boolean) => boolean;
    contains: (name: string) => boolean;
    _set: Set<string>;
  };
  nextElementSibling: FakeElement | null;
  onclick: (() => void) | null;
  onkeydown: ((e: { key: string; preventDefault: () => void }) => void) | null;
  focus: () => void;
  click: () => void;
  setAttribute: (k: string, v: unknown) => void;
  getAttribute: (k: string) => string | null;
  addEventListener: (
    type: string,
    fn: (event?: unknown) => void,
    opts?: { signal?: AbortSignal },
  ) => void;
  getAnimations: () => Array<{ cancel: () => void }>;
  animate: () => { cancel: () => void };
  getBoundingClientRect: () => { width: number; height: number };
  querySelector: (sel: string) => FakeElement | null;
  querySelectorAll: (sel: string) => FakeElement[];
}

function makeEl(tagName = "div", id = ""): FakeElement {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  const listeners: Record<string, Array<(event?: unknown) => void>> = {};
  const el: FakeElement = {
    tagName: tagName.toUpperCase(),
    id,
    className: "",
    hidden: false,
    textContent: "",
    title: "",
    dataset: {},
    style: {},
    attributes: attrs,
    listeners,
    classList: {
      _set: classes,
      toggle(name: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(name)) {
            classes.delete(name);
            return false;
          }
          classes.add(name);
          return true;
        }
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
      contains(name: string) {
        return classes.has(name);
      },
    },
    nextElementSibling: null,
    onclick: null,
    onkeydown: null,
    focus: vi.fn(),
    click() {
      this.onclick?.();
      for (const fn of listeners.click ?? []) fn();
    },
    setAttribute(k: string, v: unknown) {
      attrs[k] = String(v);
    },
    getAttribute(k: string) {
      return k in attrs ? attrs[k] : null;
    },
    addEventListener(type, fn, opts) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
      opts?.signal?.addEventListener("abort", () => {
        listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn);
      });
    },
    getAnimations: () => [],
    animate: () => ({ cancel: () => {} }),
    getBoundingClientRect: () => ({ width: 720, height: 585 }),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return el;
}

interface FakeCanvas extends FakeElement {
  width: number;
  height: number;
  getContext: () => Record<string, unknown>;
}

function makeFakeCanvas(w = 1024, h = 832): FakeCanvas {
  const el = makeEl("canvas") as FakeCanvas;
  el.width = w;
  el.height = h;
  const ctx: Record<string, unknown> = {
    canvas: el,
    shadowBlur: 0,
    shadowOffsetY: 0,
    shadowColor: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    transform: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
  };
  el.getContext = () => ctx;
  return el;
}

describe("Landing showcase performance optimizations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("removes feGaussianBlur from #heroCast and caps initial notebook canvas to 1024x832", () => {
    const tsx = fs.readFileSync(SHOWCASE_TSX_PATH, "utf8");
    const heroSvgMatch = tsx.match(/<svg[\s\S]*?id="art"[\s\S]*?<\/svg>/);
    expect(heroSvgMatch).not.toBeNull();
    expect(heroSvgMatch?.[0]).not.toContain("<feGaussianBlur");
    expect(tsx).not.toContain('filter="url(#heroCast)"');
    expect(tsx).toContain('id="heroCast"');
    expect(tsx).toContain('id="wirePaths"');
    expect(tsx).toContain('id="accept"');
    expect(tsx).toContain('id="pause"');
    expect(tsx).toContain('id="bookPause"');
    expect(tsx).toContain('width="1024"');
    expect(tsx).toContain('height="832"');
    expect(tsx).not.toContain('width="2048"\n              height="1664"');
  });

  it("preserves demoMode chapter 5 copy and removes unconditional 25fps idle repaint", () => {
    const js = fs.readFileSync(SHOWCASE_MOTION_PATH, "utf8");
    expect(js).not.toContain("time - lastPaint > 40");
    expect(js).toContain("new Float64Array(N)");
    expect(js).toContain('demoMode ? "Demo drafts" : "Saved resumes"');
    expect(js).toContain('demoMode ? "This browser" : "Your account"');
    expect(js).toContain('document.addEventListener("visibilitychange", sync');
  });

  it("throttles hero loop, stops notebook rAF when settled, pauses on tab hide, and lazily allocates scaled canvases", async () => {
    const createdCanvases: FakeCanvas[] = [];
    const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
    let isDocHidden = false;
    let reducedMotion = false;
    const reduceListeners: Array<() => void> = [];

    let nextRafId = 1;
    const rafQueue = new Map<number, (t: number) => void>();

    function flushRaf(timestamp: number) {
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) {
        cb(timestamp);
      }
      return entries.length;
    }

    const observerCallbacks: Array<{
      cb: (events: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void;
      targets: Set<unknown>;
      disconnected: boolean;
    }> = [];

    class FakeIntersectionObserver {
      entry: (typeof observerCallbacks)[number];
      constructor(
        cb: (events: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void,
      ) {
        this.entry = { cb, targets: new Set(), disconnected: false };
        observerCallbacks.push(this.entry);
      }
      observe(target: unknown) {
        this.entry.targets.add(target);
      }
      disconnect() {
        this.entry.disconnected = true;
      }
    }

    class FakeDOMMatrix {
      a: number;
      b: number;
      c: number;
      d: number;
      e: number;
      f: number;
      constructor(init: number[] = [1, 0, 0, 1, 0, 0]) {
        [this.a, this.b, this.c, this.d, this.e, this.f] = init;
      }
      inverse() {
        return new FakeDOMMatrix([1, 0, 0, 1, 0, 0]);
      }
    }

    class FakeImage {
      src = "";
      decode() {
        return Promise.resolve();
      }
    }

    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    vi.stubGlobal("DOMMatrix", FakeDOMMatrix);
    vi.stubGlobal("Image", FakeImage);
    vi.stubGlobal("getComputedStyle", () => ({
      transform: "none",
      fontFamily: "sans-serif",
    }));
    vi.stubGlobal("matchMedia", () => ({
      get matches() {
        return reducedMotion;
      },
      addEventListener: (_type: string, fn: () => void, opts?: { signal?: AbortSignal }) => {
        reduceListeners.push(fn);
        opts?.signal?.addEventListener("abort", () => {
          const idx = reduceListeners.indexOf(fn);
          if (idx >= 0) reduceListeners.splice(idx, 1);
        });
      },
    }));
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      rafQueue.delete(id);
    });
    vi.stubGlobal("document", {
      get hidden() {
        return isDocHidden;
      },
      createElement(tag: string) {
        if (tag === "canvas") {
          const c = makeFakeCanvas(0, 0);
          createdCanvases.push(c);
          return c;
        }
        return makeEl(tag);
      },
      addEventListener(
        type: string,
        fn: (e?: unknown) => void,
        opts?: { signal?: AbortSignal },
      ) {
        if (!docListeners[type]) docListeners[type] = [];
        docListeners[type].push(fn);
        opts?.signal?.addEventListener("abort", () => {
          docListeners[type] = (docListeners[type] ?? []).filter((f) => f !== fn);
        });
      },
    });

    // Build minimal fake container DOM matching landing-showcase.tsx
    const art = makeEl("svg", "art");
    const acceptBtn = makeEl("button", "accept");
    const pauseBtn = makeEl("button", "pause");
    const wirePaths = Array.from({ length: 13 }, () => makeEl("path"));
    const heroReflection = makeEl("linearGradient", "heroReflection");
    const im1 = makeEl("image", "im1");
    const im2 = makeEl("image", "im2");

    const tools = makeEl("div", "tools");
    const folder = makeEl("svg", "folder");
    const picked = makeEl("g", "picked");
    const numberEl = makeEl("text", "number");

    const matchSection = makeEl("section", "match");
    const matchFolio = makeEl("div", "folio");
    const matchSummary = makeEl("summary");
    const matchSpans = [makeEl("span"), makeEl("span"), makeEl("span")];
    const matchRoles = [makeEl("button"), makeEl("button"), makeEl("button")];
    const matchIds = new Map<string, FakeElement>();
    for (const id of [
      "lensPause",
      "digits",
      "loupe",
      "zoom",
      "handle",
      "cast",
      "stripe",
      "amberWidth",
      "readout",
      "reflection",
      "pct",
    ]) {
      const el = makeEl("g", id);
      if (id === "lensPause") {
        const p = makeEl("path");
        el.querySelector = () => p;
      }
      if (id === "amberWidth") el.setAttribute("width", "0");
      matchIds.set("#" + id, el);
    }
    matchSection.querySelector = (sel: string) => {
      if (sel === "summary") return matchSummary;
      if (sel === ".folio") return matchFolio;
      return matchIds.get(sel) ?? null;
    };
    matchSection.querySelectorAll = (sel: string) => {
      if (sel === ".role") return matchRoles;
      if (sel === ".evidence span") return matchSpans;
      return [];
    };

    const built = makeEl("div", "built");
    const book = makeEl("div", "book");
    book.getBoundingClientRect = () => ({ width: 720, height: 585 });
    const visibleCanvas = makeFakeCanvas(1024, 832);
    const chapterButtons = Array.from({ length: 5 }, () => makeEl("button"));
    const tabHits = Array.from({ length: 5 }, () => makeEl("button"));
    const bookPause = makeEl("button", "bookPause");
    const bookPausePath = makeEl("path");
    bookPause.querySelector = () => bookPausePath;
    book.querySelector = (sel: string) => (sel === "canvas" ? visibleCanvas : null);
    book.querySelectorAll = (sel: string) => (sel === ".tabHit" ? tabHits : []);
    built.querySelector = (sel: string) => {
      if (sel === ".book") return book;
      if (sel === "#bookPause") return bookPause;
      return null;
    };
    built.querySelectorAll = (sel: string) =>
      sel === "#chapters button" ? chapterButtons : [];

    const container = makeEl("div");
    container.querySelector = (sel: string) => {
      const map: Record<string, FakeElement> = {
        "#art": art,
        "#accept": acceptBtn,
        "#pause": pauseBtn,
        "#heroReflection": heroReflection,
        "#im1": im1,
        "#im2": im2,
        "#tools": tools,
        "#folder": folder,
        "#picked": picked,
        "#number": numberEl,
        "#match": matchSection,
        "#built": built,
      };
      return map[sel] ?? null;
    };
    container.querySelectorAll = (sel: string) => {
      if (sel === "#wirePaths path") return wirePaths;
      return [];
    };

    const { mountShowcase } = await import(
      "../src/components/landing/showcase-motion.js"
    );
    const cleanup = mountShowcase(
      container,
      false,
      [1580, 1633, 1683, 1730, 1780],
      [530, 723, 920, 1115, 1315],
    );

    // 1. Verify hero tick throttles draw() to 24-30 fps over 1000ms at 60Hz
    let pathMutations = 0;
    const origSetAttr = wirePaths[0].setAttribute.bind(wirePaths[0]);
    wirePaths[0].setAttribute = (k: string, v: unknown) => {
      if (k === "d") pathMutations++;
      origSetAttr(k, v);
    };
    for (let i = 1; i <= 60; i++) {
      flushRaf(i * (1000 / 60));
    }
    expect(pathMutations).toBeGreaterThanOrEqual(24);
    expect(pathMutations).toBeLessThanOrEqual(30);

    // Scroll hero offscreen so only initBook rAFs are observed
    for (const obs of observerCallbacks) {
      if (obs.targets.has(art)) {
        obs.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
      }
    }
    expect(rafQueue.size).toBe(0);

    // 2. Trigger notebook scroll-in (whenNear + visibility observer)
    for (const obs of observerCallbacks) {
      if (obs.targets.has(book)) {
        obs.cb([{ isIntersecting: true, intersectionRatio: 0.5 }]);
      }
    }
    await new Promise((r) => setTimeout(r, 0));

    // Verify dynamic canvas sizing capped at 1024px (720 * dpr 2 = 1440 -> capped at 1024)
    expect(visibleCanvas.width).toBe(1024);
    expect(visibleCanvas.height).toBe(832);

    // Verify lazy allocation: only backdrop (1024x1024), overlay (1024x1024), leaves[0] (375x540)
    expect(createdCanvases.length).toBe(3);
    const totalBytes =
      visibleCanvas.width * visibleCanvas.height * 4 +
      createdCanvases.reduce((sum, c) => sum + c.width * c.height * 4, 0);
    const totalMiB = totalBytes / (1024 * 1024);
    expect(totalMiB).toBeLessThan(25);

    // 3. Advance clock until opening + ink animations finish (~2500ms)
    let ts = 2000;
    for (let step = 0; step < 80; step++) {
      ts += 40;
      if (rafQueue.size === 0) break;
      flushRaf(ts);
    }
    // Once settled, initBook MUST have stopped scheduling rAF
    expect(rafQueue.size).toBe(0);

    // 4. Trigger chapter 4 selection -> wakes rAF and lazily allocates turn surfaces
    tabHits[3].click();
    expect(chapterButtons[3].getAttribute("aria-expanded")).toBe("true");
    expect(rafQueue.size).toBe(1);

    // Pause mid-turn when tab becomes hidden
    isDocHidden = true;
    for (const fn of docListeners.visibilitychange ?? []) fn();
    expect(rafQueue.size).toBe(0);

    // Resume when tab becomes visible again
    isDocHidden = false;
    for (const fn of docListeners.visibilitychange ?? []) fn();
    expect(rafQueue.size).toBe(1);

    // Run until turn settles
    for (let step = 0; step < 80; step++) {
      ts += 40;
      if (rafQueue.size === 0) break;
      flushRaf(ts);
    }
    expect(rafQueue.size).toBe(0);
    expect(createdCanvases.length).toBeGreaterThan(3);

    // 5. Verify keyboard navigation (ArrowDown, Home, End, ArrowUp)
    const preventDefault = vi.fn();
    chapterButtons[3].onkeydown?.({ key: "ArrowDown", preventDefault });
    expect(chapterButtons[4].getAttribute("aria-expanded")).toBe("true");
    chapterButtons[4].onkeydown?.({ key: "Home", preventDefault });
    expect(chapterButtons[0].getAttribute("aria-expanded")).toBe("true");
    chapterButtons[0].onkeydown?.({ key: "End", preventDefault });
    expect(chapterButtons[4].getAttribute("aria-expanded")).toBe("true");
    chapterButtons[4].onkeydown?.({ key: "ArrowUp", preventDefault });
    expect(chapterButtons[3].getAttribute("aria-expanded")).toBe("true");

    // 6. Verify prefers-reduced-motion hides pause controls and schedules no rAF
    reducedMotion = true;
    for (const fn of reduceListeners) fn();
    expect(pauseBtn.hidden).toBe(true);
    expect(bookPause.hidden).toBe(true);
    expect(rafQueue.size).toBe(0);

    cleanup();
  });
});
