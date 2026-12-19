/**
 * Calm-layout regressions: Production Incident editor-region takeover at 360px and 390px large text
 * (non-truncated SEV-2 title, zero overflow, expandable raw log detail, dock resolution choices),
 * docked Golden Prompt bar in the single Notification Slot, and unified Squawk ticker on phone
 * and 2-pane desktop.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { IncidentState } from "../src/core/domain-types";
import { spawnIncident } from "../src/core/events/incidents";
import type { CharacterId, SquawkChannelState } from "../src/core/squawk-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { seconds } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

const LONG_LOG =
  "ERR upstream=claims-api.internal.bluefin-insurance.example/v2/policies/holder/renewals?expand=coverage,riders,beneficiaries&trace=7f3c9e0a1b2d4c6e8f0a2b4c6d8e0f1a timeout_after_ms=30000";

function incidentState(phase: IncidentState["phase"]): GameState {
  const spawned = spawnIncident(withTipsDismissed(createInitialState(2026)), undefined, true).state;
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
  return (await bootV2(page, options)).errors;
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
  test(`incident takeover has zero overflow and expandable log: ${entry.file}`, async ({
    page,
  }) => {
    const errors = await boot(page, { ...entry, state: incidentState("triage") });
    const takeover = page.locator('section.takeover[data-kind="incident"]');
    await expect(takeover).toBeVisible();
    await expect(page.locator('.app[data-takeover="incident"]')).toBeVisible();
    await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
    await expect(takeover.locator(".takeover-eyebrow")).toHaveText("Work paused · Incident");
    const title = page.locator("h2.takeover-title#takeover-title");
    await expect(title).toHaveText(/^SEV-[123] · Prod incident$/);
    await expectNoOverflow(page, "h2.takeover-title");
    await expect(
      takeover.locator(".incident-log .log-item[data-state] > button.log-row").first(),
    ).toBeVisible();

    for (const sel of [
      "section.takeover",
      "section.takeover .takeover-body",
      "section.takeover .incident-log",
    ]) {
      await expectNoOverflow(page, sel);
    }
    await expectNoOverflow(page, "section.takeover .log-item", 3);
    await expectNoOverflow(page, "section.takeover button.log-row", 3);
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, entry.file) });

    // Expanding the first row reveals code.log-detail with the long URL cleanly wrapped (0 overflow)
    const firstItem = takeover.locator(".incident-log .log-item").first();
    await firstItem.locator("button.log-expand").click();
    await expect(firstItem.locator("code.log-detail")).toBeVisible();
    await expect(firstItem.locator("code.log-detail")).toContainText("timeout_after_ms");
    await expectNoOverflow(page, "section.takeover .incident-log");
    expect(errors).toEqual([]);
  });

  test(`incident dock choices fit with zero overflow: ${entry.file}`, async ({ page }) => {
    const errors = await boot(page, { ...entry, state: incidentState("choose_resolution") });
    const rollback = page.locator('.dock-takeover [data-action="rollback"]');
    const hotfix = page.locator('.dock-takeover [data-action="hotfix"]');
    await expect(rollback).toBeVisible();
    await expect(hotfix).toBeVisible();
    await expectNoOverflow(page, "section.takeover");
    await expectNoOverflow(page, ".dock-takeover");
    await expectNoOverflow(page, ".dock-takeover .dock-tk", 2);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, entry.file.replace("v1-incident-", "v1-incident-choices-")),
    });
    expect(errors).toEqual([]);
  });
}

function goldenState(): GameState {
  const base = withTipsDismissed(createInitialState(2026));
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

function expectInside(c: Rect, p: Rect, label: string): void {
  const eps = 0.5;
  expect(c.x, `${label} left`).toBeGreaterThanOrEqual(p.x - eps);
  expect(c.y, `${label} top`).toBeGreaterThanOrEqual(p.y - eps);
  expect(c.x + c.width, `${label} right`).toBeLessThanOrEqual(p.x + p.width + eps);
  expect(c.y + c.height, `${label} bottom`).toBeLessThanOrEqual(p.y + p.height + eps);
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  const [pinBox, hdrBox, prBox, dockBox] = await Promise.all([
    readBox(page, "section.golden-pin"),
    readBox(page, "header.hdr"),
    readBox(page, ".pr-card"),
    readBox(page, "section.thumb"),
  ]);
  expect(pinBox.y, "golden-pin below pr-card").toBeGreaterThanOrEqual(prBox.y + prBox.height - 1);
  expect(pinBox.y + pinBox.height, "golden-pin above dock").toBeLessThanOrEqual(dockBox.y + 1);
  const parts = hasClaimBtn
    ? [
        "section.golden-pin",
        "button.golden-pin-claim",
        ".golden-pin-payoff",
        ".golden-pin-timer",
        ".golden-pin-cta",
      ]
    : ["section.golden-pin", ".golden-pin-status", ".golden-pin-status-txt"];
  for (const selector of parts) {
    const box = await readBox(page, selector);
    expectInside(box, viewport, `${selector} vs viewport`);
    expectInside(box, pinBox, `${selector} vs golden-pin`);
    expectDisjoint(box, hdrBox, `${selector} vs header`);
    expectDisjoint(box, prBox, `${selector} vs pr-card`);
    expectDisjoint(box, dockBox, `${selector} vs dock`);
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
    const errors = await boot(page, { ...entry, state: goldenState() });
    const pin = page.locator("section.golden-pin");
    const claim = pin.locator("button.golden-pin-claim");
    await expect(pin).toHaveAttribute("data-phase", "drifting");
    await expect(claim.locator(".golden-pin-eyebrow")).toHaveText("Golden Prompt");
    await expect(claim.locator(".golden-pin-payoff")).toHaveText("5× speed · 10s burst");
    await expect(claim.locator(".golden-pin-timer")).toHaveText(/^\d+:\d\d$/);
    await expect(page.locator("section.notice-slot .notice.is-golden, .golden-note")).toHaveCount(
      0,
    );
    await expectNoOverflow(page, "section.golden-pin");
    await assertGoldenGeometry(page, entry.width, entry.height, true);
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, entry.file) });

    await claim.click();
    await expect(pin).toHaveAttribute("data-phase", "active");
    await expect(claim).toBeHidden();
    await expect(pin.locator(".golden-pin-status-txt")).toHaveText(/5× speed · \d:\d\d left/i);
    await assertGoldenGeometry(page, entry.width, entry.height, false);
    expect(errors).toEqual([]);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  const size = `${String(width)}x${String(height)}`;

  test(`Unified Squawk ticker works on phone & 2-pane desktop (${size})`, async ({ page }) => {
    const errors = await boot(page, { state: squawkState(), width, height });
    if (width < 960) {
      await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]').click();
    } else {
      await page.locator('.side .side-tab[data-side="squawk"]').click();
    }
    const streamRoot = page.locator(".pane-squawk .sq-pane");
    await expect(streamRoot).toBeVisible();
    await expect(streamRoot.locator(".sq-tabs")).toHaveCount(0);
    await expect(streamRoot.locator(".sq-filters")).toHaveCount(0);
    await expect(streamRoot.locator(".sq-feed-head")).toBeVisible();
    await expect(streamRoot.locator(".sq-feed-head .sq-new-count")).toContainText("new");
    await expect(streamRoot.locator(".sq-feed-head button.sq-mark-read")).toHaveText(
      "Mark all read",
    );
    await expect(streamRoot.locator(".msg-origin").first()).toBeVisible();
    await expect(streamRoot.locator('button.react svg[data-reaction="r-rocket"]')).toBeVisible();
    await expectNoOverflow(page, ".pane-squawk");
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, `v1-squawk-tabs-${size}.png`) });
    expect(errors).toEqual([]);
  });
}

function channel(
  lineId: string,
  sender: CharacterId,
  unreadCount: number,
  reactions: Readonly<Record<string, number>> = {},
): SquawkChannelState {
  const message = { id: `m-${lineId}`, sender, lineId, createdAtSec: seconds(1), reactions };
  return { unreadCount, mentionCount: 0, messages: [message] };
}

function squawkState(): GameState {
  const base = withTipsDismissed(createDevActState(2026, 1));
  const channels = {
    ...base.squawk.channels,
    general: channel("sq-act1-welcome-general", "dana", 0, { "🚀": 2 }),
    incidents: channel("sq-act1-scripted-incident-dana", "dana", 3),
    random: channel("sq-act1-banter-survey", "dana", 1),
    "dm:priya": channel("sq-act1-welcome-priya", "priya", 1),
  };
  return { ...base, squawk: { ...base.squawk, channels } };
}
