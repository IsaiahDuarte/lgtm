/**
 * DOM telemetry measurement and visual review manifest helpers for LGTM V9 (Opus Spec §12).
 * Captures viewport overflow, 3-zone header geometry, PR title width, playfield viewport budget,
 * V9 touch target minimums (>= 44px), and writes dom-telemetry.json + dom-telemetry.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

export const REVIEW_DIR =
  process.env["LGTM_V9_REVIEW_DIR"] ?? resolve(import.meta.dirname, "screenshots");

export interface TouchTargetSample {
  readonly selector: string;
  readonly w: number;
  readonly h: number;
}

export interface TelemetryEntry {
  readonly file: string;
  readonly viewport: string;
  readonly largeText: boolean;
  readonly scrollWidth: number;
  readonly innerWidth: number;
  readonly overflowPx: number;
  readonly hdrHeight: number;
  readonly hdrGoalCenterDelta: number;
  readonly hdrGoalFaceHeight: number;
  readonly hdrV9Descendants: number;
  readonly prTitleWidth: number | null;
  readonly prTrustInHead: number;
  readonly playfieldPct: number | null;
  readonly orgHeadHeight: number | null;
  readonly minV9TouchW: number | null;
  readonly minV9TouchH: number | null;
  readonly touchViolations: readonly TouchTargetSample[];
  readonly stanceHeightDeltaPx?: number;
}

const V9_TOUCH_SELECTOR = [
  ".prompt-latch",
  ".ln-fold",
  ".queue-pill[data-skim]",
  "dialog.review-queue[open] .skim-all",
  ".sq-decision[data-kind='lint'] button",
  ".seat-btn",
  ".esc-acts button",
  ".pb-trigger",
  ".squad-tab",
  ".okr-pill",
  "dialog.seat-sheet[open] .seat-role-btn",
  "dialog.seat-sheet[open] .seat-tier-row",
  "dialog.seat-sheet[open] .modal-foot button",
  "dialog.pb-sheet[open] .pb-key",
  "dialog.pm-modal[open] .pm-card",
  "dialog.pm-modal[open] .modal-foot button",
].join(", ");

async function measureHeaderAndPlayfield(page: Page) {
  return page.evaluate(() => {
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
    const hdr = rect(".hdr-inner");
    const goal = rect(".hdr-goal");
    const face = rect(".hdr-goal-face");
    const title = rect(".pr-card-title");
    const org = rect(".org-map");
    const play = org && org.height > 10 ? org : rect(".editor");
    const orgHead = rect(".org-head");
    const hdrV9Descendants = document.querySelectorAll(
      "header.hdr .prompt-latch, header.hdr .org-ctrl, header.hdr .okr-pill, header.hdr .squad-seg, header.hdr .pb-trigger",
    ).length;
    const goalDelta =
      hdr && goal ? Math.abs(goal.left + goal.width / 2 - (hdr.left + hdr.width / 2)) : 0;
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      hdrHeight: hdr ? r1(hdr.height) : 0,
      hdrGoalCenterDelta: r1(goalDelta),
      hdrGoalFaceHeight: face ? r1(face.height) : 0,
      hdrV9Descendants,
      prTitleWidth: title && title.width > 0 ? r1(title.width) : null,
      prTrustInHead: document.querySelectorAll(".pr-card-head .pr-card-trust").length,
      playfieldPct: play && play.height > 0 ? r1((play.height / window.innerHeight) * 100) : null,
      orgHeadHeight: orgHead && orgHead.height > 0 ? r1(orgHead.height) : null,
    };
  });
}

async function measureV9TouchTargets(page: Page) {
  return page.evaluate((sel) => {
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const violations: { selector: string; w: number; h: number }[] = [];
    let minV9TouchW: number | null = null;
    let minV9TouchH: number | null = null;
    for (const node of document.querySelectorAll(sel)) {
      const box = node.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      const w = r1(box.width);
      const h = r1(box.height);
      minV9TouchW = minV9TouchW === null ? w : Math.min(minV9TouchW, w);
      minV9TouchH = minV9TouchH === null ? h : Math.min(minV9TouchH, h);
      if (w < 43.5 || h < 43.5) {
        const cls = node.className.trim().replace(/\s+/g, ".");
        violations.push({ selector: cls || node.tagName.toLowerCase(), w, h });
      }
    }
    return { minV9TouchW, minV9TouchH, touchViolations: violations };
  }, V9_TOUCH_SELECTOR);
}

/** Captures a full-viewport screenshot and records Section 12 DOM telemetry. */
export async function captureTelemetryAndPng(
  page: Page,
  options: {
    readonly file: string;
    readonly width: number;
    readonly height: number;
    readonly largeText?: boolean;
    readonly stanceHeightDeltaPx?: number;
  },
): Promise<TelemetryEntry> {
  mkdirSync(REVIEW_DIR, { recursive: true });
  await page.screenshot({ path: resolve(REVIEW_DIR, options.file), fullPage: false });
  const layout = await measureHeaderAndPlayfield(page);
  const touch = await measureV9TouchTargets(page);
  const entry: TelemetryEntry = {
    file: options.file,
    viewport: `${String(options.width)}x${String(options.height)}`,
    largeText: options.largeText === true,
    ...layout,
    ...touch,
    overflowPx: layout.scrollWidth - layout.innerWidth,
    ...(options.stanceHeightDeltaPx !== undefined
      ? { stanceHeightDeltaPx: options.stanceHeightDeltaPx }
      : {}),
  };
  recordTelemetryEntry(entry);
  return entry;
}

function readAllEntries(): TelemetryEntry[] {
  const jsonPath = resolve(REVIEW_DIR, "dom-telemetry.json");
  try {
    const parsed: unknown = JSON.parse(readFileSync(jsonPath, "utf8"));
    return Array.isArray(parsed)
      ? parsed.filter((x): x is TelemetryEntry => typeof x === "object" && x !== null)
      : [];
  } catch {
    return [];
  }
}

function formatEntryRow(e: TelemetryEntry): string {
  const prW = e.prTitleWidth === null ? "—" : `${String(e.prTitleWidth)}px`;
  const play = e.playfieldPct === null ? "—" : `${String(e.playfieldPct)}%`;
  const touch =
    e.minV9TouchW === null || e.minV9TouchH === null
      ? "—"
      : `${String(e.minV9TouchW)}×${String(e.minV9TouchH)}px`;
  const viol =
    e.touchViolations.length === 0
      ? "none"
      : e.touchViolations.map((v) => `${v.selector}(${String(v.w)}×${String(v.h)})`).join(", ");
  const stance =
    e.stanceHeightDeltaPx !== undefined ? ` [stance Δ=${String(e.stanceHeightDeltaPx)}px]` : "";
  return `| \`${e.file}\` | ${e.viewport} | ${e.largeText ? "yes" : "no"} | ${String(e.overflowPx)}px | ${String(e.hdrHeight)}px | ${String(e.hdrGoalCenterDelta)}px | ${String(e.hdrGoalFaceHeight)}px | ${prW} | ${play} | ${touch} | ${viol}${stance} |`;
}

/** Upserts a telemetry record by filename and refreshes dom-telemetry.json & dom-telemetry.md. */
export function recordTelemetryEntry(entry: TelemetryEntry): void {
  mkdirSync(REVIEW_DIR, { recursive: true });
  const existing = readAllEntries().filter((item) => item.file !== entry.file);
  existing.push(entry);
  existing.sort((a, b) => a.file.localeCompare(b.file));
  const md = [
    "# LGTM V9 DOM Telemetry (Opus Spec §12 Anti-Regression Check)",
    "",
    "| Screenshot | Viewport | LT | Overflow | .hdr-inner | Goal Δ | Face | PR Title | Playfield % | Min V9 Touch | Violations |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ...existing.map(formatEntryRow),
    "",
  ].join("\n");
  writeFileSync(
    resolve(REVIEW_DIR, "dom-telemetry.json"),
    `${JSON.stringify(existing, null, 2)}\n`,
  );
  writeFileSync(resolve(REVIEW_DIR, "dom-telemetry.md"), md);
}
