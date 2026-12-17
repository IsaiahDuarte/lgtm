/**
 * One stage column of the pipeline strip: a quiet label over a single reusable 44px PR button.
 * Built once; `renderStageColumn` only issues guarded writes.
 */
import type { Command } from "../core/commands";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import type { PrDisplay, StageColumnDef } from "./pipeline-model";

/** Beyond this many CI checks the dots stop adding information. */
const MAX_TICKS = 10;

export interface StageColumn {
  readonly element: HTMLLIElement;
  readonly prButton: HTMLButtonElement;
  readonly more: HTMLSpanElement;
  readonly empty: HTMLSpanElement;
  readonly idText: HTMLSpanElement;
  readonly ticks: HTMLSpanElement;
  readonly avatar: HTMLSpanElement;
  readonly iconWrap: HTMLSpanElement;
  readonly iconUse: Element | null;
  readonly statusText: HTMLSpanElement;
  tickCount: number;
  command: Command | null;
}

function buildLabel(def: StageColumnDef, more: HTMLSpanElement): HTMLSpanElement {
  const label = el("span", "stage-label");
  label.append(icon(def.iconId), document.createTextNode(def.label), more);
  if (def.id !== "prod") label.append(icon("chev", "arrow"));
  return label;
}

function buildStatus(
  column: Omit<StageColumn, "element" | "prButton" | "more" | "empty">,
): HTMLSpanElement {
  const status = el("span", "st");
  column.ticks.setAttribute("aria-hidden", "true");
  column.avatar.setAttribute("aria-hidden", "true");
  status.append(column.ticks, column.avatar, column.iconWrap, column.statusText);
  return status;
}

/** Creates the column DOM; `onTap` receives the command of whatever PR is shown at tap time. */
export function createStageColumn(
  def: StageColumnDef,
  onTap: (command: Command) => void,
): StageColumn {
  const iconWrap = el("span", "st-icon");
  const glyph = icon("dot");
  iconWrap.append(glyph);
  const parts = {
    idText: el("span", "id"),
    ticks: el("span", "ticks"),
    avatar: el("span", "mini-av", "P"),
    iconWrap,
    iconUse: glyph.querySelector("use"),
    statusText: el("span", "st-text"),
    tickCount: 0,
    command: null,
  };
  const column: StageColumn = {
    ...parts,
    element: el("li", "stage"),
    prButton: button("pr"),
    more: el("span", "more"),
    empty: el("span", "pr-empty", "—"),
  };
  column.element.dataset["stage"] = def.id;
  column.more.setAttribute("aria-hidden", "true");
  column.empty.setAttribute("aria-hidden", "true");
  column.prButton.append(column.idText, buildStatus(parts));
  column.prButton.addEventListener("click", () => {
    if (column.command) onTap(column.command);
  });
  column.element.append(buildLabel(def, column.more), column.prButton, column.empty);
  return column;
}

function renderTicks(column: StageColumn, passed: number, total: number): void {
  const count = Math.min(MAX_TICKS, total);
  if (count !== column.tickCount) {
    column.ticks.replaceChildren(...Array.from({ length: count }, () => el("i")));
    column.tickCount = count;
  }
  Array.from(column.ticks.children).forEach((tick, index) => {
    writeClass(tick, "ok", index < passed);
  });
  writeHidden(column.ticks, count === 0);
}

/** Applies a PR display (or the empty state) plus the "+N" overflow count. */
export function renderStageColumn(
  column: StageColumn,
  display: PrDisplay | null,
  extraCount: number,
  ariaStageName: string,
): void {
  column.command = display?.command ?? null;
  writeHidden(column.prButton, display === null);
  writeHidden(column.empty, display !== null);
  writeHidden(column.more, extraCount === 0);
  writeText(column.more, extraCount > 0 ? `+${String(extraCount)}` : "");
  if (display === null) return;
  writeClass(column.prButton, "action", display.tone === "action");
  writeClass(column.prButton, "bounced", display.tone === "bounced");
  writeClass(column.prButton, "shipped", display.tone === "shipped");
  const extra = extraCount > 0 ? `, ${String(extraCount)} more in ${ariaStageName}` : "";
  writeAttr(column.prButton, "aria-label", `${display.ariaLabel}${extra}`);
  writeText(column.idText, display.idText);
  writeText(column.statusText, display.statusText);
  writeHidden(column.avatar, !display.showPriya);
  writeHidden(column.iconWrap, display.iconId === null);
  if (display.iconId !== null && column.iconUse) {
    writeAttr(column.iconUse, "href", `#i-${display.iconId}`);
  }
  renderTicks(column, display.ticksPassed, display.ticksTotal);
}
