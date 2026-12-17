/**
 * Post-incident resolution card: big MTTR tier letter, verdict, outcome and rewards, plus Close.
 */
import { button, el, icon, writeAttr, writeText } from "./dom";
import type { ResolutionSummary } from "./incident-model";

export interface IncidentResult {
  readonly element: HTMLElement;
  readonly closeButton: HTMLButtonElement;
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

/** Creates the result card; `onClose` runs when the player dismisses it. */
export function createIncidentResult(onClose: () => void): IncidentResult {
  const element = el("section", "incident-result");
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

  const closeButton = button("btn btn-primary result-close", "Close");
  closeButton.addEventListener("click", onClose);
  element.append(tier, text, closeButton);

  return {
    element,
    closeButton,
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
