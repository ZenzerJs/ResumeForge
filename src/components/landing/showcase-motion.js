import { calculateMatchScore } from "@/lib/matchScore";
import { SAMPLE_CANDIDATE } from "./sample-candidate";
export function mountShowcase(container, demoMode, X, Y) {
  const controller = new AbortController(),
    { signal } = controller;
  const observers = [];
  function observe(cb, opts) {
    const o = new IntersectionObserver(cb, opts);
    observers.push(o);
    return o;
  }
  function whenNear(el, run) {
    const watcher = observe(
      (events) => {
        if (events.at(-1).isIntersecting) {
          watcher.disconnect();
          run();
        }
      },
      { rootMargin: "600px" },
    );
    watcher.observe(el);
  }
  for (const id of ["#tools", "#match"]) {
    const area = container.querySelector(id);
    whenNear(area, () =>
      area
        .querySelectorAll("image[data-src]")
        .forEach((image) => image.setAttribute("href", image.dataset.src)),
    );
  }
  const art = container.querySelector("#art"),
    toggle = container.querySelector("#accept"),
    pause = container.querySelector("#pause"),
    reduce = matchMedia("(prefers-reduced-motion:reduce)");
  const paths = Array.from(container.querySelectorAll("#wirePaths path"));
  const light = container.querySelector("#heroReflection");
  const TAU = 2 * Math.PI;
  const knots = [
    [332, 1310],
    [388, 1010],
    [661, 736],
    [900, 416],
    [1150, 254],
    [1396, 253],
    [1554, 424],
    [1735, 605],
    [1738, 829],
    [1559, 1009],
    [1350, 1197],
    [1194, 1473],
    [1012, 1681],
    [755, 1741],
    [508, 1616],
  ];
  // Sample the centerline at equal distances. Every wire uses these same stations.
  function point(i) {
    return knots[(i + knots.length) % knots.length];
  }
  let length = 0;
  const table = [];
  for (let i = 0; i <= knots.length * 60; i++) {
    const k = Math.floor(i / 60),
      u = i / 60 - k;
    const p = [0, 1].map((j) => {
      const [a, b, c, d] = [-1, 0, 1, 2].map((s) => point(k + s)[j]);
      return (
        b +
        u *
          0.5 *
          (c -
            a +
            u * (2 * a - 5 * b + 4 * c - d + u * (3 * b - 3 * c + d - a)))
      );
    });
    if (i) length += Math.hypot(p[0] - table[i - 1].x, p[1] - table[i - 1].y);
    table.push({ x: p[0], y: p[1], length });
  }
  const N = 88,
    stations = [];
  for (let i = 0, j = 1; i < N; i++) {
    const distance = (i * length) / N;
    while (table[j].length < distance) j++;
    const a = table[j - 1],
      b = table[j],
      r = (distance - a.length) / (b.length - a.length);
    stations.push({ x: a.x + r * (b.x - a.x), y: a.y + r * (b.y - a.y) });
  }
  const stationX = new Float64Array(N);
  const stationY = new Float64Array(N);
  const stationNx = new Float64Array(N);
  const stationNy = new Float64Array(N);
  const waveCenter = new Float64Array(N);
  const waveSpread = new Float64Array(N);
  const ptX = new Float64Array(N);
  const ptY = new Float64Array(N);
  const pathParts = new Array(N + 1);
  stations.forEach((s, i) => {
    const a = stations[(i + N - 1) % N],
      b = stations[(i + 1) % N],
      l = Math.hypot(b.y - a.y, b.x - a.x);
    s.nx = (b.y - a.y) / l;
    s.ny = (a.x - b.x) / l;
    stationX[i] = s.x;
    stationY[i] = s.y;
    stationNx[i] = s.nx;
    stationNy[i] = s.ny;
  });
  function round2(v) {
    return Math.round(v * 100) / 100;
  }
  function draw(phase) {
    phase -= Math.floor(phase);
    for (let i = 0; i < N; i++) {
      const a = TAU * (i / N - phase);
      waveCenter[i] = 29 * Math.sin(2 * a + 0.8) + 10 * Math.sin(3 * a - 0.45);
      waveSpread[i] = 65 + 21 * Math.cos(3 * a + 0.15) + 5 * Math.sin(a);
    }
    for (let k = 0; k < paths.length; k++) {
      const spreadFactor = (k - 6) / 6;
      for (let i = 0; i < N; i++) {
        const offset = waveCenter[i] + spreadFactor * waveSpread[i];
        ptX[i] = stationX[i] + stationNx[i] * offset;
        ptY[i] = stationY[i] + stationNy[i] * offset;
      }
      pathParts[0] = "M" + round2(ptX[0]) + " " + round2(ptY[0]);
      for (let i = 0; i < N; i++) {
        const ia = i === 0 ? N - 1 : i - 1;
        const ic = i === N - 1 ? 0 : i + 1;
        const ie = ic === N - 1 ? 0 : ic + 1;
        const bx = ptX[i],
          by = ptY[i],
          cx = ptX[ic],
          cy = ptY[ic];
        pathParts[i + 1] =
          "C" +
          round2(bx + (cx - ptX[ia]) / 6) +
          " " +
          round2(by + (cy - ptY[ia]) / 6) +
          " " +
          round2(cx - (ptX[ie] - bx) / 6) +
          " " +
          round2(cy - (ptY[ie] - by) / 6) +
          " " +
          round2(cx) +
          " " +
          round2(cy);
      }
      paths[k].setAttribute("d", pathParts.join("") + "Z");
    }
    light.setAttribute(
      "gradientTransform",
      "rotate(" + (phase * 360 + 48) + " 1024 1024)",
    );
  }
  const left = container.querySelector("#im1"),
    right = container.querySelector("#im2");
  function drift(t) {
    const lift = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
    left.setAttribute(
      "transform",
      "translate(" +
        -4 * lift +
        " " +
        -14 * lift +
        ") rotate(" +
        -0.48 * lift +
        " 800 900)",
    );
    right.setAttribute(
      "transform",
      "translate(" +
        4 * lift +
        " " +
        10 * lift +
        ") rotate(" +
        0.46 * lift +
        " 1170 1050)",
    );
  }
  const HERO_FRAME_MS = 33;
  let stopped = false,
    frame,
    previous,
    lastHeroDraw = -Infinity,
    elapsed = 0,
    visible = true;
  function tick(t) {
    frame = requestAnimationFrame(tick);
    if (previous != null) elapsed += Math.min(t - previous, 65);
    previous = t;
    if (t - lastHeroDraw < HERO_FRAME_MS) return;
    lastHeroDraw = t;
    draw(elapsed / 21000);
    drift(elapsed / 10500);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = null;
    lastHeroDraw = -Infinity;
    if (reduce.matches) drift(0);
    pause.hidden = reduce.matches;
    pause.textContent = stopped ? "Play motion" : "Pause motion";
    if (!stopped && !document.hidden && !reduce.matches && visible)
      frame = requestAnimationFrame(tick);
  }
  pause.onclick = () => {
    stopped = !stopped;
    sync();
  };
  toggle.onclick = () => {
    const open = art.classList.toggle("open");
    toggle.setAttribute("aria-pressed", String(open));
    toggle.textContent = open ? "Stack layers" : "Separate layers";
  };
  reduce.addEventListener("change", sync, { signal });
  document.addEventListener("visibilitychange", sync, { signal });
  observe((events) => {
    visible = events.at(-1).isIntersecting;
    sync();
  }).observe(art);
  draw(0);
  sync();
  initFolder();
  initMatch();
  initBook();
  return () => {
    controller.abort();
    observers.forEach((o) => o.disconnect());
    cancelAnimationFrame(frame);
  };
  function initFolder() {
    const entries = [...container.querySelectorAll(".entry")],
      slips = [...container.querySelectorAll(".slip")];

    const folder = container.querySelector("#folder"),
      picked = container.querySelector("#picked");
    let current = -1;
    function select(i) {
      const swap = current >= 0 && i >= 0;
      current = i;
      folder.classList.toggle("spread", i >= 0);
      if (swap && !reduce.matches && !folder.classList.contains("still")) {
        const from = getComputedStyle(picked).transform;
        picked.getAnimations().forEach((a) => a.cancel());
        picked.animate(
          [
            { transform: from },
            { transform: "translate(8px,-127px) rotate(-1deg)", offset: 0.38 },
            { transform: "translate(28px,-304px) rotate(2deg)" },
          ],
          { duration: 650, easing: "cubic-bezier(.4,0,.22,1)" },
        );
      } else
        picked
          .getAnimations()
          .filter(
            (a) => !("transitionProperty" in a),
          )
          .forEach((a) => a.cancel());

      entries.forEach((b, j) => {
        b.setAttribute("aria-expanded", i === j);
        b.nextElementSibling.setAttribute("aria-hidden", i !== j);
        slips[j].classList.toggle("active", i === j);
      });
      container.querySelector("#number").textContent =
        i < 0 ? "RF" : "0" + (i + 1);
    }
    select(-1);
    const reveal = observe(
      (events) => {
        if (
          events.some(
            (event) => event.isIntersecting && event.intersectionRatio >= 0.28,
          )
        ) {
          reveal.disconnect();
          select(0);
        }
      },
      { threshold: 0.28 },
    );
    reveal.observe(folder);
    entries.forEach(
      (b, i) =>
        (b.onclick = () => {
          reveal.disconnect();
          select(current === i ? -1 : i);
        }),
    );
    container.querySelector("#pause").addEventListener(
      "click",
      () => {
        folder.classList.toggle("still", stopped);
        if (stopped) picked.getAnimations().forEach((a) => a.cancel());
      },
      { signal },
    );
  }
  function initMatch() {
    const data = [
        {
          name: "Backend SWE Intern",
          job: {
            requiredSkills: ["Go", "Python", "PostgreSQL", "Docker"],
            tools: ["Kubernetes", "Redis", "RESTful APIs"],
            requiredYoe: 0,
          },
        },
        {
          name: "New-Grad Frontend Engineer",
          job: {
            requiredSkills: ["TypeScript", "React", "Next.js", "Tailwind CSS"],
            tools: ["WebAssembly", "Docker", "Playwright"],
            requiredYoe: 1,
          },
        },
        {
          name: "AI Platform Engineer",
          job: {
            requiredSkills: ["Python", "Docker", "PyTorch", "Kubernetes"],
            tools: ["Go", "Triton", "PostgreSQL"],
            requiredYoe: 4,
          },
        },
      ].map(({ name, job }) => {
        const { compositeScore, breakdown: r } = calculateMatchScore(
          job,
          SAMPLE_CANDIDATE,
        );
        return {
          name,
          job,
          score: compositeScore,
          metrics: [
            r.coreStackScore,
            r.seniorityScore,
            r.toolsScore,
            r.evidenceCoverageScore,
          ],
        };
      }),
      section = container.querySelector("#match"),
      buttons = section.querySelectorAll(".role");
    const quiet = () => stopped || reduce.matches;

    const find = (id) => section.querySelector("#" + id);
    const positions = [
      [1273, 893, 838, 1000],
      [1025, 786, 800, 833],
      [1182, 1161, 900, 1234],
    ];

    const lensPause = find("lensPause"),
      digits = find("digits");
    let onScreen = false,
      started = false,
      selected = 0,
      frame;
    const refs = Object.fromEntries(
      [
        "loupe",
        "zoom",
        "handle",
        "cast",
        "stripe",
        "amberWidth",
        "readout",
        "reflection",
        "pct",
      ].map((id) => [id, find(id)]),
    );
    const ease = (u) => {
      u = Math.min(1, Math.max(0, u));
      return u * u * (3 - 2 * u);
    };
    const point = (x, y) => "translate(" + x + " " + y + ")";
    const turn = (a) => "rotate(" + a + ")";
    const pose = { x: 1273, y: 893, lift: 0, angle: 0, glint: 0, alpha: 1 };
    const DIGITS_OFFSET_X = -14;
    const DIGITS_OFFSET_Y = -14;
    function draw() {
      const { x, y, lift, angle, glint, alpha } = pose;
      refs.loupe.setAttribute("transform", point(x, y));
      refs.zoom.setAttribute(
        "transform",
        "scale(" + (1.55 + lift * 0.17) + ") " + point(-x, -y),
      );
      refs.handle.setAttribute("transform", turn(angle));
      refs.cast.setAttribute(
        "transform",
        point(-48 - 32 * lift, 62 + 48 * lift) + " " + turn(angle),
      );
      refs.reflection.setAttribute("transform", turn(-12 + glint));
      refs.readout.setAttribute("opacity", alpha);
      refs.readout.setAttribute(
        "transform",
        "scale(" + (1 + (1 - alpha) * 0.08) + ")",
      );
    }
    function highlight(i, width) {
      const [, , sx, sy] = positions[i];
      refs.stripe.setAttribute("transform", point(sx, sy) + " rotate(-11)");
      refs.amberWidth.setAttribute("width", 610 * width);
    }
    function idle() {
      if (!onScreen || quiet() || document.hidden) return;
      const start = performance.now();

      function float(now) {
        frame = requestAnimationFrame(float);

        const phase = ((now - start) * Math.PI) / 4500;
        const wave = Math.sin(phase) * ease((now - start) / 1100);
        pose.x = positions[selected][0] + wave * 7;
        pose.y = positions[selected][1] - wave * 9;
        pose.angle = 0.85 * wave;
        pose.lift = wave * 0.09;
        pose.glint = wave * 7;
        digits.setAttribute(
          "transform",
          point(pose.x + DIGITS_OFFSET_X, pose.y + DIGITS_OFFSET_Y),
        );
        draw();
      }
      frame = requestAnimationFrame(float);
    }
    function scan(i, instant, enter = false) {
      selected = i;
      cancelAnimationFrame(frame);
      const [tx, ty] = positions[i],
        score = data[i].score + "%";
      if (instant || !onScreen || document.hidden) {
        Object.assign(pose, {
          x: tx,
          y: ty,
          lift: 0,
          angle: 0,
          glint: 0,
          alpha: 1,
        });
        digits.setAttribute(
          "transform",
          point(tx + DIGITS_OFFSET_X, ty + DIGITS_OFFSET_Y),
        );
        digits.setAttribute("opacity", 1);
        refs.pct.textContent = score;
        highlight(i, 1);
        draw();
        return;
      }
      const from = { ...pose },
        start = performance.now(),
        width = +refs.amberWidth.getAttribute("width") / 610;
      const direction = tx >= from.x ? 1 : -1;
      const oldOpacity = Number(digits.getAttribute("opacity"));
      let lastNumber = -1;
      function tick(now) {
        const elapsed = Math.max(0, now - start),
          t = Math.min(1, elapsed / 1530),
          k = ease((t - 0.04) / 0.78),
          arc = Math.sin(k * Math.PI);
        pose.x = from.x + (tx - from.x) * k - 155 * arc;
        pose.y = from.y + (ty - from.y) * k - 90 * arc;
        pose.lift = from.lift * (1 - k) + arc;
        pose.angle = from.angle * (1 - k) + direction * arc * 6;
        pose.glint = from.glint * (1 - k) + arc * 27;
        pose.alpha =
          from.alpha * (1 - ease(t / 0.14)) + ease((t - 0.68) / 0.32);
        if (t < 0.15)
          digits.setAttribute("opacity", oldOpacity * (1 - ease(t / 0.14)));
        if (t >= 0.15) {
          digits.setAttribute(
            "transform",
            point(pose.x + DIGITS_OFFSET_X, pose.y + DIGITS_OFFSET_Y),
          );
          digits.setAttribute("opacity", ease((elapsed - 990) / 230));
          const progress = Math.min(1, Math.max(0, (elapsed - 1255) / 880));
          const number = Math.round(
            data[i].score * (1 - Math.pow(1 - progress, 2.35)),
          );
          if (number !== lastNumber) {
            refs.pct.textContent = number + "%";
            lastNumber = number;
          }
          highlight(i, ease((t - 0.25) / 0.5));
        } else
          refs.amberWidth.setAttribute(
            "width",
            enter ? 0 : 610 * width * (1 - ease(t / 0.15)),
          );
        draw();
        if (elapsed < 2135) frame = requestAnimationFrame(tick);
        else idle();
      }
      tick(start);
    }
    function syncMotion() {
      lensPause.hidden = reduce.matches;
      lensPause.setAttribute(
        "aria-label",
        stopped ? "Play motion" : "Pause motion",
      );
      lensPause.title = lensPause.getAttribute("aria-label");
      lensPause
        .querySelector("path")
        .setAttribute(
          "d",
          stopped ? "M7 4L20 12L7 20Z" : "M6 5h4v14H6zM14 5h4v14h-4z",
        );
      section.classList.toggle("quiet", quiet());
      if (quiet())
        section.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      scan(selected, true);
      idle();
    }
    lensPause.onclick = () => pause.click();
    document.addEventListener("visibilitychange", syncMotion, { signal });
    pause.addEventListener("click", syncMotion, { signal });
    reduce.addEventListener("change", syncMotion, { signal });
    syncMotion();
    function choose(i) {
      if (buttons[i].getAttribute("aria-pressed") === "true") return;
      buttons.forEach((b, j) => b.setAttribute("aria-pressed", i === j));
      const { name, score, metrics, job } = data[i];
      section.querySelector("summary").textContent =
        score + "% match · Score breakdown";

      section.querySelectorAll(".metric").forEach((el, j) => {
        el.querySelector("b").textContent = metrics[j] + "%";
        el.querySelector("u").style.transform =
          "scaleX(" + metrics[j] / 100 + ")";
      });
      const skills = [...job.requiredSkills, ...job.tools];
      const missing = skills.filter(
        (s) => !SAMPLE_CANDIDATE.skills.includes(s),
      );
      const gap = job.requiredYoe - SAMPLE_CANDIDATE.totalYoe;
      if (gap > 0) missing.push(gap + " years of experience");
      const spans = section.querySelectorAll(".evidence span");
      spans[0].textContent = name + " " + score + "% match. ";
      spans[1].textContent = skills
        .filter((s) => !missing.includes(s))
        .join(", ");
      spans[2].textContent = missing.join(", ");
      scan(i, quiet());
    }
    buttons.forEach((b, i) => (b.onclick = () => choose(i)));
    choose(0);
    const intro = observe(
      (events) => {
        const visible = events.at(-1).intersectionRatio >= 0.15;
        if (visible === onScreen) return;
        onScreen = visible;
        if (visible && !started && !quiet()) {
          started = true;
          Object.assign(pose, { x: 930, y: 685, alpha: 0 });
          scan(selected, false, true);
        } else syncMotion();
      },
      { threshold: 0.15 },
    );
    intro.observe(section.querySelector(".folio"));

    signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  }
  function initBook() {
    const root = container.querySelector("#built"),
      book = root.querySelector(".book"),
      canvas = book.querySelector("canvas"),
      ctx = canvas.getContext("2d"),
      buttons = [...root.querySelectorAll("#chapters button")],
      tabs = [...book.querySelectorAll(".tabHit")],
      toggle = root.querySelector("#bookPause");
    buttons.forEach((b, i) => {
      let t = tabs[i];
      t.onclick = b.onclick = () => select(i);
      for (let el of [t, b])
        el.onkeydown = (e) => {
          let j = {
            ArrowDown: (i + 1) % 5,
            ArrowUp: (i + 4) % 5,
            Home: 0,
            End: 4,
          }[e.key];
          if (j !== undefined) {
            e.preventDefault();
            (el === b ? buttons : tabs)[j].focus();
            select(j);
          }
        };
    });
    let marked,
      backdrop,
      left,
      pics,
      font = "",
      scale = 0.5,
      shown = 0,
      want = 0,
      turn = null,
      visible = false,
      revealed = false,
      open = 0,
      last = 0,
      raf = 0,
      ink = 0,
      leaves,
      verso,
      overlay,
      slide = [0, 0, 0, 0, 0];
    const quiet = () => stopped || reduce.matches,
      clamp = (x) => Math.max(0, Math.min(1, x)),
      ease = (x) => x * x * (3 - 2 * x);
    function needsAnimation() {
      return (
        open < 1 ||
        ink < 1 ||
        turn !== null ||
        shown !== want ||
        slide.some((v, k) => v !== (want === k ? 1 : 0))
      );
    }
    function select(i) {
      want = i;
      buttons.forEach((b, k) => {
        b.setAttribute("aria-expanded", k === i);
        tabs[k].setAttribute("aria-pressed", k === i);
      });
      sync();
    }
    function sync() {
      root.classList.toggle("quiet", quiet());
      toggle.hidden = reduce.matches;
      toggle.setAttribute(
        "aria-label",
        stopped ? "Play motion" : "Pause motion",
      );
      toggle
        .querySelector("path")
        .setAttribute(
          "d",
          stopped ? "M7 4L20 12L7 20Z" : "M6 5h4v14H6zM14 5h4v14h-4z",
        );
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      if (!pics) return;
      if (quiet()) {
        open = ink = 1;
        shown = want;
        turn = null;
        slide = slide.map((_, k) => +(k === want));
        paint();
      } else if (visible && !document.hidden) {
        revealed = true;
        paint();
        if (needsAnimation()) raf = requestAnimationFrame(frame);
      } else if (revealed) {
        paint();
      }
    }
    toggle.onclick = () => pause.click();
    pause.addEventListener("click", sync, { signal });
    reduce.addEventListener("change", sync, { signal });
    document.addEventListener("visibilitychange", sync, { signal });
    select(0);
    observe(
      (es) => {
        visible = es.at(-1).isIntersecting;
        if (visible) revealed = true;
        sync();
      },
      { threshold: 0.01 },
    ).observe(book);
    function surface(w = 2048, h = 2048) {
      let c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      let context = c.getContext("2d");
      context.scale(scale, scale);
      return context;
    }
    function layer(c, i, x = 0, y = 0, w = 2048, h = w) {
      c.drawImage(pics[i], x, y, w, h);
    }
    function shade(c, blur, y, a) {
      c.shadowBlur = blur * scale;
      c.shadowOffsetY = y * scale;
      c.shadowColor = "rgba(48,21,6," + a + ")";
    }
    function ensureVerso() {
      if (verso) return verso;
      verso = surface(750, 1080);
      verso.drawImage(pics[5], 540, 435, 420, 665, 0, 0, 750, 1080);
      const holes = [121, 238, 357, 708, 830, 954];
      for (let y of holes) {
        let g = verso.createRadialGradient(45, y, 7, 45, y, 21);
        g.addColorStop(0, "#351f14");
        g.addColorStop(0.68, "#815a3c");
        g.addColorStop(1, "#97634300");
        verso.fillStyle = g;
        verso.fillRect(23, y - 22, 44, 44);
      }
      return verso;
    }
    function ensureLeaf(i) {
      if (leaves[i]) return leaves[i];
      let c = surface(750, 1080);
      c.save();
      let inv = new DOMMatrix([
        0.978, -0.194, 0.224, 0.98, 784, 537,
      ]).inverse();
      c.transform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
      layer(c, 5, 559, 295, 1427, 1413);
      c.restore();
      c.save();
      c.strokeStyle = "#a77253";
      c.lineWidth = 3;
      function line(...points) {
        c.beginPath();
        for (let j = 0; j < points.length; j += 2)
          c.lineTo(points[j], points[j + 1]);
        c.stroke();
      }
      function circle(x, y, r) {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.stroke();
      }
      const notes = [
        [
          "Evidence",
          "Source",
          "Project notes",
          "Suggested edit",
          "Linked to your experience",
          "Missing requirement",
          "Flagged for review",
        ],
        [
          "Cost",
          "Included",
          "Match checks",
          "PDF export",
          "Free",
          "AI edits",
          "Your provider’s rates",
        ],
        [
          "Quality",
          "Typesetting",
          "Typst",
          "Live preview",
          "In your browser",
          "PDF export",
          "Sharp at any scale",
        ],
        [
          "Scoring",
          "Core skills",
          "50%",
          "Experience",
          "20%",
          "Tools and evidence",
          "15% each",
        ],
        [
          "Privacy",
          "Guest drafts",
          "This browser",
          demoMode ? "Demo drafts" : "Saved resumes",
          demoMode ? "This browser" : "Your account",
          "AI requests",
          "Your chosen provider",
        ],
      ];
      const [title, ...rows] = notes[i];
      line(115, 86, 115, 990);
      for (let y of [86, 190, 397, 617, 840, 990]) line(103, y, 127, y);
      c.fillStyle = "#925333";
      c.font = "italic 56px Georgia";
      c.fillText(title, 148, 137, 230);
      for (let j = 0; j < 3; j++) {
        let y = [225, 435, 670][j];
        c.fillStyle = "#846b59";
        c.font = "bold 30px " + font;
        c.fillText(rows[2 * j], 152, y, j ? 515 : 230);
        c.fillStyle = "#523828";
        c.font = i === 3 ? "italic 53px Georgia" : "37px " + font;
        c.fillText(rows[2 * j + 1], 152, y + 60, j ? 520 : 230);
        c.fillStyle = "#b8a896";
        for (let k = 0; k < (j ? 3 : 2); k++)
          c.fillRect(
            152,
            y + 90 + k * 23,
            (j ? 485 : 199) - ((i * 53 + k * 37 + j * 15) % 91),
            7,
          );
      }
      c.fillStyle = "#b8a896";
      for (let k = 0; k < 4; k++)
        c.fillRect(150, 884 + k * 24, [161, 255, 225, 184][k], k ? 7 : 16);
      c.save();
      c.translate(535, 220);
      if (i) {
        c.setLineDash([10, 8]);
        line(-146, 0, 146, 0);
        line(0, -150, 0, 150);
        circle(0, 0, 120);
        c.setLineDash([]);
        c.lineWidth = 5;
      }
      if (i === 0) {
        c.save();
        c.setTransform(scale, 0, 0, scale, 0, 0);
        c.transform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
        c.beginPath();
        c.rect(1200, 442, 345, 380);
        c.clip();
        layer(c, 7);
        c.restore();
      }
      if (i === 1) {
        for (let y of [-45, 0, 45]) {
          c.beginPath();
          c.ellipse(0, y, 83, 30, 0, 0, 7);
          c.stroke();
        }
        line(-83, -45, -83, 45);
        line(83, -45, 83, 45);
      }
      if (i === 2) {
        c.strokeRect(-97, -97, 194, 194);
        c.font = "202px Georgia";
        c.fillStyle = "#a77253";
        c.fillText("A", -73, 70);
        line(-125, 70, 125, 70);
      }
      if (i === 3) {
        circle(0, 0, 98);
        for (let a of [0, 0.5, 0.7, 0.85])
          line(0, 0, 98 * Math.sin(a * 6.283), -98 * Math.cos(a * 6.283));
        circle(0, 0, 21);
      }
      if (i === 4) {
        c.strokeRect(-74, -19, 148, 108);
        c.beginPath();
        c.arc(0, -30, 48, Math.PI, 2 * Math.PI);
        c.stroke();
        line(-48, -30, -48, -19);
        line(48, -30, 48, -19);
        circle(0, 25, 12);
        line(0, 37, 0, 63);
      }
      c.restore();
      if (i === 0) {
        c.save();
        c.setTransform(scale, 0, 0, scale, 0, 0);
        c.transform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
        c.beginPath();
        c.rect(1430, 1160, 260, 260);
        c.clip();
        layer(c, 7);
        c.restore();
      } else if (i === 3) {
        for (let [j, n] of [50, 20, 15, 15].entries()) {
          c.fillStyle = ["#a25932", "#be7e50", "#d4976a", "#e2b477"][j];
          c.fillRect(455 + j * 53, 982 - n * 3, 37, n * 3);
        }
        line(430, 985, 675, 985);
      } else {
        circle(546, 920, 78);
        line(446, 920, 646, 920);
        line(546, 825, 546, 1010);
        line(483, 977, 617, 853);
        circle(546, 920, 13);
      }
      c.restore();
      leaves[i] = c.canvas;
      return leaves[i];
    }
    function ensureMarked(i) {
      if (marked[i]) return marked[i];
      let c = surface(750, 1080);
      leaf(i, 1, c);
      marked[i] = c.canvas;
      return marked[i];
    }
    function ensureLeft() {
      if (left) return left;
      left = surface(750, 1360);
      left.translate(650, 190);
      flip(1, 0, left);
      return left;
    }
    function prep() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const renderedWidth = book.getBoundingClientRect().width || 512;
      const canvasWidth = Math.max(
        320,
        Math.min(1024, Math.round(renderedWidth * dpr)),
      );
      scale = canvasWidth / 2048;
      canvas.width = canvasWidth;
      canvas.height = Math.round(1664 * scale);

      font = getComputedStyle(root).fontFamily;
      backdrop = surface();
      layer(backdrop, 4);
      backdrop.save();
      shade(backdrop, 18, 13, 0.62);
      layer(backdrop, 2);
      backdrop.restore();
      backdrop.save();
      shade(backdrop, 22, 19, 0.57);
      layer(backdrop, 1);
      backdrop.restore();

      overlay = surface();
      shade(overlay, 11, 12, 0.55);
      layer(overlay, 8);

      leaves = new Array(buttons.length).fill(null);
      marked = new Array(buttons.length).fill(null);
      verso = null;
      left = null;
    }
    whenNear(book, () =>
      Promise.all(
        [
          "/landing/book-19.webp",
          "/landing/book-20.webp",
          "/landing/book-21.webp",
          "/landing/book-22.webp",
          "/landing/book-23.webp",
          "/landing/book-24.webp",
          "/landing/book-25.webp",
          "/landing/book-26.webp",
          "/landing/book-27.webp",
        ].map((src) => {
          let p = new Image();
          p.src = src;
          return p.decode().then(() => p);
        }),
      ).then(
        (a) => {
          if (signal.aborted) return;
          pics = a;
          prep();
          paint();
          sync();
        },
        () => {
          if (!signal.aborted) book.hidden = true;
        },
      ),
    );
    function frame(time) {
      raf = 0;
      if (!visible || document.hidden || quiet()) return;
      let dt = last ? Math.min(48, time - last) : 0;
      last = time;
      open = clamp(open + dt / 1400);
      if (open === 1 && shown !== want && !turn) turn = { to: want, p: 0 };
      if (turn) {
        turn.p = clamp(turn.p + dt / 1160);
        if (turn.p === 1) {
          ink = turn.to < shown ? 1 : 0;
          shown = turn.to;
          turn = null;
        }
      } else if (open > 0.65) ink = clamp(ink + dt / 850);
      slide.forEach(
        (v, k) => (slide[k] = clamp(v + ((want === k ? 1 : -1) * dt) / 480)),
      );
      paint();
      if (needsAnimation()) raf = requestAnimationFrame(frame);
    }
    function leaf(i, progress, c = ctx) {
      c.drawImage(ensureLeaf(i), 0, 0, 750, 1080);
      c.save();
      c.globalAlpha = 0.68;
      c.globalCompositeOperation = "multiply";
      let [x, y, width] = [
        [137, 458, 478],
        [137, 247, 250],
        [137, 695, 345],
        [137, 398, 192],
        [137, 188, 205],
      ][i];
      c.beginPath();
      c.rect(x, y, width * ease(progress), 57);
      c.clip();
      c.translate(x, y);
      c.scale(width / 1374, 57 / 173);
      c.rotate(Math.atan2(286, 1344));
      layer(c, 6, -334, -1082);
      c.restore();
    }
    // The punched margin rides along the copper arc. Only the sheet beyond
    // the punch line can occlude the near half of a ring.
    function flip(p, i, c = ctx) {
      const versoCanvas = ensureVerso().canvas;
      const markedCanvas = ensureMarked(i);
      let s = Math.sin(Math.PI * p),
        angle = p * Math.PI;
      let x = -22.5 + 67.5 * Math.cos(angle),
        y = 9 * (1 - Math.cos(angle)) - 21 * s;
      let a = angle + 0.53 * s,
        v = Math.cos(a),
        dx = v * (v < 0 ? 0.63 : 1),
        dy = (v < 0 ? v * 0.249 : 0) - 0.38 * Math.sin(a);
      function strip(start, w, x, y, dx, dy, a) {
        // Match the cover's perspective as the outer edge settles.
        const t = ease(p),
          mid = start + w / 2;
        const src = dx < 0 ? versoCanvas : markedCanvas;
        const sx = start * scale;
        const sw = Math.max(1, Math.min((w + 1) * scale, src.width - sx));
        c.save();
        c.transform(
          dx - 0.021 * t,
          dy + 0.035 * t,
          (-0.009 - (0.042 * mid) / 1080) * t,
          1 + (-0.006 + (0.07 * mid) / 1080) * t,
          x + (0.021 * w * t) / 2,
          y - (0.035 * w * t) / 2,
        );
        c.drawImage(src, sx, 0, sw, src.height, 0, 0, w + 1, 1080);
        c.fillStyle = "rgba(85,42,12," + 0.22 * Math.sin(a) ** 2 + ")";
        c.fillRect(0, 0, w + 0.5, 1080);
        c.restore();
      }
      strip(0, 45, x - 45 * dx, y - 45 * dy, dx, dy, a);
      if (c === ctx) rings();
      let w = 7.5;
      for (let k = 6; k < 100; k++) {
        let u = (k - 5.5) / 94;
        a = angle + s * (0.53 - u * 1.06);
        v = Math.cos(a);
        dx = v * (v < 0 ? 0.63 : 1);
        dy = (v < 0 ? v * 0.249 : 0) - 0.38 * Math.sin(a);
        strip(k * w, w, x, y, dx, dy, a);
        x += dx * w;
        y += dy * w;
      }
    }
    function rings() {
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 0, -192 * scale);
      ctx.drawImage(overlay.canvas, 0, 0, 2048, 2048);
      ctx.restore();
    }
    function paint() {
      let c = ctx;
      c.setTransform(scale, 0, 0, scale, 0, -192 * scale);
      c.clearRect(0, 0, 2048, 2048);
      let h = ease(open);
      function cover() {
        c.save();
        c.translate(642, 525);
        c.transform(1, 0.0, 0.225, 1, 0, 0);
        let f = Math.cos(Math.PI * h);
        c.transform(
          -f * (f > 0 ? 1.9 : 1),
          0.41 * (1 - h) + 0.47 * Math.sin(h * Math.PI),
          0,
          1,
          0,
          0,
        );
        c.transform(1, 0, -0.225, 1, 0, 0);
        c.translate(-642, -525);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(535, 0);
        c.lineTo(999, 2048);
        c.lineTo(0, 2048);
        c.clip();
        layer(c, 3);
        c.restore();
      }
      if (h >= 0.5) cover();
      c.drawImage(backdrop.canvas, 0, 0, 2048, 2048);
      for (let i = 0; i < 5; i++) {
        let d = 44 * ease(slide[i]);
        c.save();
        c.translate(d, -d * 0.21);
        c.beginPath();
        c.rect(
          1450,
          [400, 625, 820, 1017, 1214][i],
          500,
          [225, 195, 197, 197, 210][i],
        );
        c.clip();
        c.fillStyle = ["#f9cb5a", "#efa931", "#d9815c", "#b65b29", "#e67c24"][
          i
        ];
        c.transform(1, 0, 0.248, 1, X[i] - 25, Y[i]);
        c.fillRect(-63, -94, 80, 182);
        c.restore();
        c.save();
        c.translate(d, -d * 0.21);
        c.beginPath();
        c.rect(
          1450,
          [400, 625, 820, 1017, 1214][i],
          500,
          [225, 195, 197, 197, 210][i],
        );
        c.clip();
        layer(c, 0);
        c.restore();
      }
      c.save();
      c.transform(0.978, -0.194, 0.224, 0.98, 784, 537);
      let backward = turn && turn.to < shown,
        under = turn && !backward ? turn.to : shown;
      if (backward ? turn.to : shown) {
        c.save();
        c.drawImage(ensureLeft().canvas, -650, -190, 750, 1360);
        c.restore();
      }
      leaf(under, turn ? (backward ? ink : 0) : ink);
      if (turn) {
        let p = ease(backward ? 1 - turn.p : turn.p);
        let grad = c.createLinearGradient(0, 0, Math.max(10, 850 * (1 - p)), 0);
        grad.addColorStop(0, "#49230259");
        grad.addColorStop(1, "#49230200");
        c.fillStyle = grad;
        c.globalAlpha = Math.sin(Math.PI * p);
        c.fillRect(0, 0, 750, 1080);
        c.globalAlpha = 1;
        flip(p, backward ? turn.to : shown);
      }
      if (!turn) rings();
      c.restore();
      if (h < 0.5) cover();
    }

    signal.addEventListener("abort", () => cancelAnimationFrame(raf));
  }
}
