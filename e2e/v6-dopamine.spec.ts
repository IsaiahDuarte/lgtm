/**
 * V6 Wave 3 Dopamine & Three-Era E2E Verification Suite:
 * 1. Mobile CI/CD Fix CTA stability (out-of-flow, zero .cv-track shrink, mounted when tokens=0).
 * 2. Era 2 Foreman Feed + Ops Strip + Prompt Stance + Squawk Ticker + Golden Pin (390 & 1280).
 * 3. Era 3 Swarm Org Map + ARR Sparkline + Risk Policy + Tap-to-Open Conflict (390 & 1280).
 * 4. 16 Laptop Stickers shelf + focus retention, Benchmark Parody modal, zero mobile FX bleed.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { V6_STICKERS } from "../src/core/content/v6/stickers";
import type { PullRequest, QueuedReviewItem } from "../src/core/domain-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { arr, dollars, ratio, seconds, tokens } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { assertZeroOverflow, bootV2, withRichSquawk, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function withModel(state: GameState, activeModelId: string, extra?: string): GameState {
  const list = [
    ...new Set([...state.model.unlockedModelIds, activeModelId, ...(extra ? [extra] : [])]),
  ];
  const model = { ...state.model, activeModelId, availableModelIds: list, unlockedModelIds: list };
  return { ...state, model };
}

function bouncedPrState(tokenBalance: number): GameState {
  const base = withTipsDismissed(createInitialState(2026));
  const ticketId = base.sprint.activeTicketId ?? "t-01-blue-button";
  const pr: PullRequest = {
    id: "pr-bounce-e2e",
    ticketId,
    commitHashes: ["c0ffee1"],
    stage: "ci",
    status: "bounced",
    stageRemainingSec: seconds(0),
    stageDurationSec: seconds(8),
    ciChecksPassed: 1,
    ciChecksTotal: 4,
    reviewer: "priya",
    bugs: [],
    bounce: { bugType: "null_check", caughtBy: "ci", isFlaky: false },
  };
  return {
    ...base,
    currencies: { ...base.currencies, tokens: tokens(tokenBalance) },
    pipeline: { ...base.pipeline, pullRequests: [pr] },
  };
}

function foremanState(): GameState {
  const act2 = withTipsDismissed(withRichSquawk(createDevActState(2026, 2)));
  const ticketId = act2.sprint.activeTicketId ?? "t2-01-dashboard-shell";
  const makeQueued = (index: number): QueuedReviewItem => ({
    id: `qr-v6-${String(index)}`,
    hunkId: `hk-v6-${String(index)}`,
    commitHash: `a1b2c${String(index)}`,
    prId: null,
    ticketId,
    lines: [
      { lineNumber: 1, kind: "add", text: "export function syncQueue(id: string) {" },
      { lineNumber: 2, kind: "add", text: "  return queue.flush(id);" },
    ],
    bug: null,
    queuedAtSec: seconds(12 + index),
  });
  return {
    ...withModel(act2, "quill-chat", "quill-agent"),
    currencies: { ...act2.currencies, tokens: tokens(act2.currencies.tokenCap) },
    reviewQueue: [makeQueued(1), makeQueued(2)],
    events: {
      ...act2.events,
      activeEvent: {
        kind: "golden_prompt",
        id: "gp-v6-foreman",
        phase: "drifting",
        remainingSec: seconds(120),
        durationSec: seconds(120),
        speedMultiplier: 5,
      },
    },
    v6: { ...act2.v6, debt: { ...act2.v6.debt, level01: ratio(0.48) } },
  };
}

function orgConflictState(): GameState {
  const act3 = withTipsDismissed(withRichSquawk(createDevActState(2026, 3)));
  return {
    ...withModel(act3, "quill-swarm"),
    swarmLaneCount: 4,
    product: { ...act3.product, arr: arr(420_000) },
    mergeConflict: {
      id: "mc-v6-org",
      laneA: 0,
      laneB: 1,
      filePath: "src/plants/schedule.ts",
      hint: "Skip plants that are not thirsty.",
      contextBefore: ["export function tickPlant(plant: Plant) {"],
      contextAfter: ["  recordWatering(plant.id);", "}"],
      oursSnippet: "  if (plant.thirsty) water(plant);",
      theirsSnippet: "  water(plant);",
      correctSide: "ours",
      createdAtSec: act3.clock.elapsedSec,
      remainingSec: seconds(60),
      durationSec: seconds(60),
    },
  };
}

function stickersState(): GameState {
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const owned = [
    "merged-on-friday",
    "ten-k-line-pr",
    "works-on-my-machine",
    "ten-x-engineer",
    "combo-max",
  ];
  return { ...act2, v6: { ...act2.v6, stickers: { owned, unseen: ["ten-k-line-pr"] } } };
}

function benchmarkUnlockState(): GameState {
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const unlockedModelIds = act2.model.unlockedModelIds.filter((id) => id !== "quill-agent");
  const availableModelIds = [...new Set([...act2.model.availableModelIds, "quill-agent"])];
  const tools = { ...act2.upgrades.tools, quill_chat: 1, quill_agent: 0 };
  return {
    ...act2,
    currencies: { ...act2.currencies, dollars: dollars(500_000) },
    upgrades: { ...act2.upgrades, tools },
    model: { ...act2.model, activeModelId: "quill-chat", availableModelIds, unlockedModelIds },
  };
}

async function readBox(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  expect(box, `${selector} boundingBox`).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

test("1. Mobile CI/CD Fix CTA sits outside .cv-track row and stays stable at 0 tokens (390)", async ({
  browser,
}) => {
  const ctx1 = await browser.newContext();
  const page1 = await ctx1.newPage();
  const watch1 = await bootV2(page1, { state: bouncedPrState(10), width: 390, height: 844 });
  const cta1 = page1.locator("button.cv-cta");
  await expect(cta1).toBeVisible();
  await expect(cta1).toHaveText("Fix");
  await expect(cta1).not.toHaveAttribute("aria-disabled", "true");
  const track1 = await readBox(page1, ".cv-track");
  const ctaBox1 = await readBox(page1, "button.cv-cta");
  const outsideTrackRow =
    ctaBox1.y + ctaBox1.height <= track1.y + 1 || track1.y + track1.height <= ctaBox1.y + 1;
  expect(outsideTrackRow, ".cv-cta must sit outside .cv-track row").toBe(true);
  await assertZeroOverflow(page1, 390, 844);
  await page1.screenshot({ path: resolve(SCREENSHOT_DIR, "v6-ci-fix-390x844.png") });
  await ctx1.close();

  const ctx2 = await browser.newContext();
  const page2 = await ctx2.newPage();
  const watch2 = await bootV2(page2, { state: bouncedPrState(0), width: 390, height: 844 });
  const cta2 = page2.locator("button.cv-cta");
  await expect(cta2).toBeVisible();
  await expect(cta2).toHaveAttribute("aria-disabled", "true");
  const track2 = await readBox(page2, ".cv-track");
  expect(Math.abs(track1.width - track2.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(track1.x - track2.x)).toBeLessThanOrEqual(1);
  await assertZeroOverflow(page2, 390, 844);
  await ctx2.close();
  expect([...watch1.errors, ...watch2.errors]).toEqual([]);
});

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`2. Era 2 Foreman Feed, Ops Strip, Stance, Squawk Ticker & Golden Pin (${String(width)}x${String(height)})`, async ({
    page,
  }) => {
    const watch = await bootV2(page, { state: foremanState(), width, height });
    await expect(page.locator('.app[data-era="foreman"]')).toBeVisible();
    await expect(page.locator(".editor > ol.feed .feed-card").first()).toBeVisible();
    await expect(page.locator(".ops-strip .debt-meter")).toBeVisible();
    await expect(page.locator(".ops-strip .ops-agent")).toBeVisible();
    if (width < 640) await expect(page.locator("button.sq-ticker")).toBeHidden();
    else await expect(page.locator("button.sq-ticker")).toBeVisible();
    await expect(page.locator("section.golden-pin")).toBeVisible();
    await expect(page.locator(".dock-stance-slot")).toHaveCount(0);
    await assertZeroOverflow(page, width, height);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, `v6-era2-foreman-${String(width)}x${String(height)}.png`),
    });
    if (width < 960)
      await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
    const stanceRadios = page.locator('.pane-upgrades .risk-stance button[role="radio"]');
    await expect(stanceRadios).toHaveCount(4);
    await stanceRadios.nth(1).click();
    await expect(stanceRadios.nth(1)).toHaveAttribute("aria-checked", "true");
    await assertZeroOverflow(page, width, height);
    expect(watch.errors).toEqual([]);
  });

  test(`3. Era 3 Swarm Org Map, ARR Sparkline, Risk Policy & Tap Conflict (${String(width)}x${String(height)})`, async ({
    page,
  }) => {
    const watch = await bootV2(page, { state: orgConflictState(), width, height });
    await expect(page.locator('.app[data-era="org"]')).toBeVisible();
    const orgMap = page.locator(".org-map");
    await expect(orgMap).toBeVisible();
    await expect(orgMap.locator(".arr-spark .arr-spark-svg")).toBeVisible();
    await expect(orgMap.locator(".arr-spark .arr-spark-value")).toContainText("$420K");
    await expect(orgMap.locator(".risk-bar")).toHaveCount(0);
    const conflictTile = orgMap.locator('.lane-tile[data-tone="conflict"]').first();
    await expect(conflictTile).toBeVisible();
    const prCountBox = await readBox(page, '.pr-card[data-compact="true"] .pr-card-count');
    expect(prCountBox.x + prCountBox.width).toBeLessThanOrEqual(width);
    await assertZeroOverflow(page, width, height);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, `v6-era3-org-${String(width)}x${String(height)}.png`),
    });
    const upgBtn = page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]');
    if (width < 960) await upgBtn.click();
    const yoloRadio = page.locator('.pane-upgrades .risk-stance button[data-stance="yolo"]');
    await expect(yoloRadio).toBeVisible();
    await yoloRadio.click();
    await expect(yoloRadio).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".pane-upgrades .risk-stance-hint")).toContainText(
      "Skip Swarm review",
    );
    if (width < 960) await upgBtn.click();
    await conflictTile.locator("button.lane-btn").click();
    await expect(page.locator('section.takeover[data-kind="conflict"]')).toBeVisible();
    await assertZeroOverflow(page, width, height);
    expect(watch.errors).toEqual([]);
  });
}

test("4a. 16 Collectible Laptop Stickers shelf, focus retention & zero mobile FX bleed (390)", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: stickersState(), width: 390, height: 844 });
  const openers = [
    ["upgrades", 'nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]'],
    ["squawk", 'nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]'],
    ["career", "button.hdr-goal"],
  ] as const;
  for (const [view, sel] of openers) {
    await page.locator(sel).click();
    await expect(page.locator(`.layout[data-view="${view}"]`)).toBeVisible();
    const hiddenFx = await page.evaluate(() =>
      [".fx-celebrate", ".ship-jackpot", ".vibe-reel"].every((fx) => {
        const node = document.querySelector<HTMLElement>(fx);
        if (!node) return true;
        return node.hidden || getComputedStyle(node).visibility === "hidden";
      }),
    );
    expect(hiddenFx, `FX hidden on mobile ${view} view`).toBe(true);
  }
  const shelf = page.locator(".pane-career section.stk-shelf");
  await expect(shelf).toBeVisible();
  await expect(shelf.locator(".stk-tile")).toHaveCount(V6_STICKERS.length);
  await expect(shelf.locator(".stk-count")).toHaveText("Stickers 5/16");
  const tile = shelf.locator('button.stk-tile[data-id="merged-on-friday"]');
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(tile).toBeFocused();
  await expect(shelf.locator("aside.stk-detail .stk-detail-title")).toHaveText(
    "Merged on a Friday",
  );
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v6-stickers-390x844.png") });
  await shelf.locator("button.stk-detail-close").click();
  await expect(shelf.locator("aside.stk-detail")).toBeHidden();
  await expect(tile).toBeFocused();
  expect(watch.errors).toEqual([]);
});

test("4b. Benchmark Parody Modal opens on Act 2 model unlock with breakout bar (390)", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: benchmarkUnlockState(), width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  const buyAgent = page.locator('.pane-upgrades button.upg-card[data-upgrade-id="quill_agent"]');
  await expect(buyAgent).toBeVisible();
  await buyAgent.click();
  const dialog = page.locator("dialog.modal.bench");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await expect(dialog.locator(".bench-title")).toHaveText("Introducing Teraflop Workstation");
  await expect(dialog.locator('.bench-col[data-breakout="true"] .bench-crack')).toBeVisible();
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v6-benchmark-390x844.png") });
  await dialog.locator("button.bench-cta").click();
  await expect(dialog).toBeHidden();
  expect(watch.errors).toEqual([]);
});
