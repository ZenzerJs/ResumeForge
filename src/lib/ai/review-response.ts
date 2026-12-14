import { createHash } from "node:crypto";
import { z } from "zod";

// The browser omits the normal providerConfig field on previews. Older
// servers that don't understand review mode must reject them before dispatch.
export function readReviewBody(body: unknown) {
  if (!body || typeof body !== "object" || !("previewProvider" in body)) return body;
  if (!("review" in body) || !body.review || typeof body.review !== "object" ||
      !("mode" in body.review) || body.review.mode !== "preview") return null;
  return { ...body, providerConfig: body.previewProvider };
}

const ReviewSchema = z.object({
  mode: z.enum(["preview", "send"]),
  removeContact: z.boolean(),
  digest: z.string().optional(),
});

// The digest detects stale snapshots. Authentication and record authorization
// stay in the route and are repeated on every preview and send.
export function reviewResponse(
  body: unknown,
  sections: { title: string; value: string }[],
  userId: string,
  config: { provider: string; model?: string; baseUrl?: string },
): Response | null {
  if (!body || typeof body !== "object" || !("review" in body)) return null;
  const parsed = ReviewSchema.safeParse(body.review);
  if (!parsed.success) return Response.json({ success: false }, { status: 400 });
  const { provider, model, baseUrl } = config;
  const digest = createHash("sha256").update(JSON.stringify([
    userId, provider, model, baseUrl, parsed.data.removeContact, sections,
  ])).digest("hex");
  const headers = { "Cache-Control": "private, no-store" };
  if (parsed.data.mode === "preview") {
    return Response.json({ success: true, sections, digest }, { headers });
  }
  return parsed.data.digest === digest ? null : Response.json(
    { success: false, error: "Content changed. Review the request again." },
    { status: 409, headers }
  );
}
