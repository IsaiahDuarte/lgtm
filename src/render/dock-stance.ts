/**
 * Prompt Stance key (spec §2.4) in the dock's empty secondary slot during Prompt states: a single
 * cycling key on phones (`button.dock-stance`), three `aria-pressed` cards on a wide dock
 * (`div.dock-stance-group`, swapped by a container query). `T` cycles. Hidden until unlocked
 * (Act 2 + Quill Agent), so the primary key only changes width once, never per frame.
 */
import { selectStanceView } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import type { PromptStance } from "../core/state";
import { button, el, icon, shouldIgnoreShortcut, writeAttr, writeHidden, writeText } from "./dom";
import type { DockFocus } from "./dock-types";
import { buildStanceKey, cardTarget } from "./stance-model";
import type { StanceKeyModel } from "./stance-model";
import type { Dispatch } from "./view";

const STANCE_KEY = "t";
const DOT_COUNT = 3;

interface CardNodes {
  readonly stance: PromptStance;
  readonly button: HTMLButtonElement;
}

function iconUse(svg: SVGSVGElement): SVGUseElement | null {
  return svg.querySelector("use");
}

function buildCard(stance: PromptStance, onTap: (stance: PromptStance) => void): CardNodes {
  const card = button("tactile-btn tactile-sm dock-stance-card");
  card.setAttribute("aria-pressed", "false");
  card.addEventListener("click", () => {
    onTap(stance);
  });
  return { stance, button: card };
}

export class DockStance {
  readonly element = el("div", "dock-stance-slot");
  private readonly key = button("tactile-btn dock-stance");
  private readonly keyIcon = icon("prompt", "icon-sm");
  private readonly keyLabel = el("span", "dock-stance-lbl");
  private readonly keyEffect = el("span", "dock-stance-fx");
  private readonly dots: readonly HTMLElement[];
  private readonly group = el("div", "dock-stance-group");
  private cards: readonly CardNodes[] = [];
  private model: StanceKeyModel | null = null;
  private current: PromptStance = "standard";

  constructor(private readonly dispatch: Dispatch) {
    this.element.hidden = true;
    this.dots = Array.from({ length: DOT_COUNT }, () => el("i", "dock-stance-dot"));
    const line1 = el("span", "dock-stance-row");
    line1.append(this.keyIcon, this.keyLabel);
    const line2 = el("span", "dock-stance-row");
    const dotRow = el("span", "dock-stance-dots");
    dotRow.append(...this.dots);
    line2.append(this.keyEffect, dotRow);
    this.key.append(line1, line2);
    this.key.setAttribute("aria-keyshortcuts", "T");
    this.key.addEventListener("click", () => {
      this.cycle();
    });
    this.group.setAttribute("role", "group");
    this.group.setAttribute("aria-label", "Prompt stance");
    this.element.append(this.key, this.group);
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, focus: DockFocus | null): void {
    const view = selectStanceView(state);
    this.current = view.current;
    const model = buildStanceKey(view, focus);
    this.model = model;
    writeHidden(this.element, !model.visible);
    if (!model.visible) return;
    this.ensureCards(model);
    const use = iconUse(this.keyIcon);
    if (use) writeAttr(use, "href", `#i-${model.iconId}`);
    writeText(this.keyLabel, model.shortLabel);
    writeText(this.keyEffect, view.current === "standard" ? "Stance" : model.effect);
    writeAttr(this.key, "aria-label", model.ariaLabel);
    writeAttr(this.element, "data-ready", model.isReady ? "true" : null);
    writeAttr(this.element, "data-stance", view.current);
    this.dots.forEach((dot, index) => {
      writeAttr(dot, "data-on", index < model.position ? "true" : null);
    });
    for (const card of this.cards) {
      const pressed = model.cards.find((item) => item.stance === card.stance)?.isPressed === true;
      writeAttr(card.button, "aria-pressed", pressed ? "true" : "false");
    }
  }

  destroy(): void {
    document.removeEventListener("keydown", this.onKeyDown);
    this.element.remove();
  }

  private ensureCards(model: StanceKeyModel): void {
    if (this.cards.length > 0) return;
    this.cards = model.cards.map((card) => {
      const nodes = buildCard(card.stance, (stance) => {
        this.set(cardTarget(this.current, stance));
      });
      nodes.button.title = `${card.label}: ${card.effect}`;
      nodes.button.append(
        icon(card.iconId, "icon-xs"),
        el("span", "dock-stance-card-lbl", card.label),
        el("span", "dock-stance-card-fx", card.effect),
      );
      return nodes;
    });
    this.group.append(...this.cards.map((card) => card.button));
  }

  private cycle(): void {
    if (this.model?.visible === true) this.set(this.model.next);
  }

  private set(stance: PromptStance): void {
    this.dispatch({ type: "SetPromptStance", stance });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    if (event.key.toLowerCase() !== STANCE_KEY || this.model?.visible !== true) return;
    if (this.element.closest("[inert]") !== null) return;
    event.preventDefault();
    this.cycle();
  };
}
