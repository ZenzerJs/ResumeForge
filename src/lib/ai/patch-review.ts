import { patchReviewSections, selectPatchData } from "./prompt-template";
import { maskReviewText, reviewDestination } from "./request-preview";
import { reviewResponse } from "./review-response";
import type { GeneratePatchesInput } from "./types";

export function preparePatchRequest(body: unknown, input: GeneratePatchesInput, userId: string) {
  if (!body || typeof body !== "object" || !("review" in body)) return input;
  const review = body.review;
  const removeContact = !!review && typeof review === "object" &&
    "removeContact" in review && review.removeContact === true;
  let baseUrl: string;
  try {
    baseUrl = reviewDestination(input.providerConfig).baseUrl;
  } catch {
    return Response.json({ success: false, error: "Check the provider address in Settings." }, { status: 400 });
  }
  const selected = selectPatchData(input, text => maskReviewText(text, input.providerConfig, removeContact));
  selected.providerConfig = { ...input.providerConfig, baseUrl };
  return reviewResponse(body, patchReviewSections(selected), userId, selected.providerConfig) ?? selected;
}
