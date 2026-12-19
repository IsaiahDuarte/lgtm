/**
 * V4 Tactile Terminal 5-Second Visual Gate, The Audit Spot-the-Secret anti-leak verification,
 * Ending Credits lifecycle, and Incident MTTR Result Card E2E coverage.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { getActBoss } from "../src/core/content/act23/bosses-endings";
import type { IncidentState } from "../src/core/domain-types";
import { startBoss } from "../src/core/events/bosses";
import { spawnIncident } from "../src/core/events/incidents";
import { createInitialState } from "../src/core/state";
import type { GameState } from "../src/core/state";
import { arr, users } from "../src/core/units";
import { createDevActState } from "../src/shell/dev-act";
import { assertZeroOverflow, bootV2, GAME_TITLE, withTipsDismissed } from "./v2-helpers";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

function buildAuditState(): GameState {
  const act2 = createDevActState(2026, 2);
  const auditDef = getActBoss("act2_the_audit");
  if (!auditDef) throw new Error("act2_the_audit boss definition missing");
  return startBoss(act2, auditDef).state;
}

function buildFinaleReadyState(): GameState {
  const act3 = createDevActState(2026, 3);
  const prDef = getActBoss("act3_the_pr");
  if (!prDef) throw new Error("act3_the_pr boss definition missing");
  const withTrigger: GameState = {
    ...act3,
    product: { ...act3.product, users: users(18400), arr: arr(2_450_000) },
    prestige: { ...act3.prestige, lifetimeArr: arr(2_450_000) },
    stats: {
      ...act3.stats,
      ticketsShipped: 18,
      careerTicketsShipped: 42,
      bugsCaughtByReview: 24,
      bugsCaughtByCi: 13,
      incidentsSurvived: 6,
    },
    sprint: {
      ...act3.sprint,
      shippedTicketIds: [...act3.sprint.shippedTicketIds, prDef.triggerTicketId],
    },
  };
  return startBoss(withTrigger, prDef).state;
}

function buildReadyIncidentState(): GameState {
  const spawned = spawnIncident(withTipsDismissed(createInitialState(2026)), undefined, true).state;
  const incident = spawned.events.activeEvent;
  if (incident?.kind !== "incident") throw new Error("spawnIncident did not start an incident");
  const next: IncidentState = {
    ...incident,
    phase: "choose_resolution",
    logLines: incident.logLines.map((line) =>
      line.isRootCause ? { ...line, tapped: true } : line,
    ),
    matchedCount: incident.requiredMatches,
  };
  return { ...spawned, events: { ...spawned.events, activeEvent: next } };
}

for (const theme of ["dark", "light"] as const) {
  test(`5-second visual gate on 390x844 (${theme}): header <=58px, code >=55%, bundled Plex fonts`, async ({
    page,
  }) => {
    const watch = await bootV2(page, { width: 390, height: 844, theme });

    await expect(page).toHaveTitle(GAME_TITLE);
    await expect(page.locator("header.hdr svg.hdr-mark")).toBeHidden();
    const hdrBox = await page.locator("header.hdr").boundingBox();
    expect(hdrBox?.height ?? 999).toBeLessThanOrEqual(58);
    await expect(page.locator("header.hdr .hdr-goal")).toBeVisible();
    await expect(page.locator("header.hdr .hdr-goal-chev, button.hdr-help")).toHaveCount(0);

    await page.locator("button.dock-primary").click();
    await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });

    const editorBox = await page.locator("section.editor").boundingBox();
    expect(editorBox).not.toBeNull();
    if (editorBox) {
      expect(editorBox.height / 844).toBeGreaterThanOrEqual(0.55);
    }

    const loadedFamilies = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
    });
    expect(loadedFamilies.some((f) => f.includes("IBM Plex Sans"))).toBe(true);
    expect(loadedFamilies.some((f) => f.includes("IBM Plex Mono"))).toBe(true);

    await assertZeroOverflow(page, 390, 844);
    await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
    await expect(page.locator('.layout[data-view="upgrades"]')).toBeVisible();
    const hdrHitOnPhone = await page.locator("button.hdr-settings").evaluateAll((nodes) =>
      nodes.every((node) => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return box.width >= 44 && box.height >= 44 && hit !== null && node.contains(hit);
      }),
    );
    expect(hdrHitOnPhone).toBe(true);
    expect(watch.errors).toEqual([]);
  });

  test(`5-second visual gate on 1280x800 (${theme}): header <=58px and ⚙ >=44px hit-testable`, async ({
    page,
  }) => {
    const watch = await bootV2(page, {
      state: createDevActState(2026, 2),
      width: 1280,
      height: 800,
      theme,
    });

    await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();
    const hdrBox = await page.locator("header.hdr").boundingBox();
    expect(hdrBox?.height ?? 999).toBeLessThanOrEqual(58);
    await expect(page.locator(".first-hint")).toBeHidden();
    await expect(page.locator(".ops-rail, button.hdr-help")).toHaveCount(0);

    const actions = page.locator("button.hdr-settings");
    await expect(actions).toHaveCount(1);
    const allHitAndSized = await actions.evaluateAll((nodes) =>
      nodes.every((node) => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return box.width >= 44 && box.height >= 44 && hit !== null && node.contains(hit);
      }),
    );
    expect(allHitAndSized).toBe(true);

    await page.locator("button.hdr-settings").click();
    await expect(page.locator("dialog.settings-modal")).toBeVisible();
    await page.locator("dialog.settings-modal button.settings-help-btn").click();
    await expect(page.locator("dialog.settings-modal")).toBeHidden();
    await expect(page.locator("dialog.help-modal")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.help-modal")).toBeHidden();

    await assertZeroOverflow(page, 1280, 800);
    expect(watch.errors).toEqual([]);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`The Audit Spot-the-Secret takeover leaks zero secret hints in DOM (${String(width)}px)`, async ({
    page,
  }) => {
    const auditState = buildAuditState();
    const secretLines = auditState.boss?.secretLines ?? [];
    const secretLine = secretLines.find((line) => line.isSecret);
    const cleanLine = secretLines.find((line) => !line.isSecret);
    expect(secretLine).toBeDefined();
    expect(cleanLine).toBeDefined();
    if (!secretLine || !cleanLine) return;

    const watch = await bootV2(page, { state: auditState, width, height });
    const takeover = page.locator('section.takeover[data-kind="audit"]');
    await expect(takeover).toBeVisible();
    await expect(page.locator('.app[data-takeover="audit"]')).toBeVisible();
    await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
    await expect(takeover.locator(".takeover-eyebrow")).toHaveText("Work paused");
    await expect(page.locator("h2.takeover-title#takeover-title")).toHaveText("Boss · The Audit");
    await expect(takeover.locator(".tk-audit .tk-progress")).toHaveText(
      `0/${String(auditState.boss?.target ?? 0)} secrets scrubbed`,
    );

    // Anti-leak guard: unscrubbed secret rows must have identical classes & attributes to clean rows
    const leakCheck = await takeover.locator("button.audit-line").evaluateAll(
      (nodes, indices) => {
        const secretNode = nodes.find((n) => n.getAttribute("data-line") === String(indices.s));
        const cleanNode = nodes.find((n) => n.getAttribute("data-line") === String(indices.c));
        if (!secretNode || !cleanNode) return { ok: false, reason: "missing row" };
        const attrs = (el: Element) =>
          [...el.attributes]
            .filter((a) => a.name !== "data-line")
            .map((a) => `${a.name}=${a.value}`)
            .sort();
        const badgeText = secretNode.querySelector(".audit-badge")?.textContent ?? "";
        const html = secretNode.outerHTML.toLowerCase();
        return {
          ok:
            JSON.stringify(attrs(secretNode)) === JSON.stringify(attrs(cleanNode)) &&
            badgeText === "" &&
            !html.includes("data-secret") &&
            !html.includes("issecret") &&
            !html.includes("[redacted]"),
          reason: `${JSON.stringify(attrs(secretNode))} vs ${JSON.stringify(attrs(cleanNode))}`,
        };
      },
      { s: secretLine.index, c: cleanLine.index },
    );
    expect(leakCheck.ok, leakCheck.reason).toBe(true);

    // Tapping a clean row misses without incrementing scrubbed count
    const cleanBtn = takeover.locator(`button.audit-line[data-line="${String(cleanLine.index)}"]`);
    await cleanBtn.click();
    await expect(cleanBtn).not.toHaveAttribute("data-scrubbed", "true");
    await expect(takeover.locator(".tk-audit .tk-progress")).toHaveText(
      `0/${String(auditState.boss?.target ?? 0)} secrets scrubbed`,
    );

    // Tapping a secret row scrubs it, shows [REDACTED] badge, and increments progress
    const secretBtn = takeover.locator(
      `button.audit-line[data-line="${String(secretLine.index)}"]`,
    );
    await secretBtn.click();
    await expect(secretBtn).toHaveAttribute("data-scrubbed", "true");
    await expect(secretBtn.locator(".audit-badge")).toContainText("[REDACTED]");
    await expect(takeover.locator(".tk-audit .tk-progress")).toHaveText(
      `1/${String(auditState.boss?.target ?? 0)} secrets scrubbed`,
    );

    await assertZeroOverflow(page, width, height);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, `v4-audit-${String(width)}x${String(height)}.png`),
    });
    expect(watch.errors).toEqual([]);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`Ending Credits dialog opens from Finale and Career shows replay copy (${String(width)}px)`, async ({
    page,
  }) => {
    const watch = await bootV2(page, { state: buildFinaleReadyState(), width, height });
    const finale = page.locator('section.takeover[data-kind="finale"]');
    await expect(finale).toBeVisible();
    await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
    await expect(finale.locator(".takeover-eyebrow")).toHaveText("Work paused");
    await page.locator('.dock-takeover [data-action="lgtm"]').click();

    const credits = page.locator("dialog.ending-credits");
    await expect(credits).toBeVisible();
    await expect(credits.locator("button.credits-endless")).toBeVisible();
    await expect(credits.locator("button.credits-replay")).toBeVisible();
    await expect(credits.locator("button.credits-close")).toBeVisible();
    await assertZeroOverflow(page, width, height);
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, `v4-ending-credits-${String(width)}x${String(height)}.png`),
    });

    await credits.locator("button.credits-close").click();
    await expect(credits).toBeHidden();

    // Career Endings tab shows replay guidance on the locked other ending
    await page.locator("button.hdr-goal").click();
    const career = page.locator(".pane-career .career-panel");
    await expect(career).toBeVisible();
    await career.getByRole("tab", { name: /Endings/ }).click();
    await expect(career.locator('.ending-card[data-unlocked="false"] .ending-card-tag')).toHaveText(
      "Play again & choose the other path",
    );
    if (width < 960) {
      await page.keyboard.press("Escape");
      await expect(page.locator(".layout")).toHaveAttribute("data-view", "code");
    }
    expect(watch.errors).toEqual([]);
  });
}

test("Incident resolution flips to MTTR Result Card and returns to code via dock close", async ({
  page,
}) => {
  const watch = await bootV2(page, { state: buildReadyIncidentState(), width: 360, height: 800 });
  const incident = page.locator('section.takeover[data-kind="incident"]');
  await expect(incident).toBeVisible();
  await expect(page.locator('.app[data-minigame="true"]')).toBeVisible();
  await expect(incident.locator(".takeover-eyebrow")).toHaveText("Work paused");

  await page.locator('.dock-takeover [data-action="rollback"]').click();
  const resultTakeover = page.locator('section.takeover[data-kind="result"]');
  await expect(resultTakeover).toBeVisible();
  await expect(resultTakeover.locator(".takeover-eyebrow")).toBeHidden();
  await expect(resultTakeover.locator(".incident-result .tier-letter")).toBeVisible();
  await expect(page.locator("section.notice-slot")).toBeHidden();
  await assertZeroOverflow(page, 360, 800);
  await page.screenshot({ path: resolve(SCREENSHOT_DIR, "v4-incident-result-360x800.png") });

  await page.locator('.dock-takeover [data-action="close"]').click();
  await expect(resultTakeover).toBeHidden();
  await expect(page.locator(".dock-row button.dock-primary")).toBeVisible();
  expect(watch.errors).toEqual([]);
});
