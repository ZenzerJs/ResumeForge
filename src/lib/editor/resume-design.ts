import { z } from "zod";

export const layouts = {
  experience: ["experience", "education", "projects", "skills"],
  education: ["education", "projects", "skills", "experience"],
  skills: ["skills", "projects", "experience", "education"],
} as const;
export type SectionKey = (typeof layouts.experience)[number];
export const headingColors = {
  Copper: "#93451f",
  Ink: "#251f1b",
  Slate: "#325165",
  Plum: "#664568",
  Wine: "#813342",
};
export const designSchema = z
  .object({
    typography: z.enum(["Editorial", "Modern", "Simple"]),
    color: z.enum(["Copper", "Ink", "Slate", "Plum", "Wine"]),
    spacing: z.enum(["Compact", "Standard", "Airy"]),
  })
  .strict();
export type Design = z.infer<typeof designSchema>;
export const defaultDesign: Design = {
  typography: "Editorial",
  color: "Copper",
  spacing: "Standard",
};

const settingsSchema = z
  .object({
    design: designSchema,
    order: z
      .array(z.enum(layouts.experience))
      .length(4)
      .refine((keys) => new Set(keys).size === 4),
  })
  .strict();

export function readSettings(source: string) {
  const line = source.match(/^\/\/ @resume-style (.+)$/m)?.[1];
  if (!line) return;
  try {
    return settingsSchema.safeParse(JSON.parse(line)).data;
  } catch {
    return;
  }
}

export function paperStyle(design: Design, short: boolean) {
  const simple = design.typography === "Simple";
  const font =
    design.typography === "Modern"
      ? "Hanken Grotesk"
      : simple
        ? "New Computer Modern"
        : "Libertinus Serif";
  const leading = {
    Compact: "0.35em",
    Standard: short ? "0.59em" : "0.48em",
    Airy: "0.68em",
  }[design.spacing];
  const color = headingColors[design.color];
  const heading = [
    "#let section(title) = block(sticky: true, above: " +
      (short && design.spacing !== "Compact" ? "2.35em" : "0.75em") +
      ", below: 0.8em)[",
    '  #grid(columns: (auto, 1fr), align: horizon, column-gutter: 10pt, text(size: 11pt, weight: "bold", tracking: 0.08em, fill: rgb("' +
      color +
      '"), upper(title)), line(length: 100%, stroke: 0.5pt + rgb("' +
      color +
      '")))',
    "]",
  ].join("\n");
  return { font, leading, heading };
}
