/**
 * Main-screen Squawk Ticker (`button.sq-ticker`, editor slot `ticker`): intentionally hidden on
 * the playfield because the bottom bar already shows Squawk with an unread badge/dot. The DOM node
 * stays cleanly mounted and hidden with zero idle DOM churn.
 */
import type { SquawkChannelId } from "../core/squawk-types";
import { button, el, icon, writeHidden } from "./dom";
import type { UiContext, UiView } from "./view";

function buildTicker(): HTMLButtonElement {
  const root = button("sq-ticker hit");
  root.hidden = true;
  root.dataset["state"] = "idle";
  const dot = el("i", "sq-ticker-dot");
  dot.setAttribute("aria-hidden", "true");
  const avatar = el("span", "sq-ticker-av");
  const body = el("span", "sq-ticker-body");
  body.setAttribute("aria-hidden", "true");
  body.append(el("span", "sq-ticker-who"), el("span", "sq-ticker-ch"), el("span", "sq-ticker-msg"));
  root.append(dot, avatar, body, icon("chev", "icon-xs sq-ticker-chev"));
  return root;
}

type CreateSquawkTicker = (
  ctx: UiContext,
  onOpenChannel: (channelId: SquawkChannelId) => void,
) => UiView;

/** Creates the hidden Squawk Ticker node; Squawk unread state lives on the bottom bar. */
export const createSquawkTicker: CreateSquawkTicker = () => {
  const root = buildTicker();
  return {
    element: root,
    update: () => {
      writeHidden(root, true);
    },
    destroy: () => {
      root.remove();
    },
  };
};
