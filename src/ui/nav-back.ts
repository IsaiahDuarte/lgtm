/**
 * Phone bottom-bar lead slot (`.bar-lead`): shares one grid cell between Quick-Buy (in Code view)
 * and the tactile Back-to-Code key (in Upgrades / Squawk / Career views). When a takeover is live
 * while the player peeks into a panel, `.bar-back[data-takeover]` picks up that event's band. While
 * a claimable Golden Prompt is live (and no takeover is), the key turns gold and reads
 * `Golden 0:09`, since the pinned prompt waits back in Code (spec §1.5).
 */
import type { GoldenPromptState } from "../core/domain-types";
import { button, el, icon, writeAttr, writeClass, writeText } from "./dom";
import { formatCountdown } from "./format";
import { backKeyModel, type BackKeyModel, type BackTakeoverKind } from "./nav-model";

export interface BarLeadView {
  readonly element: HTMLDivElement;
  readonly backButton: HTMLButtonElement;
  update(takeover: BackTakeoverKind | null, golden?: GoldenPromptState | null): void;
}

/** Back-key copy while a claimable Golden Prompt waits in Code. */
export function goldenBackKeyModel(golden: GoldenPromptState): BackKeyModel {
  return {
    label: `Golden ${formatCountdown(golden.remainingSec)}`,
    sub: "Back to claim it",
    iconId: "golden-prompt",
    band: null,
  };
}

function backAriaLabel(takeover: BackTakeoverKind | null, model: BackKeyModel, isGold: boolean) {
  if (isGold) return `${model.label} left on the Golden Prompt. Back to code to claim it.`;
  return takeover === null ? "Back to code" : model.sub;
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
    update(takeover, golden = null) {
      const gold = takeover === null && golden?.phase === "drifting" ? golden : null;
      const model = gold === null ? backKeyModel(takeover) : goldenBackKeyModel(gold);
      writeAttr(backBtn, "data-takeover", takeover);
      writeAttr(backBtn, "data-band", model.band);
      writeAttr(backBtn, "data-golden", gold === null ? null : "true");
      writeClass(backBtn, "tactile-gold", gold !== null);
      writeText(lbl, model.label);
      writeText(sub, model.sub);
      writeAttr(backBtn, "aria-label", backAriaLabel(takeover, model, gold !== null));
      if (model.iconId !== lastIcon) {
        lastIcon = model.iconId;
        glyph.replaceChildren(icon(model.iconId));
      }
    },
  };
}
