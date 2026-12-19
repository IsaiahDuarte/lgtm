/**
 * V5 Navigation & Menu Rethink E2E suite — Part 2 (assertions 9–15 of spec §7.6).
 */
import { expect, test } from "@playwright/test";
import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { JOB_HOP_PERKS } from "../src/core/content/act23/bosses-endings";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { seconds } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2, mockLeaderboardApi, openHeaderMenuItem, withTipsDismissed } from "./v2-helpers";

test("9. Shortcuts: digits 1-4, ? and , on phone & desktop, disabled off, ignored in input", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  // Phone shortcuts
  const watch = await bootV2(page, {
    state: withTipsDismissed(createDevActState(2026, 2)),
    width: 390,
    height: 844,
  });
  for (const [key, view] of [
    ["2", "upgrades"],
    ["3", "squawk"],
    ["4", "career"],
    ["1", "code"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(page.locator(`.layout[data-view="${view}"]`)).toBeVisible();
  }
  await page.keyboard.press("?");
  await expect(page.locator("dialog.help-modal")).toBeVisible();
  await page.keyboard.press("?");
  await expect(page.locator("dialog.help-modal")).toBeHidden();
  await page.keyboard.press(",");
  await expect(page.locator("dialog.settings-modal")).toBeVisible();
  await page.keyboard.press("Escape");

  // Inside leaderboard handle input: shortcuts must not fire
  await page.keyboard.press("4");
  await page.locator("#career-tab-leaders").click();
  const handle = page.locator("#lb-handle-input");
  await expect(handle).toBeVisible();
  await handle.click();
  await page.keyboard.type("2?,");
  await expect(handle).toHaveValue("2?,");
  await expect(page.locator("dialog.help-modal")).toBeHidden();
  await expect(page.locator("dialog.settings-modal")).toBeHidden();
  await expect(page.locator('.layout[data-view="career"]')).toBeVisible();

  // Turn off Keyboard shortcuts in Settings > Play -> none fire
  await page.locator("button.hdr-settings").click();
  await page.locator("#set-tab-play").click();
  await page.getByRole("switch", { name: "Keyboard shortcuts" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("1");
  await expect(page.locator('.layout[data-view="career"]')).toBeVisible();
  await page.keyboard.press("?");
  await expect(page.locator("dialog.help-modal")).toBeHidden();
  await page.keyboard.press(",");
  await expect(page.locator("dialog.settings-modal")).toBeHidden();

  // Desktop shortcuts: 2/3/4 select rail tabs, 1 focuses primary code key
  const dWatch = await bootV2(page, {
    state: withTipsDismissed(createDevActState(2026, 2)),
    width: 1280,
    height: 800,
  });
  for (const [key, side] of [
    ["3", "squawk"],
    ["4", "career"],
    ["2", "upgrades"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(page.locator(`.side-tab[data-side="${side}"]`)).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }
  await page.keyboard.press("1");
  await expect(page.locator("button.dock-primary")).toBeFocused();
  expect([...watch.errors, ...dWatch.errors]).toEqual([]);
});

test("10. Takeover suppression, live auto-return, and Esc layering on job hop (390)", async ({
  browser,
}) => {
  const ctx1 = await browser.newContext();
  const page = await ctx1.newPage();
  const base = withTipsDismissed(createInitialState(2026));
  const imminentIncident: GameState = {
    ...base,
    events: {
      ...base.events,
      pendingWarning: {
        kind: "incident",
        message: "API 503 spike",
        remainingSec: seconds(0.8),
        incidentScripted: true,
      },
    },
  };
  const watch = await bootV2(page, { state: imminentIncident, width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]').click();
  await expect(page.locator('.layout[data-view="squawk"]')).toBeVisible();

  // Live incident transition auto-returns to code and announces it
  await expect(page.locator('section.takeover[data-kind="incident"]')).toBeVisible({
    timeout: 5_000,
  });
  await expect(page.locator('.layout[data-view="code"]')).toBeVisible();
  await expect(page.locator(".announcer")).toContainText(/back to code/i);

  // Digit shortcut 2 is suppressed during takeover
  await page.keyboard.press("2");
  await expect(page.locator('.layout[data-view="code"]')).toBeVisible();

  // Tapping Upgrades mid-incident shows banded .bar-back[data-takeover="incident"]
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await expect(page.locator('button.bar-back[data-takeover="incident"]')).toBeVisible();
  await ctx1.close();

  // Job hop: Esc from a phone view returns to code without dismissing the job hop takeover
  const ctx2 = await browser.newContext();
  const hopPage = await ctx2.newPage();
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const hopWatch = await bootV2(hopPage, {
    state: {
      ...act2,
      defeatedBossIds: ["act2_3am_sev1"],
      jobHopOffer: {
        fromAct: 2,
        toAct: 3,
        perkChoices: JOB_HOP_PERKS.map((p) => p.id),
        offeredAtSec: act2.clock.elapsedSec,
      },
    },
    width: 390,
    height: 844,
  });
  await expect(hopPage.locator('section.takeover[data-kind="jobhop"]')).toBeVisible();
  await hopPage.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await expect(hopPage.locator('button.bar-back[data-takeover="jobhop"]')).toBeVisible();
  await hopPage.keyboard.press("Escape");
  await expect(hopPage.locator('.layout[data-view="code"]')).toBeVisible();
  await expect(hopPage.locator('section.takeover[data-kind="jobhop"]')).toBeVisible();
  await ctx2.close();
  expect([...watch.errors, ...hopWatch.errors]).toEqual([]);
});

test("11. Colour audit: accent dot, neutral Join/Endless/board tabs, monochrome podium", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const act3 = withTipsDismissed(createDevActState(2026, 3));
  const firstBadge = V1_ACHIEVEMENTS[0].id;
  const seeded: GameState = {
    ...act3,
    achievements: [firstBadge],
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: false,
      reachedAtSec: act3.clock.elapsedSec,
    },
  };
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  const tokens = await page.evaluate(() => {
    const resolveColor = (varName: string): string => {
      const probe = document.createElement("div");
      probe.style.backgroundColor = `var(${varName})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    };
    const dot = document.querySelector(".hdr-goal-dot");
    return {
      accent: resolveColor("--accent"),
      accentFill: resolveColor("--accent-fill"),
      sense: resolveColor("--sense"),
      dotBg: dot ? getComputedStyle(dot).backgroundColor : "",
    };
  });
  expect(tokens.dotBg).toBe(tokens.accent);

  await page.locator("button.hdr-goal").click();
  await page.locator("#career-tab-endings").click();
  const endlessBg = await page
    .getByRole("button", { name: /Enter Endless Mode/ })
    .evaluate((n) => getComputedStyle(n).backgroundColor);
  expect(endlessBg).not.toBe(tokens.accentFill);

  await page.locator("#career-tab-leaders").click();
  await expect(page.locator(".lb-pod-first")).toBeVisible();
  const lbColors = await page.evaluate(() => {
    const bg = (sel: string): string => {
      const node = document.querySelector(sel);
      return node ? getComputedStyle(node).backgroundColor : "";
    };
    const fg = (sel: string): string => {
      const node = document.querySelector(sel);
      return node ? getComputedStyle(node).color : "";
    };
    return {
      joinBg: bg(".lb-join button"),
      boardBg: bg('.lb-board[aria-selected="true"]'),
      podColor: fg(".lb-pod-first"),
      stepColor: fg(".lb-pod-first .lb-pod-step"),
    };
  });
  expect(lbColors.joinBg).not.toBe(tokens.accentFill);
  expect(lbColors.boardBg).not.toBe(tokens.accentFill);
  expect(lbColors.podColor).not.toBe(tokens.sense);
  expect(lbColors.stepColor).not.toBe(tokens.sense);
  expect(watch.errors).toEqual([]);
});

test("12. Guide replay walkthrough runs 6 steps and leaves game state untouched", async ({
  page,
}) => {
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const watch = await bootV2(page, { state: act2, width: 390, height: 844 });
  await expect(page.locator(".first-hint")).toBeHidden();
  await openHeaderMenuItem(page, "How to play");
  const dialog = page.locator("dialog.help-modal");
  await dialog.getByRole("button", { name: "Replay" }).click();
  await expect(dialog.locator("section.guide-walk p.sr-only")).toContainText("Step 1 of 6");
  for (let i = 0; i < 5; i += 1) {
    await dialog.getByRole("button", { name: "Next", exact: true }).click();
  }
  await dialog.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.locator("#guide-panel-basics")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".first-hint")).toBeHidden();
  expect(watch.errors).toEqual([]);
});

test("13. Settings tabs: fixed desktop height (1280) and full-screen sheet (390)", async ({
  page,
}) => {
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const dWatch = await bootV2(page, { state: act2, width: 1280, height: 800 });
  await page.locator("button.hdr-settings").click();
  const dialog = page.locator("dialog.settings-modal");
  await expect(dialog.locator('[role="tab"]')).toHaveCount(4);
  const hDisplay = (await dialog.boundingBox())?.height ?? 0;
  await page.locator("#set-tab-saves").click();
  const hSaves = (await dialog.boundingBox())?.height ?? 0;
  expect(Math.abs(hDisplay - hSaves)).toBeLessThanOrEqual(1);

  const pWatch = await bootV2(page, { state: act2, width: 390, height: 844 });
  await page.locator("button.hdr-settings").click();
  const dBox = await page.locator("dialog.settings-modal").boundingBox();
  const fBox = await page.locator("dialog.settings-modal .modal-foot").boundingBox();
  expect(dBox && fBox).toBeTruthy();
  if (dBox && fBox) {
    expect(Math.abs(dBox.width - 390)).toBeLessThanOrEqual(1);
    expect(fBox.y + fBox.height).toBeLessThanOrEqual(845);
  }
  expect([...dWatch.errors, ...pWatch.errors]).toEqual([]);
});

test("14 & 15. Forced colors outlines/borders and reduced motion", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  const act2 = withTipsDismissed(createDevActState(2026, 2));
  const watch = await bootV2(page, { state: act2, width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  const styles = await page.evaluate(() => {
    const cs = (sel: string): CSSStyleDeclaration | null => {
      const node = document.querySelector(sel);
      return node ? getComputedStyle(node) : null;
    };
    return {
      tabOutline: cs('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]')?.outlineStyle,
      backBorder: cs("button.bar-back")?.borderTopStyle,
      paneAnim: cs(".pane-upgrades")?.animationName,
    };
  });
  expect(styles.tabOutline).not.toBe("none");
  expect(styles.backBorder).not.toBe("none");
  expect(styles.paneAnim).toBe("none");
  expect(watch.errors).toEqual([]);
});
