/**
 * V3/V4 UI Polish, Always-Visible Buy max Zero-Shift, Timed Challenges, Calm Squawk Peeks,
 * and WCAG 2.1 AA Playwright Regression Suite.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, lessons, seconds, tokens, xp } from "../src/core/units";
import {
  assertZeroOverflow,
  bootV2,
  mockLeaderboardApi,
  openHeaderMenuItem,
  withTipsDismissed,
} from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function drivePrToShip(page: Page): Promise<void> {
  const goal = page.locator(".hdr-goal");
  const dock = page.locator("button.dock-primary");
  const start = (await goal.getAttribute("title")) ?? "";
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (((await goal.getAttribute("title")) ?? "") !== start) return;
    if ((await dock.getAttribute("aria-disabled")) !== "true") await dock.click();
    await page.waitForTimeout(200);
  }
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`zero UI jump on buying last affordable upgrade (${String(width)}x${String(height)})`, async ({
    page,
  }) => {
    const base = createInitialState(2026);
    const seeded = withTipsDismissed({
      ...base,
      currencies: { ...base.currencies, dollars: dollars(10), xp: xp(20), lessons: lessons(2) },
    });
    const watch = await bootV2(page, { state: seeded, width, height });
    if (width < 960) {
      await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
    }
    const pane = page.locator(".pane-upgrades");
    const firstSaving = pane.locator('li.upg[data-afford="no"] button.upg-card').first();
    const savingId = (await firstSaving.getAttribute("data-upgrade-id")) ?? "";
    expect(savingId).not.toBe("");
    const beforeBox = await firstSaving.boundingBox();
    expect(beforeBox).not.toBeNull();

    await pane.locator('li.upg[data-afford="yes"] button.upg-card').first().click();
    await expect(pane.locator('li.upg[data-afford="yes"]')).toHaveCount(0);
    const afterBox = await pane
      .locator(`button.upg-card[data-upgrade-id="${savingId}"]`)
      .boundingBox();
    expect(afterBox).not.toBeNull();
    if (beforeBox && afterBox) expect(Math.abs(afterBox.y - beforeBox.y)).toBeLessThanOrEqual(2);
    expect(watch.errors).toEqual([]);
  });
}

test("Always-visible Buy max zero-shift, tactile-gold toggle, and locked quick-buy height", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(28), xp: xp(1) },
    upgrades: { ...base.upgrades, tools: { ...base.upgrades.tools, plus_plan: 1 } },
  });
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  const qb = page.locator("nav.tabs.app-bar button.quick-buy");
  await expect(qb).toHaveAttribute("data-afford", "true");
  const qbBefore = await qb.boundingBox();
  expect(qbBefore).not.toBeNull();

  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await expect(qb).toBeHidden();
  const pane = page.locator(".pane-upgrades");
  const buyAll = pane.locator("button.buy-all");
  await expect(buyAll).toBeVisible();
  await expect(buyAll).toBeEnabled();
  await expect(buyAll).toHaveClass(/\btactile-gold\b/);
  await expect(buyAll).toContainText("Buy max");

  const activeTab = pane.locator('.cur-tab[aria-selected="true"]');
  const tabBorders = await activeTab.evaluate((node) => {
    const s = window.getComputedStyle(node);
    return { top: s.borderTopColor, bottom: s.borderBottomColor };
  });
  expect(tabBorders.top).not.toBe("rgba(0, 0, 0, 0)");
  expect(tabBorders.bottom).toBe(tabBorders.top);

  const firstSaving = pane.locator('li.upg[data-afford="no"] button.upg-card').first();
  const savingId = (await firstSaving.getAttribute("data-upgrade-id")) ?? "";
  const savingBefore = await firstSaving.boundingBox();
  await buyAll.click();
  // Always-visible Buy max stays mounted and becomes disabled with zero layout shift
  await expect(buyAll).toBeVisible();
  await expect(buyAll).toBeDisabled();
  await expect(buyAll).not.toHaveClass(/\btactile-gold\b/);
  const savingAfter = await pane
    .locator(`button.upg-card[data-upgrade-id="${savingId}"]`)
    .boundingBox();
  if (savingBefore && savingAfter) {
    expect(Math.abs(savingAfter.y - savingBefore.y)).toBeLessThanOrEqual(2);
  }

  await page.getByRole("button", { name: "Back to code" }).click();
  await expect(qb).toBeVisible();
  await expect(qb).not.toHaveAttribute("data-afford", "true");
  const qbAfter = await qb.boundingBox();
  expect(qbAfter).not.toBeNull();
  if (qbBefore && qbAfter) expect(Math.abs(qbAfter.height - qbBefore.height)).toBe(0);
  expect(watch.errors).toEqual([]);
});

test("Squawk empty ticker shows clean prompt when no messages exist", async ({ page }) => {
  const base = createInitialState(2026);
  const emptyChannels = Object.fromEntries(
    Object.entries(base.squawk.channels).map(([id, ch]) => [
      id,
      { ...ch, unreadCount: 0, mentionCount: 0, messages: [] },
    ]),
  );
  const seeded = withTipsDismissed({
    ...base,
    story: { ...base.story, firedBeatIds: ["game_start"] },
    squawk: { ...base.squawk, channels: emptyChannels },
  });
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]').click();
  const pane = page.locator(".pane-squawk");
  await expect(pane.locator(".sq-filters")).toHaveCount(0);
  await expect(pane.locator(".sq-empty")).toHaveText(
    "No messages yet — ship a PR to get the team talking.",
  );
  expect(watch.errors).toEqual([]);
});

test("Timed DM challenge banner lifecycle and calm Squawk peek auto-dismiss", async ({ page }) => {
  test.setTimeout(60_000);
  const base = createInitialState(2026);
  const withDm: GameState = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, tokens: tokens(20) },
    squawk: {
      ...base.squawk,
      pendingDmDecision: {
        id: "dm-eod-1",
        kind: "eod_demo",
        sender: "dana",
        lineId: "sq-act1-welcome-general",
        acceptLabel: "Ship it",
        declineLabel: "Pass",
        createdAtSec: seconds(10),
      },
    },
  });
  const watch = await bootV2(page, { state: withDm, width: 390, height: 844 });

  await page.locator(".notice.is-dm").getByRole("button", { name: "Ship it" }).click();
  const chal = page.locator("section.notice-slot .notice.is-challenge");
  await expect(chal).toBeVisible();
  await expect(chal.locator(".challenge-goal")).toHaveText("CEO Demo: Ship 1 PR");
  await expect(chal.locator(".notice-timer")).toHaveText(/\d:\d\d left/);
  await expect(chal.locator(".challenge-reward")).toContainText("+$");
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v3-challenge-banner-390x844.png") });

  await drivePrToShip(page);
  const okToast = page.locator("section.notice-slot .notice.is-toast-ok");
  await expect(okToast).toBeVisible({ timeout: 10_000 });
  await expect(okToast).toContainText("Goal met!");
  expect(watch.errors).toEqual([]);
});

test("Calm 1-line Squawk Comedy Ticker renders incoming message and opens Squawk", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const msg = {
    id: "msg-ticker-1",
    sender: "dana" as const,
    lineId: "sq-act1-welcome-general",
    createdAtSec: seconds(50),
    reactions: {},
  };
  const general = { unreadCount: 1, mentionCount: 0, messages: [msg] };
  const withTicker: GameState = withTipsDismissed({
    ...base,
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    squawk: { ...base.squawk, channels: { ...base.squawk.channels, general } },
  });
  const watch = await bootV2(page, { state: withTicker, width: 390, height: 844 });
  const ticker = page.locator("button.sq-ticker");
  await expect(ticker).toBeVisible();
  await expect(ticker.locator(".sq-ticker-who")).toHaveText("Dana Okafor");
  await expect(ticker.locator(".sq-ticker-ch")).toHaveText("#general");
  await expect(ticker.locator(".sq-ticker-msg")).not.toHaveText("");
  await expect(page.locator("section.notice-slot .notice.is-peek")).toHaveCount(0);
  await assertZeroOverflow(page, 390, 844);
  await ticker.click();
  await expect(page.locator('.layout[data-view="squawk"]')).toBeVisible();
  await expect(page.locator(".pane-squawk .sq-pane")).toBeVisible();
  expect(watch.errors).toEqual([]);
});

test("WCAG 2.1 AA: skip link, DOM order, tablist/tabpanel, markup, shortcuts toggle, and contrast", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(30), xp: xp(20), lessons: lessons(2) },
  });
  const watch = await bootV2(page, { state: seeded, width: 1280, height: 800 });

  await page.keyboard.press("Tab");
  const skip = page.locator("a.skip-link");
  await expect(skip).toBeFocused();
  expect((await skip.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);

  const mainBeforeSide = await page.evaluate(() => {
    const main = document.querySelector("main#main-playfield");
    const side = document.querySelector("aside.side");
    return Boolean(main && side && main.compareDocumentPosition(side) & 4);
  });
  expect(mainBeforeSide).toBe(true);

  const toolsTab = page.locator('.cur-tabs[role="tablist"] #upg-tab-tools');
  await expect(toolsTab).toHaveAttribute("aria-controls", "upg-tabpanel");
  await expect(page.locator('#upg-tabpanel[role="tabpanel"]')).toHaveAttribute(
    "aria-labelledby",
    "upg-tab-tools",
  );
  await toolsTab.focus();
  await page.keyboard.press("End");
  await expect(page.locator("#upg-tab-practices")).toBeFocused();
  await expect(page.locator("#upg-tabpanel")).toHaveAttribute(
    "aria-labelledby",
    "upg-tab-practices",
  );

  await openHeaderMenuItem(page, "Settings");
  const settings = page.locator("dialog.settings-modal");
  await settings.locator("#set-tab-saves").click();
  await expect(settings.locator("ul.slot-list > input")).toHaveCount(0);
  await settings.locator("#set-tab-play").click();
  const kbdSwitch = settings.getByRole("switch", { name: "Keyboard shortcuts" });
  await expect(kbdSwitch).toHaveAttribute("aria-checked", "true");
  await kbdSwitch.click();
  await expect(kbdSwitch).toHaveAttribute("aria-checked", "false");
  await settings.getByRole("button", { name: "Close settings" }).click();
  await page.keyboard.press("?");
  await expect(page.locator("dialog.help-modal")).toBeHidden();

  await page.locator("button.hdr-goal").click();
  await page
    .locator(".pane-career .career-panel")
    .getByRole("tab", { name: /Leaders/ })
    .click();
  const contrast = await page.evaluate(() => {
    const parse = (raw: string) => (raw.match(/[\d.]+/g) ?? []).map(Number);
    const lum = (r: number, g: number, b: number) =>
      [r, g, b].reduce((acc, v, i) => {
        const s = v / 255;
        const lin = s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        return acc + lin * ([0.2126, 0.7152, 0.0722][i] ?? 0);
      }, 0);
    const ratio = (c1: readonly number[], c2: readonly number[]) => {
      const [l1, l2] = [
        lum(c1[0] ?? 0, c1[1] ?? 0, c1[2] ?? 0),
        lum(c2[0] ?? 0, c2[1] ?? 0, c2[2] ?? 0),
      ];
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const input = document.querySelector("#lb-handle-input");
    if (!input) return { borderRatio: 0, textRatio: 0 };
    const st = window.getComputedStyle(input);
    const bg = parse(st.backgroundColor);
    const bd = parse(/rgba?\([^)]+\)/.exec(st.boxShadow)?.[0] ?? "rgb(0,0,0)");
    const a = bd[3] ?? 1;
    const blended = [0, 1, 2].map((i) => (bd[i] ?? 0) * a + (bg[i] ?? 0) * (1 - a));
    return { borderRatio: ratio(blended, bg), textRatio: ratio(parse(st.color), bg) };
  });
  expect(contrast.borderRatio).toBeGreaterThanOrEqual(3.0);
  expect(contrast.textRatio).toBeGreaterThanOrEqual(4.5);
  expect(watch.errors).toEqual([]);
});
