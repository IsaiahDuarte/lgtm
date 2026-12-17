/** The hunk under judgement: pending (swipe / Review / LGTM) or reviewing (tap the bad line / clean). */
import type { EditorHunk } from "../core/domain-types";
import { button, el, icon, writeStyle } from "./dom";
import { buildCodeLine, buildReviewLine } from "./editor-code";
import { HOLD_FEEDBACK_DELAY_MS, HOLD_TO_SKIM_MS } from "./editor-gesture-math";
import { attachHunkGestures } from "./editor-gestures";
import type { RowView } from "./editor-list";
import type { EditorRow } from "./editor-model";
import { buildDiffStat, buildFileLabel } from "./editor-rows";
import type { DiffStat } from "./hunk-meta";
import { hunkDiffStat, resolveHunkFilePath } from "./hunk-meta";

type ActiveRow = Extract<EditorRow, { kind: "active" }>;

/** Player intents the active hunk can raise (the view maps them to Commands). */
export interface ActiveHunkActions {
  readonly commitDistancePx: number;
  readonly accept: (hunkId: string) => void;
  readonly startReview: (hunkId: string) => void;
  readonly skim: (hunkId: string) => void;
  readonly tapLine: (hunkId: string, lineIndex: number) => void;
  readonly markClean: (hunkId: string) => void;
  readonly dismissGhostTip: () => void;
}

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}

function articleLabel(hunk: EditorHunk, path: string, stat: DiffStat): string {
  if (hunk.status === "reviewing") {
    return `Reviewing ${path}. Tap the line with the bug, or mark it clean.`;
  }
  const removed = stat.removed > 0 ? `, ${String(stat.removed)} removed` : "";
  return `Hunk: ${path}, ${plural(stat.added, "line")} added${removed}. Swipe right or press LGTM to accept.`;
}

function chip(className: string, iconId: string, label: string): HTMLSpanElement {
  const node = el("span", `chip ${className}`);
  node.append(icon(iconId), document.createTextNode(label));
  return node;
}

function buildHead(row: ActiveRow, path: string, stat: DiffStat): HTMLDivElement {
  const head = el("div", "hunk-head");
  head.append(buildFileLabel(path), buildDiffStat(stat).element, el("span", "spacer"));
  if (row.hasBugSense && row.hunk.bug !== null) {
    const sense = chip("chip-sense", "flame", "Bug Sense");
    sense.append(el("span", "num", "1"));
    head.append(sense);
  }
  if (row.hunk.status === "reviewing") head.append(chip("chip-info", "eye", "Reviewing"));
  return head;
}

function buildCode(row: ActiveRow, actions: ActiveHunkActions): HTMLDivElement {
  const { hunk } = row;
  const scroll = el("div", "code-scroll");
  const code = el("ol", "code");
  const sensedIndex = row.hasBugSense ? (hunk.bug?.lineIndex ?? -1) : -1;
  hunk.lines.forEach((line, index) => {
    const isSensed = index === sensedIndex;
    code.append(
      hunk.status === "reviewing"
        ? buildReviewLine(line, isSensed, () => {
            actions.tapLine(hunk.id, index);
          })
        : buildCodeLine(line, { isSensed, isTyping: false }),
    );
  });
  scroll.append(code);
  return scroll;
}

function actionButton(
  className: string,
  iconId: string,
  label: string,
  key: string,
  onClick: () => void,
): HTMLButtonElement {
  const control = button(className);
  control.setAttribute("aria-keyshortcuts", key);
  control.append(
    icon(iconId, "icon-sm"),
    document.createTextNode(label),
    el("kbd", "kbd-hint", key),
  );
  control.addEventListener("click", onClick);
  return control;
}

function buildActions(hunk: EditorHunk, actions: ActiveHunkActions): HTMLDivElement {
  const bar = el("div", "hunk-actions");
  const hint = el("span", "hint");
  if (hunk.status === "reviewing") {
    hint.textContent = "Tap the bad line · hold to skim";
    bar.append(
      hint,
      actionButton("btn", "check", "Looks clean", "C", () => {
        actions.markClean(hunk.id);
      }),
    );
    return bar;
  }
  hint.append(icon("arrow-right", "icon-sm"), document.createTextNode("Swipe to LGTM"));
  bar.append(
    hint,
    actionButton("btn", "eye", "Review", "R", () => {
      actions.startReview(hunk.id);
    }),
    actionButton("btn btn-primary", "check", "LGTM", "L", () => {
      actions.accept(hunk.id);
    }),
  );
  return bar;
}

function buildCoach(actions: ActiveHunkActions): HTMLParagraphElement {
  const coach = el("p", "coach");
  coach.setAttribute("role", "note");
  const copy = el("span");
  copy.append(
    el("b", "", "Swipe right to LGTM."),
    el("small", "", "Or tap Review to read it first. Your call."),
  );
  const gotIt = button("btn btn-ghost coach-dismiss", "Got it");
  gotIt.addEventListener("click", actions.dismissGhostTip);
  coach.append(icon("sparkle"), copy, el("span", "spacer"), gotIt);
  return coach;
}

function buildGhostHand(): HTMLSpanElement {
  const hand = el("span", "ghost-hand");
  hand.setAttribute("aria-hidden", "true");
  hand.append(icon("hand"));
  return hand;
}

function buildArticle(row: ActiveRow, actions: ActiveHunkActions): HTMLElement {
  const { hunk } = row;
  const path = resolveHunkFilePath(hunk);
  const stat = hunkDiffStat(hunk);
  const article = el("article");
  article.setAttribute("aria-label", articleLabel(hunk, path, stat));
  const progress = el("div", "swipe-progress");
  progress.setAttribute("aria-hidden", "true");
  article.append(
    buildHead(row, path, stat),
    progress,
    buildCode(row, actions),
    buildActions(hunk, actions),
  );
  return article;
}

/** Builds the active hunk row with gestures attached (detached on destroy). */
export function buildActiveHunkRow(row: ActiveRow, actions: ActiveHunkActions): RowView {
  const { hunk } = row;
  const item = el("li", row.showsGhostTip ? "hunk is-active ghost-stage" : "hunk is-active");
  item.dataset["state"] = hunk.status;
  writeStyle(item, "--hold-duration", `${String(HOLD_TO_SKIM_MS - HOLD_FEEDBACK_DELAY_MS)}ms`);
  const article = buildArticle(row, actions);
  if (row.showsGhostTip) item.append(buildCoach(actions));
  item.append(article);
  if (row.showsGhostTip) item.append(buildGhostHand());
  const isPending = hunk.status === "pending";
  const detach = attachHunkGestures(article, item, {
    commitDistancePx: actions.commitDistancePx,
    canSwipe: isPending,
    canTap: isPending,
    onAccept: () => {
      actions.accept(hunk.id);
    },
    onTap: () => {
      actions.startReview(hunk.id);
    },
    onHold: () => {
      actions.skim(hunk.id);
    },
  });
  return { element: item, signature: row.signature, destroy: detach };
}
