/**
 * V4.1 Playtest Regression Suite: centered bar/mug icons, locked dock height, monotonic career XP,
 * unread-first Squawk with full-color SVG emojis & Mark all read, branding, and Settings music.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { spawnIncident } from "../src/core/events/incidents";
import type { CharacterId, SquawkChannelState } from "../src/core/squawk-types";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { dollars, ratio, seconds, xp } from "../src/core/units";
import { MUSIC_TRACK_OPTIONS } from "../src/platform/audio-music-types";
import { createDevActState } from "../src/shell/dev-act";
import { assertZeroOverflow, bootV2, openHeaderMenuItem, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function clearSquawk(state: GameState): GameState {
  const channels = Object.fromEntries(
    Object.entries(state.squawk.channels).map(([id, ch]) => [
      id,
      { ...ch, unreadCount: 0, mentionCount: 0, messages: [] },
    ]),
  );
  return {
    ...state,
    story: { ...state.story, firedBeatIds: ["game_start"] },
    squawk: { ...state.squawk, channels, pendingDmDecision: null, activeBanners: [] },
  };
}

function makeMsgChannel(
  id: string,
  lineId: string,
  sender: CharacterId,
  createdAtSec: number,
  unreadCount: number,
  reactions: Readonly<Record<string, number>> = {},
): SquawkChannelState {
  const message = { id, sender, lineId, createdAtSec: seconds(createdAtSec), reactions };
  return { unreadCount, mentionCount: 0, messages: [message] };
}

async function readHeight(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${selector} boundingBox`).not.toBeNull();
  return box?.height ?? 0;
}

function expectHorizontallyCentered(
  outerBox: { readonly x: number; readonly width: number } | null,
  innerBox: { readonly x: number; readonly width: number } | null,
  label: string,
): void {
  expect(outerBox, `${label} outer`).not.toBeNull();
  expect(innerBox, `${label} inner`).not.toBeNull();
  if (!outerBox || !innerBox) return;
  const delta = Math.abs(innerBox.x + innerBox.width / 2 - (outerBox.x + outerBox.width / 2));
  expect(delta, `${label} center delta`).toBeLessThanOrEqual(2);
}

for (const [width, height] of [
  [360, 800],
  [390, 844],
] as const) {
  test(`bottom-bar icons stay centered within <=2px when badges are hidden (${String(width)}x${String(height)})`, async ({
    page,
  }) => {
    const base = clearSquawk(withTipsDismissed(createInitialState(2026)));
    const watch = await bootV2(page, {
      state: { ...base, currencies: { ...base.currencies, dollars: dollars(0), xp: xp(0) } },
      width,
      height,
    });
    for (const view of ["upgrades", "squawk"] as const) {
      const btn = page.locator(`nav.tabs.app-bar button.bar-btn[data-view="${view}"]`);
      await expect(btn.locator(".badge")).toBeHidden();
      expectHorizontallyCentered(
        await btn.boundingBox(),
        await btn.locator(".glyph .icon").boundingBox(),
        `${view} icon`,
      );
    }
    expect(watch.errors).toEqual([]);
  });
}

test("Coffee Flow mug icon stays centered within <=2px when clicked/active (390x844)", async ({
  page,
}) => {
  const base = withTipsDismissed(createInitialState(2026));
  const watch = await bootV2(page, {
    state: { ...base, flow: { ...base.flow, meter: ratio(1) } },
    width: 390,
    height: 844,
  });
  const mug = page.locator("button.flow-mug");
  await expect(mug).toHaveClass(/\bis-ready\b/);
  await mug.click();
  await expect(mug).toHaveClass(/\bis-active\b/);
  expectHorizontallyCentered(
    await mug.boundingBox(),
    await mug.locator(".ring").boundingBox(),
    "flow mug ring",
  );
  expect(watch.errors).toEqual([]);
});

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`dock and primary key keep constant height (<=1px variance) across all states (${String(width)}x${String(height)})`, async ({
    page,
    browser,
  }) => {
    const watch = await bootV2(page, {
      state: withTipsDismissed(createInitialState(2026)),
      width,
      height,
    });
    const dockHeights: number[] = [];
    const keyHeights: number[] = [];
    const sample = async (p: Page, keySel = "button.dock-primary"): Promise<void> => {
      dockHeights.push(await readHeight(p, ".dock"));
      keyHeights.push(await readHeight(p, keySel));
    };

    await expect(page.locator("button.dock-primary")).toHaveAccessibleName(/^Prompt/);
    await sample(page);
    await page.locator("button.dock-primary").click();
    await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
    await sample(page);
    await page.locator("button.dock-secondary").click();
    await expect(page.locator("button.dock-primary .dock-lbl")).toHaveText("Looks clean");
    await sample(page);
    await page.locator("button.dock-primary").click();
    await expect(page.locator("button.dock-primary")).toHaveAccessibleName(/^Commit & Open PR/);
    await sample(page);

    const incCtx = await browser.newContext({ viewport: { width, height } });
    const incPage = await incCtx.newPage();
    const incState = spawnIncident(withTipsDismissed(createInitialState(2026)), undefined, true);
    const incWatch = await bootV2(incPage, { state: incState.state, width, height });
    await expect(incPage.locator('section.takeover[data-kind="incident"]')).toBeVisible();
    await sample(incPage, ".dock-takeover-status");
    expect(incWatch.errors).toEqual([]);
    await incCtx.close();

    expect(Math.max(...dockHeights) - Math.min(...dockHeights)).toBeLessThanOrEqual(1);
    expect(Math.max(...keyHeights) - Math.min(...keyHeights)).toBeLessThanOrEqual(1);
    expect(watch.errors).toEqual([]);
  });
}

test("Junior -> Mid career XP progress is monotonic and never drops after buying Skills", async ({
  page,
}) => {
  const base = withTipsDismissed(createInitialState(2026));
  const seeded: GameState = {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(0), xp: xp(120) },
    stats: { ...base.stats, lifetimeXp: xp(400) },
  };
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });

  const goal = page.locator("header.hdr button.hdr-goal");
  await expect(goal).toHaveAttribute("title", /400\/\d+ XP/);
  await expect(goal).not.toHaveAttribute("title", /120\/\d+ XP/);
  const titleBefore = (await goal.getAttribute("title")) ?? "";

  await page.locator('nav.tabs.app-bar button.bar-btn[data-view="upgrades"]').click();
  const pane = page.locator(".pane-upgrades");
  await pane.locator("#upg-tab-skills").click();
  const firstAffordableSkill = pane.locator('li.upg[data-afford="yes"] button.upg-card').first();
  await expect(firstAffordableSkill).toBeVisible();
  await firstAffordableSkill.click();

  await expect(goal).toHaveAttribute("title", /400\/\d+ XP/);
  expect(await goal.getAttribute("title")).toBe(titleBefore);
  expect(watch.errors).toEqual([]);
});

test("Unread-first Squawk ordering, full-color SVG emojis, and Mark all read (390x844)", async ({
  page,
}) => {
  const base = clearSquawk(withTipsDismissed(createDevActState(2026, 1)));
  const seeded: GameState = {
    ...base,
    squawk: {
      ...base.squawk,
      channels: {
        ...base.squawk.channels,
        // Newer READ message (t=90) must sort BELOW older UNREAD messages (t=10, t=25)
        general: makeMsgChannel("m-read-new", "sq-act1-welcome-general", "dana", 90, 0, {
          "🚀": 2,
          "🔥": 1,
        }),
        incidents: makeMsgChannel("m-unread-old", "sq-act1-scripted-incident-dana", "dana", 10, 1, {
          "☕": 3,
          "😂": 2,
        }),
        "dm:priya": makeMsgChannel("m-unread-mid", "sq-act1-welcome-priya", "priya", 25, 1, {
          "🐛": 1,
          "⚡": 2,
        }),
      },
    },
  };
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844 });
  await page.locator('nav.tabs.app-bar button.bar-btn[data-view="squawk"]').click();

  const pane = page.locator(".pane-squawk");
  await expect(pane.locator(".sq-feed-head")).toBeVisible();
  await expect(pane.locator(".sq-feed-head .sq-new-count")).toHaveText("2 new messages");

  const flags = await pane
    .locator("ol.feed > li.msg")
    .evaluateAll((nodes) => nodes.map((n) => n.classList.contains("is-unread")));
  expect(flags).toEqual([true, true, false]);

  // Verify full-color SVG emoji reaction glyphs & multi-color fills in the inlined sprite
  for (const id of ["r-coffee", "r-laugh", "r-bug", "r-zap", "r-rocket", "r-fire"]) {
    await expect(pane.locator(`button.react svg[data-reaction="${id}"]`)).toBeVisible();
  }
  const spriteColors = await page.evaluate(() => {
    const fills = new Set<string>();
    for (const sym of ["i-r-fire", "i-r-laugh", "i-r-rocket", "i-r-coffee"]) {
      const node = document.getElementById(sym);
      if (!node) continue;
      for (const child of node.querySelectorAll("[fill]")) {
        const fill = child.getAttribute("fill") ?? "";
        if (fill.startsWith("#")) fills.add(fill.toLowerCase());
      }
    }
    return [...fills];
  });
  expect(spriteColors).toContain("#ffcc3d");
  expect(spriteColors).toContain("#ff8a2b");

  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "v41-squawk-unread-color-emoji-390x844.png"),
  });

  await pane.locator(".sq-feed-head button.sq-mark-read").click();
  await expect(pane.locator(".sq-feed-head")).toBeHidden();
  await expect(pane.locator("ol.feed > li.msg.is-unread")).toHaveCount(0);
  expect(watch.errors).toEqual([]);
});

test("Branding assets and Settings Music volume slider + 6-option Soundtrack picker (390x844)", async ({
  page,
}) => {
  const seeded = withTipsDismissed(createInitialState(2026));
  const watch = await bootV2(page, { state: seeded, width: 390, height: 844, musicVolume: 0.45 });

  await expect(page).toHaveTitle("LGTM — Prompt, skim, ship to prod");
  expect(await page.locator('head link[rel="icon"]').count()).toBeGreaterThanOrEqual(1);
  await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();

  await openHeaderMenuItem(page, "Settings");
  const settings = page.locator("dialog.settings-modal");
  await expect(settings).toBeVisible();

  const musicSlider = settings.getByLabel("Music volume");
  await expect(musicSlider).toBeVisible();
  await expect(musicSlider).toHaveValue("45");

  const soundtrackSelect = settings.getByLabel("Soundtrack");
  await expect(soundtrackSelect).toBeVisible();
  const optionValues = await soundtrackSelect
    .locator("option")
    .evaluateAll((nodes) =>
      nodes.map((n) => ({ id: n.getAttribute("value"), text: n.textContent })),
    );
  expect(optionValues).toHaveLength(6);
  expect(optionValues.map((o) => o.id)).toEqual(MUSIC_TRACK_OPTIONS.map((o) => o.id));
  expect(optionValues.map((o) => o.text)).toEqual(MUSIC_TRACK_OPTIONS.map((o) => o.label));

  // Bring the full Audio & haptics section into view for visual verification screenshot
  await settings.getByRole("switch", { name: "Haptics" }).scrollIntoViewIfNeeded();
  await assertZeroOverflow(page, 390, 844);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v41-settings-music-390x844.png") });

  await soundtrackSelect.selectOption("felt");
  await expect(soundtrackSelect).toHaveValue("felt");
  await musicSlider.fill("60");
  await expect(musicSlider).toHaveValue("60");
  expect(watch.errors).toEqual([]);
});
