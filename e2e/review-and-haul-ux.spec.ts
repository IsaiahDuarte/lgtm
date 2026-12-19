/**
 * E2E verification for V4.2 line-by-line Review (LGTM cash vs Review +XP -1 ◆, zero clickable
 * code buttons, Review N/M progress key), Rico's Haul-style bottom Quick-Buy bar (hidden when
 * phone Upgrades sheet opens), and the always-visible full-width Buy max Upgrades panel.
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

test("V4.2 line-by-line Review: no clickable code lines, R steps Review N/M, completes for +XP ($0 cash)", async ({
  page,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(12) },
  });
  const errors = await bootWithState(page, seeded, 390, 844);

  // Prompt a hunk and verify LGTM +$X (Instant cash) + Review +XP (-1 ◆), zero line buttons
  const primary = page.locator("button.dock-primary");
  const secondary = page.locator("button.dock-secondary");
  await primary.click();
  await expect(primary.locator(".dock-lbl")).toHaveText("LGTM", { timeout: 10_000 });
  await expect(primary.locator(".dock-reward")).toHaveText(/^\+\$\d+/);
  await expect(primary.locator(".dock-sub")).toHaveText("Instant cash");
  await expect(secondary).toBeVisible();
  await expect(secondary.locator(".dock-lbl")).toHaveText("Review");
  await expect(secondary.locator(".dock-reward")).toHaveText("+XP");
  await expect(secondary.locator(".dock-sub")).toHaveText("-1 ◆");
  await expect(page.getByRole("button", { name: /^AI Review/ })).toHaveCount(0);

  const activeHunk = page.locator(".hunk.is-active");
  await expect(activeHunk.locator("button")).toHaveCount(0);
  const totalLines = await activeHunk.locator(".ln").count();
  expect(totalLines).toBeGreaterThanOrEqual(2);

  await expectNoHorizontalOverflow(page, 390);
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "v1-review-and-quickbuy-390x844.png"),
  });

  const balanceBefore = await page.locator(".bal-amount").textContent();

  // Press R to start line-by-line review: LGTM stays left, Review N/M stays right (no button swap)
  const beforePrimaryBox = await primary.boundingBox();
  const beforeSecondaryBox = await secondary.boundingBox();
  expect(beforePrimaryBox).not.toBeNull();
  expect(beforeSecondaryBox).not.toBeNull();
  expect(beforePrimaryBox?.x ?? 0).toBeLessThan(beforeSecondaryBox?.x ?? 0);

  await page.keyboard.press("r");
  await expect(primary.locator(".dock-lbl")).toHaveText("LGTM");
  await expect(primary.locator(".dock-sub")).toHaveText("Ship the rest");
  await expect(secondary).toBeVisible();
  await expect(secondary.locator(".dock-lbl")).toHaveText(/^Review \d+\/\d+$/);
  await expect(secondary.locator(".dock-reward")).toHaveText("+XP");
  await expect(secondary).toHaveAttribute("data-progress", "true");
  await expect(page.locator(".dock-hint")).toHaveCount(0);
  await expect(activeHunk.locator(".chip-reviewing")).toContainText("Reviewing");
  await expect(activeHunk.locator("button")).toHaveCount(0);

  const afterPrimaryBox = await primary.boundingBox();
  const afterSecondaryBox = await secondary.boundingBox();
  expect(afterPrimaryBox?.x ?? 0).toBeLessThan(afterSecondaryBox?.x ?? 0);

  const checkedAfterFirst = await activeHunk.locator('.ln[data-checked="true"]').count();
  expect(checkedAfterFirst).toBeGreaterThanOrEqual(1);
  await expect(activeHunk.locator('.ln[data-scanning-line="true"]')).toHaveCount(1);

  // Tap Review (right side) again to step line 2 and confirm checked count advances
  await secondary.click();
  if ((await secondary.getAttribute("data-focus")) === "reviewing") {
    const checkedAfterSecond = await activeHunk.locator('.ln[data-checked="true"]').count();
    expect(checkedAfterSecond).toBeGreaterThan(checkedAfterFirst);
    await expect(activeHunk.locator('.ln[data-scanning-line="true"]')).toHaveCount(1);
  }

  // Step remaining lines on the right-side Review key until review finishes clean or catches a bug
  for (let stepIdx = 0; stepIdx < totalLines + 2; stepIdx += 1) {
    if ((await secondary.getAttribute("data-focus")) !== "reviewing") break;
    await secondary.click();
  }
  await expect(secondary).toBeHidden();
  await expect(page.locator(".editor-float")).toHaveText(
    /^(Code clean|Bug caught & fixed: .+) · \+\d+ XP$/,
  );
  // Review pays +XP and $0 cash (balance stays unchanged with 0 passive $/sec)
  await expect(page.locator(".bal-amount")).toHaveText(balanceBefore ?? "$12");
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

    // Open Upgrades: Quick-Buy swaps for Back-to-Code while Upgrades sheet is open, Context Boost is 1/15
    await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
    await expect(quickBuy).not.toBeVisible();
    await expect(page.locator("nav.tabs.app-bar button.bar-back")).toBeVisible();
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
    "Spend $ on faster AI, bigger token cap & auto\u2011shipping",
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
