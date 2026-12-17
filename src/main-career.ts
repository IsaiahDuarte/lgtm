/**
 * Cross-slot CareerRecords persistence, opt-in global Leaderboard client + background sync,
 * and CareerModal wiring for the composition root (`src/main.ts`).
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
import { createCareerModal } from "./ui/career-modal";
import type { CareerModalView, CareerTabId } from "./ui/career-modal";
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

/** Dependencies for wiring offline CareerRecords + global Leaderboard sync + CareerModal. */
export interface CareerSubsystemDeps {
  readonly uiCtx: UiContext;
  readonly shell: GameShell;
  readonly clock: Clock;
  readonly backing: StorageLike | null;
  readonly debugParams: DebugParams;
  readonly announce: (text: string) => void;
  readonly pushToast: (toast: ToastItem) => void;
}

/** Composition-root handle for Career modal, offline records, and leaderboard sync. */
export interface CareerSubsystem extends UiView {
  readonly modal: CareerModalView;
  readonly boardSync: BoardSync;
  open(opener?: HTMLElement | null, tab?: CareerTabId): void;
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
  modal: CareerModalView,
  state: GameState,
  events: readonly DomainEvent[],
): void {
  if (events.length === 0) return;
  const ending = events.some((ev) => ev.type === "EndingReached");
  if (ending || events.some((ev) => RECORD_EVENT_TYPES.has(ev.type))) {
    holder.fold(state, ending);
  }
  boardSync.onEvents(events);
  if (ending && !modal.isOpen()) modal.open(null, "endings");
}

/** Wires offline CareerRecords, opt-in LeaderboardClient + BoardSync, and CareerModal. */
export function createCareerSubsystem(deps: CareerSubsystemDeps): CareerSubsystem {
  const holder = createRecordsHolder(deps.backing, deps.clock);
  const { client, boardSync } = createLeaderboardPair(deps);
  const modal = createCareerModal(deps.uiCtx, {
    getRecords: () => holder.get(),
    onMarkPbsSeen: () => {
      holder.markSeen();
    },
    leaderboard: { client, sync: boardSync },
    announce: deps.announce,
  });

  return {
    element: modal.element,
    modal,
    boardSync,
    open(opener = null, tab = "badges") {
      holder.fold(deps.shell.getState(), false);
      modal.open(opener, tab);
    },
    hasUnread: () => modal.unseenCount() > 0,
    start() {
      holder.fold(deps.shell.getState(), false);
      boardSync.start();
    },
    update(state, events) {
      handleCareerEvents(holder, boardSync, modal, state, events);
      modal.update(state, events);
    },
    destroy() {
      boardSync.stop();
      modal.destroy();
    },
  };
}
