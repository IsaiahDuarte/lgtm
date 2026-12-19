import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { PullRequest } from "../src/core/domain-types";
import { serializeSave } from "../src/core/save/save-codec";
import type { CharacterId, SquawkChannelState } from "../src/core/squawk-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { step } from "../src/core/step";
import { dollars, seconds, tokens, users, xp } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";

export const GAME_TITLE = "LGTM — Prompt, review, ship to prod";

export interface Watch {
  readonly errors: string[];
}

function defaultPrefsJson(theme: "dark" | "light", largeText: boolean, musicVolume = 0): string {
  return JSON.stringify({
    theme,
    textScale: largeText ? "large" : "normal",
    reducedMotion: true,
    uncensoredChat: false,
    keyboardVolume: 0,
    sfxVolume: 0,
    musicVolume,
    musicTrack: "auto",
    haptics: false,
    activeSlot: 1,
  });
}

export async function bootV2(
  page: Page,
  options: {
    readonly state?: GameState;
    readonly width: number;
    readonly height: number;
    readonly theme?: "dark" | "light";
    readonly largeText?: boolean;
    readonly musicVolume?: number;
  },
): Promise<Watch> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  const rawSave = options.state ? serializeSave(options.state, Date.now()) : null;
  const prefsJson = defaultPrefsJson(
    options.theme ?? "dark",
    options.largeText === true,
    options.musicVolume ?? 0,
  );
  await page.addInitScript(
    ([raw, prefs]) => {
      document.addEventListener("securitypolicyviolation", (ev) => {
        console.error(`CSP ${ev.violatedDirective}: ${ev.blockedURI || "inline"}`);
      });
      if (raw && !window.sessionStorage.getItem("__v2Seeded")) {
        window.sessionStorage.setItem("__v2Seeded", "1");
        window.localStorage.setItem("lgtm:save:slot-1", raw);
      }
      window.localStorage.setItem("lgtm:prefs:v1", prefs);
    },
    [rawSave, prefsJson] as const,
  );
  await page.setViewportSize({ width: options.width, height: options.height });
  await page.goto("./");
  await expect(page.locator(".layout")).toBeVisible();
  return { errors };
}

/** Opens Settings, How to play (via Settings), or Career from the 3-zone header. */
export async function openHeaderMenuItem(
  page: Page,
  label: "Settings" | "Career & Trophies" | "How to play",
): Promise<void> {
  if (label === "Settings") {
    const btn = page.locator("button.hdr-settings");
    await expect(btn).toBeVisible();
    await btn.click();
    return;
  }
  if (label === "How to play") {
    const settingsBtn = page.locator("button.hdr-settings");
    await expect(settingsBtn).toBeVisible();
    await settingsBtn.click();
    const helpBtn = page.locator("dialog.settings-modal button.settings-help-btn");
    await expect(helpBtn).toBeVisible();
    await helpBtn.click();
    return;
  }
  const goal = page.locator("button.hdr-goal");
  await expect(goal).toBeVisible();
  await goal.click();
  await expect(page.locator(".pane-career .career-panel")).toBeVisible();
}

function makeChannel(
  lineId: string,
  sender: CharacterId,
  unreadCount: number,
  reactions: Readonly<Record<string, number>> = {},
  mentionCount = 0,
): SquawkChannelState {
  const message = { id: `m-${lineId}`, sender, lineId, createdAtSec: seconds(12), reactions };
  return { unreadCount, mentionCount, messages: [message] };
}

export function withRichSquawk(base: GameState): GameState {
  return {
    ...base,
    squawk: {
      ...base.squawk,
      channels: {
        ...base.squawk.channels,
        general: makeChannel("sq-act1-welcome-general", "dana", 0, { "🚀": 2, "🔥": 1 }),
        incidents: makeChannel("sq-act1-scripted-incident-dana", "dana", 3),
        random: makeChannel("sq-act1-banter-survey", "dana", 1, { "👀": 1 }),
        "dm:priya": makeChannel("sq-act1-welcome-priya", "priya", 2),
      },
    },
  };
}

export async function assertZeroOverflow(page: Page, width: number, height: number): Promise<void> {
  const m = await page.evaluate(() => {
    const d = document.documentElement;
    const layout = document.querySelector(".layout");
    return {
      dw: d.scrollWidth,
      dh: d.scrollHeight,
      lw: layout ? layout.scrollWidth : 0,
      lc: layout ? layout.clientWidth : 0,
    };
  });
  expect(m.dw).toBeLessThanOrEqual(width);
  expect(m.dh).toBeLessThanOrEqual(height);
  expect(m.lw).toBeLessThanOrEqual(m.lc);
}

export async function assertModalHeadSingleRow(page: Page, modalSelector: string): Promise<void> {
  const titleBox = await page.locator(`${modalSelector} .modal-title`).boundingBox();
  const closeBox = await page.locator(`${modalSelector} .modal-head .icon-btn`).boundingBox();
  expect(titleBox).not.toBeNull();
  expect(closeBox).not.toBeNull();
  if (!titleBox || !closeBox) return;
  const titleMid = titleBox.y + titleBox.height / 2;
  const closeMid = closeBox.y + closeBox.height / 2;
  expect(Math.abs(titleMid - closeMid)).toBeLessThanOrEqual(4);
  expect(closeBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width - 1);
}

export const ALL_DISMISSED_TIPS: readonly string[] = [
  "tip_xp_skills",
  "tip_flow_mug",
  "tip_rate_limit",
  "tip_lessons_practices",
  "tip_trophy",
  "tip_promotion",
  "tip_yolo",
];

export const ALL_DISMISSED_HINT_STEPS: readonly string[] = [
  "first-prompt",
  "first-verdict",
  "first-review",
  "first-pr-ready",
  "first-merge",
  "first-upgrade",
  "first-flow",
];

export function withTipsDismissed(state: GameState): GameState {
  return {
    ...state,
    tutorial: {
      ...state.tutorial,
      introCompleted: true,
      dismissedTips: ALL_DISMISSED_TIPS,
      dismissedStepIds: ALL_DISMISSED_HINT_STEPS,
    },
  };
}

export function buildZeroTokenState(): GameState {
  const base = withTipsDismissed(createInitialState(2026));
  return {
    ...base,
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    currencies: { ...base.currencies, tokens: tokens(0) },
  };
}

export function buildZeroTokenPendingHunkState(): GameState {
  let state = buildZeroTokenState();
  state = { ...state, currencies: { ...state.currencies, tokens: tokens(10) } };
  state = step(state, { type: "Prompt" }).state;
  for (let i = 0; i < 60 && state.editor.hunks.every((h) => h.status !== "pending"); i += 1) {
    state = step(state, { type: "Tick", dt: seconds(0.2) }).state;
  }
  return { ...state, currencies: { ...state.currencies, tokens: tokens(0) } };
}

export function buildDesktopWorkbenchState(): GameState {
  const act2 = createDevActState(2026, 2);
  const ticketId = act2.sprint.shippedTicketIds.at(-1) ?? act2.sprint.activeTicketId;
  const pullRequests: readonly PullRequest[] =
    ticketId !== null
      ? [
          {
            id: "pr-20",
            ticketId,
            commitHashes: ["a1b2c3d"],
            stage: "ci",
            status: "active",
            stageRemainingSec: seconds(8),
            stageDurationSec: seconds(12),
            ciChecksPassed: 2,
            ciChecksTotal: 4,
            reviewer: "priya",
            bugs: [],
            bounce: null,
          },
        ]
      : [];
  return withTipsDismissed(
    withRichSquawk({
      ...act2,
      currencies: { ...act2.currencies, dollars: dollars(180), xp: xp(45) },
      product: { ...act2.product, users: users(320), dollarsPerSec: dollars(2.5) },
      pipeline: { ...act2.pipeline, pullRequests },
    }),
  );
}

export function buildSquawkDecisionState(): GameState {
  const base = createDevActState(2026, 1);
  const rich = withRichSquawk({
    ...base,
    stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
  });
  return withTipsDismissed({
    ...rich,
    squawk: {
      ...rich.squawk,
      pendingDmDecision: {
        id: "dm-sq-1",
        kind: "eod_demo",
        sender: "dana",
        lineId: "sq-act1-welcome-general",
        acceptLabel: "Ship it",
        declineLabel: "Pass",
        createdAtSec: seconds(15),
      },
    },
  });
}

export async function mockLeaderboardApi(page: Page): Promise<void> {
  await page.route("https://lgtm-api.onlyadmins.net/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        board: "arr",
        rows: [
          { rank: 1, name: "priya_ship", v: 1_250_000, v2: 48, ending: "ending_review_true" },
          { rank: 2, name: "vibe-coder", v: 640_000, v2: 34, ending: "ending_lgtm_chaos" },
          { rank: 3, name: "teraflop-ops", v: 320_000, v2: 22, ending: null },
          { rank: 4, name: "ci-green", v: 150_000, v2: 15, ending: null },
        ],
        me: null,
        total: 42,
      }),
    });
  });
}
