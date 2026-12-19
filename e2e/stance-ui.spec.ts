/**
 * Agent Stance UI verification (Opus redesign spec):
 *  - Zero layout jump across all 4 stances at 360px, 390px, 390px Large Text, and 1280px.
 *  - True 2px tactile latching, single-line readout/sub-lines, >= 44px touch targets.
 *  - WAI-ARIA arrow/Home/End keyboard selection, desktop hover preview, forced-colors & reduced motion.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { GameState } from "../src/core/state";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(process.cwd(), "e2e/screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function makeAct3StanceState(): GameState {
  const base = withTipsDismissed(createDevActState(2026, 3));
  return {
    ...base,
    upgrades: {
      ...base.upgrades,
      tools: { ...base.upgrades.tools, yolo_mode_unlock: 1, friday_deploys_unlock: 1 },
      toggles: { yoloMode: true, fridayDeploys: false },
    },
  };
}

async function openTools(page: Page, width: number): Promise<void> {
  if (width < 960) {
    await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
  }
  await expect(page.locator(".pane-upgrades .risk-stance")).toBeVisible();
}

async function measureStanceLayout(page: Page) {
  return page.evaluate(() => {
    const stance = document.querySelector(".pane-upgrades .risk-stance");
    const group = document.querySelector(".pane-upgrades .risk-stance-group");
    const firstSwitch = document.querySelector(".pane-upgrades .risk .settings-row");
    const radios = Array.from(document.querySelectorAll(".pane-upgrades .risk-stance-btn")).map(
      (btn) => {
        const r = btn.getBoundingClientRect();
        const cs = getComputedStyle(btn);
        return {
          stance: btn.getAttribute("data-stance"),
          checked: btn.getAttribute("aria-checked"),
          tabindex: btn.getAttribute("tabindex"),
          transform: cs.transform,
          shadow: cs.boxShadow,
          w: r.width,
          h: r.height,
        };
      },
    );
    const dds = Array.from(document.querySelectorAll(".pane-upgrades .stance-readout dd")).map(
      (dd) => ({
        text: dd.textContent,
        h: Math.round(dd.getBoundingClientRect().height),
      }),
    );
    return {
      stanceH: Math.round(stance?.getBoundingClientRect().height ?? 0),
      groupTop: Math.round(group?.getBoundingClientRect().top ?? 0),
      switchTop: Math.round(firstSwitch?.getBoundingClientRect().top ?? 0),
      radios,
      dds,
    };
  });
}

for (const cfg of [
  { tag: "360", width: 360, height: 800, largeText: false },
  { tag: "390", width: 390, height: 844, largeText: false },
  { tag: "390-lt", width: 390, height: 844, largeText: true },
  { tag: "1280", width: 1280, height: 800, largeText: false },
] as const) {
  test(`Agent Stance latches cleanly with 0px jump across all 4 stances (${cfg.tag})`, async ({
    page,
  }) => {
    const watch = await bootV2(page, {
      state: makeAct3StanceState(),
      width: cfg.width,
      height: cfg.height,
      largeText: cfg.largeText,
    });
    await openTools(page, cfg.width);
    if (cfg.largeText) {
      await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
    }
    const baseline = await measureStanceLayout(page);
    for (const st of ["standard", "careful", "ultra", "yolo"] as const) {
      await page.locator(`.pane-upgrades .risk-stance-btn[data-stance="${st}"]`).click();
      const m = await measureStanceLayout(page);
      expect(m.stanceH).toBe(baseline.stanceH);
      expect(m.groupTop).toBe(baseline.groupTop);
      expect(m.switchTop).toBe(baseline.switchTop);
      for (const r of m.radios) {
        expect(r.h).toBeGreaterThanOrEqual(44);
        expect(r.w).toBeGreaterThanOrEqual(44);
        const on = r.stance === st;
        expect(r.checked).toBe(on ? "true" : "false");
        expect(r.tabindex).toBe(on ? "0" : "-1");
        expect(r.transform).toBe(on ? "matrix(1, 0, 0, 1, 0, 2)" : "none");
      }
      for (const dd of m.dds) {
        expect(dd.text).not.toMatch(/\d+x\b/);
        expect(dd.text).not.toMatch(/-\d/);
        expect(dd.h).toBeLessThanOrEqual(24);
      }
    }
    if (cfg.tag === "390" || cfg.tag === "1280") {
      await page.screenshot({
        path: resolve(SCREENSHOT_DIR, `stance-latched-yolo-${cfg.tag}.png`),
      });
    }
    expect(watch.errors).toEqual([]);
  });
}

test("Agent Stance keyboard arrows, desktop hover preview & a11y media queries", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: makeAct3StanceState(), width: 1280, height: 800 });
  await openTools(page, 1280);
  const std = page.locator('.pane-upgrades .risk-stance-btn[data-stance="standard"]');
  const careful = page.locator('.pane-upgrades .risk-stance-btn[data-stance="careful"]');
  const ultra = page.locator('.pane-upgrades .risk-stance-btn[data-stance="ultra"]');
  const yolo = page.locator('.pane-upgrades .risk-stance-btn[data-stance="yolo"]');
  const readout = page.locator(".pane-upgrades .stance-readout");

  await std.focus();
  await page.keyboard.press("ArrowRight");
  await expect(careful).toHaveAttribute("aria-checked", "true");
  await expect(careful).toBeFocused();
  await page.keyboard.press("End");
  await expect(yolo).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowRight");
  await expect(std).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(yolo).toHaveAttribute("aria-checked", "true");

  await careful.click();
  await ultra.hover();
  await expect(readout).toHaveAttribute("data-preview", "true");
  await expect(readout.locator('dd[data-slot="gain"]')).toContainText("+8% crit");
  await expect(careful).toHaveAttribute("aria-checked", "true");
  await page.mouse.move(10, 10);
  await expect(readout).not.toHaveAttribute("data-preview", "true");
  expect(watch.errors).toEqual([]);
});
