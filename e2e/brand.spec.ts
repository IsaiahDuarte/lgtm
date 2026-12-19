/**
 * Brand & Header Lockup E2E suite ("The LGTM Key"):
 * - Single document <h1> ("LGTM"), sr-only (0px space) on phone/tablet (<60rem), visible lockup on desktop (>=60rem)
 * - Theme-aware sprite tokens (`--approve` flips between dark and light)
 * - Windows High Contrast (`forced-colors: active`) system-colour override + screenshot
 * - Live `<meta name="theme-color">` sync across dark/light toggles
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createInitialState } from "../src/core/state";
import { createDevActState } from "../src/shell/dev-act";
import {
  assertZeroOverflow,
  bootV2,
  GAME_TITLE,
  openHeaderMenuItem,
  withTipsDismissed,
} from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

for (const theme of ["dark", "light"] as const) {
  test(`brand heading stays sr-only (0px space) on 390x844 (${theme})`, async ({ page }) => {
    const watch = await bootV2(page, {
      state: withTipsDismissed(createInitialState(2026)),
      width: 390,
      height: 844,
      theme,
    });

    await expect(page).toHaveTitle(GAME_TITLE);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: "LGTM" })).toHaveCount(1);
    await expect(page.locator("header.hdr svg.hdr-mark")).toBeHidden();

    const brandBox = await page.locator("header.hdr .hdr-brand").boundingBox();
    expect(brandBox).not.toBeNull();
    if (brandBox) expect(brandBox.width).toBeLessThanOrEqual(1);

    const hdrBox = await page.locator("header.hdr").boundingBox();
    expect(hdrBox).not.toBeNull();
    if (hdrBox) expect(hdrBox.height).toBeLessThanOrEqual(58);

    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      "content",
      theme === "light" ? "#f7f8f9" : "#121317",
    );
    await assertZeroOverflow(page, 390, 844);
    expect(watch.errors).toEqual([]);
  });

  test(`desktop brand lockup on 1280x800 (${theme}): Plex Mono 700 wordmark, no overlap`, async ({
    page,
  }) => {
    const watch = await bootV2(page, {
      state: withTipsDismissed(createDevActState(2026, 2)),
      width: 1280,
      height: 800,
      theme,
    });

    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();
    const approveToken = await page
      .locator("header.hdr svg.hdr-mark")
      .evaluate((node) => getComputedStyle(node).getPropertyValue("--approve").trim());
    expect(approveToken).toBe(theme === "light" ? "#7cd66b" : "#8be17a");
    const word = page.locator("header.hdr .hdr-word");
    await expect(word).toBeVisible();
    await expect(word).toHaveText("LGTM");

    const wordStyle = await word.evaluate((node) => {
      const style = getComputedStyle(node);
      return { family: style.fontFamily, weight: style.fontWeight };
    });
    expect(wordStyle.family).toContain("IBM Plex Mono");
    expect(wordStyle.weight).toBe("700");

    const hdrBox = await page.locator("header.hdr").boundingBox();
    const brandBox = await page.locator("header.hdr .hdr-brand").boundingBox();
    const balBox = await page.locator("header.hdr .bal").boundingBox();
    expect(hdrBox).not.toBeNull();
    expect(brandBox).not.toBeNull();
    expect(balBox).not.toBeNull();
    if (hdrBox) expect(hdrBox.height).toBeLessThanOrEqual(58);
    if (brandBox && balBox) {
      expect(brandBox.x + brandBox.width).toBeLessThan(balBox.x);
    }

    await assertZeroOverflow(page, 1280, 800);
    expect(watch.errors).toEqual([]);
  });
}

test("brand mark in forced-colors mode uses system colours and saves verification screenshot", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  const watch = await bootV2(page, {
    state: withTipsDismissed(createInitialState(2026)),
    width: 1280,
    height: 800,
  });

  const mark = page.locator("header.hdr svg.hdr-mark");
  await expect(mark).toBeVisible();
  const styles = await mark.evaluate((node) => {
    const computed = getComputedStyle(node);
    return {
      adjust: computed.forcedColorAdjust,
      edge: computed.getPropertyValue("--edge").trim(),
    };
  });
  expect(styles.adjust).toBe("none");
  expect(styles.edge.length).toBeGreaterThan(0);
  expect(styles.edge.toLowerCase()).not.toBe("#030304");

  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "v5-brand-forced-colors-1280x800.png"),
  });
  expect(watch.errors).toEqual([]);
});

test("meta[name=theme-color] tracks live Settings theme toggles", async ({ page }) => {
  const watch = await bootV2(page, {
    state: withTipsDismissed(createInitialState(2026)),
    width: 390,
    height: 844,
    theme: "dark",
  });

  const meta = page.locator('meta[name="theme-color"]');
  await expect(meta).toHaveAttribute("content", "#121317");

  await openHeaderMenuItem(page, "Settings");
  const settings = page.locator("dialog.settings-modal");
  await settings.getByRole("button", { name: "Light" }).click();
  await expect(meta).toHaveAttribute("content", "#f7f8f9");

  await settings.getByRole("button", { name: "Dark" }).click();
  await expect(meta).toHaveAttribute("content", "#121317");

  expect(watch.errors).toEqual([]);
});

test("header Career/Endless button is a crisp 36px tactile face with trophy pip", async ({
  page,
}) => {
  const base = withTipsDismissed(createInitialState(2026));
  const endless: typeof base = {
    ...base,
    achievements: ["first_ship"],
    ending: {
      chosenEndingId: "ending_review_true",
      unlockedEndingIds: ["ending_review_true"],
      endlessUnlocked: true,
      endlessActive: true,
      reachedAtSec: base.clock.elapsedSec,
    },
  };
  const watch = await bootV2(page, { state: endless, width: 390, height: 844 });
  const goal = page.locator("button.hdr-goal.is-endless");
  const face = goal.locator(".hdr-goal-face");
  const dot = goal.locator(".hdr-goal-glyph > .hdr-goal-dot");
  await expect(face.locator(".hdr-goal-short")).toBeVisible();
  await expect(face.locator(".hdr-goal-short")).toHaveText("∞ Endless");
  await expect(goal.locator(".hdr-goal-meter")).toBeHidden();
  await expect(dot).toBeVisible();
  const m = await face.evaluate((n) => {
    const s = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    return { bw: s.borderTopWidth, br: s.borderRadius, sh: s.boxShadow, h: r.height, w: r.width };
  });
  expect([m.bw, m.br]).toEqual(["2px", "5px"]);
  expect(m.sh).toContain("0px 2px 0px");
  expect(m.h).toBeGreaterThanOrEqual(34);
  expect(m.h).toBeLessThanOrEqual(38);
  expect(m.w).toBeGreaterThanOrEqual(120);
  await goal.click();
  await expect(goal).toHaveAttribute("aria-expanded", "true");
  await expect(dot).toBeHidden();
  expect(await goal.evaluate((n) => getComputedStyle(n).boxShadow)).toBe("none");
  expect(await face.evaluate((n) => getComputedStyle(n).boxShadow)).toBe("none");
  expect(watch.errors).toEqual([]);
});
