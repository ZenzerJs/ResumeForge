import React from "react";
import { BRAND_ICON_SLUG_SET, SUPPORTED_BRAND_ICON_SLUGS } from "./brand-icon-slugs";
import { cn } from "@/lib/utils";

const BRAND_ALIASES: Record<string, string> = {
  golang: "go",
  postgres: "postgresql",
  kafka: "apachekafka",
  apachekafka: "apachekafka",
  spark: "apachespark",
  "apache spark": "apachespark",
  ts: "typescript",
  js: "javascript",
  reactjs: "react",
  "react.js": "react",
  nextjs: "nextdotjs",
  "next.js": "nextdotjs",
  k8s: "kubernetes",
  tailwind: "tailwindcss",
  "tailwind css": "tailwindcss",
  "c++": "cplusplus",
  cpp: "cplusplus",
  node: "nodedotjs",
  nodejs: "nodedotjs",
  "node.js": "nodedotjs",
  "py-torch": "pytorch",
  tf: "tensorflow",
  "scikit-learn": "scikitlearn",
  sklearn: "scikitlearn",
  sqlite3: "sqlite",
  html: "html5",
  css3: "css",
  expressjs: "express",
  "express.js": "express",
  "nest.js": "nestjs",
  "spring boot": "springboot",
  spring: "springboot",
  "hugging face": "huggingface",
  sveltekit: "svelte",
  vue: "vuedotjs",
  vuejs: "vuedotjs",
  "vue.js": "vuedotjs",
  angularjs: "angular",
  java: "openjdk",
  wandb: "weightsandbiases",
  "weights & biases": "weightsandbiases",
  "weights and biases": "weightsandbiases",
  gemini: "googlegemini",
  "google gemini": "googlegemini",
  claude: "anthropic",
  mongo: "mongodb",
  elasticsearch: "elastic",
  facebook: "meta",
};

const CORP_SUFFIX_RE = /,?\s+\b(?:inc|llc|ltd|corp|corporation|co)\.?$/i;

function resolveBrandKey(name?: string | null): string | null {
  if (!name) return null;
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;

  const direct = BRAND_ALIASES[trimmed] ?? trimmed;
  if (BRAND_ICON_SLUG_SET.has(direct)) return direct;

  const stripped = trimmed.replace(CORP_SUFFIX_RE, "").trim();
  const strippedAlias = BRAND_ALIASES[stripped] ?? stripped;
  if (BRAND_ICON_SLUG_SET.has(strippedAlias)) return strippedAlias;

  const compact = stripped.replace(/[\s._-]+/g, "");
  const compactAlias = BRAND_ALIASES[compact] ?? compact;
  if (BRAND_ICON_SLUG_SET.has(compactAlias)) return compactAlias;

  return null;
}

export { SUPPORTED_BRAND_ICON_SLUGS };

export function hasBrandIcon(name?: string | null): boolean {
  return resolveBrandKey(name) !== null;
}

export interface BrandIconProps extends Omit<React.SVGProps<SVGSVGElement>, "name"> {
  name?: string | null;
}

export function BrandIcon({ name, className, ...props }: BrandIconProps) {
  const key = resolveBrandKey(name);
  if (!key) return null;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn("h-3.5 w-3.5 shrink-0", className)}
      {...props}
    >
      <use href={`/brand-icons.svg#brand-${key}`} />
    </svg>
  );
}
