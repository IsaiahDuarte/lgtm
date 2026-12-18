/**
 * V4 Tactile Terminal experience E2E suite: desktop 2-pane shell, PR Card + Review hunt,
 * unified Squawk feed, Career modal, First-Run Hints, and `?` Help modal.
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
  buildZeroTokenState,
  mockLeaderboardApi,
  openHeaderMenuItem,
  withRichSquawk,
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
  await expect(page.locator(".conveyor .cv-stub")).toBeVisible();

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

test("PR Card blocks, Quill quote, F3-A Review hunt mode, and 0-token fuel gauge", async ({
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

  await expect(page.locator(".pr-card .pr-card-badge")).toHaveText("PR #1");
  expect(await page.locator(".pr-tray .pr-block").count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".pr-card-payout")).toBeVisible();

  const dock = page.locator("button.dock-primary");
  await expect(dock.locator(".dock-fuel")).toBeVisible();
  await dock.click();

  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".hunk.is-active .hunk-quote")).toBeVisible();
  await expect(page.locator(".hunk.is-active .hunk-prompt")).toHaveCount(0);
  await expect(dock.locator(".dock-reward")).toHaveText("+$2");
  const secondary = page.locator("button.dock-secondary");
  await expect(secondary.locator(".dock-lbl")).toHaveText("Review");
  await expect(secondary.locator(".dock-reward")).toHaveText("+XP");

  await secondary.click();
  await expect(dock.locator(".dock-lbl")).toHaveText("Looks clean");
  await expect(page.locator(".dock-hint")).toHaveText("Tap the buggy line");
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v4-review-hunt-390x844.png") });

  await dock.click();
  await expect(page.locator(".editor-float")).toHaveText(
    /^(Code clean · \+\d+ XP|Missed a bug — it may bounce in CI)$/,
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
  const base = createDevActState(2026, 1);
  const rich = withRichSquawk({
    ...base,
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
  });
  const seeded: GameState = withTipsDismissed({
    ...rich,
    squawk: {
      ...rich.squawk,
      pendingDmDecision: {
        id: "dm-sq-1",
        kind: "eod_demo",
        sender: "dana",
        lineId: "sq-act1-welcome-general",
        acceptLabel: "Ship it",
        declineLabel: "Pass",
        createdAtSec: seconds(15),
      },
    },
  });
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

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

  await page.locator("button.hdr-goal").click();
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

test("First-run hints auto-dismiss cleanly (no spotlight) and ? opens Help modal", async ({
  page,
}) => {
  const watch = await bootV2(page, { width: 390, height: 844 });

  await expect(page.locator(".tut")).toHaveCount(0);
  const hint = page.locator(".first-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toHaveAttribute("data-step", "first-prompt");
  await expect(hint.locator(".first-hint-txt")).toHaveText(
    "Tap Prompt to generate your first code change",
  );
  await expect(hint.locator('button.first-hint-x[aria-label="Dismiss tip"]')).toBeVisible();

  await page.locator("button.dock-primary").click();
  await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
  await expect(hint).toHaveAttribute("data-step", "first-verdict");
  await expect(hint.locator(".first-hint-txt")).toHaveText(
    "LGTM ships fast (+$) · Review hunts bugs (+XP)",
  );
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v4-first-run-hint-390x844.png") });

  await page.getByRole("button", { name: /^LGTM/ }).click();
  await expect(hint).toHaveAttribute("data-step", "first-pr-ready");
  await expect(hint.locator(".first-hint-txt")).toHaveText(
    "All changes in — Open PR to ship & earn $/min",
  );
  await hint.locator('button.first-hint-x[aria-label="Dismiss tip"]').click();
  await expect(hint).toBeHidden();

  await page.keyboard.press("?");
  const helpModal = page.locator("dialog.help-modal");
  await expect(helpModal).toBeVisible();
  await assertModalHeadSingleRow(page, "dialog.help-modal");
  await expect(helpModal.locator(".modal-head svg.help-mark")).toBeVisible();
  await expect(helpModal.locator(".help-sec")).toHaveCount(5);
  await expect(helpModal.getByRole("button", { name: "Back to coding" })).toBeVisible();
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v2-help-modal-390x844.png") });

  await page.keyboard.press("Escape");
  await expect(helpModal).toBeHidden();
  expect(watch.errors).toEqual([]);
});
