import { letterEmailMismatch } from "@/lib/facts/contact-consistency";

export type ApplicationIssue = {
  field: "letter" | "resume" | "evidence";
  line?: number;
  message: string;
};

const placeholder = /\[(?:your (?:full )?name|name|signature|company(?: name)?|role|job title|insert [^\]]+)\]|\{\{[^}]+\}\}|<your name>|\b(?:TODO|TBD)\b/i;
const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function applicationIssues(input: {
  source: string;
  letter: string;
  company: string;
  missingProof: string[];
}) {
  const issues: ApplicationIssue[] = [];
  const email = letterEmailMismatch(input.source, input.letter);
  if (email) issues.push({
    field: "letter", line: email.line,
    message: "Email differs from résumé line " + email.resumeLine + " (" + email.email + ").",
  });
  for (const field of ["letter", "resume"] as const) {
    const text = field === "letter" ? input.letter : input.source;
    text.split(/\r?\n/).forEach((line, index) => {
      if (field === "resume" && line.trimStart().startsWith("//")) return;
      if (placeholder.test(line)) {
        issues.push({ field, line: index + 1, message: "Replace this placeholder before sending." });
      }
      // Restrict employer matching to explicit team greetings. A previous
      // employer in a work history paragraph is unrelated to the addressee.
      if (field !== "letter") return;
      const greeting = line.trim().match(/^(?:dear|hello|hi)\s+(.+?)(?:\s+(?:hiring|recruiting|recruitment))?\s+team[,:!.\s]*$/i)
        ?? line.trim().match(/^(?:dear|hello|hi)\s+(?:hiring (?:team|manager)|team)\s+at\s+(.+?)[,:!.\s]*$/i);
      const employer = normalize(greeting?.[1] ?? "");
      if (employer && !/^(the )?(hiring|recruiting|recruitment|talent acquisition|team)$/.test(employer)
        && !placeholder.test(line) && input.company && employer !== normalize(input.company)) {
        issues.push({ field, line: index + 1, message: "This greeting names a different employer. Check against " + input.company + "." });
      }
    });
  }
  for (const requirement of new Set(input.missingProof)) {
    issues.push({ field: "evidence", message: "No verified proof matched “" + requirement + "”." });
  }
  return issues;
}
