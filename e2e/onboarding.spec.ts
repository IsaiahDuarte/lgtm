import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Onboarding screenshots: second 0, the first active hunk and a mid-run frame (ticket #2 in flight)
 * at phone and desktop sizes in both themes, driven ONLY through the single-spot Clicker Dock: the
 * same bottom button prompts, LGTMs, commits + opens the PR and merges. No swipe UI anywhere.
 */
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

/** Presses the dock's primary whenever it is actionable (never hunting around the screen). */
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
  const version = page.locator(".hdr-version");
  await pressDockUntil(
    page,
    async () => (await version.textContent())?.trim() !== "Bluefin v0.0",
    35_000,
  );
}

/** Plays ticket #2 until its PR is in the pipeline, then prompts so a fresh hunk is on screen. */
async function playIntoMidRun(page: Page): Promise<void> {
  const strip = page.locator('.pr-strip:not([hidden]):not([data-tone="shipped"])');
  await pressDockUntil(page, async () => (await strip.count()) > 0, 25_000);
  const lgtm = page.getByRole("button", { name: /^LGTM/ });
  await pressDockUntil(page, () => lgtm.isVisible(), 15_000);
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
      const dock = page.locator("button.dock-primary");
      const status = page.locator(".status-line");
      await expect(dock).toHaveAccessibleName(/^Prompt Code/);
      await expect(status).toContainText("Tap Prompt Code");
      await expect(page.locator(".editor-empty")).toBeVisible();
      await expect(page.locator(".pr-strip")).toBeHidden();
      await expect(page.locator(".desk, .quickbuy, .golden-note")).toHaveCount(0);
      await expect(page.locator(".hdr-version")).toHaveText("Bluefin v0.0");
      await expect(page.locator(".ticket-progress")).toContainText(/0\/\d+ prompts? · \d+ left/);
      await expect(dock).toContainText(/PR #1 · 0\/\d+ \(\d+ left\) · -2 ◆/);
      await shot("0-second-zero");

      await dock.click();
      const lgtm = page.getByRole("button", { name: /^LGTM/ });
      await expect(lgtm).toBeVisible({ timeout: 10_000 });
      await expect(dock).toHaveAccessibleName(/^LGTM\. \+\$\d/);
      await expect(page.getByRole("button", { name: /^AI Review/ })).toBeVisible();
      await expect(status).toContainText(
        /^LGTM ships now \(\+\$\d+[^)]*\) · AI Review scans for bugs \(\+XP\) · or tap a buggy line$/,
      );
      expect(await page.locator(".hunk.is-active .ln").count()).toBeGreaterThanOrEqual(5);
      await expect(page.locator(".swipe-progress, .ghost-hand, .hunk-actions, .guide")).toHaveCount(
        0,
      );
      await shot("1-active-hunk");

      await lgtm.click();
      await expect(page.locator(".dock-pop.is-cash")).toHaveText(/^\+\$\d/);
      await expect(dock).toHaveAccessibleName(/^Commit & Open PR/);
      await dock.click();
      await expect(page.locator(".pr-strip .pr-heading")).toHaveText(/^(Shipping )?PR #1/);
      await shipFirstTicket(page);
      await playIntoMidRun(page);
      if (viewport.width < 1280) {
        await expect(page.locator(".pr-strip")).toBeVisible();
      } else {
        await expect(page.locator(".ops-rail .ops-pr").first()).toBeVisible();
      }
      await expect(page.locator(".hdr-version")).toHaveText("Bluefin v0.1");
      await shot("2-mid-run");
      expect(errors).toEqual([]);
    });
  }
}
