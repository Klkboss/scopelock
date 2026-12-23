import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { Analysis } from "../src/lib/types";
import { BAKERY, GUARD_MESSAGE, analysis, guardResult } from "./fixtures";

async function mockApi(page: Page, analyze: { status?: number; json: unknown } = { json: analysis() }) {
  await page.route("**/api/health", (route) => route.fulfill({ json: { ok: true, ai: "configured", mode: "model+rules" } }));
  await page.route("**/api/analyze", (route) => route.fulfill({ status: analyze.status ?? 200, json: analyze.json }));
}

async function markUpBakery(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Bakery website" }).click();
  await expect(page.getByLabel("Client’s request")).toHaveValue(BAKERY);
  await page.getByRole("button", { name: "Mark up request" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Website" })).toBeVisible();
}

/** Runs axe on the current page and fails on any serious or critical issue. */
async function expectAccessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help} at ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(serious, `axe issues on ${where}`).toEqual([]);
}

function briefValue(page: Page, title: string) {
  return page
    .getByRole("region", { name: "Draft brief" })
    .locator("div", { has: page.locator("dt", { hasText: new RegExp(`^${title}$`) }) })
    .locator("dd");
}

test("paste a sample, then see the findings and their highlights", async ({ page }) => {
  await mockApi(page);
  await markUpBakery(page);

  const findings = page.getByRole("region", { name: "Findings" });
  await expect(findings.getByRole("listitem")).toHaveCount(8);
  await expect(findings.getByRole("button", { name: "Unclear 3" })).toBeVisible();

  // Six highlighted pieces: the overlapping budget quotes split into "budget " and "around 15k".
  const marks = page.locator("mark");
  await expect(marks).toHaveCount(6);

  // Text → finding: the overlapped piece selects the shortest quote first.
  await page.locator("mark", { hasText: "around 15k" }).click();
  await expect(findings.getByRole("button", { name: /Approximate figure/ })).toHaveAttribute("aria-pressed", "true");

  // Finding → text.
  await findings.getByRole("button", { name: /Three pages/ }).click();
  await expect(page.locator("mark", { hasText: "home, menu and a contact page" })).toHaveAttribute("aria-pressed", "true");

  // Filter tabs.
  await findings.getByRole("button", { name: "Missing 2" }).click();
  await expect(findings.getByRole("listitem")).toHaveCount(2);
});

test("relabelling and editing a finding updates the brief and questions", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page);
  await markUpBakery(page);

  await expect(briefValue(page, "Look and feel")).toHaveText("To be confirmed");
  const questionsBefore = await page.getByRole("region", { name: "Questions for the client" }).getByRole("listitem").count();

  const findings = page.getByRole("region", { name: "Findings" });
  await findings.getByRole("button", { name: /describe a feeling/ }).click();
  await findings.getByRole("button", { name: "Relabel Look and feel" }).click();
  await findings.getByLabel("Label").selectOption("confirmed");
  await findings.getByLabel("What it says").fill("Clean, modern look in the bakery’s colours");
  await findings.getByRole("button", { name: "Save" }).click();

  await expect(briefValue(page, "Look and feel")).toHaveText("Clean, modern look in the bakery’s colours");
  await expect(findings.getByText("Edited by you")).toBeVisible();
  await expect(page.getByRole("region", { name: "Questions for the client" }).getByRole("listitem")).toHaveCount(questionsBefore - 1);

  // A point from a call replaces the Missing placeholder and is marked as such.
  await findings.getByRole("button", { name: "+ Add what the client said on a call" }).click();
  await findings.getByLabel("Point").selectOption("revisions");
  await findings.getByRole("textbox", { name: "What the client said" }).fill("2 rounds of changes");
  await findings.getByRole("button", { name: "Add to findings" }).click();
  await expect(findings.getByText("From a call")).toBeVisible();
  await expect(briefValue(page, "Revisions")).toHaveText("2 rounds of changes");

  await page.getByRole("region", { name: "Draft brief" }).getByRole("button", { name: "Copy" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("- **Look and feel:** Clean, modern look in the bakery’s colours");
});

test("lock the brief, check a later message, apply an update", async ({ page }) => {
  await mockApi(page);
  let guardBody: { projectType: string; brief: unknown[]; message: string } | null = null;
  await page.route("**/api/guard", (route) => {
    guardBody = route.request().postDataJSON();
    return route.fulfill({ json: guardResult() });
  });
  await markUpBakery(page);

  await page.getByRole("button", { name: "Lock brief and continue" }).click();
  await expect(page.getByText("Brief locked · version 1")).toBeVisible();

  await page.getByLabel("Client’s new message").fill(GUARD_MESSAGE);
  await page.getByRole("button", { name: "Check against the brief" }).click();

  const asks = page.getByRole("region", { name: "What this message asks for" });
  await expect(asks.getByText("New scope", { exact: true })).toBeVisible();
  await expect(asks.getByText("Decision needed", { exact: true })).toBeVisible();
  await expect(asks.getByText("Answers open item", { exact: true })).toBeVisible();
  await expect(asks.getByText("“add a blog”")).toBeVisible();
  await expect(asks.getByText("Not one of the three agreed pages.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Drafted reply" })).toHaveValue(/Thanks for your message!/);
  await expect(page.getByText("ScopeLock never sends messages for you.")).toBeVisible();

  expect(guardBody!.projectType).toBe("website");
  expect(guardBody!.message).toBe(GUARD_MESSAGE);
  expect(guardBody!.brief.length).toBeGreaterThan(0);

  await asks.getByRole("button", { name: "Apply to brief" }).click();
  await expect(page.getByText("Brief locked · version 2")).toBeVisible();
  await expect(page.getByRole("region", { name: "Agreed brief" })).toContainText("DeadlineGo live by Friday");

  await page.getByRole("textbox", { name: "Drafted reply" }).fill("My own reply");
  await expect(page.getByRole("textbox", { name: "Drafted reply" })).toHaveValue("My own reply");
});

test("rules-only results and warnings are always shown", async ({ page }) => {
  const rulesOnly: Partial<Analysis> = {
    mode: "rules-only",
    ai: { attempts: 3, rateLimited: true, model: "test-model" },
    warnings: ["The AI service is busy (rate limited), so ScopeLock used its rule checks only. Try again in a minute."],
  };
  await mockApi(page, { json: analysis(rulesOnly) });
  await markUpBakery(page);

  await expect(page.getByText("Rules only: the AI step didn’t finish")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "The AI service is busy (rate limited)" })).toBeVisible();
  await expect(page.getByText("AI busy · rules only")).toBeVisible();
});

test("HTTP 429 and too-long input show their errors and keep the text", async ({ page }) => {
  await mockApi(page, { status: 429, json: { error: "Too many requests. Wait a minute and try again." } });
  await page.goto("/");
  await page.getByRole("button", { name: "Bakery website" }).click();
  await page.getByRole("button", { name: "Mark up request" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Too many requests. Wait a minute and try again." })).toBeVisible();
  await expect(page.getByLabel("Client’s request")).toHaveValue(BAKERY);

  await page.getByLabel("Client’s request").fill("x".repeat(6001));
  await expect(page.getByRole("alert").filter({ hasText: "Keep the request under 6,000 characters." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark up request" })).toBeDisabled();
});

test("all three screens pass axe (no serious or critical issues)", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/guard", (route) => route.fulfill({ json: guardResult() }));
  await page.goto("/");
  await expectAccessible(page, "Paste (empty)");
  await page.getByRole("button", { name: "Bakery website" }).click();
  await expectAccessible(page, "Paste (filled)");
  await page.getByRole("button", { name: "Mark up request" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Website" })).toBeVisible();

  const findings = page.getByRole("region", { name: "Findings" });
  await findings.getByRole("button", { name: /^Unclear Deadline/ }).click();
  await findings.getByRole("button", { name: "Edit Deadline" }).click();
  await expectAccessible(page, "Review (finding selected, editor open)");
  await findings.getByRole("button", { name: "Cancel" }).click();
  await findings.getByRole("button", { name: "+ Add what the client said on a call" }).click();
  await expectAccessible(page, "Review (add from a call)");

  await page.getByRole("button", { name: "Lock brief and continue" }).click();
  await expectAccessible(page, "Scope guard (empty)");
  await page.getByLabel("Client’s new message").fill(GUARD_MESSAGE);
  await page.getByRole("button", { name: "Check against the brief" }).click();
  await expect(page.getByRole("region", { name: "What this message asks for" })).toBeVisible();
  await expectAccessible(page, "Scope guard (results)");
});

test("marking up again asks before discarding edits", async ({ page }) => {
  await mockApi(page);
  await markUpBakery(page);
  const findings = page.getByRole("region", { name: "Findings" });

  // No edits: no question asked.
  await page.getByRole("button", { name: "Edit request" }).click();
  await page.getByRole("button", { name: "Mark up request" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Website" })).toBeVisible();

  // Relabel a finding, then try to mark up again.
  await findings.getByRole("button", { name: /^Unclear Deadline/ }).click();
  await findings.getByRole("button", { name: "Relabel Deadline" }).click();
  await findings.getByLabel("Label").selectOption("confirmed");
  await findings.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Edit request" }).click();
  await page.getByRole("button", { name: "Mark up request" }).click();

  const dialog = page.getByRole("dialog", { name: "Discard your changes?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep my changes" })).toBeFocused();
  await expectAccessible(page, "Discard dialog");

  // Escape keeps the edits; focus returns to the button that opened the dialog.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark up request" })).toBeFocused();
  await page.getByRole("button", { name: "Back to review" }).click();
  await expect(findings.getByText("Edited by you")).toBeVisible();

  // Confirming replaces the findings with a fresh analysis.
  await page.getByRole("button", { name: "Edit request" }).click();
  await page.getByRole("button", { name: "Mark up request" }).click();
  await dialog.getByRole("button", { name: "Discard and mark up again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Website" })).toBeVisible();
  await expect(findings.getByText("Edited by you")).toHaveCount(0);
});

test("the project name is used as the title on Review and Scope guard", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.getByLabel("Project name").fill("Bakery website");
  await page.getByRole("button", { name: "Bakery website" }).click();
  await page.getByRole("button", { name: "Mark up request" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bakery website" })).toBeVisible();
  await page.getByRole("button", { name: "Lock brief and continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bakery website" })).toBeVisible();
});

test("the questions' copy buttons sit on one line at 1440px", async ({ page }) => {
  await mockApi(page);
  await markUpBakery(page);
  const card = page.getByRole("region", { name: "Questions for the client" });
  const a = await card.getByRole("button", { name: "Copy questions" }).boundingBox();
  const b = await card.getByRole("button", { name: "Copy as WhatsApp message" }).boundingBox();
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
});
