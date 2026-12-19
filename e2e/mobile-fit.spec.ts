/**
 * Mobile responsiveness & real-phone playtest regressions:
 *  1. Upgrades header (3 currency tabs + Buy max + explainer) fits cleanly on 360/390/412 phones.
 *  2. Large PRs (> 16 hunks, e.g. 52/62) render a crisp stacked progress bar instead of 1px lines.
 *  3. Incident Rollback / Hotfix dock choices never truncate copy on mobile (normal or Large Text).
 *  4. Model-drop upgrades (Teraflop Mainframe) stay locked in UI until the model drop is available.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ALL_UPGRADES } from "../src/core/content/catalog";
import type { ActivePrBlock, IncidentState } from "../src/core/domain-types";
import { spawnIncident } from "../src/core/events/incidents";
import type { GameState } from "../src/core/state";
import { dollars, hunkCount, lessons, ratio, seconds, xp } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { bootV2, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(process.cwd(), "e2e/screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function buildThreeCurrencyAct2State(): GameState {
  const base = withTipsDismissed(createDevActState(2026, 2));
  return {
    ...base,
    currencies: {
      ...base.currencies,
      dollars: dollars(47_900),
      xp: xp(179),
      lessons: lessons(3),
    },
    stats: {
      ...base.stats,
      lifetimeXp: xp(1200),
    },
  };
}

function blockStateFor(idx: number): ActivePrBlock["state"] {
  if (idx < 20) return "reviewed_clean";
  if (idx < 30) return "bug_caught";
  return "accepted_unreviewed";
}

function buildLargePrState(): GameState {
  const base = buildThreeCurrencyAct2State();
  const pendingPrBlocks: readonly ActivePrBlock[] = Array.from({ length: 52 }, (_, idx) => ({
    hunkId: `h-${String(idx)}`,
    state: blockStateFor(idx),
  }));
  return {
    ...base,
    sprint: {
      ...base.sprint,
      hunksRequiredForTicket: hunkCount(62),
    },
    editor: {
      ...base.editor,
      hunks: [],
      pendingPrBlocks,
    },
  };
}

function buildIncidentChoiceState(): GameState {
  const spawned = spawnIncident(buildThreeCurrencyAct2State(), undefined, true).state;
  const incident = spawned.events.activeEvent;
  if (incident?.kind !== "incident") throw new Error("spawnIncident did not start an incident");
  const next: IncidentState = {
    ...incident,
    phase: "choose_resolution",
    matchedCount: incident.requiredMatches,
    logLines: incident.logLines.map((line) =>
      line.isRootCause ? { ...line, tapped: true } : line,
    ),
  };
  return { ...spawned, events: { ...spawned.events, activeEvent: next } };
}

async function assertBoundsInsideViewport(
  page: Page,
  selector: string,
  width: number,
  label: string,
): Promise<void> {
  const issues = await page.evaluate(
    ({ sel, vpWidth }) => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel)).filter(
        (n) => n.offsetParent !== null && n.getBoundingClientRect().width > 0,
      );
      const out: string[] = [];
      for (const n of nodes) {
        const r = n.getBoundingClientRect();
        if (r.left < -1 || r.right > vpWidth + 1) {
          out.push(
            `bounds(${n.className}):[${String(Math.round(r.left))},${String(Math.round(r.right))}]>${String(vpWidth)}`,
          );
        }
        if (n.scrollWidth > n.clientWidth + 1) {
          out.push(
            `truncX(${n.className}:"${n.textContent.trim().slice(0, 24)}"):${String(n.scrollWidth)}/${String(n.clientWidth)}`,
          );
        }
        if (n.scrollHeight > n.clientHeight + 1) {
          out.push(
            `truncY(${n.className}:"${n.textContent.trim().slice(0, 24)}"):${String(n.scrollHeight)}/${String(n.clientHeight)}`,
          );
        }
      }
      return out;
    },
    { sel: selector, vpWidth: width },
  );
  expect(issues, `${label} (${selector})`).toEqual([]);
}

test("Upgrades header (3 tabs + Buy max + explainer) never clips on mobile", async ({ page }) => {
  const state = buildThreeCurrencyAct2State();
  const cases = [
    { width: 360, height: 800, largeText: false, shot: "mobile-upg-head-360.png" },
    { width: 360, height: 800, largeText: true, shot: "mobile-upg-head-360-lt.png" },
    { width: 412, height: 915, largeText: false, shot: "mobile-upg-head-412.png" },
  ] as const;
  for (const c of cases) {
    const watch = await bootV2(page, {
      state,
      width: c.width,
      height: c.height,
      largeText: c.largeText,
    });
    await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
    await expect(page.locator(".pane-upgrades .cur-tab")).toHaveCount(3);
    await expect(page.locator(".pane-upgrades button.buy-all")).toBeVisible();
    await assertBoundsInsideViewport(
      page,
      ".upg-head .cur-tab, .upg-head .cur-tab .top, .upg-head .cur-tab .amt-num, .upg-head button.buy-all, .upg-head .upg-explainer",
      c.width,
      `upg-head ${String(c.width)} LT=${String(c.largeText)}`,
    );
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, c.shot), fullPage: false });
    expect(watch.errors).toEqual([]);
  }
});

test("Large PR (52/62) renders stacked progress bar on mobile instead of 1px lines", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: buildLargePrState(), width: 390, height: 844 });
  const tray = page.locator(".pr-card .pr-tray");
  await expect(tray).toHaveAttribute("data-bar", "true");
  await expect(tray.locator(".pr-bar-seg")).toHaveCount(3);
  await expect(page.locator(".pr-card-count")).toHaveText("52/62");
  const box = await tray.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.height).toBeGreaterThanOrEqual(3);
    expect(box.height).toBeLessThanOrEqual(6);
    expect(box.width).toBeGreaterThanOrEqual(300);
  }
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "mobile-large-pr-390.png"),
    fullPage: false,
  });
  expect(watch.errors).toEqual([]);
});

test("Incident Rollback / Hotfix buttons never truncate text on mobile", async ({ page }) => {
  for (const c of [
    { width: 360, height: 800, largeText: false },
    { width: 390, height: 844, largeText: true },
  ] as const) {
    const watch = await bootV2(page, {
      state: buildIncidentChoiceState(),
      width: c.width,
      height: c.height,
      largeText: c.largeText,
    });
    await expect(page.locator('.dock-takeover [data-action="hotfix"]')).toBeVisible();
    await assertBoundsInsideViewport(
      page,
      ".dock-takeover .dock-tk, .dock-takeover .dock-tk .dock-lbl, .dock-takeover .dock-tk .dock-sub",
      c.width,
      `incident choices ${String(c.width)} LT=${String(c.largeText)}`,
    );
    expect(watch.errors).toEqual([]);
  }
});

test("Model-drop upgrades (Teraflop Mainframe) stay locked in Quick-Buy until dropped", async ({
  page,
}) => {
  const base = buildThreeCurrencyAct2State();
  const maxedTools = Object.fromEntries(
    ALL_UPGRADES.filter(
      (u) => u.category === "tools" && u.act <= 2 && u.id !== "quill_3_reasoning",
    ).map((u) => [u.id, u.maxLevel]),
  );
  const state: GameState = {
    ...base,
    currencies: { ...base.currencies, dollars: dollars(47_900), xp: xp(0), lessons: lessons(0) },
    upgrades: { ...base.upgrades, tools: maxedTools },
    model: {
      ...base.model,
      availableModelIds: base.model.availableModelIds.filter((id) => id !== "quill-3-reasoning"),
    },
  };
  const watch = await bootV2(page, { state, width: 390, height: 844 });
  await expect(page.locator("nav.tabs.app-bar button.quick-buy")).not.toContainText(
    "Teraflop Mainframe",
  );
  await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
  await expect(page.locator(".pane-upgrades button.buy-all")).toBeDisabled();
  expect(watch.errors).toEqual([]);
});

function buildEra3QueueFlowState(): GameState {
  const base = withTipsDismissed(createDevActState(2026, 3));
  const queue = Array.from({ length: 10 }, (_, i) => ({
    id: `rq-${String(i)}`,
    hunkId: `h-${String(i)}`,
    commitHash: `abc00${String(i)}`,
    prId: null,
    ticketId: base.sprint.activeTicketId ?? "t3-01",
    lines: [],
    bug: null,
    queuedAtSec: seconds(i),
  }));
  return {
    ...base,
    reviewQueue: queue,
    flow: { ...base.flow, meter: ratio(1), activeRemainingSec: seconds(0) },
  };
}

test("Row 2 PR bar gives title >= 180px with Queue 10 + Flow ring countdown (390x844)", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: buildEra3QueueFlowState(), width: 390, height: 844 });
  const titleBox = await page.locator(".pr-card .pr-card-title").boundingBox();
  const mug = page.locator(".pr-card button.flow-mug");
  const mugBefore = await mug.boundingBox();
  expect(titleBox?.width ?? 0).toBeGreaterThanOrEqual(180);
  expect(mugBefore).not.toBeNull();
  await expect(page.locator(".pr-card .queue-pill .num")).toHaveText("10");
  await mug.click();
  await expect(mug).toHaveClass(/\bis-active\b/);
  await expect(mug.locator(".ring-text")).toHaveText(/^\d+$/);
  const mugAfter = await mug.boundingBox();
  if (mugBefore && mugAfter) {
    expect(Math.abs(mugAfter.x - mugBefore.x)).toBeLessThanOrEqual(1);
  }
  await page.screenshot({
    path: resolve(SCREENSHOT_DIR, "mobile-pr-row2-flow-390.png"),
    fullPage: false,
  });
  expect(watch.errors).toEqual([]);
});
