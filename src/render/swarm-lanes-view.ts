/**
 * Act 3 Quill Swarm mini-lanes (`ul.swarm-lanes`): one live mini-editor card per agent lane from
 * `getSwarmLanesSnapshot` (agent name, file, the streaming code preview and a status pill), in a
 * horizontally scrollable row so 2-4 lanes never steal the code's height. Hidden before Swarm
 * unlocks. Cards are pooled by lane count; afterwards only guarded text / attribute writes.
 */
import type { SwarmLaneSnapshot, SwarmLaneStatus } from "../core/selectors/swarm-selectors";
import { el, icon, writeAttr, writeStyle, writeText } from "./dom";

/** Snippet lines each card shows (the selector caps at 4; 2 keep the card compact). */
const CARD_LINES = 2;

const STATUS_LABEL: Readonly<Record<SwarmLaneStatus, string>> = {
  streaming: "Writing",
  reviewing: "Review",
  shipping: "Shipping",
  idle: "Idle",
};

interface LaneCard {
  readonly item: HTMLLIElement;
  readonly agent: HTMLSpanElement;
  readonly file: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly lines: readonly HTMLLIElement[];
  readonly bar: HTMLSpanElement;
}

export interface SwarmLanesView {
  readonly element: HTMLUListElement;
  update(lanes: readonly SwarmLaneSnapshot[]): void;
}

function buildCard(): LaneCard {
  const item = el("li", "swarm-lane");
  const head = el("div", "sl-head");
  const agent = el("span", "sl-agent");
  const file = el("span", "sl-file");
  const status = el("span", "sl-status");
  head.append(icon("quill", "icon-xs"), agent, file, status);
  const code = el("ol", "sl-code");
  code.setAttribute("aria-hidden", "true");
  const lines = Array.from({ length: CARD_LINES }, () => el("li", "sl-line"));
  code.append(...lines);
  const bar = el("span", "sl-bar");
  bar.setAttribute("aria-hidden", "true");
  item.append(head, code, bar);
  return { item, agent, file, status, lines, bar };
}

function renderCard(card: LaneCard, lane: SwarmLaneSnapshot): void {
  writeAttr(card.item, "data-status", lane.status);
  writeText(card.agent, lane.agentName);
  writeText(card.file, lane.fileName);
  writeText(card.status, STATUS_LABEL[lane.status]);
  const shown = lane.snippetLines.slice(-CARD_LINES);
  card.lines.forEach((line, index) => {
    writeText(line, shown[index] ?? "");
    writeAttr(line, "data-last", index === shown.length - 1 ? "true" : null);
  });
  writeStyle(card.bar, "--p", lane.progress01.toFixed(3));
  const spoken = `${lane.agentName}: ${STATUS_LABEL[lane.status]}, ${lane.fileName}`;
  writeAttr(card.item, "aria-label", spoken);
}

/** Creates the lane row; `update` rebuilds cards only when the lane count changes. */
export function createSwarmLanes(): SwarmLanesView {
  const element = el("ul", "swarm-lanes");
  element.setAttribute("aria-label", "Swarm lanes");
  let cards: LaneCard[] = [];
  return {
    element,
    update(lanes) {
      if (cards.length !== lanes.length) {
        cards = lanes.map(() => buildCard());
        element.replaceChildren(...cards.map((card) => card.item));
      }
      lanes.forEach((lane, index) => {
        const card = cards[index];
        if (card) renderCard(card, lane);
      });
    },
  };
}
