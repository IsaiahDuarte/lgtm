/**
 * Leaderboard types, board specs, validation, error copy, and DOM builders for `career-leaders.ts`.
 */
import type { Result } from "../core/assert";
import type { GameEndingId } from "../core/domain-types";
import { button, el, icon, srOnly, writeHidden } from "./dom";
import { formatCountdown, formatDollars, formatNumber } from "./format";

export type LeaderboardId = "arr" | "act1_fast" | "v1_fast" | "bugs";
export type BoardRanksView = Readonly<
  Record<LeaderboardId, { readonly rank: number | null; readonly total: number }>
>;

interface BoardRowBase {
  readonly name: string;
  readonly v2?: number | null;
  readonly ending?: GameEndingId | null;
}

export interface BoardRowView extends BoardRowBase {
  readonly rank: number;
  readonly v: number;
}

export interface BoardMeRowView extends BoardRowBase {
  readonly rank: number | null;
  readonly v: number | null;
}

export interface BoardResponseView {
  readonly board: LeaderboardId;
  readonly rows: readonly BoardRowView[];
  readonly me: BoardMeRowView | null;
  readonly total: number;
}

export interface LeaderboardScoresView {
  readonly lifetimeArr: number;
  readonly careerTickets: number;
  readonly act1Fast: number | null;
  readonly v1Fast: number | null;
  readonly v1Incidents: number | null;
  readonly v1EndingId: GameEndingId | null;
  readonly bugsCaught: number;
  readonly cleanStreak: number;
  readonly playSeconds: number;
  readonly debugUsed?: boolean | undefined;
}

export interface SubmitResponseView {
  readonly name: string;
  readonly changed: boolean;
  readonly ranks: BoardRanksView | null;
}

export interface LeaderboardErrorView {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;
}

type LbRes<T> = Promise<Result<T, LeaderboardErrorView>>;

export interface LeaderboardClientPort {
  getIdentity(): { readonly name: string; readonly ranks: BoardRanksView | null } | null;
  keepRanks(ranks: BoardRanksView): void;
  fetchBoard(b: LeaderboardId, lim?: 10 | 50 | 100): LbRes<BoardResponseView>;
  join(name: string, s: LeaderboardScoresView): LbRes<SubmitResponseView>;
  rename(name: string, s: LeaderboardScoresView): LbRes<SubmitResponseView>;
  leave(): LbRes<void>;
}

export interface BoardSyncPort {
  sync(force?: boolean): Promise<Result<SubmitResponseView, LeaderboardErrorView> | null>;
  ranks(): BoardRanksView | null;
  setRanks(ranks: BoardRanksView | null): void;
  onSync(listener: (res: SubmitResponseView) => void): () => void;
  currentScores(): LeaderboardScoresView;
}

export interface BoardSpec {
  readonly id: LeaderboardId;
  readonly label: string;
  readonly iconId: string;
  readonly empty: string;
  readonly val: (v: number) => string;
  readonly sub: (r: Pick<BoardRowView, "v2" | "ending">) => string;
  readonly chase: (m: BoardMeRowView, a: BoardRowView) => string;
}

const HANDLE_RE = /^[A-Za-z0-9][A-Za-z0-9 _.'-]{1,14}[A-Za-z0-9_.']$/;
const END_TAGS: Readonly<Record<GameEndingId, string>> = {
  ending_review_true: "True",
  ending_lgtm_chaos: "Chaos",
};
const endTag = (id: GameEndingId | null | undefined): string => (id ? END_TAGS[id] : "");
const incText = (v2: number | null | undefined): string =>
  v2 != null ? `${formatNumber(v2)} inc.` : "";
const fastDiff = (m: BoardMeRowView, a: BoardRowView): string =>
  formatCountdown(Math.max(1, (m.v ?? a.v) - a.v));

export const BOARDS: readonly BoardSpec[] = [
  {
    id: "arr",
    label: "Career ARR",
    iconId: "dollar",
    empty: "Ship PRs to grow lifetime ARR.",
    val: formatDollars,
    sub: (r) => (r.v2 && r.v2 > 0 ? `${formatNumber(r.v2)} tickets` : ""),
    chase: (m, a) => `${formatDollars(Math.max(1, a.v - (m.v ?? 0)))} more ARR to pass ${a.name}`,
  },
  {
    id: "act1_fast",
    label: "Fastest Act 1",
    iconId: "clock",
    empty: "Promote to Act 2 to qualify.",
    val: formatCountdown,
    sub: (r) => incText(r.v2),
    chase: (m, a) => `Clear Act 1 ${fastDiff(m, a)} faster to pass ${a.name}`,
  },
  {
    id: "v1_fast",
    label: "Fastest V1",
    iconId: "flag",
    empty: "Reach a V1 ending to qualify.",
    val: formatCountdown,
    sub: (r) => [endTag(r.ending), incText(r.v2)].filter(Boolean).join(" · "),
    chase: (m, a) => `Finish V1 ${fastDiff(m, a)} faster to pass ${a.name}`,
  },
  {
    id: "bugs",
    label: "Eagle Eye",
    iconId: "eye",
    empty: "Catch review bugs to qualify.",
    val: (v) => `${formatNumber(v)} bugs`,
    sub: (r) => (r.v2 && r.v2 > 0 ? `${formatNumber(r.v2)} clean streak` : ""),
    chase: (m, a) =>
      `Catch ${formatNumber(Math.max(1, a.v - (m.v ?? 0)))} more bugs to pass ${a.name}`,
  },
];

export const SPEC_MAP = new Map<LeaderboardId, BoardSpec>(BOARDS.map((b) => [b.id, b]));

const ERRORS: Readonly<Record<string, string>> = {
  name_taken: "That handle is already taken. Try another one.",
  bad_name: "Use 3–16 letters or numbers (spaces and - _ . ' are fine in the middle).",
  offline: "Can't reach the leaderboard right now. Check your connection and retry.",
  too_many_joins: "Too many new joins from this network today. Try again tomorrow.",
  too_soon: "Just synced! Try again in a minute.",
  slow_down: "Easy there! Try again in a minute.",
  busy: "The board is busy today. Try again tomorrow.",
  not_ready: "The leaderboard is still warming up. Try again soon.",
  implausible: "The board didn't accept those scores.",
  debug_run: "Debug or time-warped runs can't submit to the leaderboard.",
  wrong_secret: "This device's key didn't match. Tap Leave, then join again.",
};

/** Normalizes and validates a global leaderboard handle (3–16 safe chars). */
export function validateBoardHandle(raw: string): string | null {
  const clean = raw.replace(/\s+/g, " ").trim();
  return HANDLE_RE.test(clean) ? clean : null;
}

/** Maps a leaderboard API error code to friendly copy. */
export function leaderboardErrorText(code: string): string {
  return ERRORS[code] ?? "Something went wrong with the leaderboard. Try again soon.";
}

export function computeChase(
  spec: BoardSpec,
  rows: readonly BoardRowView[],
  me: BoardMeRowView | null,
  joined: boolean,
): string {
  if (me?.rank === 1) return `You're #1 on ${spec.label}!`;
  if (me?.rank != null) {
    const ahead = rows.filter((r) => r.rank < (me.rank ?? 0) && r.name !== me.name).pop();
    return ahead ? spec.chase(me, ahead) : "";
  }
  if (me) return spec.empty;
  return !joined && rows.length > 0 ? "Join above to see your rank." : "";
}

const PODIUM_PLACES = ["first", "second", "third"] as const;

export function renderLeaderRow(
  spec: BoardSpec,
  r: BoardRowView,
  me: boolean,
  pod: boolean,
): HTMLLIElement {
  if (pod) {
    const place = PODIUM_PLACES[r.rank - 1] ?? "third";
    const li = el("li", `lb-pod lb-pod-${place}${me ? " is-me" : ""}`);
    li.append(
      el("span", "lb-pod-medal num", String(r.rank)),
      el("span", "lb-pod-name", r.name),
      el("span", "lb-pod-val num", spec.val(r.v)),
    );
    if (me) li.append(el("span", "lb-you-tag", "YOU"));
    li.append(el("span", "lb-pod-step"));
    return li;
  }
  const li = el("li", `lb-row-item${me ? " is-me" : ""}`);
  const who = el("span", "lb-who");
  who.append(el("span", "lb-name", r.name));
  if (me) who.append(el("span", "lb-you-tag", "YOU"));
  const val = el("span", "lb-val");
  val.append(el("span", "num", spec.val(r.v)));
  const sub = spec.sub(r);
  if (sub) val.append(el("span", "lb-sub", sub));
  li.append(el("span", "lb-rank num", `#${String(r.rank)}`), who, val);
  return li;
}

function makeBtn(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = button(cls, label);
  b.addEventListener("click", onClick);
  return b;
}
function wrapDiv(cls: string, ...children: HTMLElement[]): HTMLDivElement {
  const d = el("div", cls);
  d.append(...children);
  return d;
}

export function buildJoinCard(onSubmit: () => void, onCancel: () => void) {
  const box = el("section", "lb-card lb-join");
  const title = el("h3", "career-sec-h", "Join the global leaderboard");
  const privacy = el("a", "lb-privacy", "Privacy policy");
  privacy.append(srOnly(" (opens in new tab)"));
  Object.assign(privacy, { href: "./privacy.html", target: "_blank", rel: "noopener noreferrer" });
  const intro = el("p", "lb-intro");
  intro.append("Opt-in only: shares your handle and career scores. ", privacy, ".");
  const input = el("input", "lb-input");
  Object.assign(input, {
    id: "lb-handle-input",
    type: "text",
    maxLength: 16,
    placeholder: "ship-it-dev",
    spellcheck: false,
  });
  input.setAttribute("autocomplete", "nickname");
  input.setAttribute("aria-describedby", "lb-handle-err");
  const goBtn = button("btn btn-primary", "Join");
  goBtn.type = "submit";
  const cancelBtn = makeBtn("Cancel", "btn", onCancel);
  cancelBtn.hidden = true;
  const errEl = el("p", "lb-err");
  errEl.id = "lb-handle-err";
  errEl.setAttribute("role", "alert");
  const form = el("form", "lb-form");
  form.noValidate = true;
  const lbl = el("label", "lb-label", "Board handle");
  lbl.htmlFor = input.id;
  form.append(lbl, wrapDiv("lb-form-row", input, goBtn, cancelBtn), errEl);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    onSubmit();
  });
  box.append(title, intro, form);
  return { box, title, intro, input, goBtn, cancelBtn, errEl };
}

export function buildYouCard(onRename: () => void, onLeave: () => void) {
  const box = el("section", "lb-card lb-you");
  box.hidden = true;
  const nameEl = el("b", "lb-you-name");
  const confirmBox = el("div", "lb-confirm");
  confirmBox.hidden = true;
  const leaveBtn = makeBtn("Leave", "btn btn-sm", () => {
    writeHidden(confirmBox, false);
  });
  confirmBox.append(
    el("p", "", "Remove your handle and scores from the global board?"),
    wrapDiv(
      "lb-form-row",
      makeBtn("Leave board", "btn btn-sm btn-danger", onLeave),
      makeBtn("Stay", "btn btn-sm", () => {
        writeHidden(confirmBox, true);
        leaveBtn.focus();
      }),
    ),
  );
  const head = wrapDiv(
    "lb-you-head",
    wrapDiv("lb-you-txt", el("span", "lb-you-lbl", "Playing as"), nameEl),
    wrapDiv("lb-you-btns", makeBtn("Rename", "btn btn-sm", onRename), leaveBtn),
  );
  const list = el("ul", "lb-chips");
  const chips = BOARDS.map((b) => {
    const num = el("span", "num", "—");
    const li = el("li", "lb-chip");
    li.append(icon(b.iconId, "icon-sm"), srOnly(`${b.label}: `), num);
    list.append(li);
    return { id: b.id, li, num };
  });
  box.append(head, list, confirmBox);
  return { box, nameEl, chips, confirmBox };
}
