import type { ClaimReview } from "@/lib/ai/claim-review";

export function ClaimSources({ review }: { review?: ClaimReview }) {
  return (
    <div className="space-y-1.5 text-sm">
      <strong className="font-semibold text-foreground">
        {review?.kind === "quote" ? "Quoted wording" : "Needs review"}
      </strong>
      {review?.sources.length ? review.sources.map(source => (
        <blockquote key={source.id} className="whitespace-pre-wrap break-words border-l-2 border-primary/50 pl-3 text-text-secondary">
          {source.text}
        </blockquote>
      )) : <p className="text-text-secondary">Check the cited source in the Evidence Bank before accepting.</p>}
    </div>
  );
}
