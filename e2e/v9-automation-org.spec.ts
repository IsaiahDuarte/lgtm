/**
 * LGTM V9 Automation & Org-Map E2E Verification + 22-PNG Visual Review Suite.
 * Verifies Opus Spec §§1–12 across Act 1, Era 2 Foreman, Era 3 Org Map, and Endless Mode.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { assertZeroOverflow, bootV2, withTipsDismissed } from "./v2-helpers";
import type { Watch } from "./v2-helpers";
import { buildAct1V9State, buildEra2ForemanV9State } from "./v9-fixtures-act12";
import { buildEra3OrgV9State } from "./v9-fixtures-org";
import { captureTelemetryAndPng } from "./v9-telemetry";

test.describe.configure({ mode: "serial" });

async function bootFresh(
  page: Page,
  state: GameState,
  width: number,
  height: number,
  largeText = false,
): Promise<Watch> {
  if (page.url() !== "about:blank") {
    await page.evaluate(() => {
      window.sessionStorage.removeItem("__v2Seeded");
    });
  }
  return bootV2(page, { state, width, height, largeText });
}

async function checkInvariants(
  page: Page,
  file: string,
  width: number,
  height: number,
  largeText = false,
): Promise<void> {
  const t = await captureTelemetryAndPng(page, { file, width, height, largeText });
  expect(t.overflowPx, `${file} overflow`).toBeLessThanOrEqual(0);
  expect(t.hdrV9Descendants, `${file} zero V9 in .hdr`).toBe(0);
  expect(t.prTrustInHead, `${file} trust not in head`).toBe(0);
  expect(t.hdrHeight, `${file} .hdr-inner height`).toBeLessThanOrEqual(56);
  expect(t.hdrGoalFaceHeight, `${file} .hdr-goal-face height`).toBeCloseTo(36, 0);
  if (width === 390 && !largeText && t.prTitleWidth !== null) {
    expect(t.prTitleWidth, `${file} PR title >= 180px`).toBeGreaterThanOrEqual(180);
  }
  if (width <= 390 && t.playfieldPct !== null) {
    expect(t.playfieldPct, `${file} playfield >= 50%`).toBeGreaterThanOrEqual(50);
  }
}

test("Act 1 t=0 cleanliness: zero V9 visible, 3-zone header, PR title >= 180px", async ({
  page,
}) => {
  for (const [file, w, h] of [
    ["01-act1-t0-390.png", 390, 844],
    ["02-act1-t0-1280.png", 1280, 800],
  ] as const) {
    const watch = await bootFresh(page, createInitialState(2026), w, h);
    await expect(page.locator(".prompt-latch")).toBeHidden();
    await expect(page.locator(".pr-card-trust")).toBeHidden();
    await expect(page.locator(".queue-pill")).toBeHidden();
    await expect(page.locator(".seats")).toBeHidden();
    await expect(page.locator(".org-ctrl")).toBeHidden();
    await checkInvariants(page, file, w, h);
    expect(watch.errors).toEqual([]);
  }
  const w360 = await bootFresh(page, createInitialState(2026), 360, 800);
  await assertZeroOverflow(page, 360, 800);
  expect(w360.errors).toEqual([]);
});

test("Act 1 Prompt Latch toggle (L + click + dock mirror)", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  const watch = await bootFresh(page, buildAct1V9State({ includeActiveHunks: false }), 390, 844);
  const latch = page.locator(".prompt-latch");
  const primary = page.locator("button.dock-primary");
  await expect(latch).toHaveAttribute("aria-pressed", "true");
  await expect(primary).toHaveAttribute("data-latched", "true");
  await expect(primary.locator(".dock-sub")).toContainText("Auto-prompting");
  await checkInvariants(page, "03b-act1-prompt-latch-390.png", 390, 844);
  await latch.click();
  await expect(latch).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("KeyL");
  await expect(latch).toHaveAttribute("aria-pressed", "true");
  await primary.click();
  await expect(latch).toHaveAttribute("aria-pressed", "false");
  expect(watch.errors).toEqual([]);
});

test("Act 1 risk border, .ln-fold, lint stamp, Priya trust, Batch Skim & Large Text", async ({
  page,
}) => {
  for (const [file, w, h, lt] of [
    ["03-act1-latch-risk-fold-priya-390.png", 390, 844, false],
    ["04-act1-latch-risk-fold-priya-360.png", 360, 800, false],
    ["05-act1-latch-risk-fold-priya-1280.png", 1280, 800, false],
    ["21-act1-large-text-360.png", 360, 800, true],
  ] as const) {
    const watch = await bootFresh(page, buildAct1V9State({ includeActiveHunks: true }), w, h, lt);
    await expect(page.locator('.hunk.is-active[data-risk="risky"]')).toBeVisible();
    await expect(page.locator(".hunk.is-active .risk-tag")).toBeVisible();
    await expect(page.locator(".hunk.is-active .chip-lint")).toBeVisible();
    await expect(page.locator('.hunk.is-active .ln[data-lint="fixed"]')).toHaveCount(1);
    await expect(page.locator(".pr-card-body .pr-card-trust")).toHaveText("P×3");
    await expect(page.locator('.queue-pill[data-skim="ready"]')).toBeVisible();
    const fold = page.locator(".hunk.is-active button.ln-fold").first();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await checkInvariants(page, file, w, h, lt);
    if (w === 390) {
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
    }
    expect(watch.errors).toEqual([]);
  }
});

test("Act 1 Review Queue Skim all fallback & Priya Teach-the-Bot DM", async ({ page }) => {
  const watch = await bootFresh(page, buildAct1V9State({ includeActiveHunks: true }), 390, 844);
  await page.locator('.queue-pill[data-skim="ready"]').click();
  const dlg = page.locator("dialog.review-queue");
  await expect(dlg.locator("button.skim-all")).toBeVisible();
  await expect(dlg.locator(".drawer-foot .skim-acc")).toContainText("accurate");
  await checkInvariants(page, "06-act1-review-queue-skim-390.png", 390, 844);
  await dlg.locator("button.skim-all").click();
  await expect(dlg.locator("button.skim-all")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.locator('nav.tabs.app-bar button.bar-btn[data-view="squawk"]').click();
  const card = page.locator('.pane-squawk article.sq-decision[data-kind="lint"]');
  await expect(card).toBeVisible();
  await checkInvariants(page, "07-act1-teach-dm-390.png", 390, 844);
  await card.getByRole("button", { name: "Add lint rule" }).click();
  await expect(card).toBeHidden();
  expect(watch.errors).toEqual([]);
});

test("Act 1 Batch Skim 1200ms press-and-hold gesture on .queue-pill", async ({ page }) => {
  const watch = await bootFresh(page, buildAct1V9State({ includeActiveHunks: true }), 390, 844);
  const pill = page.locator('.queue-pill[data-skim="ready"]');
  const box = await pill.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  await expect(page.locator("ol.hunks > li.hunk")).toHaveCount(3);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator('.queue-pill[data-skim="holding"]')).toBeVisible();
  await page.waitForTimeout(1280);
  await expect(page.locator('.queue-pill[data-skim="done"]')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("ol.hunks > li.hunk")).toHaveCount(1);
  expect(watch.errors).toEqual([]);
});

test("Era 2 Foreman handoff badges & Upgrades Seats row (0px stance jump)", async ({ page }) => {
  for (const [feed, upg, w, h] of [
    ["08-era2-foreman-handoffs-390.png", "10-era2-upgrades-seats-stance-390.png", 390, 844],
    ["09-era2-foreman-handoffs-1280.png", "11-era2-upgrades-seats-stance-1280.png", 1280, 800],
  ] as const) {
    const watch = await bootFresh(page, buildEra2ForemanV9State(), w, h);
    await expect(page.locator("ol.feed .feed-handoff").first()).toHaveAttribute("data-h", "flag");
    await checkInvariants(page, feed, w, h);
    if (w < 960)
      await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
    await expect(page.locator(".pane-upgrades section.seats .seat-btn")).toHaveCount(2);
    const stance = page.locator(".pane-upgrades .risk-stance");
    const h0 = await stance.evaluate((n) => n.getBoundingClientRect().height);
    await page.locator('.pane-upgrades .risk-stance-btn[data-stance="yolo"]').click();
    const h1 = await stance.evaluate((n) => n.getBoundingClientRect().height);
    const delta = Math.round(Math.abs(h1 - h0));
    expect(delta).toBe(0);
    await captureTelemetryAndPng(page, {
      file: upg,
      width: w,
      height: h,
      stanceHeightDeltaPx: delta,
    });
    expect(watch.errors).toEqual([]);
  }
});

test("Era 3 Org Map: 2x4 role seats, Escalation card, Squads, OKR & Large Text", async ({
  page,
}) => {
  for (const [file, w, h, lt] of [
    ["12-era3-org-escalation-390.png", 390, 844, false],
    ["13-era3-org-escalation-360.png", 360, 800, false],
    ["14-era3-org-escalation-1280.png", 1280, 800, false],
    ["20-era3-large-text-390.png", 390, 844, true],
  ] as const) {
    const watch = await bootFresh(page, buildEra3OrgV9State(), w, h, lt);
    await expect(page.locator(".org-map .esc-card")).toBeVisible();
    await expect(page.locator(".org-map .esc-more")).toHaveText("+1");
    await expect(page.locator(".org-map .lane-meta")).toHaveCount(8);
    await expect(page.locator(".org-ctrl .pb-trigger")).toHaveAccessibleName("Playbooks");
    await expect(page.locator(".org-ctrl .squad-tab")).toHaveCount(2);
    await expect(page.locator(".org-ctrl .okr-pill")).toBeVisible();
    await checkInvariants(page, file, w, h, lt);
    if (w === 390 && !lt) {
      await page.locator(".org-ctrl .squad-tab").nth(1).click();
      await expect(page.locator(".org-ctrl .squad-tab").nth(1)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await page.locator(".org-ctrl .okr-pill").click();
      await expect(page.locator("dialog.okr-modal")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.locator(".esc-acts").getByRole("button", { name: "Block" }).click();
      await expect(page.locator(".org-map .esc-more")).toBeHidden();
    }
    expect(watch.errors).toEqual([]);
  }
});

test("Era 3 Seat Assignment & Routing Playbooks 4x4 sheets (390 & 1280)", async ({ page }) => {
  const watch = await bootFresh(page, buildEra3OrgV9State(), 390, 844);
  await page.locator(".org-tiles .lane-tile button.lane-btn").first().click();
  const seat = page.locator("dialog.seat-sheet");
  await expect(seat.locator(".seat-role-btn")).toHaveCount(5);
  await checkInvariants(page, "15-era3-seat-sheet-390.png", 390, 844);
  await seat.locator('.seat-role-btn[data-role="reviewer"]').click();
  await seat.locator('.seat-tier-row[data-tier="flagship"]').click();
  await seat.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(seat).toBeHidden();
  await page.locator(".org-ctrl .pb-trigger").click();
  const pb = page.locator("dialog.pb-sheet");
  await expect(pb.locator(".pb-key")).toHaveCount(16);
  await checkInvariants(page, "16-era3-playbooks-sheet-390.png", 390, 844);
  const two = pb.locator(".pb-row").nth(2).locator('.pb-key[data-p="two"]');
  await two.click();
  await expect(two).toHaveAttribute("aria-checked", "true");
  expect(watch.errors).toEqual([]);
  const wDesk = await bootFresh(page, buildEra3OrgV9State(), 1280, 800);
  await page.locator(".org-ctrl .pb-trigger").click();
  await expect(page.locator("dialog.pb-sheet")).toBeVisible();
  await checkInvariants(page, "17-era3-playbooks-sheet-1280.png", 1280, 800);
  expect(wDesk.errors).toEqual([]);
});

test("Endless Postmortem 1-of-3 modal & Endless header button (390 & 1280)", async ({ page }) => {
  for (const [file, w, h] of [
    ["18-endless-postmortem-modal-390.png", 390, 844],
    ["19-endless-postmortem-modal-1280.png", 1280, 800],
  ] as const) {
    const state = withTipsDismissed(buildEra3OrgV9State({ includePostmortem: true }));
    const watch = await bootFresh(page, state, w, h);
    await expect(page.locator(".hdr-goal")).toContainText("Endless");
    const pm = page.locator("dialog.pm-modal");
    await expect(pm.locator(".pm-card")).toHaveCount(3);
    const adopt = pm.getByRole("button", { name: "Adopt draft" });
    await expect(adopt).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(pm).toBeVisible();
    await pm.locator(".pm-card").first().click();
    await expect(adopt).toBeEnabled();
    await checkInvariants(page, file, w, h);
    await adopt.click();
    await expect(pm).toBeHidden();
    expect(watch.errors).toEqual([]);
  }
});
