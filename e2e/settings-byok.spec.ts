import { test, expect } from "@playwright/test";

test.describe("Phase 4 BYOK AI Gateway Settings UI", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/auth/security", route => route.fulfill({status:401,json:{success:false}}));
    await page.goto("/settings");
  });

  test("renders settings page with generic custom provider label", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("Workspace Settings");

    const providerSelect = page.locator("#provider-select");
    await expect(providerSelect).toBeVisible();

    // Verify generic option label
    const customOptionText = await providerSelect.locator("option[value='custom']").textContent();
    expect(customOptionText).toContain("Custom OpenAI-compatible endpoint");
  });

  test("default key is tab-only, never prefilled, and sent only to its saved endpoint", async ({ page }) => {
    const key = "fixture-tab-openai";
    const submissions: unknown[] = [];
    await page.route("**/api/ai/test-connection", route => {
      submissions.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: true, message: "Fixture connection verified." } });
    });
    await page.selectOption("#provider-select", "openai");
    await page.getByTestId("advanced-settings-disclosure").locator("summary").click();
    await page.fill("#base-url-input", "https://fixture.example/v1");
    await page.fill("#api-key-input", key);
    await expect(page.locator("#api-key-input")).toHaveAttribute("type", "password");
    await page.getByTestId("save-key-btn").click();
    await expect(page.locator("#api-key-input")).toHaveValue("");
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await page.locator("#test-connection-btn").click();
    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toMatchObject({ provider: "openai", baseUrl: "https://fixture.example/v1", apiKey: key });
    await page.fill("#base-url-input", "https://second.example/v1");
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    await page.locator("#test-connection-btn").click();
    await expect(page.locator("#test-result-banner")).toContainText(/Save a key/);
    expect(submissions).toHaveLength(1);
    await page.reload();
    await expect(page.locator("#api-key-input")).toHaveValue("");
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
  });

  test("remembering a key survives reload for one account, not another; clear is permanent", async ({ page }) => {
    let account = "synthetic-alice";
    await page.route("**/api/auth/me", route => route.fulfill({json:{
      success:true, guest:false, data:{id:account, username:account, email:account+"@example.test"}
    }}));
    const key = "fixture-remembered";
    await page.reload();
    await page.getByLabel(/Remember this key/).check();
    await page.fill("#api-key-input", key);
    await page.getByTestId("save-key-btn").click();
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await page.reload();
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await expect(page.locator("#api-key-input")).toHaveValue("");
    const metadata = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((ok, bad) => {
        const r = indexedDB.open("resumeforge-byok-vault-scoped-v2"); r.onsuccess=()=>ok(r.result); r.onerror=()=>bad(r.error);
      });
      try {
        const rows = await new Promise<{ key: CryptoKey; payload: string }[]>((ok,bad)=>{
          const r = db.transaction("secrets").objectStore("secrets").getAll();
          r.onsuccess=()=>ok(r.result); r.onerror=()=>bad(r.error);
        });
        return { extractable: rows[0]?.key.extractable, ciphertext: rows[0]?.payload, storage:JSON.stringify(localStorage) };
      } finally { db.close(); }
    });
    expect(metadata.extractable).toBe(false);
    expect(metadata.ciphertext).toBeTruthy();
    expect(JSON.stringify(metadata)).not.toContain(key);
    account = "synthetic-bob";
    await page.reload();
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    account = "synthetic-alice";
    await page.reload();
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await page.getByTestId("clear-key-btn").click();
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    await expect(page.getByTestId("undo-clear-key-btn")).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
  });

  test("signing out in one tab clears a draft and locks the other tab", async ({ context, page }) => {
    let signedIn = true;
    await context.route("**/api/auth/me", r => r.fulfill({json:{success:true, guest:!signedIn,
      data:signedIn ? {id:"synthetic-account", username:"synthetic", email:"test@example.test"} : null}}));
    await context.route("**/api/auth/logout", r => { signedIn = false; return r.fulfill({json:{success:true}}); });
    await page.reload();
    await expect(page.getByLabel(/Remember this key/)).toBeVisible();
    await page.fill("#api-key-input", "fixture-tab");
    await page.getByTestId("save-key-btn").click();
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await page.fill("#api-key-input", "unsaved-fixture");
    const second = await context.newPage();
    await second.goto("/settings");
    await expect(second.getByTestId("vault-status")).toContainText("No saved key");
    await second.getByRole("button", {name:"Sign Out", exact:true}).last().click();
    await expect(page.locator("#api-key-input")).toHaveValue("");
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    await page.reload();
    await expect(page.getByLabel(/Remember this key/)).toHaveCount(0);
    await second.close();
  });

  test("preserves and ignores legacy credentials and refuses to prefill across providers", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("resumeforge_ai_settings", JSON.stringify({provider:"gemini", apiKey:"legacy-fixture"})));
    await page.reload();
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    await expect(page.locator("#api-key-input")).toHaveValue("");
    expect(await page.evaluate(() => localStorage.getItem("resumeforge_ai_settings"))).toContain("legacy-fixture");
    await page.fill("#api-key-input","fixture-new");
    await page.getByTestId("save-key-btn").click();
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await page.selectOption("#provider-select","groq");
    await expect(page.getByTestId("vault-status")).toContainText("No saved key");
    await page.selectOption("#provider-select","gemini");
    await expect(page.getByTestId("vault-status")).toContainText("Key configured");
    await expect(page.locator("#api-key-input")).toHaveValue("");
  });

  test("shows selected-provider help before key input and clears prior provider help on switch", async ({ page }) => {
    const expectedProviders = [
      {
        id: "gemini",
        url: "https://aistudio.google.com/app/apikey",
        label: "Google Gemini setup",
        prerequisiteSnippet: "Google Cloud billing",
      },
      {
        id: "openai",
        url: "https://platform.openai.com/api-keys",
        label: "OpenAI setup",
        prerequisiteSnippet: "prepaid API billing credits",
      },
      {
        id: "anthropic",
        url: "https://platform.claude.com/settings/keys",
        label: "Anthropic setup",
        prerequisiteSnippet: "Claude Console organization",
      },
      {
        id: "groq",
        url: "https://console.groq.com/keys",
        label: "Groq setup",
        prerequisiteSnippet: "GroqCloud",
      },
    ] as const;

    for (let i = 0; i < expectedProviders.length; i++) {
      const current = expectedProviders[i];
      await page.selectOption("#provider-select", current.id);

      const helpBox = page.locator('[data-testid="provider-help"]');
      await expect(helpBox).toBeVisible();
      await expect(helpBox).toHaveAttribute("data-provider", current.id);
      await expect(helpBox).toContainText(current.label);
      await expect(helpBox).toContainText(current.prerequisiteSnippet);

      const getKeyLink = page.locator('[data-testid="provider-get-key-link"]');
      await expect(getKeyLink).toBeVisible();
      await expect(getKeyLink).toHaveText(/Get an API key/);
      await expect(getKeyLink).toHaveAttribute("href", current.url);
      await expect(getKeyLink).toHaveAttribute("target", "_blank");
      await expect(getKeyLink).toHaveAttribute("rel", "noopener noreferrer");

      if (i > 0) {
        const previous = expectedProviders[i - 1];
        await expect(helpBox).not.toContainText(previous.label);
      }

      // Help appears directly before the API key input in document order
      const isHelpBeforeKey = await page.evaluate(() => {
        const help = document.querySelector('[data-testid="provider-help"]');
        const input = document.querySelector("#api-key-input");
        if (!help || !input) return false;
        return Boolean(help.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      expect(isHelpBeforeKey).toBe(true);
    }
  });

  test("collapses optional model and OpenAI endpoint override in Advanced, preserves values, and auto-expands on non-default load", async ({ page }) => {
    const advanced = page.locator('[data-testid="advanced-settings-disclosure"]');
    const summary = advanced.locator("summary");

    await page.selectOption("#provider-select", "openai");
    await expect(advanced).not.toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toBeHidden();
    await expect(page.locator("#base-url-input")).toBeHidden();

    // Expand Advanced, customize model and endpoint override, collapse, and re-expand without resetting
    await summary.click();
    await expect(advanced).toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toBeVisible();
    await expect(page.locator("#base-url-input")).toBeVisible();

    await page.fill("#model-input", "gpt-4o-mini");
    await page.fill("#base-url-input", "https://proxy.example.test/v1");

    await summary.click();
    await expect(advanced).not.toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toHaveValue("gpt-4o-mini");
    await expect(page.locator("#base-url-input")).toHaveValue("https://proxy.example.test/v1");

    await summary.click();
    await expect(advanced).toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toHaveValue("gpt-4o-mini");
    await expect(page.locator("#base-url-input")).toHaveValue("https://proxy.example.test/v1");

    // Reload with non-default values -> Advanced auto-expands
    await page.reload();
    await expect(page.locator("#provider-select")).toHaveValue("openai");
    await expect(advanced).toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toBeVisible();
    await expect(page.locator("#model-input")).toHaveValue("gpt-4o-mini");
    await expect(page.locator("#base-url-input")).toBeVisible();
    await expect(page.locator("#base-url-input")).toHaveValue("https://proxy.example.test/v1");

    // Reset to defaults and reload -> Advanced starts collapsed
    await page.fill("#model-input", "gpt-4.1");
    await page.fill("#base-url-input", "");
    await page.reload();
    await expect(advanced).not.toHaveAttribute("open", "");
    await expect(page.locator("#model-input")).toBeHidden();
  });

  test("keeps required Ollama and Custom endpoints visible outside Advanced", async ({ page }) => {
    const advanced = page.locator('[data-testid="advanced-settings-disclosure"]');

    // Ollama: endpoint visible when Advanced collapsed; no API key input
    await page.selectOption("#provider-select", "ollama");
    await expect(advanced).not.toHaveAttribute("open", "");
    await expect(page.locator('[data-testid="provider-help"]')).toHaveCount(0);
    await expect(page.locator("#base-url-input")).toBeVisible();
    await expect(page.locator("#base-url-input")).toHaveValue("http://localhost:11434");
    await expect(page.locator('[data-testid="vault-status"]')).toContainText("no API key required");
    await expect(page.locator("#api-key-input")).toHaveCount(0);

    // Custom: required endpoint and optional key both visible when Advanced collapsed
    await page.selectOption("#provider-select", "custom");
    await expect(advanced).not.toHaveAttribute("open", "");
    await expect(page.locator('[data-testid="provider-help"]')).toHaveCount(0);
    await expect(page.locator("#base-url-input")).toBeVisible();
    await expect(page.locator("#api-key-input")).toBeVisible();
    await expect(page.locator('label[for="api-key-input"]')).toContainText("Optional");
  });
});
