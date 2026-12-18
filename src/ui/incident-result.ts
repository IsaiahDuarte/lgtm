/**
 * Post-incident result card (shown in the incident takeover for a few seconds): big MTTR tier
 * letter, verdict, outcome and rewards. The dock's "Back to code" closes it.
 */
import { el, icon, writeAttr, writeText } from "./dom";
import type { ResolutionSummary } from "./incident-model";

export interface IncidentResult {
  readonly element: HTMLElement;
  show(summary: ResolutionSummary): void;
}

interface RewardChip {
  readonly item: HTMLLIElement;
  readonly value: HTMLSpanElement;
}

function rewardChip(className: string, iconId: string | null): RewardChip {
  const item = el("li", `chip ${className}`);
  if (iconId) item.append(icon(iconId));
  const value = el("span", "num");
  item.append(value);
  return { item, value };
}

/** Creates the result card. */
export function createIncidentResult(): IncidentResult {
  const element = el("section", "incident-result");
  element.setAttribute("aria-live", "polite");
  const tier = el("p", "tier");
  const tierCaption = el("span", "tier-caption", "MTTR tier");
  const tierLetter = el("span", "tier-letter num");
  tier.append(tierCaption, tierLetter);
  const text = el("div", "result-text");
  const verdict = el("h3", "result-verdict");
  const outcome = el("p", "result-outcome");
  const rewards = el("ul", "result-rewards");
  const lessons = rewardChip("reward-lessons", "book");
  const xp = rewardChip("reward-xp", null);
  rewards.append(lessons.item, xp.item);
  text.append(verdict, outcome, rewards);
  element.append(tier, text);
  return {
    element,
    show(summary) {
      writeText(tierLetter, summary.tier);
      writeAttr(element, "data-tier", summary.tier);
      writeText(verdict, summary.verdict);
      writeText(outcome, summary.outcome);
      writeText(lessons.value, summary.lessonsText);
      writeText(xp.value, summary.xpText);
    },
  };
}
