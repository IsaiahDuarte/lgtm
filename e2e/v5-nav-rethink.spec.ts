/**
 * V5 Navigation & Menu Rethink E2E suite — Part 1 (assertions 1–8 of spec §7.6).
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createDevActState } from "../src/shell/dev-act";
import {
  bootV2,
  buildDesktopWorkbenchState,
  buildSquawkDecisionState,
  mockLeaderboardApi,
  withTipsDismissed,
} from "./v2-helpers";

async function assertNoOverflowOrTruncatedTabs(page: Page, label: string): Promise<void> {
  const res = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const tabs = Array.from(
      document.querySelectorAll<HTMLElement>('[role="tab"], .cur-tab .top'),
    ).filter((node) => node.offsetParent !== null && node.getBoundingClientRect().width > 0);
    const badTabs = tabs
      .filter((n) => n.scrollWidth > n.clientWidth)
      .map(
        (n) => `${n.id || n.textContent.trim()}:${String(n.scrollWidth)}/${String(n.clientWidth)}`,
      );
    return { docOverflow, badTabs };
  });
  expect(res.docOverflow, `${label} horizontal overflow`).toBeLessThanOrEqual(0);
  expect(res.badTabs, `${label} truncated tabs`).toEqual([]);
}

test("1. Lead slot swap (390): Quick-Buy swaps 1:1 with Back key and restores opener focus", async ({
  page,
}) => {
  const watch = await bootV2(page, {
    state: withTipsDismissed(createDevActState(2026, 2)),
    width: 390,
    height: 844,
  });

  const qb = page.locator("nav.tabs.app-bar .bar-lead button.quick-buy");
  const back = page.locator("nav.tabs.app-bar .bar-lead button.bar-back");
  await expect(qb).toBeVisible();
  const qbBox = await qb.boundingBox();
  expect(qbBox).not.toBeNull();

  const upgBtn = page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]');
  await upgBtn.click();
  await expect(page.locator('.layout[data-view="upgrades"]')).toBeVisible();
  await expect(qb).toBeHidden();
  await expect(back).toBeVisible();

  const backBox = await back.boundingBox();
  expect(backBox).not.toBeNull();
  if (qbBox && backBox) {
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(Math.abs(backBox[key] - qbBox[key])).toBeLessThanOrEqual(1);
    }
  }

  await back.click();
  await expect(page.locator('.layout[data-view="code"]')).toBeVisible();
  await expect(upgBtn).toBeFocused();
  expect(watch.errors).toEqual([]);
});

test("2. No phone chrome duplication: zero .side-close and sr-only .side-title <= 1px", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const watch = await bootV2(page, {
    state: withTipsDismissed(createDevActState(2026, 2)),
    width: 390,
    height: 844,
  });

  const triggers = [
    page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]'),
    page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]'),
    page.locator("button.hdr-goal"),
  ];
  for (const trigger of triggers) {
    await trigger.click();
    await expect(page.locator(".side-close")).toHaveCount(0);
    const titleHeight = await page
      .locator(".side-title")
      .evaluate((node) => node.getBoundingClientRect().height);
    expect(titleHeight).toBeLessThanOrEqual(1);
  }
  expect(watch.errors).toEqual([]);
});

test("3 & 4. Career view flow, last-tab memory, and Esc layering on phone (390)", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const watch = await bootV2(page, {
    state: withTipsDismissed(createDevActState(2026, 2)),
    width: 390,
    height: 844,
  });

  const goal = page.locator("button.hdr-goal");
  await goal.click();
  await expect(page.locator('.layout[data-view="career"]')).toBeVisible();
  await expect(goal).toHaveAttribute("aria-expanded", "true");

  // Esc layering: Badges tile detail -> Esc returns to grid, second Esc returns to code
  await page.locator("#career-tab-badges").click();
  await page.locator(".badge-tile").first().click();
  await expect(page.locator(".badge-detail")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".badge-detail")).toBeHidden();
  await expect(page.locator(".badge-shelf").first()).toBeVisible();
  await expect(page.locator('.layout[data-view="career"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('.layout[data-view="code"]')).toBeVisible();
  await expect(goal).toHaveAttribute("aria-expanded", "false");

  // Reopen, pick Leaders, close via goal tap, reopen -> Leaders still selected
  await goal.click();
  await page.locator("#career-tab-leaders").click();
  await expect(page.locator("#career-tab-leaders")).toHaveAttribute("aria-selected", "true");
  await goal.click();
  await expect(page.locator('.layout[data-view="code"]')).toBeVisible();
  await goal.click();
  await expect(page.locator("#career-tab-leaders")).toHaveAttribute("aria-selected", "true");
  expect(watch.errors).toEqual([]);
});

for (const vp of [
  { label: "360", width: 360, height: 800, largeText: false },
  { label: "390-LT", width: 390, height: 844, largeText: true },
  { label: "1280", width: 1280, height: 800, largeText: false },
] as const) {
  test(`5. Header actions >=44x44, zero gear/menu, dialogs restore focus (${vp.label})`, async ({
    page,
  }) => {
    const watch = await bootV2(page, {
      state: withTipsDismissed(createDevActState(2026, 2)),
      width: vp.width,
      height: vp.height,
      largeText: vp.largeText,
    });

    const banned = "button.hdr-gear, .hdr-menu, button.hdr-help, .hdr-goal-chev";
    await expect(page.locator(banned)).toHaveCount(0);
    const [settingsBtn, settingsModal, helpModal] = [
      page.locator("button.hdr-settings"),
      page.locator("dialog.settings-modal"),
      page.locator("dialog.help-modal"),
    ];
    const box = await settingsBtn.boundingBox();
    expect(box && box.width >= 44 && box.height >= 44).toBe(true);
    await settingsBtn.click();
    await expect(settingsModal).toBeVisible();
    const helpBtn = settingsModal.locator("button.settings-help-btn");
    const helpBox = await helpBtn.boundingBox();
    expect(helpBox && helpBox.width >= 44 && helpBox.height >= 44).toBe(true);
    await page.keyboard.press("Escape");
    await expect(settingsModal).toBeHidden();
    await expect(settingsBtn).toBeFocused();
    await settingsBtn.click();
    await helpBtn.click();
    await expect(settingsModal).toBeHidden();
    await expect(helpModal).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(helpModal).toBeHidden();
    await expect(settingsBtn).toBeFocused();
    expect(watch.errors).toEqual([]);
  });
}

for (const vp of [
  { label: "360x800 LT", width: 360, height: 800 },
  { label: "390x844 LT", width: 390, height: 844 },
] as const) {
  test(`6. Fit check across every view, tab, and walkthrough (${vp.label})`, async ({ page }) => {
    await mockLeaderboardApi(page);
    const watch = await bootV2(page, {
      state: buildDesktopWorkbenchState(),
      width: vp.width,
      height: vp.height,
      largeText: true,
    });

    await assertNoOverflowOrTruncatedTabs(page, `${vp.label} code`);
    await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="upgrades"]').click();
    await assertNoOverflowOrTruncatedTabs(page, `${vp.label} upgrades`);
    await page.locator('nav.tabs.app-bar button.tab.bar-btn[data-view="squawk"]').click();
    await assertNoOverflowOrTruncatedTabs(page, `${vp.label} squawk`);

    await page.locator("button.hdr-goal").click();
    for (const tab of ["badges", "stats", "endings", "leaders"] as const) {
      await page.locator(`#career-tab-${tab}`).click();
      await assertNoOverflowOrTruncatedTabs(page, `${vp.label} career:${tab}`);
    }
    await page.keyboard.press("Escape");
    await page.locator("button.hdr-settings").click();
    for (const tab of ["display", "sound", "play", "saves"] as const) {
      await page.locator(`#set-tab-${tab}`).click();
      await assertNoOverflowOrTruncatedTabs(page, `${vp.label} settings:${tab}`);
    }
    await page.locator("dialog.settings-modal button.settings-help-btn").click();
    await expect(page.locator("dialog.help-modal")).toBeVisible();
    for (const tab of ["basics", "bugs", "economy", "keys"] as const) {
      await page.locator(`#guide-tab-${tab}`).click();
      await assertNoOverflowOrTruncatedTabs(page, `${vp.label} guide:${tab}`);
    }
    await page.locator("#guide-tab-basics").click();
    await page.getByRole("button", { name: "Replay" }).click();
    await assertNoOverflowOrTruncatedTabs(page, `${vp.label} guide:walkthrough`);
    await page.keyboard.press("Escape");
    expect(watch.errors).toEqual([]);
  });
}

test("7. Desktop rail tablist roving keyboard nav (1280) and zero tab overflow (960 LT)", async ({
  page,
}) => {
  await mockLeaderboardApi(page);
  const watch = await bootV2(page, {
    state: buildDesktopWorkbenchState(),
    width: 1280,
    height: 800,
  });

  const tablist = page.locator('.side-tabs[role="tablist"]');
  const tabs = tablist.locator('[role="tab"]');
  await expect(tabs).toHaveCount(3);

  const [upg, sq, car] = [tabs.nth(0), tabs.nth(1), tabs.nth(2)];
  await upg.focus();
  for (const [key, expected] of [
    ["ArrowRight", sq],
    ["ArrowRight", car],
    ["ArrowRight", upg],
    ["End", car],
    ["Home", upg],
  ] as const) {
    await page.keyboard.press(key);
    await expect(expected).toBeFocused();
    await expect(expected).toHaveAttribute("aria-selected", "true");
  }

  const panelRolesOk = await tabs.evaluateAll((nodes) =>
    nodes.every((node) => {
      const id = node.getAttribute("aria-controls");
      const target = id ? document.getElementById(id) : null;
      return target?.getAttribute("role") === "tabpanel";
    }),
  );
  expect(panelRolesOk).toBe(true);

  const narrowWatch = await bootV2(page, {
    state: buildDesktopWorkbenchState(),
    width: 960,
    height: 800,
    largeText: true,
  });
  await assertNoOverflowOrTruncatedTabs(page, "960 LT rail");
  expect([...watch.errors, ...narrowWatch.errors]).toEqual([]);
});

test("8. Desktop rail-foot Quick-Buy visibility rules (1280)", async ({ browser }) => {
  const ctx1 = await browser.newContext();
  const page = await ctx1.newPage();
  await mockLeaderboardApi(page);
  const watch = await bootV2(page, {
    state: buildDesktopWorkbenchState(),
    width: 1280,
    height: 800,
  });

  const railQb = page.locator(".rail-foot .quick-buy");
  await expect(railQb).toBeHidden();
  await page.locator('.side-tab[data-side="career"]').click();
  await expect(railQb).toBeVisible();
  await page.locator('.side-tab[data-side="squawk"]').click();
  await expect(railQb).toBeVisible();
  await ctx1.close();

  // With a pending DM decision on Squawk, rail-foot Quick-Buy hides on Squawk only
  const ctx2 = await browser.newContext();
  const pageDec = await ctx2.newPage();
  await mockLeaderboardApi(pageDec);
  const watchDec = await bootV2(pageDec, {
    state: buildSquawkDecisionState(),
    width: 1280,
    height: 800,
  });
  await pageDec.locator('.side-tab[data-side="squawk"]').click();
  await expect(pageDec.locator(".pane-squawk .sq-decision")).toBeVisible();
  await expect(pageDec.locator(".rail-foot .quick-buy")).toBeHidden();
  await pageDec.locator('.side-tab[data-side="career"]').click();
  await expect(pageDec.locator(".rail-foot .quick-buy")).toBeVisible();
  await ctx2.close();
  expect([...watch.errors, ...watchDec.errors]).toEqual([]);
});
