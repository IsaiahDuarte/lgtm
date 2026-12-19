/**
 * State builders and shared assertions for the V4.1 + V4.2 playtest regression suite.
 */
import { expect } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { getStoryTicketsForAct } from "../src/core/content/catalog";
import { CORE_TUNING } from "../src/core/content/events";
import { ACT1_MILESTONES } from "../src/core/content/milestones";
import type { CharacterId, SquawkChannelState } from "../src/core/squawk-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { step } from "../src/core/step";
import { dollars, hunkCount, seconds, tokens, xp } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2, withTipsDismissed } from "./v2-helpers";

export function clearSquawk(state: GameState): GameState {
  const channels = Object.fromEntries(
    Object.entries(state.squawk.channels).map(([id, ch]) => [
      id,
      { ...ch, unreadCount: 0, mentionCount: 0, messages: [] },
    ]),
  );
  return {
    ...state,
    story: { ...state.story, firedBeatIds: ["game_start"] },
    squawk: { ...state.squawk, channels, pendingDmDecision: null, activeBanners: [] },
  };
}

export function makeMsgChannel(
  id: string,
  lineId: string,
  sender: CharacterId,
  createdAtSec: number,
  unreadCount: number,
  reactions: Readonly<Record<string, number>> = {},
): SquawkChannelState {
  const message = { id, sender, lineId, createdAtSec: seconds(createdAtSec), reactions };
  return { unreadCount, mentionCount: 0, messages: [message] };
}

export async function readHeight(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${selector} boundingBox`).not.toBeNull();
  return box?.height ?? 0;
}

export function expectHorizontallyCentered(
  outerBox: { readonly x: number; readonly width: number } | null,
  innerBox: { readonly x: number; readonly width: number } | null,
  label: string,
): void {
  expect(outerBox, `${label} outer`).not.toBeNull();
  expect(innerBox, `${label} inner`).not.toBeNull();
  if (!outerBox || !innerBox) return;
  const delta = Math.abs(innerBox.x + innerBox.width / 2 - (outerBox.x + outerBox.width / 2));
  expect(delta, `${label} center delta`).toBeLessThanOrEqual(2);
}

/** Act 1 state with Promotion + 1 unlocked Boss queued (`+1 queued`), ready to prompt 1 hunk. */
export function buildAct1QueuedOfferState(): GameState {
  const base = clearSquawk(withTipsDismissed(createInitialState(2026)));
  const act1StoryIds = getStoryTicketsForAct(1).map((t) => t.id);
  const promoXp = CORE_TUNING.economy.act1PromotionXpRequired;
  return {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(48), xp: promoXp, tokens: tokens(10) },
    story: {
      ...base.story,
      firedBeatIds: [
        "game_start",
        "act1_boss_big_migration",
        "act1_boss_quarter_end_demo",
        "perf_review_act1_triggered",
      ],
    },
    tutorial: { ...base.tutorial, firstIncidentScripted: true },
    v9: { ...base.v9, collapsedBoilerplateReview: false },
    stats: {
      ...base.stats,
      ticketsShipped: act1StoryIds.length,
      careerTicketsShipped: act1StoryIds.length,
      lifetimeXp: promoXp,
      achievedMilestones: ACT1_MILESTONES.map((m) => m.id),
    },
    defeatedBossIds: ["act1_big_migration"],
    achievements: V1_ACHIEVEMENTS.map((a) => a.id),
    sprint: {
      ...base.sprint,
      activeTicketId: "t-filler-flaky-test",
      hunksCommittedInTicket: hunkCount(1),
      hunksRequiredForTicket: hunkCount(2),
      shippedTicketIds: act1StoryIds,
    },
  };
}

/** Multi-hunk Act 1 ticket (`t-03-loading-spinner`, 5 hunks) ready for consecutive LGTM tests. */
export function buildMultiHunkLgtmState(): GameState {
  const base = clearSquawk(withTipsDismissed(createInitialState(2026)));
  return {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(0), tokens: tokens(10) },
    sprint: {
      ...base.sprint,
      activeTicketId: "t-03-loading-spinner",
      hunksCommittedInTicket: hunkCount(0),
      hunksRequiredForTicket: hunkCount(5),
    },
  };
}

/** Clean multi-line pending hunk on a 5-hunk ticket with an exact token balance (`0` or `2`). */
export function buildPendingHunkWithTokens(tokenAmount: number): GameState {
  let state = buildMultiHunkLgtmState();
  state = step(state, { type: "Prompt" }).state;
  for (let i = 0; i < 60 && state.editor.hunks.every((h) => h.status !== "pending"); i += 1) {
    state = step(state, { type: "Tick", dt: seconds(0.2) }).state;
  }
  const cleanHunks = state.editor.hunks.map((h) => ({
    ...h,
    bug: null,
    riskTag: "risky" as const,
  }));
  return {
    ...state,
    currencies: { ...state.currencies, tokens: tokens(tokenAmount), xp: xp(0) },
    editor: { ...state.editor, hunks: cleanHunks },
  };
}

/** Steps a reviewing hunk to completion via the fixed right-side Review key. */
export async function finishLineByLineReview(page: Page, maxSteps = 20): Promise<void> {
  const secondary = page.locator("button.dock-secondary");
  for (let i = 0; i < maxSteps; i += 1) {
    if ((await secondary.getAttribute("data-focus")) !== "reviewing") break;
    await secondary.click();
  }
}

/** Seeded Act 1 Squawk state with 2 older unread channels and 1 newer read channel. */
export function buildUnreadSquawkState(): GameState {
  const base = clearSquawk(withTipsDismissed(createDevActState(2026, 1)));
  return {
    ...base,
    squawk: {
      ...base.squawk,
      channels: {
        ...base.squawk.channels,
        general: makeMsgChannel("m-read-new", "sq-act1-welcome-general", "dana", 90, 0, {
          "🚀": 2,
          "🔥": 1,
        }),
        incidents: makeMsgChannel("m-unread-old", "sq-act1-scripted-incident-dana", "dana", 10, 1, {
          "☕": 3,
          "😂": 2,
        }),
        "dm:priya": makeMsgChannel("m-unread-mid", "sq-act1-welcome-priya", "priya", 25, 1, {
          "🐛": 1,
          "⚡": 2,
        }),
      },
    },
  };
}

/** Records any transient `hidden` attribute writes on `button.dock-offer`. */
export async function startOfferHiddenObserver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const node = document.querySelector("button.dock-offer");
    document.documentElement.dataset["offerHiddenCount"] = "0";
    if (!node) return;
    let count = 0;
    new MutationObserver(() => {
      if (node.hasAttribute("hidden")) {
        count += 1;
        document.documentElement.dataset["offerHiddenCount"] = String(count);
      }
    }).observe(node, { attributes: true, attributeFilter: ["hidden"] });
  });
}

export async function readOfferHiddenCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const raw = document.documentElement.dataset["offerHiddenCount"];
    return raw === undefined ? -1 : Number(raw);
  });
}

/** Verifies 0 ◆ disables Review (`Need 1 ◆`) and clicking it never enters reviewing. */
export async function assertZeroTokenReviewGuard(browser: Browser): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  const watch = await bootV2(page, {
    state: buildPendingHunkWithTokens(0),
    width: 390,
    height: 844,
  });
  const secondary = page.locator("button.dock-secondary");
  await expect(secondary).toHaveAttribute("aria-disabled", "true");
  await expect(secondary.locator(".dock-sub")).toHaveText("Need 1 ◆");
  await secondary.click({ force: true });
  await expect(page.locator("button.dock-primary")).toHaveAttribute("data-focus", "lgtm");
  await expect(page.locator('.hunk.is-active .ln[data-checked="true"]')).toHaveCount(0);
  expect(watch.errors).toEqual([]);
  await ctx.close();
}

/** Verifies 2 ◆ spends 1 ◆ ONCE on line 1 and 0 ◆ on lines 2..N, leaving ◆ 1/10. */
export async function assertTwoTokenOneTimeSpend(browser: Browser): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  const watch = await bootV2(page, {
    state: buildPendingHunkWithTokens(2),
    width: 390,
    height: 844,
  });
  const primary = page.locator("button.dock-primary");
  const secondary = page.locator("button.dock-secondary");
  await expect(secondary.locator(".dock-sub")).toHaveText("-1 ◆");
  await secondary.click();
  await expect(primary.locator(".dock-lbl")).toHaveText("LGTM");
  await expect(secondary.locator(".dock-lbl")).toHaveText(/^Review 1\/\d+$/);
  await expect(page.locator(".dock-pop.is-token")).toHaveCount(1);
  await expect(page.locator(".dock-pop.is-token")).toHaveText("-1 ◆");
  await secondary.click();
  await expect(secondary.locator(".dock-lbl")).toHaveText(/^Review 2\/\d+$/);
  await expect(page.locator(".dock-pop.is-token")).toHaveCount(1);
  await finishLineByLineReview(page);
  await expect(primary.locator(".dock-fuel .fuel-txt")).toHaveText("◆ 1/10");
  expect(watch.errors).toEqual([]);
  await ctx.close();
}

/** Verifies consecutive LGTMs pay cash (+$X) and grow .dock-streak (×1.2+). */
export async function assertConsecutiveLgtmStreak(browser: Browser): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const watch = await bootV2(page, { state: buildMultiHunkLgtmState(), width: 390, height: 844 });
  const primary = page.locator("button.dock-primary");
  for (let i = 0; i < 2; i += 1) {
    await primary.click();
    await expect(primary.locator(".dock-lbl")).toHaveText("LGTM", { timeout: 10_000 });
    await expect(primary.locator(".dock-reward")).toHaveText(/^\+\$\d+/);
    await primary.click();
  }
  await expect(page.locator(".bal-amount")).not.toHaveText("$0");
  await primary.click();
  await expect(primary.locator(".dock-lbl")).toHaveText("LGTM", { timeout: 10_000 });
  await expect(primary.locator(".dock-streak")).toBeVisible();
  await expect(primary.locator(".dock-streak")).toHaveText(/^×1\.[2-9]$/);
  expect(watch.errors).toEqual([]);
  await ctx.close();
}
