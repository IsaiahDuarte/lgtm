/**
 * Teach-the-Bot Priya DM offer card (`article.sq-decision[data-kind="lint"]`, Spec §5).
 * Rendered inside Squawk's `.sq-decision-slot` with one-tap `Add lint rule` / `Not now` actions
 * dispatching `{ type: "RespondTeachOffer", accept }`.
 */
import { getTeachRuleForBug } from "../core/content/v9/teach-rules";
import type { TeachOfferState } from "../core/state";
import { button, el, icon } from "./dom";
import { createAvatar } from "./squawk-feed";

const LINT_HEAD_ID = "dm-lint-who";

/** Builds the Priya Teach-the-Bot lint offer decision card for `.sq-decision-slot`. */
export function buildTeachOfferCard(
  offer: TeachOfferState,
  onRespond: (accept: boolean) => void,
): HTMLElement {
  const rule = getTeachRuleForBug(offer.bugType);
  const card = el("article", "sq-decision");
  card.dataset["kind"] = "lint";
  card.setAttribute("aria-labelledby", LINT_HEAD_ID);

  const head = el("header", "sq-decision-head");
  const who = el("span", "who", "Priya");
  who.id = LINT_HEAD_ID;
  const chip = el("span", "chip");
  chip.append(icon("wrench"), document.createTextNode("lint"));
  head.append(createAvatar("priya", true), who, chip);

  const body = el("p", "sq-decision-body", rule.priyaOfferText);

  const acts = el("div", "sq-decision-acts");
  const decline = button("tactile-btn tactile-sm", "Not now");
  decline.addEventListener("click", () => {
    onRespond(false);
  });
  const accept = button("tactile-btn tactile-sm tactile-approve", "Add lint rule");
  accept.addEventListener("click", () => {
    onRespond(true);
  });
  acts.append(decline, accept);

  card.append(head, body, acts);
  return card;
}
