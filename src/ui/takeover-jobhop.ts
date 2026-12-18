/**
 * Job-hop offer takeover pane, styled as an offer letter: who's hiring (Priya at Sprout), the new
 * title, a clear "You keep" vs "Starts fresh" comparison, and the signing perk picked with real
 * radio buttons. The dock holds `Accept Offer` (Space) and `Stay` (Esc).
 */
import { getJobHopPerk } from "../core/content/act23/bosses-endings";
import type { PerkId } from "../core/domain-types";
import type { GameState } from "../core/state";
import { el, icon } from "./dom";
import { CARRY_OVER, RESETS } from "./takeover-model";

export interface JobHopPane {
  readonly element: HTMLElement;
  update(state: GameState, selected: PerkId | null): void;
}

function compareColumn(title: string, items: readonly string[], iconId: string, tone: string) {
  const column = el("div", `offer-col offer-${tone}`);
  const list = el("ul", "offer-list");
  list.append(
    ...items.map((text) => {
      const item = el("li");
      item.append(icon(iconId, "icon-xs"), el("span", "", text));
      return item;
    }),
  );
  column.append(el("p", "offer-col-head", title), list);
  return column;
}

function buildLetterHead(): HTMLElement {
  const head = el("header", "offer-head");
  const text = el("div", "offer-head-text");
  text.append(
    el("p", "offer-from", "From Priya · Founder"),
    el("h3", "offer-company", "Sprout"),
    el("p", "offer-role", "Senior Engineer · Act 3"),
  );
  head.append(icon("job-hop-offer", "offer-glyph"), text);
  return head;
}

function perkOption(perkId: PerkId, onSelect: (id: PerkId) => void): HTMLLabelElement {
  const def = getJobHopPerk(perkId);
  const option = el("label", "offer-perk");
  const input = el("input");
  input.type = "radio";
  input.name = "job-hop-perk";
  input.value = perkId;
  input.addEventListener("change", () => {
    if (input.checked) onSelect(perkId);
  });
  const text = el("span", "offer-perk-text");
  text.append(
    el("strong", "", def?.name ?? perkId),
    el("span", "offer-perk-sum", def?.summary ?? ""),
    el("em", "offer-perk-flavor", def?.flavorLine ?? ""),
  );
  option.append(input, text);
  return option;
}

/** Creates the pane; `onSelect` stores the chosen perk in the host's local state. */
export function createJobHopPane(onSelect: (id: PerkId) => void): JobHopPane {
  const element = el("section", "tk-pane tk-jobhop");
  const letter = el("article", "offer-letter");
  const body = el(
    "p",
    "offer-body",
    "Priya started Sprout, a houseplant care app, and wants you on board. Same chaos, better plants.",
  );
  const compare = el("div", "offer-compare");
  compare.append(
    compareColumn("You keep", CARRY_OVER, "check", "keep"),
    compareColumn("Starts fresh", RESETS, "rollback", "reset"),
  );
  const perks = el("fieldset", "offer-perks");
  const options = el("div", "offer-perk-list");
  perks.append(el("legend", "", "Pick one signing perk"), options);
  letter.append(buildLetterHead(), body, compare, perks);
  element.append(letter);
  let sig = "";
  return {
    element,
    update(state, selected) {
      const choices = state.jobHopOffer?.perkChoices ?? [];
      const next = choices.join("|");
      if (next !== sig) {
        sig = next;
        options.replaceChildren(...choices.map((id) => perkOption(id, onSelect)));
      }
      for (const input of options.querySelectorAll("input")) {
        const isOn = input.value === selected;
        if (input.checked !== isOn) input.checked = isOn;
      }
    },
  };
}
