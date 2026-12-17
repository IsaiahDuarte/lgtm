/**
 * Always-visible, one-tap Squawk channel tabs (`nav.sq-tabs`): `# general`, `# incidents`, …, then a
 * quiet `DMs` divider and one tab per conversation. The active tab carries the accent underline;
 * unread counts sit in a neutral pill (mentions and DMs use the accent). Rebuilt only when the
 * channel signature changes.
 */
import type { CharacterStatus, SquawkChannelId } from "../core/squawk-types";
import { button, el, icon } from "./dom";
import { createAvatar } from "./squawk-feed";
import { isBot } from "./squawk-model";
import type { ChannelEntry } from "./squawk-model";

type Roster = Readonly<Record<string, CharacterStatus>>;

/** Channel tab row handle. */
export interface SquawkTabsView {
  readonly element: HTMLElement;
  render(entries: readonly ChannelEntry[], active: SquawkChannelId, roster: Roster): void;
}

function statusSuffix(status: CharacterStatus | undefined): string {
  if (status === "ooo") return ", out of office";
  if (status === "laid_off") return ", deactivated";
  if (status === "typing") return ", typing";
  return "";
}

function appendLeading(tab: HTMLButtonElement, entry: ChannelEntry, roster: Roster): string {
  const who = entry.character;
  if (who === null) {
    tab.append(el("span", "sq-tab-hash", "#"));
    return "";
  }
  if (isBot(who)) {
    tab.append(createAvatar(who, true));
    return ", bot";
  }
  const status = roster[who];
  const isOnline = status === undefined || status === "online" || status === "typing";
  const presence = el("span", isOnline ? "presence on" : "presence");
  presence.setAttribute("aria-hidden", "true");
  tab.append(presence);
  return statusSuffix(status);
}

function appendBadge(tab: HTMLButtonElement, entry: ChannelEntry): void {
  if (!entry.badge) return;
  const accent = entry.isMention || entry.character !== null;
  const badge = el("span", accent ? "badge badge-accent" : "count");
  badge.setAttribute("aria-hidden", "true");
  if (entry.isMention) badge.append(icon("at"));
  badge.append(document.createTextNode(entry.badge));
  tab.append(badge);
}

function buildTab(
  entry: ChannelEntry,
  active: SquawkChannelId,
  roster: Roster,
  onSelect: (channelId: SquawkChannelId) => void,
): HTMLButtonElement {
  const tab = button(entry.unread > 0 ? "sq-tab unread" : "sq-tab");
  tab.dataset["channelId"] = entry.id;
  const isActive = entry.id === active;
  if (isActive) tab.setAttribute("aria-current", "page");
  const suffix = appendLeading(tab, entry, roster);
  tab.append(el("span", "sq-tab-name", entry.label));
  appendBadge(tab, entry);
  tab.setAttribute("aria-label", `${entry.label}${suffix}${entry.srText}`);
  tab.addEventListener("click", () => {
    onSelect(entry.id);
  });
  return tab;
}

/** Scrolls only the tab row (never an ancestor) so the active tab is fully visible. */
function revealActiveTab(row: HTMLElement): void {
  const tab = row.querySelector('[aria-current="page"]');
  if (!(tab instanceof HTMLElement)) return;
  // `.sq-tabs` is `position: relative`, so offsetLeft is measured from the row itself.
  const left = tab.offsetLeft;
  const right = left + tab.offsetWidth;
  if (left < row.scrollLeft) row.scrollLeft = left;
  else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
}

function focusedChannelId(row: HTMLElement): string | undefined {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !row.contains(active)) return undefined;
  return active.dataset["channelId"];
}

function handleTabArrowKey(
  event: KeyboardEvent,
  ids: readonly SquawkChannelId[],
  onSelect: (channelId: SquawkChannelId) => void,
): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  let step = 0;
  if (event.key === "ArrowRight") step = 1;
  else if (event.key === "ArrowLeft") step = -1;
  if (step === 0 || ids.length < 2) return;
  const target = event.target instanceof HTMLElement ? event.target.closest("button") : null;
  const currentId = target?.dataset["channelId"];
  const idx = currentId === undefined ? -1 : ids.findIndex((id) => id === currentId);
  if (idx < 0) return;
  event.preventDefault();
  const nextId = ids[(idx + step + ids.length) % ids.length];
  if (nextId !== undefined) onSelect(nextId);
}

function buildTabNodes(
  entries: readonly ChannelEntry[],
  active: SquawkChannelId,
  roster: Roster,
  onSelect: (channelId: SquawkChannelId) => void,
): { readonly nodes: HTMLElement[]; readonly buttons: Map<string, HTMLButtonElement> } {
  const nodes: HTMLElement[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  let hasDmDivider = false;
  for (const entry of entries) {
    if (entry.character !== null && !hasDmDivider) {
      hasDmDivider = true;
      const divider = el("span", "sq-tab-divider", "DMs");
      divider.setAttribute("aria-hidden", "true");
      nodes.push(divider);
    }
    const tab = buildTab(entry, active, roster, onSelect);
    buttons.set(entry.id, tab);
    nodes.push(tab);
  }
  return { nodes, buttons };
}

/** Creates the tab row; `onSelect` switches channels immediately. */
export function createSquawkTabs(onSelect: (channelId: SquawkChannelId) => void): SquawkTabsView {
  const element = el("nav", "sq-tabs");
  element.setAttribute("aria-label", "Squawk channels");
  let visibleIds: readonly SquawkChannelId[] = [];
  let latestButtons = new Map<string, HTMLButtonElement>();
  element.addEventListener("keydown", (event) => {
    handleTabArrowKey(event, visibleIds, (nextId) => {
      onSelect(nextId);
      latestButtons.get(nextId)?.focus({ preventScroll: true });
    });
  });
  return {
    element,
    render(entries, active, roster) {
      const priorFocus = focusedChannelId(element);
      visibleIds = entries.map((entry) => entry.id);
      const { nodes, buttons } = buildTabNodes(entries, active, roster, onSelect);
      latestButtons = buttons;
      element.replaceChildren(...nodes);
      revealActiveTab(element);
      if (priorFocus !== undefined) {
        (buttons.get(priorFocus) ?? buttons.get(active))?.focus({ preventScroll: true });
      }
    },
  };
}
