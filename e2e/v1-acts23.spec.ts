/**
 * V4 Acts 2-3 UI & Editor-Region Takeovers: seeded saves boot straight into each moment —
 * Act 2/3 header identity (no first-run hints for veterans), risk switches, Swarm mini-lanes +
 * Thinking bubble, merge conflict takeover, boss takeover (Space presses dock action), job hop
 * offer letter + Stay reopen chip, The PR finale takeover, and Career Endings tab.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { JOB_HOP_PERKS } from "../src/core/content/act23/bosses-endings";
import type { ActiveBossState } from "../src/core/domain-types";
import type { GameState } from "../src/core/state";
import { seconds, tokens } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2 } from "./v2-helpers";
import type { Watch } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const act2 = createDevActState(2026, 2);
const act3 = createDevActState(2026, 3);

function bossState(state: GameState, overrides: Partial<ActiveBossState>): GameState {
  const boss: ActiveBossState = {
    bossId: "act2_big_migration",
    act: state.clock.act,
    minigameKind: "merge_conflict_gauntlet",
    startedAtSec: state.clock.elapsedSec,
    remainingSec: seconds(90),
    durationSec: seconds(90),
    stage: 1,
    totalStages: 3,
    progress: 0,
    target: 10,
    awaitFinaleChoice: false,
    ...overrides,
  };
  return { ...state, boss };
}

async function boot(page: Page, state: GameState, width = 390, height = 844): Promise<Watch> {
  return bootV2(page, { state, width, height });
}

async function finish(page: Page, watch: Watch, file: string): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, file) });
  expect(watch.errors).toEqual([]);
}

test("Act 1 second 0 adds no Acts 2-3 noise", async ({ page }) => {
  const watch = await boot(page, createDevActState(2026, 1));
  await expect(page.locator("button.hdr-help")).toBeVisible();
  await expect(page.locator("button.hdr-settings")).toBeVisible();
  await expect(page.locator(".hdr-goal-dot")).toBeHidden();
  await expect(page.locator(".agents")).toBeHidden();
  await expect(page.locator("section.takeover")).toBeHidden();
  await expect(page.locator(".pane-career .career-panel")).toBeHidden();
  await expect(page.locator("dialog.ending-credits")).not.toHaveAttribute("open");
  await finish(page, watch, "v1-act1-second-zero-390x844.png");
});

test("Act 2 at Bluefin: header identity, zero first-run hints, and YOLO Mode switch", async ({
  page,
}) => {
  const tools = { ...act2.upgrades.tools, yolo_mode_unlock: 1 };
  const watch = await boot(page, { ...act2, upgrades: { ...act2.upgrades, tools } });
  await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Bluefin v2\.\d+/);
  await expect(page.locator(".hdr-goal")).toContainText("Mid");
  await expect(page.locator(".first-hint")).toBeHidden();
  await expect(page.locator(".desk-art")).toHaveCount(0);
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  const yolo = page.getByRole("switch", { name: /YOLO/i });
  await expect(yolo).toBeVisible();
  await expect(page.getByRole("switch", { name: /Friday/i })).toBeHidden();
  await yolo.click();
  await expect(yolo).toHaveAttribute("aria-checked", "true");
  await finish(page, watch, "v1-act2-tools-390x844.png");
});

function withModel(state: GameState, activeModelId: string): GameState {
  const models = [...state.model.unlockedModelIds, activeModelId];
  return {
    ...state,
    model: { ...state.model, activeModelId, availableModelIds: models, unlockedModelIds: models },
  };
}

test("Act 3 at Sprout: Swarm Org Map tiles replace legacy mini-lanes", async ({ page }) => {
  const watch = await boot(page, { ...withModel(act3, "quill-swarm"), swarmLaneCount: 3 });
  await expect(page.locator('.app[data-era="org"]')).toBeVisible();
  await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Sprout v1\.\d+/);
  await expect(page.locator(".first-hint")).toBeHidden();
  const orgMap = page.locator(".org-map");
  await expect(orgMap).toBeVisible();
  const tiles = orgMap.locator(".lane-tile[data-tone]");
  await expect(tiles.first()).toBeVisible();
  expect(await tiles.count()).toBeGreaterThan(1);
  await expect(page.locator('ul.swarm-lanes[aria-label="Swarm lanes"]')).toBeHidden();
  await expect(page.locator("button.think")).toBeHidden();
  await finish(page, watch, "v1-act3-swarm-390x844.png");
});

test("Teraflop Mainframe: the Thinking bubble", async ({ page }) => {
  const watch = await boot(page, {
    ...withModel(act3, "quill-3-reasoning"),
    currencies: { ...act3.currencies, tokens: tokens(0) },
    thinkingBubbleText: "Weighing whether the watering schedule needs a cron job…",
  });
  const bubble = page.locator("button.think");
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText("Thinking…");
  await expect(page.locator('ul.swarm-lanes[aria-label="Swarm lanes"]')).toBeHidden();
  await finish(page, watch, "v1-act3-thinking-390x844.png");
  await bubble.click();
  await expect(bubble).not.toContainText("watering schedule");
});

for (const [width, height] of [
  [360, 800],
  [1280, 800],
] as const) {
  test(`merge conflict takeover: hint, context, ours vs theirs at ${String(width)}px`, async ({
    page,
  }) => {
    const watch = await boot(
      page,
      {
        ...withModel(act3, "quill-swarm"),
        swarmLaneCount: 3,
        mergeConflict: {
          id: "mc-e2e",
          laneA: 0,
          laneB: 1,
          filePath: "src/plants/schedule.ts",
          hint: "Ticket requires skipping plants that are not thirsty.",
          contextBefore: ["export function tickPlant(plant: Plant) {"],
          contextAfter: ["  recordWatering(plant.id);", "}"],
          oursSnippet: "  if (plant.thirsty) water(plant);",
          theirsSnippet: "  water(plant);",
          correctSide: "ours",
          createdAtSec: act3.clock.elapsedSec,
          remainingSec: seconds(60),
          durationSec: seconds(60),
        },
      },
      width,
      height,
    );
    const takeover = page.locator('section.takeover[data-kind="conflict"]');
    const conflictTile = page.locator('.org-map .lane-tile[data-tone="conflict"]').first();
    await expect(conflictTile).toBeVisible();
    await conflictTile.locator("button.lane-btn").click();
    await expect(takeover).toBeVisible();
    await expect(page.locator('.app[data-takeover="conflict"]')).toBeVisible();
    await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
    await expect(takeover.locator(".takeover-eyebrow")).toHaveText("Work paused · Merge conflict");
    await expect(page.locator("h2.takeover-title#takeover-title")).toHaveText("Merge conflict");
    await expect(takeover.locator(".mc-hint-text")).toContainText("skipping plants");
    await expect(takeover.locator(".mc-side.mc-ours")).toBeVisible();
    await expect(takeover.locator(".mc-side.mc-theirs")).toBeVisible();
    await expect(takeover.locator(".mc-context").first()).toBeVisible();
    const keepOurs = page.locator('.dock-takeover [data-action="ours"]');
    await expect(keepOurs).toBeVisible();
    await expect(page.locator('.dock-takeover [data-action="theirs"]')).toBeVisible();
    await finish(page, watch, `v1-merge-conflict-${String(width)}x${String(height)}.png`);
    await keepOurs.click();
    await expect(takeover).toBeHidden();
  });
}

test("boss takeover: Space presses the dock action and Escape never dismisses", async ({
  page,
}) => {
  const watch = await boot(page, bossState(act2, {}));
  const takeover = page.locator('section.takeover[data-kind="boss"]');
  await expect(takeover).toBeVisible();
  await expect(page.locator('.app[data-takeover="boss"]')).toBeVisible();
  await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
  await expect(takeover.locator(".takeover-eyebrow")).toHaveText("Work paused · Boss");
  await expect(page.locator("h2.takeover-title#takeover-title")).toContainText("Boss ·");
  const bossBtn = page.locator('.dock-takeover [data-action="boss"]');
  await expect(bossBtn).toBeVisible();
  await page.keyboard.press("Space");
  await bossBtn.click();
  await expect(takeover.locator(".tk-hp-count")).toContainText("2 / 10");
  await page.keyboard.press("Escape");
  await expect(takeover).toBeVisible();
  await finish(page, watch, "v1-boss-390x844.png");
});

test("job hop takeover: offer letter, Stay reopen chip, perk radio, then Sprout", async ({
  page,
}) => {
  const watch = await boot(page, {
    ...act2,
    defeatedBossIds: ["act2_3am_sev1"],
    jobHopOffer: {
      fromAct: 2,
      toAct: 3,
      perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
      offeredAtSec: act2.clock.elapsedSec,
    },
  });
  const takeover = page.locator('section.takeover[data-kind="jobhop"]');
  await expect(takeover).toBeVisible();
  await expect(page.locator('.app[data-minigame="true"]')).toHaveCount(0);
  await expect(takeover.locator(".takeover-eyebrow")).toBeHidden();
  await expect(takeover.locator(".offer-letter")).toBeVisible();
  await expect(takeover.locator(".offer-keep")).toBeVisible();
  await expect(takeover.locator(".offer-reset")).toBeVisible();
  await expect(takeover.locator('.offer-perk input[name="job-hop-perk"]')).toHaveCount(3);
  await finish(page, watch, "v1-job-hop-390x844.png");

  // Stay dismisses locally and surfaces the calm .dock-offer reopen chip
  await page.locator('.dock-takeover [data-action="stay"]').click();
  await expect(takeover).toBeHidden();
  const reopenChip = page.locator("button.dock-offer");
  await expect(reopenChip).toBeVisible();
  await reopenChip.click();
  await expect(takeover).toBeVisible();

  // Select perk and accept offer → Senior at Sprout
  await takeover.locator('.offer-perk input[name="job-hop-perk"]').nth(1).check();
  await page.locator('.dock-takeover [data-action="accept"]').click();
  await expect(takeover).toBeHidden();
  await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Sprout v1\.\d+/);
  await expect(page.locator(".hdr-goal")).toContainText("Senior");
});

test("finale takeover: 10,482 files changed with LGTM & Review in the dock", async ({ page }) => {
  const watch = await boot(
    page,
    bossState(act3, {
      bossId: "act3_the_pr",
      minigameKind: "the_pr_finale",
      awaitFinaleChoice: true,
    }),
  );
  const takeover = page.locator('section.takeover[data-kind="finale"]');
  await expect(takeover).toBeVisible();
  await expect(takeover.locator(".fin-count")).toHaveText("10,482");
  await expect(page.locator('.dock-takeover [data-action="lgtm"]')).toBeVisible();
  await expect(page.locator('.dock-takeover [data-action="review"]')).toBeVisible();
  await finish(page, watch, "v1-finale-390x844.png");
});

test("ending + Career modal: Endless Mode, replay copy on locked ending, 30 badges", async ({
  page,
}) => {
  const unlocked = V1_ACHIEVEMENTS.slice(0, 3).map((def) => def.id);
  const watch = await boot(page, {
    ...act3,
    achievements: unlocked,
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: false,
      reachedAtSec: act3.clock.elapsedSec,
    },
  });
  const opener = page.locator("button.hdr-goal");
  await expect(opener).toBeVisible();
  await opener.click();
  const panel = page.locator(".pane-career .career-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".badge-tile")).toHaveCount(V1_ACHIEVEMENTS.length);
  await expect(panel.locator(".badge-shelf")).toHaveCount(5);
  await panel.getByRole("tab", { name: /Endings/ }).click();
  await expect(panel.getByRole("button", { name: /Enter Endless Mode/ })).toBeVisible();
  await expect(panel).toContainText("1 / 2 V1 endings");
  await expect(panel.locator('.ending-card[data-unlocked="false"] .ending-card-tag')).toHaveText(
    "Play again & choose the other path",
  );
  await finish(page, watch, "v1-trophies-ending-390x844.png");
  await page.keyboard.press("Escape");
  await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");
  await expect(opener).toBeFocused();
});
