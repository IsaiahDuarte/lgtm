/**
 * Pure presentation model for the Viral Surge Band (spec §2.3): titles, capture %, timer, the
 * Autoscale key (short phone / long desktop labels) and the Influencer choice keys, plus the exit
 * summary line. Reads only `selectSurgeView` output, so it runs in Vitest (node).
 */
import type { SurgeView } from "../core/selectors/v6-selectors";
import { formatCountdown, formatDollars, formatNumber } from "./format";

/** How long the `+48.2K users · +$12.1K` summary replaces the title after a surge ends. */
export const SURGE_SUMMARY_MS = 2500;
/** Front Page traffic multiplier shown in the title (`users ×10`). */
const FRONT_PAGE_TRAFFIC_MULT = 10;

export interface SurgeAutoscaleModel {
  readonly labelShort: string;
  readonly fxShort: string;
  readonly labelLong: string;
  readonly isMaxed: boolean;
  readonly isDisabled: boolean;
  readonly spoken: string;
}

export interface SurgeChoiceModel {
  readonly leanIn: string;
  readonly leanInFx: string;
  readonly patch: string;
  readonly patchFx: string;
  readonly isPending: boolean;
}

export interface SurgeBandModel {
  readonly kind: SurgeView["kind"];
  readonly title: string;
  readonly titleShort: string;
  readonly detail: string;
  readonly detailShort: string;
  readonly timer: string;
  readonly ratio: number;
  readonly roast: string;
  readonly autoscale: SurgeAutoscaleModel | null;
  readonly choice: SurgeChoiceModel | null;
}

function autoscaleModel(view: SurgeView, isPaused: boolean): SurgeAutoscaleModel | null {
  const scale = view.autoscale;
  if (scale === null) return null;
  const isMaxed = scale.level >= scale.max;
  const nextLevel = String(scale.level + 1);
  const progress = `${String(scale.level)}/${String(scale.max)}`;
  return {
    labelShort: isMaxed ? "Maxed" : `Scale ×${nextLevel}`,
    fxShort: isMaxed ? "" : `(${progress})`,
    labelLong: isMaxed ? "Autoscale maxed" : `Autoscale ×${nextLevel} (${progress})`,
    isMaxed,
    isDisabled: isMaxed || isPaused || !scale.canTap,
    spoken: isMaxed
      ? `Autoscale maxed, capturing ${String(scale.capturePct)} percent of traffic`
      : `Autoscale to level ${nextLevel}. Capturing ${String(scale.capturePct)} percent of traffic now`,
  };
}

/** Extracts compact trade-off text from a choice label like `"Lean in (+users, −Lessons)"`. */
export function extractChoiceFx(label: string): string {
  const start = label.indexOf("(");
  const end = label.lastIndexOf(")");
  if (start < 0 || end <= start + 1) return "";
  return label
    .slice(start + 1, end)
    .replace(/,\s*/g, " · ")
    .trim();
}

function detailText(view: SurgeView): string {
  if (view.autoscale !== null) {
    return `users ×${String(FRONT_PAGE_TRAFFIC_MULT)} · ${String(view.autoscale.capturePct)}% captured`;
  }
  return view.choice?.pending === false ? "decision made" : "lean in or patch it";
}

function detailShortText(view: SurgeView): string {
  if (view.autoscale !== null) return `${String(view.autoscale.capturePct)}%`;
  return view.choice?.pending === false ? "decided" : "";
}

/** Everything the band shows for a live surge; `isPaused` = a takeover owns the editor. */
export function surgeBandModel(view: SurgeView, isPaused: boolean): SurgeBandModel {
  return {
    kind: view.kind,
    title: view.title,
    titleShort: view.kind === "front_page" ? "Front page" : "Influencer",
    detail: detailText(view),
    detailShort: detailShortText(view),
    timer: formatCountdown(view.remainingSec),
    ratio: view.ratio,
    roast: `“${view.roast.text}” — ${view.roast.handle}`,
    autoscale: autoscaleModel(view, isPaused),
    choice:
      view.choice === null
        ? null
        : {
            leanIn: view.choice.leanIn,
            leanInFx: extractChoiceFx(view.choice.leanIn),
            patch: view.choice.patch,
            patchFx: extractChoiceFx(view.choice.patch),
            isPending: view.choice.pending,
          },
  };
}

/** Exit summary (`+48.2K users · +$12.1K`), omitting zero parts. */
export function surgeSummaryText(usersGained: number, dollarsGained: number): string {
  const parts: string[] = [];
  if (usersGained > 0) parts.push(`+${formatNumber(usersGained)} users`);
  if (dollarsGained > 0) parts.push(`+${formatDollars(dollarsGained)}`);
  return parts.length > 0 ? parts.join(" · ") : "Traffic back to normal";
}

/** Stable key for structural rebuilds (only the surge id + kind + whether a choice is pending). */
export function surgeStructureKey(view: SurgeView): string {
  return `${view.surgeId}:${view.kind}:${view.choice?.pending === true ? "choose" : "run"}`;
}
