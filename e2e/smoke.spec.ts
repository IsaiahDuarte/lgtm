import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { GAME_TITLE, openHeaderMenuItem } from "./v2-helpers";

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

/** Drives PR #1 to Prod via the single-spot Clicker Dock until passive income starts. */
async function driveFirstPullRequestToShip(page: Page): Promise<void> {
  const goal = page.locator(".hdr-goal");
  const dock = page.locator("button.dock-primary");
  const deadline = Date.now() + 35_000;

  while (Date.now() < deadline) {
    const title = (await goal.getAttribute("title")) ?? "";
    if (!title.startsWith("Bluefin v0.0")) return;
    if ((await dock.getAttribute("aria-disabled")) !== "true") await dock.click();
    await page.waitForTimeout(250);
  }
  await expect(goal).not.toHaveAttribute("title", /^Bluefin v0\.0/);
}

test("first-60-seconds playable loop, upgrade buy, chrome modals, theme toggle, and reload persistence", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const errors = attachErrorCollectors(page);
  await installCspWatcher(page);

  await page.goto("./");
  await expect(page).toHaveTitle(GAME_TITLE);
  await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /og-card\.png\?v=/,
  );
  const svgIconHref = await page
    .locator('head link[rel="icon"][type="image/svg+xml"]')
    .getAttribute("href");
  expect(svgIconHref).toBeTruthy();
  if (svgIconHref) {
    const svgRes = await request.get(new URL(svgIconHref, page.url()).href);
    expect(svgRes.status()).toBe(200);
  }
  const icoRes = await request.get(new URL("./favicon.ico", page.url()).href);
  expect(icoRes.status()).toBe(200);
  expect(icoRes.headers()["content-type"] ?? "").toMatch(/image\/(x-icon|vnd\.microsoft\.icon)/);
  const manifestRes = await request.get(new URL("./manifest.webmanifest", page.url()).href);
  expect(manifestRes.status()).toBe(200);
  const manifestJson: unknown = await manifestRes.json();
  const manifestIcons =
    typeof manifestJson === "object" && manifestJson !== null && "icons" in manifestJson
      ? Reflect.get(manifestJson, "icons")
      : [];
  expect(Array.isArray(manifestIcons) && manifestIcons.length).toBeGreaterThanOrEqual(4);
  if (Array.isArray(manifestIcons)) {
    for (const item of manifestIcons) {
      const src: unknown =
        typeof item === "object" && item !== null ? Reflect.get(item, "src") : "";
      expect(typeof src).toBe("string");
      if (typeof src === "string") {
        const iconRes = await request.get(new URL(src, page.url()).href);
        expect(iconRes.status(), `manifest icon ${src}`).toBe(200);
      }
    }
  }

  const layout = page.locator(".layout");
  await expect(layout).toBeVisible();
  await expect(layout).toHaveAttribute("data-app-target", "web");
  await expect(page.getByRole("main", { name: "LGTM playfield" })).toBeVisible();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    /default-src 'self'.*style-src 'self'/,
  );

  // 1. Space prompts → LGTM (+$ pop) → Commit & Open PR #1 → Conveyor ships to Prod
  const dock = page.locator("button.dock-primary.tactile-approve");
  await expect(dock).toHaveAccessibleName(/^Prompt/);
  await expect(dock.locator(".dock-fuel")).toBeVisible();
  await expect(page.locator(".pr-card .pr-card-badge")).toHaveText("PR #1");
  await expect(page.locator(".conveyor")).toHaveAttribute("data-idle", "true");

  await page.keyboard.press("Space");
  const lgtmBtn = page.getByRole("button", { name: /^LGTM/ });
  await expect(lgtmBtn).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("button.dock-secondary")).toHaveAccessibleName(/^Review \+XP/);
  await expect(page.getByRole("button", { name: /^AI Review/ })).toHaveCount(0);
  await expect(page.locator(".hunk-actions, .swipe-progress, .ghost-hand")).toHaveCount(0);

  await page.keyboard.press("Space");
  await expect(page.locator(".bal-amount")).not.toHaveText("$0");
  await expect(page.locator(".pr-card")).toHaveAttribute("data-ready", "true");

  await expect(dock).toHaveAccessibleName(/^Commit & Open PR #1/, { timeout: 5_000 });
  await dock.click();
  const conveyor = page.locator(".conveyor");
  await expect(conveyor).not.toHaveAttribute("data-idle", "true");
  await expect(conveyor.locator(".cv-station")).toHaveCount(5);
  await expect(conveyor).toBeHidden();
  await expect(conveyor.locator(".cv-stub")).toHaveAttribute("data-state", "moving");

  await driveFirstPullRequestToShip(page);

  await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Bluefin v0\.1/);
  await expect(page.locator(".bal-rate")).not.toHaveText("$0/min");
  await expect(page.locator(".bal-amount")).not.toHaveText("$0");
  await expect(page.locator(".product-preview")).toHaveCount(0);

  // 2. Open the full-height Upgrades view from the phone bar and buy Context Boost
  const nav = page.locator("nav.tabs.app-bar");
  const barQuickBuy = nav.locator(".bar-lead button.quick-buy");
  await expect(barQuickBuy).toBeVisible();
  const qbBox = await barQuickBuy.boundingBox();
  await expect(nav.locator('[data-view="code"]')).toHaveCount(0);
  const upgradesTab = nav.locator('button.tab.bar-btn[data-view="upgrades"]');
  await upgradesTab.click();
  const upgradesPane = page.locator(".pane-upgrades");
  await expect(upgradesPane).toHaveAttribute("data-open", "true");
  await expect(barQuickBuy).not.toBeVisible();
  const barBack = nav.locator(".bar-lead button.bar-back");
  await expect(barBack).toBeVisible();
  const backBox = await barBack.boundingBox();
  if (qbBox && backBox) {
    expect(Math.abs(backBox.x - qbBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(backBox.y - qbBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(backBox.width - qbBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(backBox.height - qbBox.height)).toBeLessThanOrEqual(1);
  }
  await expect(upgradesPane.locator("button.buy-all")).toBeVisible();

  const contextBoostRow = upgradesPane.locator("li.upg", { hasText: "Context Boost" });
  await expect(contextBoostRow).toBeVisible();
  await expect(contextBoostRow).toHaveAttribute("data-afford", "yes");
  const balanceBeforeBuy = await page.locator(".bal-amount").textContent();
  await contextBoostRow.locator("button.upg-card[data-upgrade-id]").click();

  await expect(contextBoostRow.locator(".upg-lv")).toHaveText("1/15");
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

  // 3. Open Squawk: unified unread-first feed with Mark all read header; Esc returns to Code
  await nav.locator('button.tab.bar-btn[data-view="squawk"]').click();
  const squawkPane = page.locator(".pane-squawk");
  await expect(squawkPane).toHaveAttribute("data-open", "true");
  await expect(squawkPane.locator(".sq-tabs")).toHaveCount(0);
  await expect(squawkPane.locator(".sq-filters")).toHaveCount(0);
  await expect(squawkPane.locator(".sq-feed-head")).toBeVisible();
  await expect(squawkPane.locator(".sq-feed-head .sq-new-count")).toContainText("new");
  const markRead = squawkPane.locator(".sq-feed-head button.sq-mark-read");
  await expect(markRead).toHaveText("Mark all read");
  await markRead.click();
  await expect(squawkPane.locator(".sq-feed-head")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");

  // 4. Open Settings via ⚙ header menu, toggle dark → light → dark, close cleanly
  await openHeaderMenuItem(page, "Settings");
  const settingsDialog = page.locator("dialog.settings-modal");
  await expect(settingsDialog).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await settingsDialog.getByRole("button", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f7f8f9");
  await settingsDialog.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#121317");
  await settingsDialog.getByRole("button", { name: "Close settings" }).click();
  await expect(settingsDialog).not.toBeVisible();

  // 5. Reload and verify autosaved progress + users > 0 persist cleanly (pagehide flushes save)
  await page.reload();
  await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Bluefin v0\.1/);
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
  ).toHaveText("1/15");

  expect(await readCspViolations(page)).toEqual([]);
  expect(errors).toEqual([]);
});
