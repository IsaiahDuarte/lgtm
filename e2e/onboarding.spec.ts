import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Onboarding screenshots: second 0, the first active hunk and a mid-run frame (ticket #2 in flight)
 * at phone and desktop sizes in both themes. Every frame also asserts the Next-step guide is present.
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

async function shipFirstTicket(page: Page): Promise<void> {
  const previewTag = page.locator(".preview-tag");
  const guideCta = page.locator("button.guide-cta:not([hidden])");
  const prAction = page.locator(
    "section.pipeline button.pr.action:not([hidden]), section.pipeline button.pr.bounced:not([hidden])",
  );
  const deadline = Date.now() + 35_000;
  while (Date.now() < deadline && (await previewTag.textContent())?.trim() === "v0.0") {
    if (await guideCta.isVisible()) await guideCta.click();
    else if (await prAction.first().isVisible()) await prAction.first().click();
    await page.waitForTimeout(250);
  }
  await expect(previewTag).not.toHaveText("v0.0");
}

/** Plays ticket #2 until its PR is in the pipeline, then prompts so a fresh hunk is on screen. */
async function playIntoMidRun(page: Page): Promise<void> {
  const lgtm = page.getByRole("button", { name: /^LGTM/ });
  const guideCta = page.locator("button.guide-cta:not([hidden])");
  const prCards = page.locator("section.pipeline button.pr:not([hidden]):not(.shipped)");
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline && (await prCards.count()) === 0) {
    if (await lgtm.isVisible()) await lgtm.click();
    else if (await guideCta.isVisible()) await guideCta.click();
    else await page.locator("button.prompt").click();
    await page.waitForTimeout(200);
  }
  await page.locator("button.prompt").click();
  await expect(lgtm).toBeVisible({ timeout: 10_000 });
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
      const guide = page.getByRole("group", { name: "Next step" });
      await expect(guide).toContainText("Tap Prompt");
      await expect(page.locator(".editor-empty")).toBeVisible();
      await expect(page.locator("section.pipeline .stages")).toBeHidden();
      await shot("0-second-zero");

      await page.locator("button.prompt").click();
      await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
      await expect(guide).toContainText("LGTM accepts it fast");
      await shot("1-active-hunk");

      await page.getByRole("button", { name: /^LGTM/ }).click();
      await expect(guide.getByRole("button", { name: /^Commit/ })).toBeVisible();
      await shipFirstTicket(page);
      await playIntoMidRun(page);
      await expect(page.locator("section.pipeline .stages")).toBeVisible();
      await shot("2-mid-run");
      expect(errors).toEqual([]);
    });
  }
}
