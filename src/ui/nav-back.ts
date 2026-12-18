/**
 * Phone bottom-bar lead slot (`.bar-lead`): shares one grid cell between Quick-Buy (in Code view)
 * and the tactile Back-to-Code key (in Upgrades / Squawk / Career views). When a takeover is live
 * while the player peeks into a panel, `.bar-back[data-takeover]` picks up that event's band.
 */
import { button, el, icon, writeAttr, writeText } from "./dom";
import { backKeyModel, type BackTakeoverKind } from "./nav-model";

export interface BarLeadView {
  readonly element: HTMLDivElement;
  readonly backButton: HTMLButtonElement;
  update(takeover: BackTakeoverKind | null): void;
}

/** Builds `.bar-lead` containing the existing `quickBuy` button and the `.bar-back` key. */
export function createBarLead(quickBuy: HTMLElement, onBack: () => void): BarLeadView {
  const lead = el("div", "bar-lead");
  const backBtn = button("bar-back tactile-btn");
  backBtn.setAttribute("aria-label", "Back to code");
  backBtn.setAttribute("aria-keyshortcuts", "1 Escape");

  const glyph = el("span", "bar-back-glyph");
  glyph.setAttribute("aria-hidden", "true");
  glyph.append(icon("back"));

  const lbl = el("span", "bar-back-lbl", "Code");
  const sub = el("span", "bar-back-sub", "Back to coding");
  const text = el("span", "bar-back-text");
  text.setAttribute("aria-hidden", "true");
  text.append(lbl, sub);

  backBtn.append(glyph, text);
  backBtn.addEventListener("click", onBack);
  lead.append(quickBuy, backBtn);

  let lastIcon = "back";

  return {
    element: lead,
    backButton: backBtn,
    update(takeover) {
      const model = backKeyModel(takeover);
      writeAttr(backBtn, "data-takeover", takeover);
      writeAttr(backBtn, "data-band", model.band);
      writeText(lbl, model.label);
      writeText(sub, model.sub);
      writeAttr(backBtn, "aria-label", takeover === null ? "Back to code" : model.sub);
      if (model.iconId !== lastIcon) {
        lastIcon = model.iconId;
        glyph.replaceChildren(icon(model.iconId));
      }
    },
  };
}
