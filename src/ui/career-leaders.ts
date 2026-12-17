/**
 * Opt-in Global Leaderboard tab (`career-leaders.ts`) modeled on Haul `room-leaders.js`.
 * Join/Rename/Leave card (with privacy link), 4 board pills, Top-3 podium, Top-50 list,
 * pinned self row, motivating chase line, and offline Retry state.
 */
import type {
  BoardRanksView,
  BoardResponseView,
  BoardSpec,
  BoardSyncPort,
  LeaderboardClientPort,
  LeaderboardId,
} from "./career-leaders-dom";
import {
  BOARDS,
  buildJoinCard,
  buildYouCard,
  computeChase,
  leaderboardErrorText,
  renderLeaderRow,
  SPEC_MAP,
  validateBoardHandle,
} from "./career-leaders-dom";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeText } from "./dom";
import { formatNumber } from "./format";

export { leaderboardErrorText, validateBoardHandle } from "./career-leaders-dom";
export type { BoardSyncPort, LeaderboardClientPort, LeaderboardId } from "./career-leaders-dom";

export interface CareerLeadersTab {
  show(): void;
  hide(): void;
  update(): void;
  reset(): void;
  destroy(): void;
}

interface CacheEntry {
  readonly data?: BoardResponseView;
  readonly error?: string;
  readonly at: number;
}

const [CACHE_MS, REFRESH_MS] = [30_000, 60_000] as const;

function buildBoardDom(onPick: (id: LeaderboardId) => void, onRetry: () => void) {
  const picker = el("div", "lb-picker");
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "Leaderboard category");
  const pickBtns = new Map<LeaderboardId, HTMLButtonElement>();
  for (const b of BOARDS) {
    const btn = button("lb-pick");
    btn.append(icon(b.iconId, "icon-sm"), el("span", "", b.label));
    btn.addEventListener("click", () => {
      onPick(b.id);
    });
    pickBtns.set(b.id, btn);
    picker.append(btn);
  }
  const chase = el("p", "lb-chase");
  const statusEl = el("span", "lb-status");
  const retryBtn = button("btn btn-sm", "Retry");
  retryBtn.addEventListener("click", onRetry);
  const statusBox = el("div", "lb-status-box");
  statusBox.setAttribute("role", "status");
  statusBox.setAttribute("aria-live", "polite");
  statusBox.append(statusEl, retryBtn);
  const podium = el("ol", "lb-podium");
  const list = el("ol", "lb-list");
  const meGap = el("div", "lb-gap", "⋯");
  const meList = el("ol", "lb-list");
  const foot = el("p", "lb-foot");
  for (const n of [chase, statusBox, retryBtn, meGap, meList]) n.hidden = true;
  const sec = el("section", "career-sec lb-board");
  sec.append(picker, chase, statusBox, podium, list, meGap, meList, foot);
  return { sec, pickBtns, chase, statusEl, retryBtn, statusBox, podium, list, meGap, meList, foot };
}

class LeadersController implements CareerLeadersTab {
  private readonly joinDom: ReturnType<typeof buildJoinCard>;
  private readonly youDom: ReturnType<typeof buildYouCard>;
  private readonly bDom: ReturnType<typeof buildBoardDom>;
  private readonly cache = new Map<LeaderboardId, CacheEntry>();
  private readonly unsub: () => void;
  private current: LeaderboardId = "arr";
  private visible = false;
  private editing = false;
  private busy = false;
  private pending: LeaderboardId | null = null;

  constructor(
    panel: HTMLElement,
    private readonly client: LeaderboardClientPort,
    private readonly sync: BoardSyncPort,
    private readonly announce?: (text: string) => void,
  ) {
    this.joinDom = buildJoinCard(
      () => void this.submitHandle(),
      () => {
        this.setEditing(false);
      },
    );
    this.youDom = buildYouCard(
      () => {
        this.setEditing(true);
      },
      () => void this.leaveBoard(),
    );
    this.bDom = buildBoardDom(
      (id) => {
        this.selectBoard(id);
      },
      () => void this.loadBoard(true),
    );
    panel.append(this.joinDom.box, this.youDom.box, this.bDom.sec);
    this.unsub = this.sync.onSync((res) => {
      if (res.ranks) this.paintRanks(res.ranks);
      if (this.visible) void this.loadBoard(true);
    });
  }

  show(): void {
    this.visible = true;
    this.paintIdentity();
    this.paintRanks(this.sync.ranks());
    this.paintBoard();
    if (this.client.getIdentity() !== null) void this.sync.sync(true);
    void this.loadBoard(false);
  }
  hide(): void {
    this.visible = false;
  }
  update(): void {
    const prev = this.cache.get(this.current);
    if (this.visible && prev?.data && this.pending === null && Date.now() - prev.at > REFRESH_MS) {
      void this.loadBoard(true);
    }
  }
  reset(): void {
    writeHidden(this.youDom.confirmBox, true);
    if (this.editing) this.setEditing(false);
  }
  destroy(): void {
    this.unsub();
  }
  private selectBoard(id: LeaderboardId): void {
    if (this.current === id) return;
    this.current = id;
    this.paintBoard();
    void this.loadBoard(false);
  }
  private setEditing(on: boolean): void {
    this.editing = on;
    const me = this.client.getIdentity();
    writeText(this.joinDom.title, on ? "Rename handle" : "Join the global leaderboard");
    writeHidden(this.joinDom.intro, on);
    writeText(this.joinDom.goBtn, on ? "Save" : "Join");
    writeHidden(this.joinDom.cancelBtn, !on);
    writeText(this.joinDom.errEl, "");
    writeAttr(this.joinDom.input, "aria-invalid", null);
    if (on && me) this.joinDom.input.value = me.name;
    this.paintIdentity();
    if (on) this.joinDom.input.focus();
  }
  private paintIdentity(): void {
    const me = this.client.getIdentity();
    writeHidden(this.joinDom.box, me !== null && !this.editing);
    writeHidden(this.youDom.box, me === null || this.editing);
    if (me) writeText(this.youDom.nameEl, me.name);
  }
  private paintRanks(ranks: BoardRanksView | null): void {
    for (const c of this.youDom.chips) {
      const r = ranks?.[c.id].rank ?? null;
      writeText(c.num, r !== null ? `#${formatNumber(r)}` : "—");
      writeClass(c.li, "is-top", r !== null && r <= 3);
    }
  }
  private showStatus(text: string, retry: boolean): void {
    writeText(this.bDom.statusEl, text);
    writeHidden(this.bDom.statusBox, text === "");
    writeHidden(this.bDom.retryBtn, !retry);
  }
  private paintBoard(): void {
    const spec = SPEC_MAP.get(this.current) ?? BOARDS[0];
    if (!spec) return;
    for (const [id, btn] of this.bDom.pickBtns) {
      writeAttr(btn, "aria-pressed", String(id === this.current));
    }
    for (const list of [this.bDom.podium, this.bDom.list, this.bDom.meList]) list.replaceChildren();
    for (const n of [this.bDom.meGap, this.bDom.meList, this.bDom.chase]) writeHidden(n, true);
    const e = this.cache.get(this.current);
    if (!e) return;
    if (e.error !== undefined && e.data === undefined) {
      this.showStatus(leaderboardErrorText(e.error), true);
      writeText(this.bDom.foot, "");
      return;
    }
    if (e.data) this.paintRows(spec, e.data, e.error);
  }
  private paintRows(spec: BoardSpec, data: BoardResponseView, stale?: string): void {
    const meName = data.me?.name ?? this.client.getIdentity()?.name ?? null;
    if (data.rows.length === 0) this.showStatus(`No entries yet. ${spec.empty}`, false);
    else if (stale !== undefined) this.showStatus("Offline — showing cached board.", true);
    else this.showStatus("", false);
    for (const r of data.rows) {
      const pod = r.rank <= 3;
      const box = pod ? this.bDom.podium : this.bDom.list;
      box.append(renderLeaderRow(spec, r, meName !== null && r.name === meName, pod));
    }
    writeHidden(this.bDom.podium, this.bDom.podium.childElementCount === 0);
    writeHidden(this.bDom.list, this.bDom.list.childElementCount === 0);
    if (data.me?.rank != null && data.me.v != null && !data.rows.some((r) => r.name === meName)) {
      writeHidden(this.bDom.meGap, false);
      writeHidden(this.bDom.meList, false);
      const { rank, name, v, v2, ending } = data.me;
      const meRow = { rank, name, v, v2: v2 ?? null, ending: ending ?? null };
      this.bDom.meList.append(renderLeaderRow(spec, meRow, true, false));
    }
    const chase = computeChase(spec, data.rows, data.me, this.client.getIdentity() !== null);
    writeText(this.bDom.chase, chase);
    writeHidden(this.bDom.chase, chase === "");
    const unit = data.total === 1 ? "dev" : "devs";
    writeText(this.bDom.foot, `${formatNumber(data.total)} ${unit} ranked.`);
  }
  private async loadBoard(force: boolean): Promise<void> {
    const id = this.current;
    const prev = this.cache.get(id);
    if ((!force && prev?.data && Date.now() - prev.at < CACHE_MS) || this.pending === id) return;
    this.pending = id;
    if (!prev?.data) this.showStatus("Loading leaderboard…", false);
    const res = await this.client.fetchBoard(id, 50);
    if (this.pending === id) this.pending = null;
    const at = Date.now();
    if (res.ok) this.cache.set(id, { data: res.value, at });
    else if (prev?.data)
      this.cache.set(id, { data: prev.data, error: res.error.code, at: prev.at });
    else this.cache.set(id, { error: res.error.code, at });
    if (id === this.current) this.paintBoard();
  }
  private async submitHandle(): Promise<void> {
    if (this.busy) return;
    const handle = validateBoardHandle(this.joinDom.input.value);
    if (handle === null) {
      writeText(this.joinDom.errEl, leaderboardErrorText("bad_name"));
      writeAttr(this.joinDom.input, "aria-invalid", "true");
      this.joinDom.input.focus();
      return;
    }
    this.busy = true;
    writeText(this.joinDom.goBtn, "Saving…");
    writeText(this.joinDom.errEl, "");
    writeAttr(this.joinDom.input, "aria-invalid", null);
    const scores = this.sync.currentScores();
    const res = this.editing
      ? await this.client.rename(handle, scores)
      : await this.client.join(handle, scores);
    this.busy = false;
    writeText(this.joinDom.goBtn, this.editing ? "Save" : "Join");
    if (!res.ok) {
      writeText(this.joinDom.errEl, leaderboardErrorText(res.error.code));
      writeAttr(this.joinDom.input, "aria-invalid", "true");
      this.joinDom.input.focus();
      return;
    }
    if (res.value.ranks) {
      this.sync.setRanks(res.value.ranks);
      this.paintRanks(res.value.ranks);
    }
    const msg = this.editing ? `Renamed to ${res.value.name}.` : `Joined as ${res.value.name}.`;
    this.editing = false;
    this.paintIdentity();
    this.announce?.(msg);
    void this.loadBoard(true);
  }
  private async leaveBoard(): Promise<void> {
    const res = await this.client.leave();
    if (!res.ok) {
      this.announce?.(leaderboardErrorText(res.error.code));
      return;
    }
    writeHidden(this.youDom.confirmBox, true);
    this.sync.setRanks(null);
    this.paintIdentity();
    this.joinDom.input.value = "";
    this.announce?.("Left the global leaderboard.");
    void this.loadBoard(true);
  }
}

/** Creates the opt-in Global Leaderboard tab inside `panel`. */
export function createCareerLeadersTab(
  panel: HTMLElement,
  options: {
    readonly client: LeaderboardClientPort;
    readonly sync: BoardSyncPort;
    readonly announce?: ((text: string) => void) | undefined;
  },
): CareerLeadersTab {
  return new LeadersController(panel, options.client, options.sync, options.announce);
}
