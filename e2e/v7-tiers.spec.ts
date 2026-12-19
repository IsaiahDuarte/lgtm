/**
 * V7 Model Tiers (Teraflop) E2E & Visual Verification Suite:
 * 1. Era 1 t=0 cleanliness (plain "Tab-complete", hidden `.tier-pill`).
 * 2. Phone 390x844 inline pill, in-flow strip (<=2px shift), ghost tile, Toaster switch & Esc.
 * 3. Desktop 1280x800 always-expanded inline strip & `M` shortcut cycling.
 * 4. Dry-tank affordability, zero hint text & one-time wordless caret pop (`dryCueShown` persists).
 * 5. Model shop rows (`20px` glyph, `Speed N tok/s · ×W`) & 48px Benchmark cards (300% + 131%).
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ALL_UPGRADES } from "../src/core/content/catalog";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, seconds, tokens } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { assertZeroOverflow, bootV2, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });
const shot = (name: string): string => resolve(SCREENSHOT_DIR, name);

function era1WorkstationState(tokenBalance: number, dryCueShown: boolean): GameState {
  const base = withTipsDismissed(createInitialState(2026));
  const unlocked = ["tab-complete", "quill-chat", "quill-agent"];
  return {
    ...base,
    agentAutoPromptCooldownSec: seconds(60),
    currencies: { ...base.currencies, tokens: tokens(tokenBalance), tokenCap: tokens(30) },
    model: {
      ...base.model,
      activeModelId: "quill-agent",
      availableModelIds: unlocked,
      unlockedModelIds: unlocked,
      dryCueShown,
    },
  };
}

function megaclusterShopState(): GameState {
  const act3 = withTipsDismissed(createDevActState(2026, 3));
  const nonModel = Object.fromEntries(
    ALL_UPGRADES.filter((u) => u.category === "tools" && !u.unlocksModelId).map((u) => [
      u.id,
      u.maxLevel,
    ]),
  );
  const tools = {
    ...nonModel,
    quill_chat: 1,
    quill_agent: 1,
    quill_3_reasoning: 1,
    quill_swarm: 0,
  };
  const unlocked = ["tab-complete", "quill-chat", "quill-agent", "quill-3-reasoning"];
  return {
    ...act3,
    currencies: { ...act3.currencies, dollars: dollars(200_000) },
    upgrades: { ...act3.upgrades, tools },
    model: {
      ...act3.model,
      activeModelId: "quill-3-reasoning",
      availableModelIds: [...unlocked, "quill-swarm"],
      unlockedModelIds: unlocked,
    },
  };
}

function toasterUnlockState(): GameState {
  const base = withTipsDismissed(createInitialState(2026));
  return {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(500) },
    model: {
      ...base.model,
      activeModelId: "tab-complete",
      availableModelIds: ["tab-complete", "quill-chat"],
      unlockedModelIds: ["tab-complete"],
    },
  };
}

async function readBox(locator: Locator, label: string) {
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

async function normText(locator: Locator): Promise<string> {
  return (await locator.innerText()).replace(/\s+/g, " ").trim();
}

interface BenchmarkExp {
  readonly title: string;
  readonly iconHref: string;
  readonly breakoutPct: string;
  readonly speedDelta: string;
  readonly weightDelta: string;
}

async function assertBenchmarkModal(page: Page, exp: BenchmarkExp): Promise<void> {
  const dialog = page.locator("dialog.modal.bench");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await expect(dialog.locator(".bench-title")).toHaveText(exp.title);
  await expect(dialog.locator(".bench-tier-ico use")).toHaveAttribute("href", exp.iconHref);
  const iconBox = await readBox(dialog.locator(".bench-tier-ico"), "bench-tier-ico");
  expect([Math.round(iconBox.width), Math.round(iconBox.height)]).toEqual([48, 48]);
  const breakoutVal = dialog.locator('.bench-col[data-breakout="true"] .bench-val');
  await expect(breakoutVal).toHaveText(exp.breakoutPct);
  await expect(dialog.locator('.bench-col[data-breakout="true"] .bench-crack')).toBeVisible();
  const subBox = await readBox(dialog.locator(".bench-sub"), "bench-sub");
  const valBox = await readBox(breakoutVal, "breakout-val");
  expect(valBox.y, "breakout bar clears .bench-sub").toBeGreaterThanOrEqual(
    subBox.y + subBox.height - 1,
  );
  const deltaText = await normText(dialog.locator(".bench-delta"));
  expect(deltaText).toContain(exp.speedDelta);
  expect(deltaText).toContain(exp.weightDelta);
  expect(deltaText).not.toContain("◆");
}

async function readPersistedDryCueShown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const parsed: unknown = JSON.parse(window.localStorage.getItem("lgtm:save:slot-1") ?? "{}");
    if (typeof parsed !== "object" || parsed === null || !("state" in parsed)) return false;
    const st = parsed.state;
    if (typeof st !== "object" || st === null || !("model" in st)) return false;
    const mod = st.model;
    return (
      typeof mod === "object" && mod !== null && "dryCueShown" in mod && mod.dryCueShown === true
    );
  });
}

test("1. Era 1 t=0 cleanliness: plain Tab-complete text and hidden .tier-pill", async ({
  page,
}) => {
  const watch = await bootV2(page, {
    state: withTipsDismissed(createInitialState(2026)),
    width: 390,
    height: 844,
  });
  await expect(page.locator('.app[data-era="junior"]')).toBeVisible();
  await expect(page.locator(".prompt-stage-model")).toBeVisible();
  await expect(page.locator(".prompt-stage-model-name")).toHaveText("Tab-complete");
  await expect(page.locator(".tier-switcher")).toBeHidden();
  await expect(page.locator(".tier-pill")).toBeHidden();
  await assertZeroOverflow(page, 390, 844);
  expect(watch.errors).toEqual([]);
});

test("2. Phone 390x844 inline pill, in-flow strip, ghost tile, Toaster switch & Esc", async ({
  page,
}) => {
  const state = era1WorkstationState(25, true);
  const watch = await bootV2(page, { state, width: 390, height: 844 });
  const pill = page.locator("button.tier-pill");
  await expect(pill.locator(".tier-pill-name")).toHaveText("Workstation");
  expect((await readBox(pill, ".tier-pill")).height).toBeGreaterThanOrEqual(44);
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: shot("v7-pill-390x844.png") });

  const ed0 = await readBox(page.locator("section.editor"), "editor before");
  const hd0 = await readBox(page.locator(".prompt-stage-head"), "head before");
  await pill.click();
  const strip = page.locator('.tier-strip[role="radiogroup"]');
  await expect(strip).toBeVisible();
  const ed1 = await readBox(page.locator("section.editor"), "editor after");
  const hd1 = await readBox(page.locator(".prompt-stage-head"), "head after");
  expect(Math.abs(ed1.y - ed0.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(ed1.height - ed0.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(hd1.height - hd0.height)).toBeLessThanOrEqual(2);
  await expect(strip.locator('button.tier-tile[role="radio"]')).toHaveCount(3);
  const ghost = strip.locator("button.tier-ghost");
  await expect(ghost).toContainText("$26K");
  await expect(ghost).toHaveAttribute("aria-label", /Mainframe.*\$26K/);
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: shot("v7-strip-390x844.png") });

  await page.keyboard.press("Escape");
  await expect(strip).toBeHidden();
  await expect(pill).toBeFocused();
  await pill.click();
  await strip.locator('button.tier-tile[aria-label^="Toaster,"]').click();
  await expect(strip).toBeHidden();
  await expect(pill.locator(".tier-pill-name")).toHaveText("Toaster");
  await pill.click();
  await ghost.click();
  await expect(page.locator('.layout[data-view="upgrades"]')).toBeVisible();
  await expect(page.locator('.pane-upgrades .cur-tab[aria-selected="true"]')).toContainText(
    "Tools",
  );
  expect(watch.errors).toEqual([]);
});

test("3. Desktop 1280x800 always-expanded inline strip & M shortcut cycling", async ({ page }) => {
  const state = era1WorkstationState(25, true);
  const watch = await bootV2(page, { state, width: 1280, height: 800 });
  await expect(page.locator("button.tier-pill")).toBeHidden();
  const strip = page.locator('.tier-strip[role="radiogroup"]');
  await expect(strip).toBeVisible();
  const sel = strip.locator('button.tier-tile[data-selected="true"] .tier-tile-desktop');
  await expect(sel).toHaveText(/^Workstation · \d+ tok\/s · ×2$/);
  await assertZeroOverflow(page, 1280, 800);
  await page.screenshot({ path: shot("v7-strip-1280x800.png") });

  for (const re of [
    /^Tab-complete · \d+ tok\/s · ×1$/,
    /^Toaster · \d+ tok\/s · ×1\.1$/,
    /^Workstation · \d+ tok\/s · ×2$/,
  ]) {
    await page.keyboard.press("m");
    await expect(sel).toHaveText(re);
  }
  expect(watch.errors).toEqual([]);
});

test("4. Dry-tank affordability, zero hint text & one-time wordless caret pop (390)", async ({
  page,
}) => {
  const state = era1WorkstationState(5, false);
  const watch = await bootV2(page, { state, width: 390, height: 844 });
  const pill = page.locator("button.tier-pill");
  await expect(pill).toBeVisible();
  const aria = (await pill.getAttribute("aria-label")) ?? "";
  expect(aria).toContain("needs 9 tokens");
  expect(aria).toContain("Toaster is ready");
  expect(await normText(page.locator(".prompt-stage"))).not.toMatch(
    /switch|try toaster|lower tier|ready instead/i,
  );
  await expect(page.locator('button.tier-tile[data-selected="true"]')).toHaveAttribute(
    "data-affordable",
    "false",
  );
  await expect(page.locator('button.tier-tile[aria-label^="Toaster,"]')).toHaveAttribute(
    "data-affordable",
    "true",
  );
  await pill.click();
  await expect(page.locator('.tier-strip[role="radiogroup"]')).toBeVisible();
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: shot("v7-dry-tank-390x844.png") });
  await page.keyboard.press("Escape");

  const caret = page.locator(".tier-pill-caret");
  await expect(caret).toHaveAttribute("data-dry-cue", /^(hold|pop)$/, { timeout: 2_500 });
  expect(await readPersistedDryCueShown(page)).toBe(true);
  await expect(caret).not.toHaveAttribute("data-dry-cue", /.+/, { timeout: 2_000 });
  await page.waitForTimeout(1_300);
  await expect(caret).not.toHaveAttribute("data-dry-cue", /.+/);
  expect(watch.errors).toEqual([]);
});

test("5. Model shop rows (20px glyph, Speed/Weight) & 48px Benchmark cards (300% + 131%)", async ({
  page,
  browser,
}) => {
  const watch = await bootV2(page, { state: megaclusterShopState(), width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  const megaCard = page.locator('.pane-upgrades button.upg-card[data-upgrade-id="quill_swarm"]');
  await expect(megaCard).toBeVisible();
  const glyphBox = await readBox(megaCard.locator(".upg-icon-tier .icon"), "upg-icon-tier .icon");
  expect([Math.round(glyphBox.width), Math.round(glyphBox.height)]).toEqual([20, 20]);
  const stats = await normText(megaCard.locator(".upg-tier-stats"));
  expect(stats).toMatch(/^Speed \d+(?:\.\d+)?K? tok\/s · ×\d+(?:\.\d+)?/);
  expect(stats).not.toContain("◆");
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: shot("v7-shop-models-390x844.png") });

  await megaCard.click();
  await assertBenchmarkModal(page, {
    title: "Introducing Teraflop Megacluster",
    iconHref: "#i-tier-flagship",
    breakoutPct: "300%",
    speedDelta: "Speed 222 → 429 tok/s",
    weightDelta: "Weight ×4 → ×6",
  });
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: shot("v7-benchmark-megacluster-390x844.png") });
  await page.locator("dialog.modal.bench button.bench-cta").click();
  await expect(page.locator("dialog.modal.bench")).toBeHidden();

  const ctx2 = await browser.newContext();
  const page2 = await ctx2.newPage();
  const watch2 = await bootV2(page2, { state: toasterUnlockState(), width: 390, height: 844 });
  await page2.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await page2.locator('.pane-upgrades button.upg-card[data-upgrade-id="quill_chat"]').click();
  await assertBenchmarkModal(page2, {
    title: "Introducing Teraflop Toaster",
    iconHref: "#i-tier-fast",
    breakoutPct: "131%",
    speedDelta: "Speed 7 → 46 tok/s",
    weightDelta: "Weight ×1 → ×1.1",
  });
  await assertZeroOverflow(page2, 390, 844);
  await ctx2.close();
  expect([...watch.errors, ...watch2.errors]).toEqual([]);
});
