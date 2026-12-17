import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

function attachErrorCollectors(page: Page): readonly string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function installCspWatcher(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const bag: string[] = [];
    Object.defineProperty(window, "__lgtmCspViolations", { value: bag, configurable: true });
    document.addEventListener("securitypolicyviolation", (event) => {
      bag.push(`${event.violatedDirective}: ${event.blockedURI || "inline"}`);
    });
  });
}

async function readCspViolations(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const raw: unknown = Reflect.get(window, "__lgtmCspViolations");
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
  });
}

/** Every core-loop click lands on the same dock button (Commit & Open PR, Merge, Fix …). */
async function driveFirstPullRequestToShip(page: Page): Promise<void> {
  const version = page.locator(".hdr-version");
  const dock = page.locator("button.dock-primary");
  const deadline = Date.now() + 35_000;

  while (Date.now() < deadline) {
    const text = (await version.textContent())?.trim() ?? "";
    if (text !== "Bluefin v0.0") return;
    if ((await dock.getAttribute("aria-disabled")) !== "true") await dock.click();
    await page.waitForTimeout(250);
  }
  await expect(version).not.toHaveText("Bluefin v0.0");
}

test("first-60-seconds playable loop, upgrade buy, chrome modals, theme toggle, and reload persistence", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = attachErrorCollectors(page);
  await installCspWatcher(page);

  await page.goto("./");

  const layout = page.locator(".layout");
  await expect(layout).toBeVisible();
  await expect(layout).toHaveAttribute("data-app-target", "web");
  await expect(page.getByRole("main", { name: "LGTM playfield" })).toBeVisible();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    /default-src 'self'.*style-src 'self'/,
  );

  // 1. Space prompts → LGTM (+$ pop) → one-click Commit & Open PR → ship Ticket #1, all from the dock
  const dock = page.locator("button.dock-primary");
  await expect(dock).toHaveAccessibleName(/^Prompt Code/);
  await page.keyboard.press("Space");
  const lgtmBtn = page.getByRole("button", { name: /^LGTM/ });
  await expect(lgtmBtn).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".hunk-actions, .swipe-progress, .ghost-hand")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(page.locator(".bal-amount")).not.toHaveText("$0");

  await expect(dock).toHaveAccessibleName(/^Commit & Open PR/, { timeout: 5_000 });
  await dock.click();
  const strip = page.locator(".pr-strip");
  await expect(strip).toBeVisible();
  await expect(strip.locator(".pr-heading")).toHaveText(/^(Shipping )?PR #1/);

  await driveFirstPullRequestToShip(page);

  await expect(page.locator(".hdr-version")).toHaveText("Bluefin v0.1");
  await expect(page.locator(".bal-rate")).not.toHaveText("$0/min");
  await expect(page.locator(".bal-amount")).not.toHaveText("$0");

  // 2. Open the full-height Upgrades view from the phone bar and buy Context Boost (full-row card)
  const nav = page.locator("nav.tabs.app-bar");
  await expect(nav.locator("button.quick-buy")).toBeVisible();
  await expect(nav.locator('[data-view="code"]')).toHaveCount(0);
  const upgradesTab = nav.locator('button.tab.bar-btn[data-view="upgrades"]');
  await upgradesTab.click();
  const upgradesPane = page.locator(".pane-upgrades");
  await expect(upgradesPane).toHaveAttribute("data-open", "true");

  const contextBoostRow = upgradesPane.locator("li.upg", { hasText: "Context Boost" });
  await expect(contextBoostRow).toBeVisible();
  await expect(contextBoostRow).toHaveAttribute("data-afford", "yes");
  const balanceBeforeBuy = await page.locator(".bal-amount").textContent();
  await contextBoostRow.locator("button.upg-card[data-upgrade-id]").click();

  await expect(contextBoostRow.locator(".upg-lv")).toHaveText("Lv 1/15");
  await expect(page.locator(".bal-amount")).not.toHaveText(balanceBeforeBuy ?? "");
  // Tapping the active bar button returns to Code (same as ✕ / Esc)
  await upgradesTab.click();
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");
  await expect(page.locator(".side")).toBeHidden();

  // Re-open and close with ✕ ("Back to code")
  await upgradesTab.click();
  await expect(upgradesPane).toHaveAttribute("data-open", "true");
  await page.getByRole("button", { name: "Back to code" }).click();
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");
  await expect(page.locator(".side")).toBeHidden();

  // 3. Open Squawk: unified unread-first stream (no top channel tabs); Esc returns to Code
  await nav.locator('button.tab.bar-btn[data-view="squawk"]').click();
  const squawkPane = page.locator(".pane-squawk");
  await expect(squawkPane).toHaveAttribute("data-open", "true");
  await expect(squawkPane.locator(".sq-tabs")).toHaveCount(0);
  await expect(squawkPane.locator('.sq-filters .sq-filter[aria-pressed="true"]')).toContainText(
    "Unread",
  );
  await expect(squawkPane.getByRole("button", { name: "Mark all read" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");

  // 4. Open Settings dialog, toggle dark → light → dark, close cleanly
  await page.getByRole("button", { name: "Settings" }).click();
  const settingsDialog = page.locator("dialog.settings-modal");
  await expect(settingsDialog).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await settingsDialog.getByRole("button", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await settingsDialog.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await settingsDialog.getByRole("button", { name: "Close settings" }).click();
  await expect(settingsDialog).not.toBeVisible();

  // 5. Reload and verify autosaved progress + users > 0 persist cleanly (pagehide flushes save)
  await page.reload();
  await expect(page.locator(".hdr-version")).toHaveText("Bluefin v0.1");
  await expect(page.locator(".bal-rate")).not.toHaveText("$0/min");
  const savedUsers = await page.evaluate(() => {
    const raw = window.localStorage.getItem("lgtm:save:slot-1");
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || !("state" in parsed)) return 0;
    const state: unknown = Reflect.get(parsed, "state");
    if (typeof state !== "object" || state === null) return 0;
    const product: unknown = Reflect.get(state, "product");
    if (typeof product !== "object" || product === null) return 0;
    const users: unknown = Reflect.get(product, "users");
    return typeof users === "number" ? users : 0;
  });
  expect(savedUsers).toBeGreaterThan(0);

  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await expect(
    page.locator(".pane-upgrades li.upg", { hasText: "Context Boost" }).locator(".upg-lv"),
  ).toHaveText("Lv 1/15");

  expect(await readCspViolations(page)).toEqual([]);
  expect(errors).toEqual([]);
});
