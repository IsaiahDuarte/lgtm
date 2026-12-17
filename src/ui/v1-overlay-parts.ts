/**
 * DOM parts + guarded renderers for the shared Acts 2-3 `<dialog>` (see `v1-overlay.ts`). Every
 * overlay (boss, merge conflict, finale, job hop, Trophies' ending follow-ups) is one data-driven
 * choice list from `overlayModel`; `data-kind` on the dialog lets CSS make the boss action big and
 * the conflict sides code-like, and (CSS) shows the close button + achievement list only for Trophies.
 */
import type { GameState } from "../core/state";
import { button, el, icon, writeHidden, writeStyle, writeText } from "./dom";
import type { AchievementRow, OverlayKind, OverlayModel } from "./v1-model";
import { achievementRows } from "./v1-model";
import type { Dispatch } from "./view";

export interface Parts {
  readonly title: HTMLHeadingElement;
  readonly chip: HTMLSpanElement;
  readonly close: HTMLButtonElement;
  readonly sub: HTMLParagraphElement;
  readonly meterRow: HTMLDivElement;
  readonly meter: HTMLSpanElement;
  readonly meterText: HTMLSpanElement;
  readonly choices: HTMLDivElement;
  readonly note: HTMLParagraphElement;
  readonly trophyList: HTMLUListElement;
}

function buildHead(close: () => void) {
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title");
  title.id = "v1-title";
  const chip = el("span", "chip num");
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.append(icon("x"));
  closeBtn.addEventListener("click", close);
  head.append(icon("star"), title, chip, el("span", "spacer"), closeBtn);
  return { head, title, chip, close: closeBtn };
}

/** Builds the dialog's header + body; `close` hides a dismissable (Trophies) view. */
export function buildParts(close: () => void): {
  readonly root: HTMLElement[];
  readonly parts: Parts;
} {
  const { head, ...headParts } = buildHead(close);
  const body = el("div", "modal-body");
  const sub = el("p", "v1-sub");
  const meterRow = el("div", "v1-meter");
  const meter = el("span", "meter meter-accent");
  const meterText = el("span", "num");
  meterRow.append(meter, meterText);
  const choices = el("div", "v1-choices");
  const note = el("p", "v1-note");
  const trophyList = el("ul", "v1-trophies");
  body.append(sub, meterRow, choices, note, trophyList);
  const parts: Parts = { ...headParts, sub, meterRow, meter, meterText, choices, note, trophyList };
  return { root: [head, body], parts };
}

function achievementItem(row: AchievementRow): HTMLLIElement {
  const item = el("li", row.unlocked ? "is-on" : "");
  const text = el("span", "v1-trophy-txt");
  text.append(el("strong", "", row.title), el("span", "", row.description));
  item.append(icon(row.unlocked ? "check" : "lock", "icon-sm"), text);
  return item;
}

function renderTrophyList(list: HTMLUListElement, state: GameState): void {
  const rows = achievementRows(state);
  const sig = rows.map((row) => `${row.id}:${String(row.unlocked)}`).join();
  if (list.dataset["sig"] === sig) return;
  list.dataset["sig"] = sig;
  list.replaceChildren(...rows.map(achievementItem));
}

/** Rebuilds the choice buttons when their labels change; returns true when it did. */
function renderChoices(parts: Parts, model: OverlayModel, dispatch: Dispatch): boolean {
  const sig = model.choices.map((choice) => `${choice.label}\n${choice.detail}`).join("\n\n");
  if (parts.choices.dataset["sig"] === sig) return false;
  parts.choices.dataset["sig"] = sig;
  parts.choices.replaceChildren(
    ...model.choices.map((choice) => {
      const node = button("v1-choice");
      node.append(el("span", "v1-choice-lbl", choice.label));
      if (choice.detail) node.append(el("span", "v1-choice-detail", choice.detail));
      node.addEventListener("click", () => {
        dispatch(choice.command);
      });
      return node;
    }),
  );
  return true;
}

/**
 * Writes `kind`'s content (guarded; an idle frame writes nothing). Returns true when the choice
 * buttons were rebuilt (the caller then moves focus).
 */
export function renderOverlay(
  parts: Parts,
  kind: OverlayKind,
  model: OverlayModel,
  state: GameState,
  dispatch: Dispatch,
): boolean {
  writeHidden(parts.meterRow, model.ratio === null);
  writeText(parts.title, model.title);
  writeText(parts.sub, model.sub);
  writeText(parts.chip, model.chip);
  writeText(parts.note, model.note);
  writeText(parts.meterText, model.meterText);
  writeStyle(parts.meter, "--p", (model.ratio ?? 0).toFixed(3));
  if (kind === "trophies") renderTrophyList(parts.trophyList, state);
  return renderChoices(parts, model, dispatch);
}
