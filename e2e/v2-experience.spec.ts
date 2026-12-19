/**
 * V4 Tactile Terminal experience E2E suite: desktop 2-pane shell, PR Card + Review hunt,
 * unified Squawk feed, Career modal, First-Run Hints, and `?` Help modal.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { ACT1_MILESTONES } from "../src/core/content/milestones";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, tokens } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import {
  assertModalHeadSingleRow,
  assertZeroOverflow,
  bootV2,
  buildDesktopWorkbenchState,
  buildSquawkDecisionState,
  buildZeroTokenState,
  mockLeaderboardApi,
  openHeaderMenuItem,
  withTipsDismissed,
} from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

test("1280x800 2-Pane Desktop Shell fits 100dvh with clickable ⚙ menu above .side", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    hasTouch: false,
  });
  const page = await context.newPage();
  const watch = await bootV2(page, {
    state: buildDesktopWorkbenchState(),
    width: 1280,
    height: 800,
  });
  await expect(page.locator(".toast")).toHaveCount(0);
  await expect(page.locator(".ops-rail")).toHaveCount(0);

  const hdr = page.locator(".layout > header.hdr");
  await expect(hdr).toBeVisible();
  const hdrBox = await hdr.boundingBox();
  expect(hdrBox).not.toBeNull();
  if (hdrBox) {
    expect(hdrBox.width).toBeCloseTo(1280, 0);
    expect(hdrBox.height).toBeLessThanOrEqual(58);
  }
  await expect(hdr.locator(".hdr-goal")).toBeVisible();
  await expect(page.locator(".side .side-tabs")).toBeVisible();
  await expect(page.locator(".side .pane-upgrades")).toHaveAttribute("data-open", "true");
  await expect(page.locator(".conveyor")).not.toHaveAttribute("data-idle", "true");
  await expect(page.locator(".conveyor")).toBeHidden();

  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await assertZeroOverflow(page, 1280, 800);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-desktop-workbench-1280x800.png") });

  // Verify ⚙ menu pops above .side and opens Settings
  await openHeaderMenuItem(page, "Settings");
  await expect(page.locator("dialog.settings-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.settings-modal")).toBeHidden();

  expect(watch.errors).toEqual([]);
  await context.close();
});

test("PR Card blocks, model quote, V4.2 line-by-line Review, and 0-token fuel gauge", async ({
  page,
  browser,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(15), tokens: tokens(10) },
    stats: {
      ...base.stats,
      ticketsShipped: 1,
      careerTicketsShipped: 1,
      achievedMilestones: ACT1_MILESTONES.map((m) => m.id),
    },
    achievements: ["button_is_blue"],
  });
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  await expect(page.locator(".pr-card .pr-card-badge")).toHaveText("PR #1");
  expect(await page.locator(".pr-tray .pr-block").count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".pr-card-count")).toBeVisible();
  await expect(page.locator(".pr-card-payout")).toBeHidden();

  const dock = page.locator("button.dock-primary");
  await expect(dock.locator(".dock-fuel")).toBeVisible();
  await dock.click();

  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".hunk.is-active .hunk-prompt-line")).toBeVisible();
  await expect(page.locator(".hunk.is-active .hunk-quote")).toBeVisible();
  await expect(page.locator(".hunk.is-active button")).toHaveCount(0);
  await expect(dock.locator(".dock-reward")).toHaveText("+$2");
  const secondary = page.locator("button.dock-secondary");
  await expect(secondary.locator(".dock-lbl")).toHaveText("Review");
  await expect(secondary.locator(".dock-reward")).toHaveText("+XP");
  await expect(secondary.locator(".dock-sub")).toHaveText("-1 ◆");

  await secondary.click();
  await expect(dock.locator(".dock-lbl")).toHaveText("LGTM");
  await expect(secondary.locator(".dock-lbl")).toHaveText(/^Review \d+\/\d+$/);
  await expect(page.locator(".dock-hint")).toHaveCount(0);
  // V9 collapsed boilerplate review completes PR #1 in 2 steps, so capture mid-review after step 1
  expect(
    await page.locator('.hunk.is-active .ln[data-checked="true"]').count(),
  ).toBeGreaterThanOrEqual(1);
  await expect(page.locator('.hunk.is-active .ln[data-scanning-line="true"]')).toHaveCount(1);
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v4-review-hunt-390x844.png") });

  for (let i = 0; i < 20; i += 1) {
    if ((await secondary.getAttribute("data-focus")) !== "reviewing") break;
    await secondary.click();
  }
  await expect(page.locator(".editor-float")).toHaveText(
    /^(Code clean|Bug caught & fixed: .+) · \+\d+ XP$/,
  );

  // Verify 0-token fuel gauge refill state in a fresh context
  const zeroCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const zeroPage = await zeroCtx.newPage();
  const zeroWatch = await bootV2(zeroPage, {
    state: buildZeroTokenState(),
    width: 390,
    height: 844,
  });
  await expect(zeroPage.locator("button.dock-primary")).toHaveAttribute("aria-disabled", "true");
  await expect(zeroPage.locator("button.dock-primary .dock-lbl")).toHaveText("Refilling tokens…");
  await expect(zeroPage.locator('button.dock-primary .dock-fuel[data-low="true"]')).toBeVisible();
  expect(zeroWatch.errors).toEqual([]);
  await zeroCtx.close();
  expect(watch.errors).toEqual([]);
});

test("Unified Squawk ticker pins DM decision, renders SVG reactions, and counts decisions only", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: buildSquawkDecisionState(), width: 390, height: 844 });

  // Badge counts ONLY the 1 pending decision (NOT the 6 ambient unread messages)
  const sqBtn = page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]');
  await expect(sqBtn.locator(".badge-accent")).toHaveText("1");
  await sqBtn.click();

  const pane = page.locator(".pane-squawk");
  await expect(pane).toHaveAttribute("data-open", "true");
  await expect(pane.locator(".sq-tabs")).toHaveCount(0);
  await expect(pane.locator(".sq-filters")).toHaveCount(0);
  await expect(pane.locator(".sq-feed-head")).toBeVisible();
  await expect(pane.locator(".sq-feed-head .sq-new-count")).toContainText("new");
  const markRead = pane.locator(".sq-feed-head button.sq-mark-read");
  await expect(markRead).toHaveText("Mark all read");
  await expect(pane.locator(".sq-decision")).toBeVisible();
  await expect(pane.locator(".msg-origin").first()).toBeVisible();
  await expect(pane.locator('button.react svg[data-reaction^="r-"]').first()).toBeVisible();

  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-squawk-unified-390x844.png") });

  await markRead.click();
  await expect(pane.locator(".sq-feed-head")).toBeHidden();
  await expect(pane.locator(".msg.is-unread")).toHaveCount(0);

  await pane.locator(".sq-decision").getByRole("button", { name: "Pass" }).click();
  await expect(pane.locator(".sq-decision")).toBeHidden();
  // Numeric decision badge clears (ambient chatter shows at most an empty quiet dot)
  await expect(sqBtn.locator(".badge-accent")).toHaveText("");
  expect(watch.errors).toEqual([]);
});

test("Career panel: 5 icon shelves, Esc detail back, Stats & Leaders on phone and desktop", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const act3 = createDevActState(2026, 3);
  const seeded: GameState = {
    ...act3,
    achievements: V1_ACHIEVEMENTS.slice(0, 6).map((a) => a.id),
  };
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  await page.locator("button.hdr-goal").click();
  const panel = page.locator(".pane-career .career-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".badge-shelf")).toHaveCount(5);
  await expect(panel.locator(".badge-tile")).toHaveCount(V1_ACHIEVEMENTS.length);
  await expect(panel.locator(".badge-tile .medallion").first()).toBeVisible();
  await expect(panel.locator(".badge-tile .meter").first()).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-badges-390x844.png") });

  await panel.locator(".badge-tile").first().click();
  await expect(panel.locator(".badge-detail")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".badge-detail")).toBeHidden();
  await expect(panel.locator(".badge-grid-body")).toBeVisible();

  await panel.getByRole("tab", { name: /^Stats/ }).click();
  await expect(panel.locator(".pb-tile")).toHaveCount(9);
  await expect(panel.locator(".split-row")).toHaveCount(3);

  await panel.getByRole("tab", { name: /Leaders/ }).click();
  await expect(panel.locator(".lb-join")).toBeVisible();
  await expect(panel.locator('.lb-privacy[href="./privacy.html"]')).toBeVisible();
  await expect(panel.locator(".lb-podium .lb-pod")).toHaveCount(3);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-leaders-390x844.png") });

  await page.setViewportSize({ width: 360, height: 800 });
  await assertZeroOverflow(page, 360, 800);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('#side-tab-career[role="tab"]').click();
  await panel.getByRole("tab", { name: /^Badges/ }).click();
  await expect(panel.locator(".badge-shelf")).toHaveCount(5);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-badges-1280x800.png") });
  expect(watch.errors).toEqual([]);
});

test("First-run hints auto-dismiss cleanly (no spotlight) and ? opens Help modal", async ({
  page,
}) => {
  const watch = await bootV2(page, { width: 390, height: 844 });

  await expect(page.locator(".tut")).toHaveCount(0);
  const hint = page.locator(".first-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveAttribute("data-step", "first-prompt");
  await expect(hint.locator(".first-hint-kicker")).toHaveText("Step 1/6 · Prompt");
  await expect(hint.locator(".first-hint-title")).toHaveText("Prompt your AI to write code");
  await expect(hint.locator('button.first-hint-x[aria-label="Dismiss tip"]')).toBeVisible();
  await expect(page.locator(".prompt-stage")).toBeVisible();

  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(hint).toHaveAttribute("data-step", "first-verdict");
  await expect(hint.locator(".first-hint-title")).toHaveText("LGTM for cash — or Review for XP");
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v4-first-run-hint-390x844.png") });

  await page.getByRole("button", { name: /^LGTM/ }).click();
  await expect(hint).toHaveAttribute("data-step", "first-pr-ready");
  await expect(hint.locator(".first-hint-title")).toHaveText("Open PR #1 to ship your work");
  await hint.locator('button.first-hint-x[aria-label="Dismiss tip"]').click();
  await expect(hint).toBeHidden();

  // Open PR #1 -> Step 5 (Merge) shows while PR #1 travels, then dismiss to verify Step 3 (Review) on ticket #2
  await page.locator("button.dock-primary").click();
  await expect(hint).toHaveAttribute("data-step", "first-merge");
  await hint.locator('button.first-hint-x[aria-label="Dismiss tip"]').click();
  await expect(page.locator("button.dock-primary")).toHaveAccessibleName(/^Prompt/);
  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(hint).toHaveAttribute("data-step", "first-review");
  await expect(hint.locator(".first-hint-title")).toHaveText("Tap Review to scan each line");
  await page.locator("button.dock-secondary").click();
  await expect(hint).not.toHaveAttribute("data-step", "first-review");

  await page.keyboard.press("?");
  const helpModal = page.locator("dialog.help-modal");
  await expect(helpModal).toBeVisible();
  await assertModalHeadSingleRow(page, "dialog.help-modal");
  await expect(helpModal.locator(".modal-head svg.help-mark")).toBeVisible();
  await expect(helpModal.locator('.guide-tabs [role="tab"]')).toHaveCount(4);
  await expect(helpModal.getByRole("button", { name: "Back to coding" })).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-help-modal-390x844.png") });

  await page.keyboard.press("Escape");
  await expect(helpModal).toBeHidden();
  expect(watch.errors).toEqual([]);
});
