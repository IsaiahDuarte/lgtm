import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Onboarding screenshots: second 0, the first active hunk, and a mid-run frame (PR #2 in flight)
 * at phone and desktop sizes in both themes, driven ONLY through the single-spot Clicker Dock.
 */
import { GAME_TITLE } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "1280x800", width: 1280, height: 800 },
] as const;
const THEMES = ["dark", "light"] as const;

async function seedPrefs(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.addInitScript((value) => {
    const prefs = {
      theme: value,
      textScale: "normal",
      reducedMotion: true,
      uncensoredChat: false,
      keyboardVolume: 0,
      sfxVolume: 0,
      haptics: false,
      activeSlot: 1,
    };
    window.localStorage.setItem("lgtm:prefs:v1", JSON.stringify(prefs));
  }, theme);
}

/** Presses the dock's primary whenever it is actionable. */
async function pressDockUntil(page: Page, done: () => Promise<boolean>, budgetMs: number) {
  const dock = page.locator("button.dock-primary");
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline && !(await done())) {
    if ((await dock.getAttribute("aria-disabled")) !== "true") await dock.click();
    await page.waitForTimeout(200);
  }
  expect(await done()).toBe(true);
}

async function shipFirstTicket(page: Page): Promise<void> {
  const goal = page.locator(".hdr-goal");
  await pressDockUntil(
    page,
    async () => !((await goal.getAttribute("title")) ?? "").startsWith("Bluefin v0.0"),
    35_000,
  );
}

/** Plays ticket #2 until its PR is on the conveyor, then prompts so a fresh hunk is on screen. */
async function playIntoMidRun(page: Page): Promise<void> {
  const activeStub = page.locator('.cv-stub:not([hidden]):not([data-state="shipped"])');
  await pressDockUntil(page, async () => (await activeStub.count()) > 0, 25_000);
  const lgtm = page.getByRole("button", { name: /^LGTM/ });
  await pressDockUntil(page, () => lgtm.isVisible(), 15_000);
}

async function assertHintClearsStage(page: Page): Promise<void> {
  const hintBox = await page.locator(".first-hint").boundingBox();
  const cardBox = await page.locator(".pr-card").boundingBox();
  const dockBox = await page.locator(".dock").boundingBox();
  expect(hintBox).not.toBeNull();
  expect(cardBox).not.toBeNull();
  expect(dockBox).not.toBeNull();
  if (!hintBox || !cardBox || !dockBox) return;
  expect(hintBox.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height - 1);
  expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(dockBox.y + 1);
}

mkdirSync(SCREENSHOT_DIR, { recursive: true });

for (const viewport of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`onboarding frames ${viewport.name} ${theme}`, async ({ page }) => {
      test.setTimeout(90_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      await seedPrefs(page, theme);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const shot = (frame: string): Promise<Buffer> =>
        page.screenshot({
          path: resolve(SCREENSHOT_DIR, `onboarding-${frame}-${viewport.name}-${theme}.png`),
        });

      await page.goto("./");
      await expect(page).toHaveTitle(GAME_TITLE);
      await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();
      const dock = page.locator("button.dock-primary");
      const hint = page.locator(".first-hint");
      await expect(dock).toHaveAccessibleName(/^Prompt/);
      await expect(dock.locator(".dock-fuel")).toBeVisible();
      await expect(hint).toBeVisible();
      await expect(hint).toHaveAttribute("data-step", "first-prompt");
      await expect(hint.locator(".first-hint-kicker")).toHaveText("Step 1/6 · Prompt");
      await expect(hint.locator(".first-hint-title")).toHaveText("Prompt your AI to write code");
      await expect(hint.locator('button.first-hint-x[aria-label="Dismiss tip"]')).toBeVisible();
      await expect(
        hint.locator('button.first-hint-skip[aria-label="Skip guided tutorial"]'),
      ).toBeVisible();
      await expect(page.locator(".prompt-stage")).toBeVisible();
      await expect(page.locator(".prompt-stage-text")).toHaveText(
        "make the button blue. Make no mistakes.",
      );
      await assertHintClearsStage(page);
      await expect(page.locator(".pr-card .pr-card-badge")).toHaveText("PR #1");
      await expect(page.locator('.pr-tray .pr-block[data-state="pending"]').first()).toBeVisible();
      await expect(page.locator(".conveyor")).toHaveAttribute("data-idle", "true");
      await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Bluefin v0\.0/);
      await expect(page.locator(".desk, .tut, .golden-note")).toHaveCount(0);
      await shot("0-second-zero");

      await dock.click();
      const lgtm = page.getByRole("button", { name: /^LGTM/ });
      await expect(lgtm).toBeVisible({ timeout: 10_000 });
      await expect(page.locator(".prompt-stage")).toBeHidden();
      await expect(page.locator(".hunk.is-active .hunk-prompt-line")).toBeVisible();
      await expect(page.locator(".hunk.is-active .hunk-quote")).toBeVisible();
      await expect(dock).toHaveAccessibleName(/^LGTM \+\$\d/);
      await expect(page.getByRole("button", { name: /^Review \+XP/ })).toBeVisible();
      await expect(hint).toHaveAttribute("data-step", "first-verdict");
      await expect(hint.locator(".first-hint-title")).toHaveText(
        "LGTM for cash — or Review for XP",
      );
      expect(await page.locator(".hunk.is-active .ln").count()).toBeGreaterThanOrEqual(4);
      await expect(page.locator(".swipe-progress, .ghost-hand, .hunk-actions, .tut")).toHaveCount(
        0,
      );
      await shot("1-active-hunk");

      await lgtm.click();
      await expect(hint).toHaveAttribute("data-step", "first-pr-ready");
      await expect(hint.locator(".first-hint-title")).toHaveText("Open PR #1 to ship your work");
      await expect(page.locator(".dock-pop.is-cash")).toHaveText(/^\+\$\d/);
      await expect(page.locator(".pr-card")).toHaveAttribute("data-ready", "true");
      await expect(dock).toHaveAccessibleName(/^Commit & Open PR #1/);
      await dock.click();
      await expect(hint).not.toHaveAttribute("data-step", "first-pr-ready");
      await expect(hint).toHaveAttribute("data-step", "first-merge");
      await hint.locator('button.first-hint-skip[aria-label="Skip guided tutorial"]').click();
      await expect(hint).toBeHidden();
      await expect(page.locator(".conveyor")).not.toHaveAttribute("data-idle", "true");
      await expect(page.locator(".conveyor .cv-stub")).toBeVisible();
      await shipFirstTicket(page);
      await playIntoMidRun(page);
      await expect(page.locator(".conveyor .cv-stub")).toBeVisible();
      await expect(page.locator(".product-preview")).toHaveCount(0);
      await expect(page.locator(".hdr-goal")).toHaveAttribute("title", /^Bluefin v0\.1/);
      const conveyorFits = await page.locator(".conveyor").evaluate((conveyor) => {
        const box = conveyor.getBoundingClientRect();
        const thumb = document.querySelector(".thumb")?.getBoundingClientRect();
        const labels = [...conveyor.querySelectorAll(".cv-lbl")].filter(
          (node) => getComputedStyle(node).display !== "none",
        );
        return (
          labels.length > 0 &&
          labels.every((node) => {
            const r = node.getBoundingClientRect();
            return (
              r.top >= box.top - 1 &&
              r.bottom <= box.bottom + 1 &&
              (thumb === undefined || r.bottom <= thumb.top + 1)
            );
          })
        );
      });
      expect(conveyorFits).toBe(true);
      await shot("2-mid-run");
      expect(errors).toEqual([]);
    });
  }
}
