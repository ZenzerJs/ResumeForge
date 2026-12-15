import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Info,
} from "lucide-react";
import { BrandIcon, hasBrandIcon } from "@/components/design-system/brand-icon";
import type { EvidenceItem } from "./library-workspace";
import styles from "./library.module.css";

type Entry = Pick<
  EvidenceItem,
  "title" | "type" | "status" | "verifiedSummary"
> &
  Partial<Pick<EvidenceItem, "dates" | "organization" | "tags" | "bullets">>;

export function EntryButton({
  item,
  active,
  onClick,
}: {
  item: Entry;
  active: boolean;
  onClick: () => void;
}) {
  const Icon =
    item.status === "verified"
      ? CheckCircle2
      : item.status === "draft"
        ? Clock3
        : FileText;
  return (
    <button
      type="button"
      className={styles.entry}
      aria-pressed={active}
      onClick={onClick}
    >
      <Icon
        aria-hidden
        className={
          item.status === "verified"
            ? "text-status-success-soft"
            : "text-text-secondary"
        }
      />
      <span>
        {item.title}
        <small>
          {item.type} · {item.status}
          {item.organization && " · " + item.organization}
        </small>
      </span>
      <ChevronRight aria-hidden />
    </button>
  );
}

export function EvidencePaper({
  item,
  example = false,
  children,
}: {
  item: Entry;
  example?: boolean;
  children?: ReactNode;
}) {
  const verified = item.status === "verified";
  const detail = [item.organization, item.dates].filter(Boolean).join(" · ");
  return (
    <section
      className={styles.desk}
      aria-label={example ? "Sample evidence" : "Evidence details"}
    >
      <article className={styles.paper} data-example={example}>
        <i className={styles.clip} aria-hidden />
        <small>
          {example && "Example / "}
          {item.type}
        </small>
        <h2>{item.title}</h2>
        {detail && <div className={styles.meta}>{detail}</div>}
        <p>
          {example
            ? item.verifiedSummary
                .split(/(flagged scheduling conflicts)/)
                .map((text, i) => (i % 2 ? <mark key={i}>{text}</mark> : text))
            : item.verifiedSummary}
        </p>
        {!!item.bullets?.length && (
          <ul>
            {item.bullets.map((b, i) => (
              <li key={b.id ?? i}>{b.text}</li>
            ))}
          </ul>
        )}
        <footer>
          {example ? (
            <span>
              <FileText aria-hidden />
              Student resume.pdf
            </span>
          ) : (
            item.tags?.map((tag, i) => (
              <span key={i}>
                {hasBrandIcon(tag) && <BrandIcon name={tag} />}
                {tag}
              </span>
            ))
          )}
          <strong className={verified ? styles.verified : undefined}>
            {verified && <CheckCircle2 aria-hidden />}
            {item.status}
          </strong>
        </footer>
      </article>
      {children}
    </section>
  );
}

const examples: Entry[] = [
  {
    title: "Campus Course Planner",
    type: "Project",
    verifiedSummary:
      "Built a course planner with three classmates. It flagged scheduling conflicts as students added classes and supported keyboard navigation.",
    status: "verified",
  },
  {
    title: "Neighborhood Tree Map",
    type: "Project",
    verifiedSummary:
      "Cleaned a public street tree dataset and mapped species across Portland neighborhoods using Python and Leaflet.",
    status: "draft",
  },
  {
    title: "Portland State University",
    type: "Education",
    verifiedSummary:
      "B.S. in Computer Science, expected June 2027. Coursework included data structures, databases and web development.",
    status: "verified",
  },
  {
    title: "Keyboard accessibility tests",
    type: "Skill",
    verifiedSummary:
      "Tested the course planner with classmates and added a weekly view that students could navigate by keyboard.",
    status: "draft",
  },
];

// Sample rows never enter the editable library or its persistence handlers.
export function ImportPanel({
  children,
  empty,
}: {
  children: ReactNode;
  empty: boolean;
}) {
  const [browse, setBrowse] = useState(false);
  const [selected, setSelected] = useState(examples[0]);
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState(false);
  const matches = examples.filter(
    (item) =>
      (!drafts || item.status === "draft") &&
      [item.title, item.type, item.verifiedSummary]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const current = browse
    ? matches.includes(selected)
      ? selected
      : matches[0]
    : examples[0];
  return (
    <>
      <div className={empty ? styles.board : undefined}>
        <div
          hidden={empty && browse}
          className={empty ? styles.welcome : undefined}
        >
          {children}
        </div>
        {empty && browse && (
          <div className={styles.catalog}>
            <input
              id="sample-evidence-search"
              name="sampleEvidenceSearch"
              type="search"
              aria-label="Search sample evidence"
              placeholder="Search sample evidence…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="flex gap-4 py-4 text-sm">
              <button
                type="button"
                aria-pressed={!drafts}
                onClick={() => setDrafts(false)}
              >
                All examples
              </button>
              <button
                type="button"
                aria-pressed={drafts}
                onClick={() => setDrafts(true)}
              >
                Needs review
              </button>
            </div>
            {matches.map((item) => (
              <EntryButton
                key={item.title}
                item={item}
                active={current === item}
                onClick={() => setSelected(item)}
              />
            ))}
          </div>
        )}
        {empty &&
          (current ? (
            <EvidencePaper item={current} example>
              {!browse && (
                <button
                  type="button"
                  className={styles.link}
                  onClick={() => setBrowse(true)}
                >
                  View example <ArrowRight />
                </button>
              )}
            </EvidencePaper>
          ) : (
            <div className={styles.desk}>No matching examples</div>
          ))}
      </div>
      {empty && (
        <div className={styles.note}>
          <span>
            <Info />
            {browse
              ? "Examples only. Nothing is added to your bank."
              : "Your original resume stays unchanged."}
          </span>
          <button
            type="button"
            className={styles.link}
            onClick={() => setBrowse(!browse)}
          >
            {browse ? (
              <>
                <ArrowLeft />
                Back to import
              </>
            ) : (
              <>
                Explore the sample library <ArrowRight />
              </>
            )}
          </button>
        </div>
      )}
    </>
  );
}
