/**
 * The PR finale takeover pane: the monster diff stat (`10,482 files changed`, adds vs deletes as a
 * block bar), Teraflop Megacluster's one-line pitch, and which endings you've already seen. The
 * verdict is the dock's own LGTM (approve) vs Review, so the whole game's verb is the final choice.
 */
import { brandedName } from "../core/content/brand";
import type { GameState } from "../core/state";
import { el, icon, writeHidden, writeText } from "./dom";
import type { TakeoverPane } from "./takeover-types";

/** The first few of the 10,482 files: a taste of what "LGTM" would wave through. */
const FILE_TEASER: readonly (readonly [string, string, string])[] = [
  ["package-lock.json", "+88,417", "−88,101"],
  ["src/plants/everything.ts", "+12,044", "−9"],
  ["src/app/launch.tsx", "+4,812", "−1,203"],
  ["src/ai/agent-agent-agent.ts", "+2,331", "−0"],
  ["infra/main.tf", "+640", "−12"],
  ["README.md", "+1", "−1"],
];

function fileTeaser(): HTMLElement {
  const wrap = el("div", "fin-files-wrap");
  const list = el("ul", "fin-file-list");
  list.append(
    ...FILE_TEASER.map(([path, add, del]) => {
      const item = el("li", "fin-file mono");
      item.append(
        el("span", "fin-path", path),
        el("span", "fin-add num", add),
        el("span", "fin-del num", del),
      );
      return item;
    }),
  );
  const caption = `Showing ${String(FILE_TEASER.length)} of 10,482 files`;
  wrap.append(el("p", "fin-caption", caption), list);
  return wrap;
}

/** Blocks in the diff bar (GitHub-style), split adds : deletes. */
const DIFF_BLOCKS = 10;
const ADD_BLOCKS = 7;

function diffBar(): HTMLSpanElement {
  const bar = el("span", "fin-bar");
  bar.setAttribute("aria-hidden", "true");
  for (let index = 0; index < DIFF_BLOCKS; index += 1) {
    bar.append(el("i", index < ADD_BLOCKS ? "is-add" : "is-del"));
  }
  return bar;
}

/** Creates the finale pane. */
export function createFinalePane(): TakeoverPane {
  const element = el("section", "tk-pane tk-finale");
  const stat = el("div", "fin-stat");
  const files = el("p", "fin-files");
  files.append(el("span", "fin-count num", "10,482"), el("span", "fin-unit", " files changed"));
  const lines = el("p", "fin-lines num");
  lines.append(el("span", "fin-add", "+1,048,576"), el("span", "fin-del", " −524,288"), diffBar());
  stat.append(icon("finale-rocket", "fin-glyph"), files, lines);
  const pitch = el(
    "p",
    "tk-lede",
    `${brandedName("flagship")} opened one pull request for the whole launch. Everyone is waiting on you.`,
  );
  const branch = el("p", "fin-branch mono", "teraflop-megacluster/launch → main");
  const seen = el("p", "fin-seen");
  element.append(stat, branch, pitch, fileTeaser(), seen);
  return {
    element,
    update(state: GameState) {
      const count = state.ending?.unlockedEndingIds.length ?? 0;
      writeHidden(seen, count === 0);
      writeText(
        seen,
        `Ending ${String(count)}/2 seen · pick the other path for the rest of the story`,
      );
    },
  };
}
