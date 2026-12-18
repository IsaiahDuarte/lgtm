/**
 * Endings tab for the Career panel (`career-panel.ts`): visual cards for V1 endings and neutral
 * tactile Endless Mode / Replay actions.
 */
import type { GameState } from "../core/state";
import type { EndingCardModel } from "./career-model";
import { buildEndingsOverview } from "./career-model";
import { button, el, icon, writeHidden, writeText } from "./dom";
import { THE_PR_ID } from "./takeover-model";
import type { Dispatch } from "./view";

export interface CareerEndingsTab {
  render(state: GameState): void;
}

function buildEndingCard(card: EndingCardModel): HTMLElement {
  const article = el("article", "ending-card");
  article.dataset["unlocked"] = card.unlocked ? "true" : "false";
  const head = el("div", "ending-card-head");
  const iconId = card.id === "ending_review_true" ? "crown" : "flame";
  head.append(
    icon(card.unlocked ? iconId : "lock", "ending-card-ico"),
    el("h3", "ending-card-title", card.unlocked ? card.title : "???"),
    el("span", "chip", card.unlocked ? card.badgeLabel : "Locked"),
  );
  const tag = card.unlocked ? card.tagline : card.lockedHint;
  const sum = card.unlocked ? card.summary : "Make your call on 10,482 files changed.";
  article.append(head, el("p", "ending-card-tag", tag), el("p", "ending-card-sum", sum));
  return article;
}

function buildEndingActions(dispatch: Dispatch, onClose: () => void) {
  const wrap = el("div", "ending-actions");
  const endlessBadge = el("span", "chip chip-accent", "Endless Mode Active");
  const endlessBtn = button("tactile-btn");
  endlessBtn.append(icon("rocket", "icon-sm"), el("span", "", "Enter Endless Mode"));
  const replayBtn = button("btn", "Replay The PR");
  endlessBtn.addEventListener("click", () => {
    dispatch({ type: "EnterEndlessMode" });
    onClose();
  });
  replayBtn.addEventListener("click", () => {
    dispatch({ type: "StartBoss", bossId: THE_PR_ID });
    onClose();
  });
  wrap.append(endlessBadge, endlessBtn, replayBtn);
  return { wrap, endlessBadge, endlessBtn, replayBtn };
}

/** Creates the Endings tab showing V1 endings and neutral tactile Endless Mode / Replay actions. */
export function createCareerEndingsTab(
  panel: HTMLElement,
  dispatch: Dispatch,
  onClose: () => void,
): CareerEndingsTab {
  const countLine = el("p", "ending-count");
  const cardsWrap = el("div", "ending-cards");
  const actions = buildEndingActions(dispatch, onClose);
  panel.append(countLine, cardsWrap, actions.wrap);
  let lastSig = "";

  return {
    render(state) {
      const m = buildEndingsOverview(state);
      writeText(countLine, `${String(m.unlockedCount)} / ${String(m.totalCount)} V1 endings`);
      const sig = m.cards.map((c) => `${c.id}:${c.unlocked ? "1" : "0"}`).join("|");
      if (sig !== lastSig) {
        lastSig = sig;
        cardsWrap.replaceChildren(...m.cards.map(buildEndingCard));
      }
      writeHidden(actions.endlessBadge, !m.endlessActive);
      writeHidden(actions.endlessBtn, !m.endlessUnlocked || m.endlessActive);
      writeHidden(actions.replayBtn, !m.canReplayPr);
      writeHidden(actions.wrap, !m.endlessActive && !m.endlessUnlocked && !m.canReplayPr);
    },
  };
}
