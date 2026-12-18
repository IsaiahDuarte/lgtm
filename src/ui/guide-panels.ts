/**
 * Builds the 4 Guide tabpanels (`Basics` · `Bugs` · `Economy` · `Keys`) for `help-modal.ts`:
 * Replay walkthrough trigger, hairline loop steps, monochrome tell chips, icon rows, and keys.
 */
import { button, el, icon, writeHidden } from "./dom";
import {
  CORE_LOOP,
  CURRENCIES,
  EVENTS,
  SHORTCUT_ITEMS,
  SPOT_BUGS,
  type GuideItem,
  type GuideTabId,
} from "./help-content";

export interface GuidePanelsBundle {
  readonly panels: ReadonlyMap<GuideTabId, HTMLDivElement>;
  syncShortcutsState(): void;
  syncResetHints(visible: boolean): void;
}

function splitItem(text: string): { readonly title: string; readonly body: string } {
  const idx = text.indexOf(" — ");
  if (idx < 0) return { title: text, body: "" };
  return { title: text.slice(0, idx), body: text.slice(idx + 3) };
}

function makePanel(id: GuideTabId, ...children: HTMLElement[]): HTMLDivElement {
  const panel = el("div", "guide-panel");
  panel.id = `guide-panel-${id}`;
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", `guide-tab-${id}`);
  panel.append(...children);
  return panel;
}

function buildStepItem(item: GuideItem): HTMLLIElement {
  const li = el("li", "guide-step");
  const key = el("kbd", "guide-key", item.glyph);
  const { title, body } = splitItem(item.text);
  const txt = el("div", "guide-step-txt");
  txt.append(el("span", "guide-step-title", title));
  if (body) txt.append(el("span", "guide-step-body", body));
  li.append(key, txt);
  return li;
}

function buildBasicsPanel(onReplay: () => void, onResetHints?: () => void) {
  const replay = button("tactile-btn guide-replay");
  const txt = el("span", "guide-replay-txt");
  txt.append(
    el("span", "guide-replay-title", "Replay the walkthrough"),
    el("span", "guide-replay-sub", "6 steps · 1 min"),
  );
  replay.append(icon("arrow-right", "guide-replay-ico"), txt);
  replay.addEventListener("click", onReplay);

  const resetBtn = button("guide-reset-hints", "Show hints in game");
  resetBtn.hidden = true;
  resetBtn.addEventListener("click", () => {
    onResetHints?.();
  });

  const actions = el("div", "guide-basics-actions");
  actions.append(replay, resetBtn);

  const list = el("ol", "guide-steps");
  for (const item of CORE_LOOP.items) list.append(buildStepItem(item));
  const panel = makePanel("basics", actions, el("h3", "guide-sec-h", CORE_LOOP.heading), list);
  return { panel, resetBtn };
}

function buildBugsPanel(): HTMLDivElement {
  const list = el("ul", "guide-bugs");
  for (const item of SPOT_BUGS.items) {
    const li = el("li", "guide-bug-row");
    const { title, body } = splitItem(item.text);
    const txt = el("div", "guide-step-txt");
    txt.append(el("span", "guide-step-title", title));
    if (body) txt.append(el("span", "guide-step-body", body));
    li.append(el("code", "guide-tell", item.glyph), txt);
    list.append(li);
  }
  return makePanel("bugs", el("h3", "guide-sec-h", SPOT_BUGS.heading), list);
}

function buildIconRow(item: GuideItem): HTMLLIElement {
  const li = el("li", "guide-icon-row");
  const lead = item.iconId
    ? icon(item.iconId, "guide-row-ico")
    : el("span", "guide-row-glyph", item.glyph);
  const { title, body } = splitItem(item.text);
  const txt = el("div", "guide-step-txt");
  txt.append(el("span", "guide-step-title", title));
  if (body) txt.append(el("span", "guide-step-body", body));
  li.append(lead, txt);
  return li;
}

function buildEconomyPanel(): HTMLDivElement {
  const curList = el("ul", "guide-icon-list");
  for (const item of CURRENCIES.items) curList.append(buildIconRow(item));
  const evList = el("ul", "guide-icon-list");
  for (const item of EVENTS.items) evList.append(buildIconRow(item));
  return makePanel(
    "economy",
    el("h3", "guide-sec-h", CURRENCIES.heading),
    curList,
    el("h3", "guide-sec-h", EVENTS.heading),
    evList,
  );
}

function buildKeysPanel(onTurnOnShortcuts: () => void) {
  const note = el("p", "guide-keys-note");
  note.hidden = true;
  const turnOn = button("guide-link", "Turn on");
  turnOn.addEventListener("click", onTurnOnShortcuts);
  note.append("Shortcuts are off · ", turnOn);

  const list = el("ul", "guide-keys");
  for (const item of SHORTCUT_ITEMS) {
    const li = el("li", "guide-key-row");
    li.append(el("kbd", "guide-key", item.key), el("span", "guide-key-lbl", item.label));
    list.append(li);
  }
  return { panel: makePanel("keys", note, list), note };
}

/** Builds all 4 Guide tabpanels and returns shortcuts + Act 1 hint-reset sync helpers. */
export function buildGuidePanels(
  onReplay: () => void,
  onTurnOnShortcuts: () => void,
  onResetHints?: () => void,
): GuidePanelsBundle {
  const basics = buildBasicsPanel(onReplay, onResetHints);
  const keys = buildKeysPanel(onTurnOnShortcuts);
  const panels = new Map<GuideTabId, HTMLDivElement>([
    ["basics", basics.panel],
    ["bugs", buildBugsPanel()],
    ["economy", buildEconomyPanel()],
    ["keys", keys.panel],
  ]);
  return {
    panels,
    syncShortcutsState() {
      const off = document.documentElement.dataset["shortcuts"] === "off";
      writeHidden(keys.note, !off);
    },
    syncResetHints(visible: boolean) {
      writeHidden(basics.resetBtn, !visible);
    },
  };
}
