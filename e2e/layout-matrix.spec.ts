import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { serializeSave } from "../src/core/save/save-codec";
import { createInitialState } from "../src/core/state";
import { arr, dollars, lessons, tokens, users, xp } from "../src/core/units";

const SCREENSHOT_DIR = resolve(import.meta.dirname, "screenshots");

interface MatrixCase {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly largeText?: boolean;
  readonly stress1e21?: boolean;
}

const MATRIX_CASES: readonly MatrixCase[] = [
  { file: "app-360x800.png", width: 360, height: 800 },
  { file: "app-390x844.png", width: 390, height: 844 },
  { file: "app-390x844-large-text.png", width: 390, height: 844, largeText: true },
  { file: "app-700x800.png", width: 700, height: 800 },
  { file: "app-1280x800.png", width: 1280, height: 800 },
  { file: "app-360x800-stress-1e21.png", width: 360, height: 800, stress1e21: true },
];

function buildStressSaveJson(): string {
  const base = createInitialState(2026);
  const general = base.squawk.channels.general;
  const stressState = {
    ...base,
    clock: { ...base.clock, act: 3 as const, careerLevel: "senior" as const },
    currencies: {
      ...base.currencies,
      dollars: dollars(1.23e21),
      tokens: tokens(1.23e21),
      tokenCap: tokens(1.23e21),
      xp: xp(1.23e21),
      lessons: lessons(1.23e21),
    },
    product: {
      ...base.product,
      users: users(1.23e21),
      serverCapacity: users(1e22),
      arr: arr(1.23e21),
      dollarsPerSec: dollars(2.05e19),
    },
    squawk: {
      ...base.squawk,
      channels: {
        ...base.squawk.channels,
        general: general
          ? { ...general, unreadCount: 150, mentionCount: 120 }
          : { id: "general" as const, messages: [], unreadCount: 150, mentionCount: 120 },
      },
    },
  };
  return serializeSave(stressState, Date.now());
}

function collectRuntimeErrors(page: Page): readonly string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function installCspWatcher(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const violations: string[] = [];
    Object.defineProperty(window, "__lgtmCspViolations", {
      value: violations,
      configurable: true,
    });
    document.addEventListener("securitypolicyviolation", (event) => {
      violations.push(`${event.violatedDirective}: ${event.blockedURI || "inline"}`);
    });
  });
}

async function readCspViolations(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const raw: unknown = Reflect.get(window, "__lgtmCspViolations");
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string") : [];
  });
}

async function assertZeroHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const layout = document.querySelector(".layout");
    const hdr = document.querySelector(".hdr");
    const app = document.querySelector(".app");
    const side = document.querySelector(".side");
    return {
      docScroll: doc.scrollWidth,
      docClient: doc.clientWidth,
      layoutScroll: layout ? layout.scrollWidth : 0,
      layoutClient: layout ? layout.clientWidth : 0,
      hdrScroll: hdr ? hdr.scrollWidth : 0,
      hdrClient: hdr ? hdr.clientWidth : 0,
      appScroll: app ? app.scrollWidth : 0,
      appClient: app ? app.clientWidth : 0,
      sideScroll: side ? side.scrollWidth : 0,
      sideClient: side ? side.clientWidth : 0,
    };
  });
  expect(metrics.docScroll).toBeLessThanOrEqual(metrics.docClient);
  expect(metrics.layoutScroll).toBeLessThanOrEqual(metrics.layoutClient);
  expect(metrics.hdrScroll).toBeLessThanOrEqual(metrics.hdrClient);
  expect(metrics.appScroll).toBeLessThanOrEqual(metrics.appClient);
  expect(metrics.sideScroll).toBeLessThanOrEqual(metrics.sideClient);
}

/** The primary is ≥ 56px tall and (when reviewing) Review sits beside it in the thumb zone. */
async function assertDockInThumbZone(
  page: Page,
  viewportHeight: number,
  requireReview = true,
): Promise<void> {
  const primary = await page.locator("button.dock-primary").boundingBox();
  expect(primary).not.toBeNull();
  if (!primary) return;
  expect(primary.height).toBeGreaterThanOrEqual(56);
  expect(primary.y + primary.height).toBeLessThanOrEqual(viewportHeight);
  expect(primary.y).toBeGreaterThan(viewportHeight / 2);
  if (!requireReview) return;
  const review = await page.getByRole("button", { name: /^Review \+XP/ }).boundingBox();
  expect(review).not.toBeNull();
  if (!review) return;
  expect(Math.abs(review.y - primary.y)).toBeLessThanOrEqual(2);
}

async function assertHeaderChildrenNoOverlap(page: Page, expectMarkHidden: boolean): Promise<void> {
  if (expectMarkHidden) {
    await expect(page.locator("header.hdr svg.hdr-mark")).toBeHidden();
  } else {
    await expect(page.locator("header.hdr svg.hdr-mark")).toBeVisible();
  }
  const overlaps = await page.evaluate((hideBrand) => {
    const selectors = hideBrand
      ? [".bal", ".hdr-goal", ".hdr-settings"]
      : [".hdr-brand", ".bal", ".hdr-goal", ".hdr-settings"];
    const boxes = selectors
      .map((sel) => ({ sel, el: document.querySelector(sel) }))
      .filter((item): item is { sel: string; el: Element } => item.el !== null)
      .map((item) => ({ sel: item.sel, rect: item.el.getBoundingClientRect() }))
      .filter((item) => item.rect.width > 0 && item.rect.height > 0);
    const bad: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i];
      if (!a) continue;
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b = boxes[j];
        if (!b) continue;
        const xOverlap = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const yOverlap = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (xOverlap > 0.5 && yOverlap > 0.5) bad.push(`${a.sel} overlaps ${b.sel}`);
      }
    }
    return bad;
  }, expectMarkHidden);
  expect(overlaps).toEqual([]);
}

mkdirSync(SCREENSHOT_DIR, { recursive: true });

for (const entry of MATRIX_CASES) {
  test(`layout matrix: ${entry.file} (${String(entry.width)}x${String(entry.height)})`, async ({
    page,
  }) => {
    const errors = collectRuntimeErrors(page);
    await installCspWatcher(page);
    await page.setViewportSize({ width: entry.width, height: entry.height });

    if (entry.largeText) {
      await page.addInitScript(() => {
        window.localStorage.setItem(
          "lgtm:prefs:v1",
          JSON.stringify({
            theme: "dark",
            textScale: "large",
            reducedMotion: true,
            uncensoredChat: false,
            keyboardVolume: 0.7,
            sfxVolume: 0.8,
            haptics: true,
            activeSlot: 1,
          }),
        );
      });
    } else if (entry.stress1e21) {
      const stressJson = buildStressSaveJson();
      await page.addInitScript((rawSave) => {
        window.localStorage.setItem("lgtm:save:slot-1", rawSave);
      }, stressJson);
    }

    await page.goto("./");
    await expect(page.locator(".layout")).toBeVisible();
    await expect(page.locator(".ops-rail")).toHaveCount(0);

    // Prompt once so the editor shows a real multi-line highlighted diff (or Act 3 ship_it commit)
    const dock = page.locator("button.dock-primary");
    await dock.click();
    if (entry.stress1e21) {
      await expect(page.getByRole("button", { name: /^(LGTM|Commit & Open PR)/ })).toBeVisible({
        timeout: 10_000,
      });
      await assertDockInThumbZone(page, entry.height, false);
    } else {
      await expect(page.getByRole("button", { name: /^LGTM/ })).toBeVisible({ timeout: 10_000 });
      await assertDockInThumbZone(page, entry.height, true);
    }

    if (entry.largeText) {
      await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
    }
    if (entry.stress1e21) {
      await expect(page.locator(".bal-amount")).toContainText("$1.23Sx");
      await expect(page.locator("nav.tabs .badge-accent")).toHaveText("99+");
    }

    await assertZeroHorizontalOverflow(page);
    await assertHeaderChildrenNoOverlap(page, entry.width < 960);
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, entry.file), fullPage: false });

    expect(await readCspViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
