/**
 * Opt-in Global Leaderboard tab (`career-leaders.ts`):
 * Coordinates Join/Rename/Leave state, caching, board tab switching, and sync subscriptions;
 * delegates board/podium/list DOM to `career-leaders-podium.ts` and cards to `career-leaders-dom.ts`.
 */
import type {
  BoardRanksView,
  BoardResponseView,
  BoardSyncPort,
  LeaderboardClientPort,
  LeaderboardId,
} from "./career-leaders-dom";
import {
  BOARDS,
  buildJoinCard,
  buildYouCard,
  leaderboardErrorText,
  SPEC_MAP,
  validateBoardHandle,
} from "./career-leaders-dom";
import { buildBoardDom, paintBoardRows, type LeaderBoardDom } from "./career-leaders-podium";
import { writeAttr, writeClass, writeHidden, writeText } from "./dom";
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

class LeadersController implements CareerLeadersTab {
  private readonly joinDom: ReturnType<typeof buildJoinCard>;
  private readonly youDom: ReturnType<typeof buildYouCard>;
  private readonly bDom: LeaderBoardDom;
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
    panel.append(this.bDom.boards.element, this.joinDom.box, this.youDom.box, this.bDom.sec);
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
    if (this.client.getIdentity() !== null) void this.sync.sync(false);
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
    this.bDom.boards.destroy();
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
    this.bDom.boards.select(this.current, false);
    for (const list of [this.bDom.podium, this.bDom.list, this.bDom.meList]) list.replaceChildren();
    for (const n of [this.bDom.meGap, this.bDom.meList, this.bDom.chase]) writeHidden(n, true);
    const e = this.cache.get(this.current);
    writeHidden(this.bDom.skeleton, e !== undefined || this.pending !== this.current);
    if (!e) return;
    if (e.error !== undefined && e.data === undefined) {
      this.showStatus(leaderboardErrorText(e.error), true);
      writeText(this.bDom.foot, "");
      return;
    }
    if (!e.data) return;
    if (e.data.rows.length === 0) this.showStatus(`No entries yet. ${spec.empty}`, false);
    else if (e.error !== undefined) this.showStatus("Offline — showing cached board.", true);
    else this.showStatus("", false);
    const meName = e.data.me?.name ?? this.client.getIdentity()?.name ?? null;
    paintBoardRows(this.bDom, spec, e.data, meName, this.client.getIdentity() !== null);
  }
  private async loadBoard(force: boolean): Promise<void> {
    const id = this.current;
    const prev = this.cache.get(id);
    if ((!force && prev?.data && Date.now() - prev.at < CACHE_MS) || this.pending === id) return;
    this.pending = id;
    if (!prev?.data) {
      this.showStatus("", false);
      writeHidden(this.bDom.skeleton, false);
    }
    const res = await this.client.fetchBoard(id, 50);
    if (this.pending === id) this.pending = null;
    const at = Date.now();
    if (res.ok) this.cache.set(id, { data: res.value, at });
    else if (prev?.data) {
      this.cache.set(id, { data: prev.data, error: res.error.code, at: prev.at });
    } else this.cache.set(id, { error: res.error.code, at });
    if (id === this.current) this.paintBoard();
  }
  private async submitHandle(): Promise<void> {
    if (this.busy) return;
    const handle = validateBoardHandle(this.joinDom.input.value);
    if (handle === null) {
      this.setHandleError(leaderboardErrorText("bad_name"));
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
      this.setHandleError(leaderboardErrorText(res.error.code, res.error.retryAfter));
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
  private setHandleError(message: string): void {
    writeText(this.joinDom.errEl, message);
    writeAttr(this.joinDom.input, "aria-invalid", "true");
    this.joinDom.input.focus();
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
