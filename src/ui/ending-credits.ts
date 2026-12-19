/**
 * Full-screen Ending Credits card (`dialog.ending-credits`): opens on `EndingReached` with the
 * ending's title and story, a crisp run summary, `Ending N/2 unlocked`, and a prominent
 * `Enter Endless Mode` CTA (plus `Replay The PR` while the other ending is still locked). Esc or
 * `Keep playing` closes it and returns focus to where it was.
 */
import { GAME_ENDINGS } from "../core/content/act23/bosses-endings";
import type { GameState } from "../core/state";
import { buildEndingsOverview } from "./career-model";
import { button, el, icon, writeHidden, writeText } from "./dom";
import { formatDollars, formatNumber } from "./format";
import { THE_PR_ID } from "./takeover-model";
import type { UiContext, UiView } from "./view";

/** One `label · value` row of the run summary. */
export interface CreditStat {
  readonly label: string;
  readonly value: string;
}

/** Run summary shown under the ending (omits zeroed rows so stats never contradict the story). */
export function creditStats(state: GameState): readonly CreditStat[] {
  const { stats, product, achievements, prestige } = state;
  const shipped = Math.max(stats.careerTicketsShipped, stats.ticketsShipped);
  const lifetimeArr = Math.max(prestige.lifetimeArr, product.arr);
  const bugsCaught = stats.bugsCaughtByReview + stats.bugsCaughtByCi;
  const rows: readonly { readonly count: number; readonly stat: CreditStat }[] = [
    { count: shipped, stat: { label: "Tickets shipped", value: formatNumber(shipped) } },
    { count: product.users, stat: { label: "Users", value: formatNumber(product.users) } },
    { count: lifetimeArr, stat: { label: "Lifetime ARR", value: formatDollars(lifetimeArr) } },
    { count: bugsCaught, stat: { label: "Bugs caught", value: formatNumber(bugsCaught) } },
    {
      count: stats.incidentsSurvived,
      stat: { label: "Incidents survived", value: formatNumber(stats.incidentsSurvived) },
    },
    {
      count: achievements.length,
      stat: { label: "Achievements", value: formatNumber(achievements.length) },
    },
  ];
  return rows.filter((row) => row.count > 0).map((row) => row.stat);
}

interface CreditsParts {
  readonly glyph: HTMLSpanElement;
  readonly kicker: HTMLParagraphElement;
  readonly title: HTMLHeadingElement;
  readonly tagline: HTMLParagraphElement;
  readonly summary: HTMLParagraphElement;
  readonly stats: HTMLDListElement;
  readonly endless: HTMLButtonElement;
  readonly replay: HTMLButtonElement;
  readonly close: HTMLButtonElement;
}

function buildParts(dialog: HTMLDialogElement): CreditsParts {
  const card = el("div", "credits-card");
  const glyph = el("span", "credits-glyph");
  const kicker = el("p", "credits-kicker num");
  const title = el("h2", "credits-title");
  title.id = "credits-title";
  const tagline = el("p", "credits-tagline");
  const summary = el("p", "credits-summary");
  const stats = el("dl", "credits-stats");
  const endless = button("tactile-btn tactile-approve credits-endless", "Enter Endless Mode");
  const replay = button("tactile-btn credits-replay", "Replay The PR");
  const close = button("tactile-btn credits-close", "Keep playing");
  const actions = el("div", "credits-actions");
  actions.append(endless, replay, close);
  const roll = el("p", "credits-roll");
  roll.append(
    icon("lgtm-mark", "credits-mark brand-mark"),
    el("span", "", "LGTM · thanks for playing · ship responsibly"),
  );
  card.append(glyph, kicker, title, tagline, summary, stats, actions, roll);
  dialog.append(card);
  return { glyph, kicker, title, tagline, summary, stats, endless, replay, close };
}

function renderCredits(parts: CreditsParts, state: GameState): void {
  const ending = state.ending;
  if (ending === null) return;
  const def = GAME_ENDINGS.find((item) => item.id === ending.chosenEndingId);
  const overview = buildEndingsOverview(state);
  const isTrue = ending.chosenEndingId === "ending_review_true";
  parts.glyph.replaceChildren(icon(isTrue ? "crown" : "flame"));
  const label = isTrue ? "True Ending" : "LGTM Chaos";
  const count = `Ending ${String(overview.unlockedCount)}/${String(overview.totalCount)}`;
  writeText(parts.kicker, `${count} · ${label}`);
  writeText(parts.title, def?.title ?? "The end");
  writeText(parts.tagline, def?.tagline ?? "");
  writeText(parts.summary, def?.summary ?? "");
  const summaryStats = creditStats(state);
  writeHidden(parts.stats, summaryStats.length === 0);
  parts.stats.replaceChildren(
    ...summaryStats.flatMap((stat) => [el("dt", "", stat.label), el("dd", "num", stat.value)]),
  );
  writeHidden(parts.endless, !overview.endlessUnlocked || overview.endlessActive);
  writeHidden(parts.replay, !overview.canReplayPr);
}

function restoreCreditFocus(opener: Element | null): void {
  const valid =
    opener instanceof HTMLElement &&
    opener.isConnected &&
    opener !== document.body &&
    !opener.closest("[hidden]");
  const target = valid
    ? opener
    : document.querySelector<HTMLElement>(".dock-primary, #main-playfield");
  target?.focus();
}

function bindCreditButtons(
  parts: CreditsParts,
  dialog: HTMLDialogElement,
  ctx: UiContext,
  onReplay: () => void,
): void {
  parts.endless.addEventListener("click", () => {
    ctx.dispatch({ type: "EnterEndlessMode" });
    dialog.close();
  });
  parts.replay.addEventListener("click", onReplay);
  parts.close.addEventListener("click", () => {
    dialog.close();
  });
}

/** Creates the credits dialog; mount `element` at the root (it opens via showModal). */
export function createEndingCredits(ctx: UiContext): UiView {
  const dialog = el("dialog", "ending-credits");
  dialog.setAttribute("aria-labelledby", "credits-title");
  const parts = buildParts(dialog);
  let opener: Element | null = null;
  let restoreOnClose = true;
  bindCreditButtons(parts, dialog, ctx, () => {
    opener = null;
    restoreOnClose = false;
    dialog.close();
    ctx.dispatch({ type: "StartBoss", bossId: THE_PR_ID });
  });
  dialog.addEventListener("close", () => {
    if (restoreOnClose) restoreCreditFocus(opener);
    opener = null;
    restoreOnClose = true;
  });
  return {
    element: dialog,
    update(state, events) {
      if (!events.some((ev) => ev.type === "EndingReached") || state.ending === null) return;
      renderCredits(parts, state);
      if (dialog.open || !dialog.isConnected) return;
      opener = document.activeElement;
      restoreOnClose = true;
      dialog.showModal();
      (parts.endless.hidden ? parts.close : parts.endless).focus();
    },
    destroy() {
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
