/**
 * Calm-layout regressions: a real Production Incident modal at 360px and at 390px with large text
 * (zero horizontal overflow on the modal, its body, the log and every row / choice), the docked
 * Golden Prompt bar in the single Notification Slot, and the always-visible Squawk channel tabs on
 * phone and desktop. Saves frames to e2e/screenshots/v1-*.png.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { IncidentState } from "../src/core/domain-types";
import { spawnIncident } from "../src/core/events/incidents";
import { serializeSave } from "../src/core/save/save-codec";
import type { CharacterId, SquawkChannelState } from "../src/core/squawk-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { seconds } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const LONG_LOG =
  "ERR upstream=claims-api.internal.bluefin-insurance.example/v2/policies/holder/renewals?expand=coverage,riders,beneficiaries&trace=7f3c9e0a1b2d4c6e8f0a2b4c6d8e0f1a timeout_after_ms=30000";

function incidentState(phase: IncidentState["phase"]): GameState {
  const spawned = spawnIncident(createInitialState(2026), undefined, true).state;
  const incident = spawned.events.activeEvent;
  if (incident?.kind !== "incident") throw new Error("spawnIncident did not start an incident");
  const logLines = incident.logLines.map((line, index) =>
    index === 0 && !line.isRootCause ? { ...line, text: LONG_LOG } : line,
  );
  const ready = phase === "choose_resolution";
  const tapped = logLines.map((line) =>
    ready && line.isRootCause ? { ...line, tapped: true } : line,
  );
  const next: IncidentState = {
    ...incident,
    phase,
    logLines: tapped,
    matchedCount: ready ? incident.requiredMatches : 0,
  };
  return { ...spawned, events: { ...spawned.events, activeEvent: next } };
}

interface Boot {
  readonly state: GameState;
  readonly width: number;
  readonly height: number;
  readonly largeText?: boolean;
}

async function boot(page: Page, options: Boot): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  await page.addInitScript(
    ([raw, large]) => {
      window.localStorage.setItem("lgtm:save:slot-1", raw);
      const prefs = {
        theme: "dark",
        textScale: large ? "large" : "normal",
        reducedMotion: true,
        uncensoredChat: false,
        keyboardVolume: 0,
        sfxVolume: 0,
        haptics: false,
        activeSlot: 1,
      };
      window.localStorage.setItem("lgtm:prefs:v1", JSON.stringify(prefs));
    },
    [serializeSave(options.state, Date.now()), options.largeText === true] as const,
  );
  await page.setViewportSize({ width: options.width, height: options.height });
  await page.goto("./");
  await expect(page.locator(".layout")).toBeVisible();
  return errors;
}

/** Worst horizontal overflow (px) across every element matching `selector`, and the match count. */
async function overflowOf(page: Page, selector: string): Promise<{ count: number; worst: number }> {
  return page.evaluate((sel) => {
    const nodes = Array.from(document.querySelectorAll(sel));
    const worst = nodes.reduce((max, node) => {
      const own = node.scrollWidth - node.clientWidth;
      const box = node.getBoundingClientRect();
      const past = Math.max(0, box.right - window.innerWidth, -box.left);
      return Math.max(max, own, past);
    }, 0);
    return { count: nodes.length, worst: Math.ceil(worst) };
  }, selector);
}

async function expectNoOverflow(page: Page, selector: string, minCount = 1): Promise<void> {
  const result = await overflowOf(page, selector);
  expect(result.count, `${selector} rendered`).toBeGreaterThanOrEqual(minCount);
  expect(result.worst, `${selector} overflow px`).toBeLessThanOrEqual(0);
}

const INCIDENT_CASES = [
  { file: "v1-incident-360x800.png", width: 360, height: 800, largeText: false },
  { file: "v1-incident-390x844-large-text.png", width: 390, height: 844, largeText: true },
] as const;

for (const entry of INCIDENT_CASES) {
  test(`incident modal has zero horizontal overflow: ${entry.file}`, async ({ page }) => {
    const errors = await boot(page, { ...entry, state: incidentState("triage") });
    const modal = page.locator("dialog.incident-modal");
    await expect(modal).toBeVisible();
    await expect(modal.locator(".log-row").first()).toBeVisible();
    await expect(modal).toContainText("timeout_after_ms");
    for (const sel of ["dialog.incident-modal", "dialog.incident-modal .modal-body"]) {
      await expectNoOverflow(page, sel);
    }
    await expectNoOverflow(page, "dialog.incident-modal .incident-log");
    await expectNoOverflow(page, "dialog.incident-modal .log-row", 3);
    await expectNoOverflow(page, "dialog.incident-modal .log-text", 3);
    const skipBtn = page.locator("button.tut-skip");
    if (await skipBtn.isVisible()) await skipBtn.click();
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, entry.file) });
    expect(errors).toEqual([]);
  });

  test(`incident choices fit too: ${entry.file}`, async ({ page }) => {
    const errors = await boot(page, { ...entry, state: incidentState("choose_resolution") });
    const modal = page.locator("dialog.incident-modal");
    await expect(modal.locator(".incident-choice").first()).toBeVisible();
    await expectNoOverflow(page, "dialog.incident-modal");
    await expectNoOverflow(page, "dialog.incident-modal .modal-body");
    await expectNoOverflow(page, "dialog.incident-modal .incident-choice", 2);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, entry.file.replace("v1-incident-", "v1-incident-choices-")),
    });
    expect(errors).toEqual([]);
  });
}

function goldenState(): GameState {
  const base = createInitialState(2026);
  const golden = {
    kind: "golden_prompt" as const,
    id: "gp-e2e",
    phase: "drifting" as const,
    remainingSec: seconds(600),
    durationSec: seconds(600),
    speedMultiplier: 5,
  };
  return { ...base, events: { ...base.events, activeEvent: golden } };
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function readBox(page: Page, selector: string): Promise<Rect> {
  const box = await page.locator(selector).boundingBox();
  expect(box, `${selector} boundingBox`).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

function expectInside(child: Rect, parent: Rect, label: string): void {
  const eps = 0.5;
  expect(child.x, `${label} left inside`).toBeGreaterThanOrEqual(parent.x - eps);
  expect(child.y, `${label} top inside`).toBeGreaterThanOrEqual(parent.y - eps);
  expect(child.x + child.width, `${label} right inside`).toBeLessThanOrEqual(
    parent.x + parent.width + eps,
  );
  expect(child.y + child.height, `${label} bottom inside`).toBeLessThanOrEqual(
    parent.y + parent.height + eps,
  );
}

function expectDisjoint(a: Rect, b: Rect, label: string): void {
  const eps = 0.5;
  const separated =
    a.x + a.width <= b.x + eps ||
    b.x + b.width <= a.x + eps ||
    a.y + a.height <= b.y + eps ||
    b.y + b.height <= a.y + eps;
  expect(separated, `${label} must not overlap`).toBe(true);
}

async function assertGoldenGeometry(
  page: Page,
  width: number,
  height: number,
  hasClaimBtn: boolean,
): Promise<void> {
  const viewport: Rect = { x: 0, y: 0, width, height };
  const docScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(docScrollWidth, "document scrollWidth").toBeLessThanOrEqual(width);

  const slotBox = await readBox(page, "section.notice-slot");
  const editorBox = await readBox(page, "section.editor");
  const parts = [
    ".notice.is-golden",
    ".notice.is-golden .notice-msg",
    ".notice.is-golden .notice-timer",
  ];
  if (hasClaimBtn) parts.push(".notice.is-golden .btn-golden");

  for (const selector of parts) {
    const box = await readBox(page, selector);
    expectInside(box, viewport, `${selector} vs viewport`);
    expectInside(box, slotBox, `${selector} vs notice-slot`);
    expectDisjoint(box, editorBox, `${selector} vs editor`);
  }
}

const GOLDEN_CASES = [
  { file: "v1-golden-docked-360x800.png", width: 360, height: 800, largeText: false },
  { file: "v1-golden-docked-390x844.png", width: 390, height: 844, largeText: false },
  { file: "v1-golden-docked-390x844-large-text.png", width: 390, height: 844, largeText: true },
  { file: "v1-golden-docked-1280x800.png", width: 1280, height: 800, largeText: false },
] as const;

for (const entry of GOLDEN_CASES) {
  test(`Golden Prompt docks unclipped with zero overlap: ${entry.file}`, async ({ page }) => {
    const errors = await boot(page, {
      state: goldenState(),
      width: entry.width,
      height: entry.height,
      largeText: entry.largeText,
    });
    const slot = page.locator("section.notice-slot");
    const bar = slot.locator(".notice.is-golden");
    await expect(bar).toBeVisible();
    await expect(bar.locator(".notice-msg")).toHaveText("Golden Prompt · 5× speed");
    await expect(bar.locator(".notice-timer")).toHaveText(/^Expires \d+:\d\d$/);
    await expect(slot.locator(".notice")).toHaveCount(1);
    await expect(page.locator(".golden-note")).toHaveCount(0);
    await expectNoOverflow(page, "section.notice-slot");
    await assertGoldenGeometry(page, entry.width, entry.height, true);
    const skipBtn = page.locator("button.tut-skip");
    if (await skipBtn.isVisible()) await skipBtn.click();
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, entry.file) });

    await bar.locator(".btn-golden").click();
    await expect(bar.locator(".notice-msg")).toHaveText("Golden Prompt · 5× speed");
    await expect(bar.locator(".notice-timer")).toHaveText(/\d:\d\d left/);
    await assertGoldenGeometry(page, entry.width, entry.height, false);
    expect(errors).toEqual([]);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  const size = `${String(width)}x${String(height)}`;

  test(`Unified Squawk stream works with zero channel tabs ${size}`, async ({ page }) => {
    const errors = await boot(page, { state: squawkState(), width, height });
    const skipBtn = page.locator("button.tut-skip");
    if (await skipBtn.isVisible()) await skipBtn.click();
    let streamRoot = page.locator(".ops-rail .sq-pane");
    if (width < 1024) {
      await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]').click();
      streamRoot = page.locator(".pane-squawk .sq-pane");
    }
    await expect(streamRoot).toBeVisible();
    await expect(streamRoot.locator(".sq-tabs")).toHaveCount(0);
    const filters = streamRoot.locator(".sq-filters");
    await expect(filters.locator(".sq-filter")).toHaveCount(3);
    await expect(filters.locator('.sq-filter[aria-pressed="true"]')).toContainText("All");
    await expect(streamRoot.locator(".msg-origin").first()).toBeVisible();

    await filters.locator(".sq-filter", { hasText: "Unread" }).click();
    await expect(filters.locator('.sq-filter[aria-pressed="true"]')).toContainText("Unread");
    await expectNoOverflow(page, width < 1024 ? ".pane-squawk" : ".ops-rail");
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, `v1-squawk-tabs-${size}.png`) });

    await streamRoot.getByRole("button", { name: "Mark all read" }).click();
    await expect(streamRoot.getByRole("button", { name: "Mark all read" })).toBeDisabled();
    expect(errors).toEqual([]);
  });
}

function channel(lineId: string, sender: CharacterId, unreadCount: number): SquawkChannelState {
  const message = { id: `m-${lineId}`, sender, lineId, createdAtSec: seconds(1), reactions: {} };
  return { unreadCount, mentionCount: 0, messages: [message] };
}

function squawkState(): GameState {
  const base = createDevActState(2026, 1);
  const channels = {
    ...base.squawk.channels,
    general: channel("sq-act1-welcome-general", "dana", 0),
    incidents: channel("sq-act1-scripted-incident-dana", "dana", 3),
    random: channel("sq-act1-banter-survey", "dana", 1),
    "dm:priya": channel("sq-act1-welcome-priya", "priya", 1),
  };
  return { ...base, squawk: { ...base.squawk, channels } };
}
