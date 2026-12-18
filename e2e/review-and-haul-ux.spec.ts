/**
 * E2E verification for the V4 F3-A single Review verb (LGTM + Review → hunt mode → line miss /
 * Looks clean), Rico's Haul-style bottom Quick-Buy bar (hidden when phone Upgrades sheet opens),
 * and the always-visible full-width Buy max Upgrades panel on phone and desktop.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { serializeSave } from "../src/core/save/save-codec";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, xp } from "../src/core/units";
import { withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function bootWithState(
  page: Page,
  state: GameState,
  width: number,
  height: number,
): Promise<readonly string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  await page.addInitScript(
    (raw) => {
      window.localStorage.setItem("lgtm:save:slot-1", raw);
      window.localStorage.setItem(
        "lgtm:prefs:v1",
        JSON.stringify({
          theme: "dark",
          textScale: "normal",
          reducedMotion: true,
          uncensoredChat: false,
          keyboardVolume: 0,
          sfxVolume: 0,
          haptics: false,
          activeSlot: 1,
        }),
      );
    },
    serializeSave(state, Date.now()),
  );
  await page.setViewportSize({ width, height });
  await page.goto("./");
  await expect(page.locator(".layout")).toBeVisible();
  return errors;
}

async function readBox(page: Page, selector: string): Promise<Rect> {
  const box = await page.locator(selector).boundingBox();
  expect(box, `${selector} boundingBox`).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

function expectDisjoint(a: Rect, b: Rect, label: string): void {
  const eps = 0.5;
  const separated =
    a.x + a.width <= b.x + eps ||
    b.x + b.width <= a.x + eps ||
    a.y + a.height <= b.y + eps ||
    b.y + b.height <= a.y + eps;
  expect(separated, `${label} must not overlap`).toBe(true);
}

async function expectNoHorizontalOverflow(page: Page, width: number): Promise<void> {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(width);
}

test("F3-A single Review verb: hunt mode, direct line miss flash, and Looks clean", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(12) },
  });
  const errors = await bootWithState(page, seeded, 390, 844);

  // Prompt a hunk and verify LGTM + Review (no AI Review, no stat soup)
  const primary = page.locator("button.dock-primary");
  const secondary = page.locator("button.dock-secondary");
  await primary.click();
  await expect(primary.locator(".dock-lbl")).toHaveText("LGTM", { timeout: 10_000 });
  await expect(primary.locator(".dock-reward")).toHaveText("+$2");
  await expect(primary.locator(".dock-sub")).toBeHidden();
  await expect(secondary).toBeVisible();
  await expect(secondary.locator(".dock-lbl")).toHaveText("Review");
  await expect(secondary.locator(".dock-reward")).toHaveText("+XP");
  await expect(page.getByRole("button", { name: /^AI Review/ })).toHaveCount(0);

  await expectNoHorizontalOverflow(page, 390);
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "v1-review-and-quickbuy-390x844.png"),
  });

  // Press Review: enters hunt mode (Looks clean + tappable lines + Reviewing chip)
  await secondary.click();
  await expect(primary.locator(".dock-lbl")).toHaveText("Looks clean");
  await expect(primary.locator(".dock-reward")).toHaveText("+XP");
  await expect(page.locator(".dock-hint")).toHaveText("Tap the buggy line");
  await expect(secondary).toBeHidden();
  await expect(page.locator(".hunk.is-active .chip-info")).toContainText("Reviewing");

  // Tap a clean context line: flashes .is-miss and updates floating feedback note
  const activeHunk = page.locator(".hunk.is-active");
  const cleanLine = activeHunk.locator("button.ln.context").first();
  await expect(cleanLine).toBeVisible();
  const lineNumber = ((await cleanLine.locator(".no").textContent()) ?? "").trim();
  await cleanLine.click();
  await expect(cleanLine).toHaveClass(/\bis-miss\b/);
  await expect(page.locator(".editor-float")).toHaveText(
    `Line ${lineNumber} looks fine — tap another line`,
  );

  // Press Looks clean: resolves the review cleanly
  await primary.click();
  await expect(page.locator(".editor-float")).toHaveText(
    /^(Code clean · \+\d+ XP|Missed a bug — it may bounce in CI)$/,
  );
  expect(errors).toEqual([]);
});

for (const [width, height] of [
  [390, 844],
  [360, 800],
] as const) {
  const size = `${String(width)}x${String(height)}`;

  test(`Haul-style Next Upgrade quick-buy fits cleanly and buys on Code screen (${size})`, async ({
    page,
  }) => {
    const base = createInitialState(2026);
    const seeded = withTipsDismissed({
      ...base,
      currencies: { ...base.currencies, dollars: dollars(25) },
    });
    const errors = await bootWithState(page, seeded, width, height);

    const layout = page.locator(".layout");
    await expect(layout).toHaveAttribute("data-view", "code");
    const quickBuy = page.locator("nav.tabs.app-bar button.quick-buy");
    await expect(quickBuy).toBeVisible();
    await expect(quickBuy).toHaveAttribute("data-afford", "true");
    await expect(quickBuy.locator(".qb-cue")).toHaveText("Buy");

    const qbBox = await readBox(page, "nav.tabs.app-bar button.quick-buy");
    const qbNameBox = await readBox(page, "nav.tabs.app-bar button.quick-buy .qb-name");
    const qbMetaBox = await readBox(page, "nav.tabs.app-bar button.quick-buy .qb-meta");
    const qbCueBox = await readBox(page, "nav.tabs.app-bar button.quick-buy .qb-cue");
    const upgBtnBox = await readBox(page, 'nav.tabs.app-bar button.bar-btn[data-view="upgrades"]');
    const sqBtnBox = await readBox(page, 'nav.tabs.app-bar button.bar-btn[data-view="squawk"]');

    expectDisjoint(qbNameBox, qbCueBox, "quick-buy name vs cue");
    expectDisjoint(qbMetaBox, qbCueBox, "quick-buy meta vs cue");
    expectDisjoint(qbNameBox, qbMetaBox, "quick-buy name vs meta");
    expectDisjoint(qbBox, upgBtnBox, "quick-buy vs Upgrades bar button");
    expectDisjoint(qbBox, sqBtnBox, "quick-buy vs Squawk bar button");
    expectDisjoint(upgBtnBox, sqBtnBox, "Upgrades vs Squawk bar button");
    expect(sqBtnBox.x + sqBtnBox.width).toBeLessThanOrEqual(width + 0.5);
    await expectNoHorizontalOverflow(page, width);

    // Tap quick-buy: purchases directly without leaving Code screen
    const balanceBefore = await page.locator(".bal-amount").textContent();
    await quickBuy.click();
    await expect(layout).toHaveAttribute("data-view", "code");
    await expect(page.locator(".side")).toBeHidden();
    await expect(page.locator(".bal-amount")).not.toHaveText(balanceBefore ?? "");

    // Open Upgrades: Quick-Buy hides while Upgrades sheet is open, Context Boost is 1/15
    await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
    await expect(quickBuy).toBeHidden();
    await expect(
      page.locator(
        '.pane-upgrades li.upg button.upg-card[data-upgrade-id="context_boost"] .upg-lv',
      ),
    ).toHaveText("1/15");
    expect(errors).toEqual([]);
  });
}

test("Upgrades menu renders always-visible Buy max, explainer, and full-row cards on phone", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(40), xp: xp(30) },
  });
  const errors = await bootWithState(page, seeded, 390, 844);

  const upgradesBtn = page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]');
  await upgradesBtn.click();
  const pane = page.locator(".pane-upgrades");
  await expect(pane).toHaveAttribute("data-open", "true");
  await expect(page.locator("nav.tabs.app-bar button.quick-buy")).toBeHidden();
  await expect(pane.locator(".quick-buy")).toHaveCount(0);
  await expect(pane.locator("button.buy-all")).toBeVisible();
  await expect(pane.locator("button.buy-all")).toHaveClass(/\btactile-gold\b/);
  await expect(pane.locator(".upg-explainer")).toHaveText(
    "Spend $ on faster AI, bigger token cap & auto-shipping",
  );
  const cards = pane.locator("li.upg button.upg-card[data-upgrade-id]");
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  await expect(cards.first()).toBeVisible();
  await expectNoHorizontalOverflow(page, 390);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v1-upgrades-sheet-390x844.png") });

  await upgradesBtn.click();
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");
  await expect(page.locator(".side")).toBeHidden();
  expect(errors).toEqual([]);
});

test("Upgrades panel renders cleanly in desktop 2-pane side column (1280x800)", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(40), xp: xp(30) },
  });
  const errors = await bootWithState(page, seeded, 1280, 800);

  const pane = page.locator(".pane-upgrades");
  await expect(pane).toHaveAttribute("data-open", "true");
  await expect(pane.locator("button.buy-all")).toBeVisible();
  await expect(pane.locator("button.buy-all")).toHaveClass(/\btactile-gold\b/);
  await expect(pane.locator(".upg-explainer")).toBeVisible();
  const cards = pane.locator("li.upg button.upg-card[data-upgrade-id]");
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  await expect(cards.first()).toBeVisible();
  await expectNoHorizontalOverflow(page, 1280);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v1-upgrades-desktop-1280x800.png") });
  expect(errors).toEqual([]);
});
