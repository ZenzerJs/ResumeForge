"use client";

import { PaperNavigation } from "./paper-navigation";
import { useState, useContext, useEffect, useRef, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  CodeXml,
  GraduationCap,
  GripVertical,
  Layers,
  Palette,
  SlidersHorizontal,
  SquarePen,
  UserRound,
} from "lucide-react";
import {
  layouts,
  defaultDesign,
  headingColors,
  type Design,
} from "@/lib/editor/resume-design";
import styles from "./studio.module.css";

export type Layout = keyof typeof layouts;
const choices = [
  ["experience", "Experience first", "Lead with your employment history."],
  ["education", "Education first", "Lead with education and coursework."],
  ["skills", "Skills first", "Lead with your strengths and projects."],
] as const;
const modes = [
  ["Content", SquarePen],
  ["Design", Palette],
  ["Order", SlidersHorizontal],
] as const;

interface Props {
  design?: Design;
  layout?: Layout;
  onDesign: (design: Design) => void;
  onLayout: (layout: Layout) => void;
  sections: {
    id: string;
    label: string;
    optional?: boolean;
    content?: ReactNode;
  }[];
  move: (from: number, to: number) => void;
  active: string;
  select: (id: string) => void;
  children: ReactNode;
  formatting?: ReactNode;
}

export function StudioPanel({
  design = defaultDesign,
  layout,
  onDesign,
  onLayout,
  sections,
  move,
  active,
  select,
  children,
  formatting,
}: Props) {
  const [mode, setMode] = useState<(typeof modes)[number][0]>("Content");
  const [closed, setClosed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const target = useContext(PaperNavigation);
  const last = useRef<typeof target>(null);
  const selectRef = useRef(select);
  selectRef.current = select;
  useEffect(() => {
    if (!target || target === last.current) return;
    setMode("Content");
    setClosed(false);
    selectRef.current(target.section);
  }, [target]);
  useEffect(() => {
    if (
      !target ||
      target === last.current ||
      mode !== "Content" ||
      closed ||
      active !== target.section
    )
      return;
    const frame = requestAnimationFrame(() => {
      last.current = target;
      const unit = panel.current?.querySelector('[data-active="true"]');
      const field =
        unit?.querySelector<HTMLElement>(
          '[name="' + CSS.escape(target.field) + '"]',
        ) ??
        unit?.querySelector<HTMLElement>("input,textarea") ??
        unit?.querySelector<HTMLElement>("button[aria-expanded]");
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "center", inline: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, mode, closed, active]);

  const [drag, setDrag] = useState<number>();
  return (
    <div ref={panel} className={styles.panel}>
      <div className={styles.modes}>
        {modes.map(([name, Icon]) => (
          <button
            key={name}
            type="button"
            aria-label={name === "Order" ? "Reorder sections" : name}
            aria-pressed={mode === name}
            onClick={() => setMode(mode === name ? "Content" : name)}
          >
            <Icon />
            {name !== "Order" && name}
          </button>
        ))}
      </div>
      <div key={mode} className={styles.scroll}>
        {mode === "Design" ? (
          <div className={styles.options}>
            <h3>Resume layout</h3>
            {choices.map(([key, title, description], i) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === layout}
                className={styles.layout}
                onClick={() => onLayout(key)}
              >
                <span
                  aria-hidden
                  className={styles.mini}
                  style={{ backgroundPositionY: i * 4 }}
                />
                <span>
                  {title}
                  <small>{description}</small>
                </span>
                {key === layout && <Check />}
              </button>
            ))}
            <p>
              Empty sections stay off the page. Changing layouts keeps all your
              entries.
            </p>
            <h3>Typography</h3>
            <div className={styles.row}>
              {(["Editorial", "Modern", "Simple"] as const).map(
                (typography) => (
                  <button
                    key={typography}
                    type="button"
                    aria-pressed={design.typography === typography}
                    onClick={() => onDesign({ ...design, typography })}
                  >
                    {typography}
                  </button>
                ),
              )}
            </div>
            <h3>Heading color</h3>
            <div className={styles.colors}>
              {(Object.keys(headingColors) as Design["color"][]).map(
                (color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={color}
                    title={color}
                    aria-pressed={design.color === color}
                    style={{ backgroundColor: headingColors[color] }}
                    onClick={() => onDesign({ ...design, color })}
                  />
                ),
              )}
            </div>
            <h3>Line spacing</h3>
            <div className={styles.row}>
              {(["Compact", "Standard", "Airy"] as const).map((spacing) => (
                <button
                  key={spacing}
                  type="button"
                  aria-pressed={design.spacing === spacing}
                  onClick={() => onDesign({ ...design, spacing })}
                >
                  {spacing}
                </button>
              ))}
            </div>
            {formatting}
          </div>
        ) : mode === "Order" ? (
          <div className={styles.options}>
            <h3>Section order</h3>
            {sections.slice(1).map(({ id, label }, i) => (
              <div key={id} className={styles.move}>
                {label}
                <button
                  type="button"
                  aria-label={"Move " + label + " up"}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  type="button"
                  aria-label={"Move " + label + " down"}
                  disabled={i === sections.length - 2}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown />
                </button>
              </div>
            ))}
            <p>Personal details stay at the top.</p>
            <button type="button" onClick={() => setMode("Content")}>
              Done
            </button>
          </div>
        ) : (
          sections.map(({ id, label, optional, content }, index) => {
            const open = !closed && active === id;
            const Icon = !index
              ? UserRound
              : /educat/i.test(label)
                ? GraduationCap
                : /project/i.test(label)
                  ? CodeXml
                  : /work|experience/i.test(label)
                    ? BriefcaseBusiness
                    : Layers;
            return (
              <section
                key={id}
                className={styles.unit}
                data-active={open}
                onDragOver={(event) => {
                  if (index && drag !== undefined) event.preventDefault();
                }}
                onDrop={(event) => {
                  if (index && drag !== undefined) {
                    event.preventDefault();
                    move(drag, index - 1);
                    setDrag(undefined);
                  }
                }}
              >
                <div className={styles.head}>
                  {index > 0 && (
                    <button
                      type="button"
                      draggable
                      aria-label={"Reorder " + label}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", id);
                        setDrag(index - 1);
                      }}
                      onDragEnd={() => setDrag(undefined)}
                      onClick={() => setMode("Order")}
                    >
                      <GripVertical />
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={"form-builder-tab-" + id}
                    aria-expanded={open}
                    onClick={(e) => {
                      setClosed(open);
                      select(id);
                      const button = e.currentTarget;
                      if (!open)
                        requestAnimationFrame(() =>
                          button.scrollIntoView({ block: "nearest" }),
                        );
                    }}
                  >
                    <Icon />
                    {label}
                    {optional && <small>Optional</small>}
                    <ChevronDown />
                  </button>
                </div>
                {(open || content) && (
                  <div hidden={!open} className={styles.body}>
                    {open && children}
                    {content}
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
