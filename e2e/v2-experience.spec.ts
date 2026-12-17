/**
 * Comprehensive V2 experience E2E suite:
 *  1. 1280x800 3-Pane Desktop IDE Workbench (52px full-width header, Left Ops + Squawk, Center, Right Upgrades).
 *  2. Active PR pips + Claude prompt echo + token-costing AI Review + 0-token manual tap fallback.
 *  3. Unified unread-first Squawk stream (zero channel tabs, origin pills, filters, Mark all read).
 *  4. Icon Trophy Case & Career modal (same-row header close, 5 shelves, Esc detail back, Stats, Leaders).
 *  5. Non-blocking Guided Spotlight Onboarding + `?` Help modal.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, seconds, tokens, users, xp } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import {
  assertModalHeadSingleRow,
  assertZeroOverflow,
  bootV2,
  buildZeroTokenPendingHunkState,
  mockLeaderboardApi,
  withRichSquawk,
  withTipsDismissed,
} from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

test("1280x800 3-Pane Desktop IDE Workbench fits 100dvh with zero overflow", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    hasTouch: false,
  });
  const page = await context.newPage();
  const act2 = createDevActState(2026, 2);
  const inFlightTicketId = act2.sprint.shippedTicketIds.at(-1) ?? act2.sprint.activeTicketId;
  const seeded = withTipsDismissed(
    withRichSquawk({
      ...act2,
      currencies: { ...act2.currencies, dollars: dollars(180), xp: xp(45) },
      product: { ...act2.product, users: users(320), dollarsPerSec: dollars(2.5) },
      pipeline: {
        ...act2.pipeline,
        pullRequests:
          inFlightTicketId !== null
            ? [
                {
                  id: "pr-20",
                  ticketId: inFlightTicketId,
                  commitHashes: ["a1b2c3d"],
                  stage: "ci",
                  status: "active",
                  stageRemainingSec: seconds(8),
                  stageDurationSec: seconds(12),
                  ciChecksPassed: 2,
                  ciChecksTotal: 4,
                  reviewer: "priya",
                  bugs: [],
                  bounce: null,
                },
              ]
            : [],
      },
    }),
  );
  const watch = await bootV2(page, { state: seeded, width: 1280, height: 800 });
  await expect(page.locator(".toast")).toHaveCount(0);

  await expect(page.locator(".layout")).toHaveAttribute("data-workbench", "3pane");
  const hdr = page.locator(".layout > header.hdr");
  await expect(hdr).toBeVisible();
  const hdrBox = await hdr.boundingBox();
  expect(hdrBox).not.toBeNull();
  if (hdrBox) {
    expect(hdrBox.width).toBeCloseTo(1280, 0);
    expect(hdrBox.height).toBeGreaterThanOrEqual(48);
    expect(hdrBox.height).toBeLessThanOrEqual(56);
  }
  await expect(hdr.locator(".hdr-brand")).toBeVisible();
  await expect(page.locator(".ops-rail > .ops-card")).toBeVisible();
  await expect(page.locator(".ops-rail > .sq-pane")).toBeVisible();
  await expect(page.locator(".side .pane-upgrades")).toHaveAttribute("data-open", "true");
  await expect(page.locator(".side .side-tabs")).toBeHidden();
  await expect(page.locator(".dock-hints")).toBeVisible();

  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await assertZeroOverflow(page, 1280, 800);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-desktop-workbench-1280x800.png") });
  expect(watch.errors).toEqual([]);
  await context.close();
});

test("Active PR pips, Claude prompt echo, token-costing AI Review, and 0-token fallback", async ({
  page,
  browser,
}) => {
  const base = createInitialState(2026);
  const seeded = withTipsDismissed({
    ...base,
    currencies: { ...base.currencies, dollars: dollars(15), tokens: tokens(10) },
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
  });
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  await expect(page.locator(".tabstrip.active-pr .pr-badge")).toHaveText("PR #1");
  expect(await page.locator(".pr-pips .pr-pip:not([hidden])").count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".ticket-payout")).toBeVisible();

  const dock = page.locator("button.dock-primary");
  await expect(dock.locator(".dock-badge")).toHaveText("-2 ◆");
  await dock.click();
  await expect(page.locator(".hdr .tokens .num").first()).toContainText(/^[89]\//);

  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".hunk.is-active .hunk-prompt")).toBeVisible();
  await expect(page.locator(".hunk.is-active .hunk-reply")).toBeVisible();
  const primary = page.locator("button.dock-primary");
  await expect(primary.locator(".dock-sub")).toHaveText("+$2 · Instant (2×)");
  const secondary = page.locator("button.dock-secondary");
  await expect(secondary.locator(".dock-lbl")).toHaveText("AI Review");
  await expect(secondary.locator(".dock-sub")).toHaveText("-1 ◆ · 1.8s · 60%");

  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-prompt-echo-ai-review-390x844.png") });

  await secondary.click();
  await expect(page.locator(".status-line")).toHaveText(
    /^(AI Review fixed |Code clean |AI Review missed a bug )/,
    { timeout: 5_000 },
  );

  // Verify 0-token fallback in a fresh context (no pagehide save clobber): AI Review disabled + tap-line hint
  const zeroCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const zeroPage = await zeroCtx.newPage();
  const zeroWatch = await bootV2(zeroPage, {
    state: buildZeroTokenPendingHunkState(),
    width: 390,
    height: 844,
  });
  await expect(zeroPage.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 5_000 });
  await expect(zeroPage.locator("button.dock-secondary")).toHaveAttribute("aria-disabled", "true");
  await expect(zeroPage.locator("button.dock-secondary .dock-sub")).toHaveText(
    "Need 1 ◆ · tap line free",
  );
  expect(zeroWatch.errors).toEqual([]);
  await zeroCtx.close();
  expect(watch.errors).toEqual([]);
});

test("Unified unread-first Squawk stream has zero channel tabs and clears unread", async ({
  page,
}) => {
  const base = createDevActState(2026, 1);
  const seeded = withTipsDismissed(
    withRichSquawk({
      ...base,
      stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    }),
  );
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  const sqBtn = page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]');
  await expect(sqBtn.locator(".badge-accent")).toHaveText("6");
  await sqBtn.click();

  const pane = page.locator(".pane-squawk");
  await expect(pane).toHaveAttribute("data-open", "true");
  await expect(pane.locator(".sq-tabs")).toHaveCount(0);
  await expect(pane.locator(".msg-origin").first()).toBeVisible();
  await expect(pane.locator(".sq-filters .sq-filter")).toHaveCount(3);

  await expect(pane.locator('.sq-filter[aria-pressed="true"]')).toContainText("Unread");
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-squawk-unified-390x844.png") });

  await pane.locator(".sq-filter", { hasText: "Decisions" }).click();
  await expect(pane.locator(".sq-empty")).toContainText("No pending coworker decisions");

  await pane.getByRole("button", { name: "Mark all read" }).click();
  await expect(sqBtn.locator(".badge-accent")).toBeHidden();
  await expect(pane.getByRole("button", { name: "Mark all read" })).toBeDisabled();
  expect(watch.errors).toEqual([]);
});

test("Career modal: same-row header close, 5 icon shelves, Esc detail back, Stats & Leaders", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const act3 = createDevActState(2026, 3);
  const seeded: GameState = {
    ...act3,
    achievements: V1_ACHIEVEMENTS.slice(0, 6).map((a) => a.id),
  };
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  await page.getByRole("button", { name: /^Career and Trophies/ }).click();
  const modal = page.locator("dialog.career-modal");
  await expect(modal).toBeVisible();
  await assertModalHeadSingleRow(page, "dialog.career-modal");
  await expect(modal.locator(".badge-shelf")).toHaveCount(5);
  await expect(modal.locator(".badge-tile")).toHaveCount(V1_ACHIEVEMENTS.length);
  await expect(modal.locator(".badge-tile .medallion").first()).toBeVisible();
  await expect(modal.locator(".badge-tile .meter").first()).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-badges-390x844.png") });

  await modal.locator(".badge-tile").first().click();
  await expect(modal.locator(".badge-detail")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeVisible();
  await expect(modal.locator(".badge-detail")).toBeHidden();
  await expect(modal.locator(".badge-grid-body")).toBeVisible();

  await modal.getByRole("tab", { name: /Career Stats/ }).click();
  await expect(modal.locator(".pb-tile")).toHaveCount(9);
  await expect(modal.locator(".split-row")).toHaveCount(3);

  await modal.getByRole("tab", { name: /Leaders/ }).click();
  await expect(modal.locator(".lb-join")).toBeVisible();
  await expect(modal.locator('.lb-privacy[href="./privacy.html"]')).toBeVisible();
  await expect(modal.locator(".lb-podium .lb-pod")).toHaveCount(3);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-leaders-390x844.png") });

  await page.setViewportSize({ width: 360, height: 800 });
  await assertModalHeadSingleRow(page, "dialog.career-modal");

  await page.setViewportSize({ width: 1280, height: 800 });
  await modal.getByRole("tab", { name: /^Badges/ }).click();
  await assertModalHeadSingleRow(page, "dialog.career-modal");
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-career-badges-1280x800.png") });
  expect(watch.errors).toEqual([]);
});

test("Guided Spotlight Onboarding advances non-blockingly and ? opens Help modal", async ({
  page,
}) => {
  const watch = await bootV2(page, { width: 390, height: 844 });

  const tut = page.locator(".tut");
  await expect(tut).toBeVisible();
  await expect(tut.locator(".tut-bubble")).toContainText("Prompt Code");
  await expect(page.locator("button.dock-primary.tut-spot")).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-onboarding-spotlight-390x844.png") });

  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(tut.locator(".tut-bubble")).toContainText("AI Review");

  await page.locator("button.tut-skip").click();
  await expect(tut).toBeHidden();

  await page.keyboard.press("?");
  const helpModal = page.locator("dialog.help-modal");
  await expect(helpModal).toBeVisible();
  await assertModalHeadSingleRow(page, "dialog.help-modal");
  await expect(helpModal.locator(".help-sec")).toHaveCount(4);
  await expect(helpModal.getByRole("button", { name: "Replay guided tips" })).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-help-modal-390x844.png") });

  await page.keyboard.press("Escape");
  await expect(helpModal).toBeHidden();
  expect(watch.errors).toEqual([]);
});
