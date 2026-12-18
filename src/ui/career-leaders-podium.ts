/**
 * Leaderboard board tablist, loading skeleton, monochrome podium, and row list DOM builders
 * (split from `career-leaders.ts` / `career-leaders-dom.ts` to keep every file <= 300 lines).
 */
import type {
  BoardResponseView,
  BoardRowView,
  BoardSpec,
  LeaderboardId,
} from "./career-leaders-dom";
import { BOARDS, computeChase } from "./career-leaders-dom";
import { button, el, icon, writeHidden, writeText } from "./dom";
import { formatNumber } from "./format";
import { buildTablist, type TablistView, type TabSpec } from "./tablist";

const PODIUM_PLACES = ["first", "second", "third"] as const;
const SKEL_ROWS = 5;

export interface LeaderBoardDom {
  readonly sec: HTMLDivElement;
  readonly boards: TablistView<LeaderboardId>;
  readonly chase: HTMLParagraphElement;
  readonly statusEl: HTMLSpanElement;
  readonly retryBtn: HTMLButtonElement;
  readonly statusBox: HTMLDivElement;
  readonly skeleton: HTMLDivElement;
  readonly podium: HTMLOListElement;
  readonly list: HTMLOListElement;
  readonly meGap: HTMLDivElement;
  readonly meList: HTMLOListElement;
  readonly foot: HTMLParagraphElement;
}

export function renderEmptyPodiumSlot(rank: 1 | 2 | 3): HTMLLIElement {
  const place = PODIUM_PLACES[rank - 1] ?? "third";
  const li = el("li", `lb-pod lb-pod-${place} is-empty`);
  li.append(el("span", "lb-pod-medal num", String(rank)), el("span", "", "Open"));
  return li;
}

export function renderLeaderRow(
  spec: BoardSpec,
  r: BoardRowView,
  me: boolean,
  pod: boolean,
): HTMLLIElement {
  if (pod) {
    const place = PODIUM_PLACES[r.rank - 1] ?? "third";
    const li = el("li", `lb-pod lb-pod-${place}${me ? " is-me" : ""}`);
    if (r.rank === 1) li.append(icon("crown", "icon-sm lb-pod-crown"));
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
  li.append(el("span", "lb-rank num", String(r.rank)), who, val);
  return li;
}

function buildBoardTabs(onPick: (id: LeaderboardId) => void): TablistView<LeaderboardId> {
  const specs = BOARDS.map((b): TabSpec<LeaderboardId> => ({
    id: b.id,
    label: b.label,
    panelId: "lb-board-panel",
  }));
  const [first, ...rest] = specs;
  if (!first) throw new Error("BOARDS must not be empty");
  return buildTablist<LeaderboardId>({
    label: "Leaderboard category",
    idPrefix: "lb-tab",
    className: "lb-boards",
    tabClass: "lb-board",
    initialId: "arr",
    tabs: [first, ...rest],
    onSelect: (id) => {
      onPick(id);
    },
  });
}

function buildSkeleton(): HTMLDivElement {
  const wrap = el("div", "lb-skel");
  wrap.setAttribute("aria-busy", "true");
  wrap.setAttribute("aria-label", "Loading leaderboard");
  for (let i = 0; i < SKEL_ROWS; i += 1) wrap.append(el("div", "lb-skel-row"));
  wrap.hidden = true;
  return wrap;
}

function buildStatusBox(onRetry: () => void) {
  const statusEl = el("span", "lb-status");
  const statusMsg = el("span", "lb-error-msg");
  statusMsg.append(icon("alert", "icon-sm"), statusEl);
  const retryBtn = button("btn btn-sm btn-ghost", "Retry");
  retryBtn.addEventListener("click", onRetry);
  const statusBox = el("div", "lb-error");
  statusBox.setAttribute("role", "status");
  statusBox.setAttribute("aria-live", "polite");
  statusBox.append(statusMsg, retryBtn);
  statusBox.hidden = true;
  retryBtn.hidden = true;
  return { statusEl, retryBtn, statusBox };
}

export function buildBoardDom(
  onPick: (id: LeaderboardId) => void,
  onRetry: () => void,
): LeaderBoardDom {
  const boards = buildBoardTabs(onPick);
  const sec = el("div", "career-sec lb-section");
  sec.id = "lb-board-panel";
  sec.setAttribute("role", "tabpanel");
  const chase = el("p", "lb-chase");
  const { statusEl, retryBtn, statusBox } = buildStatusBox(onRetry);
  const skeleton = buildSkeleton();
  const podium = el("ol", "lb-podium");
  const list = el("ol", "lb-list");
  const meGap = el("div", "lb-gap", "⋯");
  const meList = el("ol", "lb-list");
  const foot = el("p", "lb-foot");
  for (const n of [chase, meGap, meList]) n.hidden = true;
  sec.append(chase, statusBox, skeleton, podium, list, meGap, meList, foot);
  return {
    sec,
    boards,
    chase,
    statusEl,
    retryBtn,
    statusBox,
    skeleton,
    podium,
    list,
    meGap,
    meList,
    foot,
  };
}

export function paintBoardRows(
  bDom: LeaderBoardDom,
  spec: BoardSpec,
  data: BoardResponseView,
  meName: string | null,
  joined: boolean,
): void {
  const byRank = new Map(data.rows.filter((r) => r.rank <= 3).map((r) => [r.rank, r]));
  if (data.rows.length > 0) {
    for (const rank of [1, 2, 3] as const) {
      const entry = byRank.get(rank);
      bDom.podium.append(
        entry
          ? renderLeaderRow(spec, entry, meName !== null && entry.name === meName, true)
          : renderEmptyPodiumSlot(rank),
      );
    }
  }
  for (const r of data.rows) {
    if (r.rank > 3) bDom.list.append(renderLeaderRow(spec, r, meName === r.name, false));
  }
  writeHidden(bDom.podium, bDom.podium.childElementCount === 0);
  writeHidden(bDom.list, bDom.list.childElementCount === 0);
  if (data.me?.rank != null && data.me.v != null && !data.rows.some((r) => r.name === meName)) {
    writeHidden(bDom.meGap, false);
    writeHidden(bDom.meList, false);
    const { rank, name, v, v2, ending } = data.me;
    const meRow = { rank, name, v, v2: v2 ?? null, ending: ending ?? null };
    bDom.meList.append(renderLeaderRow(spec, meRow, true, false));
  }
  const chase = computeChase(spec, data.rows, data.me, joined);
  writeText(bDom.chase, chase);
  writeHidden(bDom.chase, chase === "");
  writeText(bDom.foot, `${formatNumber(data.total)} ${data.total === 1 ? "dev" : "devs"} ranked.`);
}
