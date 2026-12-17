/**
 * Full V1 Acts 2-3 UI: seeded saves (built with the same core fixtures as `?act=2|3`) boot straight
 * into each moment: Act 2 / Act 3 header identity, risk switches, Swarm lanes + Thinking
 * bubble, merge conflict, boss (Space presses the big action), job hop, finale and the Trophies
 * ending view. Every case asserts 0 runtime/CSP errors and 0 horizontal overflow, and saves a frame
 * to e2e/screenshots/v1-*.png.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { JOB_HOP_PERKS } from "../src/core/content/act23/bosses-endings";
import type { ActiveBossState } from "../src/core/domain-types";
import { serializeSave } from "../src/core/save/save-codec";
import type { GameState } from "../src/core/state";
import { seconds, tokens } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const act2 = createDevActState(2026, 2);
const act3 = createDevActState(2026, 3);

function bossState(state: GameState, overrides: Partial<ActiveBossState>): GameState {
  const boss: ActiveBossState = {
    bossId: "act2_the_audit",
    act: state.clock.act,
    minigameKind: "audit_secret_hunt",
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

interface Watch {
  readonly errors: string[];
}

async function boot(page: Page, state: GameState, width = 390, height = 844): Promise<Watch> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(`CSP ${event.violatedDirective}: ${event.blockedURI || "inline"}`);
    });
  });
  await page.addInitScript(
    (raw) => {
      window.localStorage.setItem("lgtm:save:slot-1", raw);
    },
    serializeSave(state, Date.now()),
  );
  await page.setViewportSize({ width, height });
  await page.goto("./");
  await expect(page.locator(".layout")).toBeVisible();
  return { errors };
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
  const trophyBtn = page.getByRole("button", { name: /^Career and Trophies/ });
  await expect(trophyBtn).toBeVisible();
  await expect(trophyBtn.locator(".hdr-dot")).toBeHidden();
  await expect(page.locator(".agents")).toBeHidden();
  await expect(page.locator("dialog.v1-modal")).not.toHaveAttribute("open");
  await expect(page.locator("dialog.career-modal")).not.toHaveAttribute("open");
  await finish(page, watch, "v1-act1-second-zero-390x844.png");
});

test("Act 2 at Bluefin: header identity and the YOLO Mode switch", async ({ page }) => {
  const tools = { ...act2.upgrades.tools, yolo_mode_unlock: 1 };
  const watch = await boot(page, { ...act2, upgrades: { ...act2.upgrades, tools } });
  await expect(page.locator(".hdr .act")).toHaveAttribute("aria-label", /Act 2/);
  await expect(page.locator(".hdr .role-pill")).toHaveText("Mid");
  await expect(page.locator(".hdr-version")).toHaveText(/^Bluefin v2\.\d+$/);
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
    model: { activeModelId, availableModelIds: models, unlockedModelIds: models },
  };
}

test("Act 3 at Sprout: Quill Swarm lane badges", async ({ page }) => {
  const watch = await boot(page, { ...withModel(act3, "quill-swarm"), swarmLaneCount: 3 });
  await expect(page.locator(".hdr-version")).toHaveText(/^Sprout v1\.\d+$/);
  const lanes = page.getByRole("list", { name: "Swarm lanes" }).getByRole("listitem");
  await expect(lanes.first()).toBeVisible();
  expect(await lanes.count()).toBeGreaterThan(1);
  await expect(page.locator("button.think")).toBeHidden();
  await finish(page, watch, "v1-act3-swarm-390x844.png");
});

test("Quill 3 Reasoning: the Thinking bubble", async ({ page }) => {
  const watch = await boot(page, {
    ...withModel(act3, "quill-3-reasoning"),
    // 0 tokens: the Agent can't auto-prompt, and a fresh prompt would replace the bubble.
    currencies: { ...act3.currencies, tokens: tokens(0) },
    thinkingBubbleText: "Weighing whether the watering schedule needs a cron job…",
  });
  const bubble = page.locator("button.think");
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText("Thinking…");
  await expect(page.getByRole("list", { name: "Swarm lanes" })).toBeHidden();
  await finish(page, watch, "v1-act3-thinking-390x844.png");
  await bubble.click();
  await expect(bubble).not.toContainText("watering schedule");
});

for (const [width, height] of [
  [360, 800],
  [1280, 800],
] as const) {
  test(`merge conflict: ours vs theirs at ${String(width)}px`, async ({ page }) => {
    const watch = await boot(
      page,
      {
        ...act3,
        mergeConflict: {
          id: "mc-e2e",
          laneA: 0,
          laneB: 1,
          filePath: "src/plants/schedule.ts",
          oursSnippet: "if (plant.thirsty) water(plant);",
          theirsSnippet: "water(plant);",
          correctSide: "ours",
          createdAtSec: act3.clock.elapsedSec,
          remainingSec: seconds(60),
          durationSec: seconds(60),
        },
      },
      width,
      height,
    );
    const dialog = page.getByRole("dialog", { name: "Merge conflict" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Keep ours/ })).toBeFocused();
    await finish(page, watch, `v1-merge-conflict-${String(width)}x${String(height)}.png`);
    await dialog.getByRole("button", { name: /^Keep ours/ }).click();
    await expect(dialog).toBeHidden();
  });
}

test("boss: one big action that Space presses", async ({ page }) => {
  const watch = await boot(page, bossState(act2, {}));
  const dialog = page.getByRole("dialog", { name: "The Audit" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Scrub a secret" })).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(dialog.locator(".v1-meter")).toContainText("2 / 10");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await finish(page, watch, "v1-boss-390x844.png");
});

test("job hop: three perks, carry-over list, then Sprout", async ({ page }) => {
  const watch = await boot(page, {
    ...act2,
    jobHopOffer: {
      fromAct: 2,
      toAct: 3,
      perkChoices: JOB_HOP_PERKS.map((perk) => perk.id),
      offeredAtSec: act2.clock.elapsedSec,
    },
  });
  const dialog = page.getByRole("dialog", { name: "Sprout wants you" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".v1-choice")).toHaveCount(3);
  await expect(dialog).toContainText("You keep your Skills, Practices, XP");
  await finish(page, watch, "v1-job-hop-390x844.png");
  await dialog.locator(".v1-choice").first().click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".hdr .act")).toHaveAttribute("aria-label", /Act 3/);
  await expect(page.locator(".hdr .role-pill")).toHaveText("Senior");
});

test("finale: LGTM it or review it", async ({ page }) => {
  const watch = await boot(
    page,
    bossState(act3, {
      bossId: "act3_the_pr",
      minigameKind: "the_pr_finale",
      awaitFinaleChoice: true,
    }),
  );
  const dialog = page.getByRole("dialog", { name: /The PR: 10,482 files changed/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^LGTM: ship all/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Review it/ })).toBeVisible();
  await finish(page, watch, "v1-finale-390x844.png");
});

test("ending + Career modal: Endless Mode, 30 badges, Esc returns focus", async ({ page }) => {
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
  const opener = page.getByRole("button", { name: /^Career and Trophies/ });
  await expect(opener).toBeVisible();
  await opener.click();
  const dialog = page.locator("dialog.career-modal");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".badge-tile")).toHaveCount(V1_ACHIEVEMENTS.length);
  await expect(dialog.locator(".badge-shelf")).toHaveCount(5);
  await expect(dialog.getByRole("tab", { name: /^Badges/ })).toContainText(
    new RegExp(`^Badges \\(\\d+/${String(V1_ACHIEVEMENTS.length)}\\)$`),
  );
  await dialog.getByRole("tab", { name: /Endings/ }).click();
  await expect(dialog.getByRole("button", { name: /^Enter Endless Mode/ })).toBeVisible();
  await expect(dialog).toContainText("1 / 2 V1 endings unlocked");
  await finish(page, watch, "v1-trophies-ending-390x844.png");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
