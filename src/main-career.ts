/**
 * Cross-slot CareerRecords persistence, opt-in global Leaderboard client + background sync,
 * and inline CareerPanel wiring for the composition root (`src/main.ts`).
 */
import type { DomainEvent } from "./core/events";
import type { GameState } from "./core/state";
import {
  createCareerRecordsStore,
  markPbsSeen,
  recordRunProgress,
} from "./platform/career-records";
import type { CareerRecords } from "./platform/career-records";
import type { Clock } from "./platform/clock";
import { createLeaderboardClient } from "./platform/leaderboard";
import type { StorageLike } from "./platform/storage";
import { createBoardSync } from "./shell/board-sync";
import type { BoardClimbNotice, BoardSync } from "./shell/board-sync";
import type { DebugParams } from "./shell/debug-params";
import type { GameShell } from "./shell/game-loop";
import type { AppNavView } from "./ui/app-nav";
import { createCareerPanel } from "./ui/career-panel";
import type { CareerPanelView, CareerTabId } from "./ui/career-panel";
import type { ToastItem } from "./ui/event-toast-model";
import type { UiContext, UiView } from "./ui/view";

const RECORD_EVENT_TYPES: ReadonlySet<DomainEvent["type"]> = new Set([
  "TicketShipped",
  "BugCaught",
  "IncidentResolved",
  "MilestoneAchieved",
  "ActAdvanced",
  "BossCompleted",
  "EndingReached",
  "JobHopCompleted",
]);

/** Dependencies for wiring offline CareerRecords + global Leaderboard sync + CareerPanel. */
export interface CareerSubsystemDeps {
  readonly uiCtx: UiContext;
  readonly shell: GameShell;
  readonly clock: Clock;
  readonly backing: StorageLike | null;
  readonly debugParams: DebugParams;
  readonly announce: (text: string) => void;
  readonly pushToast: (toast: ToastItem) => void;
}

/** Composition-root handle for the inline Career panel, offline records, and leaderboard sync. */
export interface CareerSubsystem extends UiView {
  readonly panel: CareerPanelView;
  readonly boardSync: BoardSync;
  bindNav(nav: AppNavView): void;
  toggle(opener?: HTMLElement | null): void;
  open(opener?: HTMLElement | null, tab?: CareerTabId): void;
  onShown(): void;
  onHidden(): void;
  backOut(requireFocusWithin?: boolean): boolean;
  hasUnread(): boolean;
  start(): void;
}

interface RecordsHolder {
  get(): CareerRecords;
  fold(state: GameState, recordCompletion: boolean): void;
  markSeen(): void;
}

function isDebugLaunched(params: DebugParams): boolean {
  return params.debugOverlay || params.speedMultiplier !== 1 || params.startAct !== null;
}

function climbToast(notice: BoardClimbNotice): ToastItem {
  return {
    id: `climb:${notice.board}:${String(notice.rank)}`,
    kind: "milestone",
    title: "Leaderboard climb",
    body: notice.message,
    reward: null,
  };
}

function createRecordsHolder(backing: StorageLike | null, clock: Clock): RecordsHolder {
  const store = createCareerRecordsStore({ storage: backing });
  let records: CareerRecords = store.read();
  return {
    get: () => records,
    fold(state, recordCompletion) {
      const snap = recordCompletion
        ? { recordCompletion: true, completedAtMs: clock.nowMs() }
        : undefined;
      const res = recordRunProgress(records, state, snap);
      if (!res.changed) return;
      records = res.records;
      store.write(records);
    },
    markSeen() {
      const next = markPbsSeen(records);
      if (next === records) return;
      records = next;
      store.write(records);
    },
  };
}

function createLeaderboardPair(deps: CareerSubsystemDeps) {
  const client = createLeaderboardClient({
    storage: deps.backing,
    nowMs: () => deps.clock.nowMs(),
  });
  const boardSync = createBoardSync({
    client,
    getState: () => deps.shell.getState(),
    debugUsed: isDebugLaunched(deps.debugParams),
    nowMs: () => deps.clock.nowMs(),
    onClimb: (notice) => {
      deps.pushToast(climbToast(notice));
      deps.announce(notice.message);
    },
  });
  return { client, boardSync };
}

function handleCareerEvents(
  holder: RecordsHolder,
  boardSync: BoardSync,
  state: GameState,
  events: readonly DomainEvent[],
): void {
  if (events.length === 0) return;
  const ending = events.some((ev) => ev.type === "EndingReached");
  if (ending || events.some((ev) => RECORD_EVENT_TYPES.has(ev.type))) {
    holder.fold(state, ending);
  }
  boardSync.onEvents(events);
}

class CareerSubsystemController implements CareerSubsystem {
  readonly element: HTMLElement;
  readonly panel: CareerPanelView;
  readonly boardSync: BoardSync;
  private readonly holder: RecordsHolder;
  private navRef: AppNavView | null = null;

  constructor(private readonly deps: CareerSubsystemDeps) {
    this.holder = createRecordsHolder(deps.backing, deps.clock);
    const { client, boardSync } = createLeaderboardPair(deps);
    this.boardSync = boardSync;
    this.panel = createCareerPanel(deps.uiCtx, {
      getRecords: () => this.holder.get(),
      onMarkPbsSeen: () => {
        this.holder.markSeen();
      },
      onReturnToCode: () => {
        this.navRef?.show("code");
      },
      leaderboard: { client, sync: boardSync },
      announce: deps.announce,
    });
    this.element = this.panel.element;
  }

  bindNav(nav: AppNavView): void {
    this.navRef = nav;
  }
  toggle(opener: HTMLElement | null = null): void {
    this.holder.fold(this.deps.shell.getState(), false);
    this.navRef?.toggle("career", opener);
  }
  open(opener: HTMLElement | null = null, tab?: CareerTabId): void {
    this.holder.fold(this.deps.shell.getState(), false);
    if (tab !== undefined) this.panel.selectTab(tab);
    this.navRef?.show("career", opener);
  }
  onShown(): void {
    this.holder.fold(this.deps.shell.getState(), false);
    this.panel.show();
  }
  onHidden(): void {
    this.panel.hide();
  }
  backOut(requireFocusWithin = false): boolean {
    return this.panel.backOut(requireFocusWithin);
  }
  hasUnread(): boolean {
    return this.panel.unseenCount() > 0;
  }
  start(): void {
    this.holder.fold(this.deps.shell.getState(), false);
    this.boardSync.start();
  }
  update(state: GameState, events: readonly DomainEvent[]): void {
    handleCareerEvents(this.holder, this.boardSync, state, events);
    this.panel.update(state, events);
  }
  destroy(): void {
    this.boardSync.stop();
    this.panel.destroy();
  }
}

/** Wires offline CareerRecords, opt-in LeaderboardClient + BoardSync, and inline CareerPanel. */
export function createCareerSubsystem(deps: CareerSubsystemDeps): CareerSubsystem {
  return new CareerSubsystemController(deps);
}
