import { expect, test, type Page } from "@playwright/test";
import { mockReviewWorkspace, source } from "./fixtures/review-workspace";

const marker = "synthetic-provider-error-31";
const contact = /candidate@example\.test|212-555-0199/;
const description = "Software Engineer at Dockside. Develop TypeScript systems and APIs. Contact recruiter@example.test for more information.";
const dialog = (page: Page) => page.getByRole("dialog", { name: "Review AI request" });
const send = (page: Page) => dialog(page).getByRole("button", { name: "Send to AI" });

async function setup(page: Page) {
  const sends: { path: string; body: Record<string, unknown> }[] = [];
  const errors: string[] = [];
  page.on("console", message => { if (message.text().includes(marker)) errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await mockReviewWorkspace(page);
  await page.route("**/api/ai/**", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    sends.push({ path, body: request.postDataJSON() });
    return route.fulfill({ json: { success: false, error: marker, details: { message: marker } } });
  });
  return { sends, errors };
}

async function openReview(page: Page) {
  await page.goto("/tailor");
  await page.getByTestId("jd-textarea").fill(description);
  await page.getByTestId("extract-reqs-btn").click();
  await expect(page.getByTestId("req-skill-TypeScript")).toBeVisible();
  await page.getByTestId("tailor-tab-3-pane").click();
  await page.getByTestId("get-ai-feedback-btn").click();
  await expect(dialog(page)).toContainText(/Ollama/i);
}

async function verifyMaskedPreview(page: Page) {
  const preview = dialog(page);
  const mask = preview.getByRole("checkbox", { name: /Remove emails and phone numbers/ });
  await expect(mask).toBeChecked();
  await expect(preview).toContainText("HarborLedger");
  await expect(preview).not.toContainText(contact);
  await mask.uncheck();
  await expect(preview).toContainText("candidate@example.test");
  await expect(preview).toContainText("212-555-0199");
  await mask.check();
  await expect(preview).not.toContainText(contact);
  await preview.locator("summary").filter({ hasText: /^(Saved )?résumé$/i }).click();
  const resume = preview.locator("pre").first();
  await expect(resume).toBeVisible();
  return resume.textContent();
}

async function verifySafeError(page: Page, errors: string[]) {
  await expect(page.locator("body")).not.toContainText(marker);
  expect(await page.evaluate(value => JSON.stringify([localStorage, sessionStorage]).includes(value), marker)).toBe(false);
  expect(errors).toEqual([]);
}

test("RF-31 Tailor cancels without sending and excludes unchecked job text and contact details", async ({ page }) => {
  const { sends, errors } = await setup(page);
  await openReview(page);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(dialog(page)).toBeHidden();
  expect(sends).toHaveLength(0);
  await page.getByTestId("get-ai-feedback-btn").click();
  const reviewed = await verifyMaskedPreview(page);
  const posting = dialog(page).getByRole("checkbox", { name: /Include full job posting/ });
  await expect(posting).toBeChecked();
  await expect(dialog(page)).toContainText("Dockside");
  await posting.uncheck();
  await expect(dialog(page)).not.toContainText("Dockside");
  expect(sends).toHaveLength(0);
  await send(page).click();
  await expect(page.getByTestId("qualitative-error-banner")).toHaveText("Could not generate feedback. Check your AI settings and try again.");
  expect(sends).toHaveLength(1);
  expect(sends[0].path).toBe("/api/ai/qualitative-review");
  expect(sends[0].body.typstContent).toBe(reviewed);
  expect(JSON.stringify(sends)).not.toMatch(contact);
  expect(JSON.stringify(sends)).not.toContain("Dockside");
  await verifySafeError(page, errors);
  await page.getByTestId("tailor-tab-job-info").click();
  await expect(page.getByTestId("jd-textarea")).toHaveValue(description);
});

test("RF-31 a provider change invalidates consent until the new destination is reviewed", async ({ page }, testInfo) => {
  const { sends } = await setup(page);
  await openReview(page);
  await page.evaluate(() => localStorage.setItem("resumeforge_ai_settings", JSON.stringify({
    provider: "custom", model: "synthetic", baseUrl: "https://provider.example.test/v1",
  })));
  await send(page).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText("Settings or content changed. Review the request again.")).toBeVisible();
  expect(sends).toHaveLength(0);
  await page.getByTestId("get-ai-feedback-btn").click();
  await expect(dialog(page)).toContainText("provider.example.test");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(send(page)).toBeInViewport();
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("review-mobile.png"), animations: "disabled" });
  expect(sends).toHaveLength(0);
  await send(page).click();
  await expect(page.getByTestId("qualitative-error-banner")).toBeVisible();
  expect(sends).toHaveLength(1);
  expect(sends[0].body.providerConfig).toMatchObject({ provider: "custom" });
  expect(sends[0].body.rawDescription).toContain("Dockside");
  expect(JSON.stringify(sends)).not.toContain("recruiter@example.test");
});

async function saveWithExtraction(page: Page) {
  await page.goto("/editor");
  await expect(page.getByTestId("doc-badge-master")).toBeVisible();
  await page.getByTestId("save-as-master-btn").click();
  await page.getByTestId("extract-evidence-checkbox").check();
  await page.getByTestId("confirm-master-checkbox").check();
  const save = page.waitForRequest("**/api/resumes/save-master");
  await page.getByTestId("confirm-save-master-btn").click();
  expect((await save).postDataJSON().typstSource).toBe(source);
  await expect(dialog(page)).toContainText("Your master is saved");
}

test("RF-31 cancelling extraction after saving keeps the master and skips AI", async ({ page }) => {
  const { sends } = await setup(page);
  await saveWithExtraction(page);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId("doc-badge-master")).toBeVisible();
  await expect(page.getByTestId("save-as-master-btn")).toBeEnabled();
  expect(sends).toHaveLength(0);
});

test("RF-31 optional Editor extraction masks a copy after the unmodified master is saved", async ({ page }) => {
  const { sends, errors } = await setup(page);
  await saveWithExtraction(page);
  const reviewed = await verifyMaskedPreview(page);
  expect(sends).toHaveLength(0);
  await send(page).click();
  await expect(page.getByText("Evidence extract failed. Your saved master is unchanged.")).toBeVisible();
  expect(sends).toHaveLength(1);
  expect(sends[0].path).toBe("/api/ai/extract-evidence");
  expect(sends[0].body.typstSource).toBe(reviewed);
  expect(JSON.stringify(sends)).not.toMatch(contact);
  await verifySafeError(page, errors);
});

for (const channel of ["chat", "generate-patches"] as const) {
  test(`RF-31 Editor ${channel} sends only the last reviewed request after a cancellation`, async ({ page }, testInfo) => {
    await mockReviewWorkspace(page);
    const chat = channel === "chat";
    const previews: boolean[] = [];
    const sends: unknown[] = [];
    const reply = "Keep the HarborLedger example.";
    const title = chat ? "1. Your message" : "Verified evidence";
    const prompt = chat ? "Which example should I keep? candidate@example.test 212-555-0199" : description;
    const masked = chat ? "Which example should I keep? [email removed] [phone removed]"
      : "Built HarborLedger with TypeScript. [email removed] [phone removed]";
    const digest = (n: number) => String(n).padStart(64, "0");
    await page.route(`**/api/ai/${channel}`, async route => {
      const { review, messages, jobRequirements, providerConfig, previewProvider } = route.request().postDataJSON();
      if (review?.mode === "preview") {
        expect(providerConfig === undefined).toBe(true);
        expect(previewProvider?.provider).toBe("ollama");
        previews.push(review.removeContact);
        return route.fulfill({ json: {
          success: true,
          sections: [{ title, value: review.removeContact ? masked : (chat ? prompt : source) }],
          digest: digest(previews.length),
        } });
      }
      expect(previewProvider === undefined).toBe(true);
      expect(providerConfig?.provider).toBe("ollama");
      sends.push({ review, messages, jobRequirements });
      if (chat) {
        return route.fulfill({
          contentType: "text/event-stream",
          body: `data: ${JSON.stringify({ type: "text", content: reply })}\n\ndata: {"type":"done"}\n\n`,
        });
      }
      return route.fulfill({ json: { success: true, data: { verified: [{
        id: "patch-example", operation: "MODIFY_BULLET", targetSection: "Experience",
        before: "Built HarborLedger with TypeScript.", after: "Used TypeScript to build HarborLedger.",
        rationale: "Emphasize TypeScript.", confidence: 0.9, evidenceIds: ["example"],
      }], gaps: [] } } });
    });

    await page.goto("/editor");
    await expect(page.getByTestId("doc-badge-master")).toBeVisible();
    await page.getByTestId("expand-ai-sidebar-btn").click();
    await page.getByTestId(chat ? "ai-tab-chat" : "ai-tab-tailor").click();
    const input = chat ? page.getByTestId("chat-input") : page.getByPlaceholder(/Paste the job posting/);
    const submit = chat ? page.getByTestId("chat-send-btn") : page.getByRole("button", { name: "Generate Suggestions" });
    await input.fill(prompt);
    await submit.click();
    const preview = dialog(page);
    const mask = preview.getByRole("checkbox", { name: /Remove emails and phone numbers/ });
    await expect(preview).toContainText(masked);
    await expect(mask).toBeChecked();
    await expect(preview).not.toContainText(contact);
    await mask.uncheck();
    await expect(preview).toContainText("candidate@example.test");
    await preview.getByRole("button", { name: "Cancel" }).click();
    await expect(preview).toBeHidden();
    await expect(input).toHaveValue(prompt);
    await expect(page.getByTestId("chat-msg-user")).toHaveCount(0);
    expect(sends).toHaveLength(0);

    await submit.click();
    await expect(mask).toBeChecked();
    await expect(preview).toContainText(masked);
    await expect(preview).not.toContainText(contact);
    await preview.locator("summary").filter({ hasText: title }).click();
    await expect(preview.getByText(masked)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`${channel}-review.png`), animations: "disabled" });
    expect(previews).toEqual([true, false, true]);
    expect(sends).toHaveLength(0);
    await send(page).click();
    await expect(preview).toBeHidden();
    if (chat) {
      await expect(page.getByTestId("chat-msg-assistant")).toContainText(reply);
    } else {
      await expect(page.getByTestId("panel-ai")).toContainText("Used TypeScript to build HarborLedger.");
    }
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({
      review: { mode: "send", removeContact: true, digest: digest(3) },
      ...(chat ? { messages: [{ role: "user", content: prompt }] } : { jobRequirements: { requiredSkills: ["TypeScript"] } }),
    });
  });
}

test("RF-31 chat asks again before sharing lookup results and honors cancellation", async ({ page }, testInfo) => {
  await mockReviewWorkspace(page);
  const prompt = "Find a matching project.";
  const result = "Lookup result: HarborLedger.";
  const modes: string[] = [];
  await page.route("**/api/ai/chat", async route => {
    const { review, continuation } = route.request().postDataJSON();
    modes.push(review?.mode);
    if (review?.mode === "preview") {
      const value = continuation?.at(-1)?.content ?? prompt;
      return route.fulfill({ json: {
        success: true, digest: (value === prompt ? "a" : "b").repeat(64),
        sections: [{ title: "Conversation", value }],
      } });
    }
    return route.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify({ type: "review_lookup", content: "", result })}\n\n`,
    });
  });
  await page.goto("/editor");
  await expect(page.getByTestId("doc-badge-master")).toBeVisible();
  await page.getByTestId("expand-ai-sidebar-btn").click();
  await page.getByTestId("ai-tab-chat").click();
  await page.getByTestId("chat-input").fill(prompt);
  await page.getByTestId("chat-send-btn").click();
  await expect(dialog(page)).toContainText(prompt);
  await expect(dialog(page)).not.toContainText(result);
  await send(page).click();
  await expect(dialog(page)).toContainText(result);
  await dialog(page).locator("summary").click();
  await expect(dialog(page).getByText(result)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("lookup-review.png"), animations: "disabled" });
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("chat-input")).toBeEnabled();
  await expect(page.getByTestId("chat-msg-assistant")).toHaveCount(0);
  expect(modes).toEqual(["preview", "send", "preview"]);
});
