import type { DomainEvent } from "../core/events";
import type { PlaytestEntryDetail, PlaytestEventKind, PlaytestLogEntry } from "./playtest-log";

const SESSION_START_COALESCE_MS = 30_000;

interface CoalescedUpgrade {
  readonly category: string;
  readonly upgradeId: string;
  level: number;
  count: number;
}

/** Callback used by playtest event mappers to append one telemetry row. */
export type PlaytestEntryPusher = (kind: PlaytestEventKind, detail?: PlaytestEntryDetail) => void;

/** Minimal first-milestone timestamps and combo peak tracker read during DomainEvent mapping. */
export interface PlaytestMilestoneFlags {
  readonly firstBuySec: number | null;
  readonly firstShipSec: number | null;
  peakCombo: number;
}

function mapProgressionEvent(
  ev: DomainEvent,
  push: PlaytestEntryPusher,
  flags: PlaytestMilestoneFlags,
): boolean {
  if (ev.type === "UpgradePurchased") {
    if (flags.firstBuySec === null) push("first_buy", { upgradeId: ev.upgradeId });
    push("upgrade_bought", { category: ev.category, upgradeId: ev.upgradeId, level: ev.newLevel });
    return true;
  }
  if (ev.type === "TicketShipped") {
    if (flags.firstShipSec === null) push("first_ship", { ticketId: ev.ticketId });
    push("ticket_shipped", { ticketId: ev.ticketId, escapedBugs: ev.escapedBugCount });
    return true;
  }
  if (ev.type === "IncidentTriggered") {
    push("incident_triggered", {
      incidentId: ev.incidentId,
      bugType: ev.bugType,
      severity: ev.severity,
    });
    return true;
  }
  if (ev.type === "IncidentResolved") {
    push("incident_resolved", {
      incidentId: ev.incidentId,
      resolution: ev.resolution,
      tier: ev.tier,
    });
    return true;
  }
  return false;
}

function mapBossAndStoryEvent(ev: DomainEvent, push: PlaytestEntryPusher): boolean {
  if (ev.type === "BossStarted") {
    push("boss_started", {
      bossId: ev.bossId,
      target: ev.target,
      durationSec: ev.durationSec,
    });
    return true;
  }
  if (ev.type === "BossCompleted") {
    push("boss_result", {
      bossId: ev.bossId,
      victory: ev.victory,
      rewardDollars: ev.rewardDollars,
      rewardXp: ev.rewardXp,
    });
    return true;
  }
  if (ev.type === "LayoffsTriggered") {
    push("layoffs_triggered");
    return true;
  }
  if (ev.type === "JobHopOffered") {
    push("job_hop_offered", { fromAct: ev.fromAct, toAct: ev.toAct });
    return true;
  }
  if (ev.type === "ActAdvanced") {
    push("act_advanced", { from: ev.from, to: ev.to, careerLevel: ev.careerLevel });
    return true;
  }
  return false;
}

function mapBurstEvent(ev: DomainEvent, push: PlaytestEntryPusher): boolean {
  if (ev.type === "GoldenPromptSpawned") {
    push("golden_prompt_spawned", { eventId: ev.eventId });
    return true;
  }
  if (ev.type === "GoldenPromptMissed") {
    push("golden_prompt_missed", { eventId: ev.eventId });
    return true;
  }
  if (ev.type === "GoldenPromptActivated") {
    push("golden_prompt_tapped", { eventId: ev.eventId });
    return true;
  }
  if (ev.type === "FlowStateActivated") {
    push("flow_activated", { durationSec: ev.durationSec });
    return true;
  }
  return false;
}

function mapDopamineEvent(
  ev: DomainEvent,
  flags: PlaytestMilestoneFlags,
  push: PlaytestEntryPusher,
): boolean {
  if (ev.type === "ComboChanged" && !ev.broken && ev.comboCount > flags.peakCombo) {
    flags.peakCombo = ev.comboCount;
    push("combo_peak", { comboCount: ev.comboCount, multiplier: ev.multiplier });
    return true;
  }
  if (ev.type === "HunkCritted") {
    push("hunk_crit", {
      hunkId: ev.hunkId,
      bonusDollars: ev.bonusDollars,
      creditGranted: ev.creditGranted,
      comboCount: ev.comboCount,
    });
    return true;
  }
  if (ev.type === "OneShotLanded") {
    push("one_shot", {
      hunkId: ev.hunkId,
      creditGranted: ev.creditGranted,
      bonusDollars: ev.bonusDollars,
    });
    return true;
  }
  if (ev.type === "ShipJackpot") {
    push("ship_jackpot", {
      ticketId: ev.ticketId,
      multiplier: ev.multiplier,
      bonusDollars: ev.bonusDollars,
    });
    return true;
  }
  return false;
}

function mapReviewAndSwipeEvent(ev: DomainEvent, push: PlaytestEntryPusher): boolean {
  if (ev.type === "HunkAccepted" && ev.viaLgtm) {
    push("swipe_lgtm", { hadBug: ev.hadBug });
    return true;
  }
  if (ev.type === "BugCaught") {
    push("review_catch", { bugType: ev.bugType, source: ev.source });
    return true;
  }
  if (ev.type === "ReviewCompletedClean") {
    push("review_clean");
    return true;
  }
  if (ev.type === "ReviewLineChecked") {
    push("review_steps", {
      hunkId: ev.hunkId,
      reviewedLines: ev.reviewedLines,
      totalLines: ev.totalLines,
    });
    return true;
  }
  return false;
}

function mapV6Event(ev: DomainEvent, push: PlaytestEntryPusher): boolean {
  if (ev.type === "VibeCheckRevealed") {
    push("vibe_check_revealed", { outcome: ev.outcome, multiplier: ev.multiplier });
    return true;
  }
  if (ev.type === "SurgeStarted") {
    push("surge_started", { kind: ev.kind, durationSec: ev.durationSec });
    return true;
  }
  if (ev.type === "RewriteCompleted") {
    push("rewrite_completed", { success: ev.success, stacks: ev.stacks });
    return true;
  }
  if (ev.type === "StickerDropped") {
    push("sticker_dropped", { stickerId: ev.stickerId });
    return true;
  }
  if (ev.type === "AutopilotEnded") {
    push("autopilot_ended", { outcome: ev.outcome, ticketsShipped: ev.ticketsShipped });
    return true;
  }
  return false;
}

/** Maps one core DomainEvent to zero or more playtest telemetry log entries. */
export function mapDomainEventToPlaytest(
  ev: DomainEvent,
  push: PlaytestEntryPusher,
  flags: PlaytestMilestoneFlags,
): boolean {
  return (
    mapProgressionEvent(ev, push, flags) ||
    mapBossAndStoryEvent(ev, push) ||
    mapBurstEvent(ev, push) ||
    mapDopamineEvent(ev, flags, push) ||
    mapReviewAndSwipeEvent(ev, push) ||
    mapV6Event(ev, push)
  );
}

function collectUpgradesInBatch(
  events: readonly DomainEvent[],
): ReadonlyMap<string, CoalescedUpgrade> {
  const byKey = new Map<string, CoalescedUpgrade>();
  for (const ev of events) {
    if (ev.type !== "UpgradePurchased") continue;
    const key = `${ev.category}:${ev.upgradeId}`;
    const existing = byKey.get(key);
    if (existing === undefined) {
      byKey.set(key, {
        category: ev.category,
        upgradeId: ev.upgradeId,
        level: ev.newLevel,
        count: 1,
      });
    } else {
      existing.level = Math.max(existing.level, ev.newLevel);
      existing.count += 1;
    }
  }
  return byKey;
}

/** Maps a single-step DomainEvent batch, coalescing multi-level Buy Max upgrades into 1 row each. */
export function mapDomainEventBatchToPlaytest(
  events: readonly DomainEvent[],
  push: PlaytestEntryPusher,
  flags: PlaytestMilestoneFlags,
): boolean {
  const upgrades = collectUpgradesInBatch(events);
  const emittedUpgrades = new Set<string>();
  let didAppend = false;

  for (const ev of events) {
    if (ev.type === "UpgradePurchased") {
      if (flags.firstBuySec === null) push("first_buy", { upgradeId: ev.upgradeId });
      const key = `${ev.category}:${ev.upgradeId}`;
      if (emittedUpgrades.has(key)) continue;
      emittedUpgrades.add(key);
      const agg = upgrades.get(key);
      if (agg === undefined) continue;
      push("upgrade_bought", {
        category: agg.category,
        upgradeId: agg.upgradeId,
        level: agg.level,
        ...(agg.count > 1 ? { count: agg.count } : {}),
      });
      didAppend = true;
      continue;
    }
    if (mapDomainEventToPlaytest(ev, push, flags)) didAppend = true;
  }
  return didAppend;
}

/** Merges consecutive rapid session_start bursts (e.g. HMR or quick refreshes) into one entry. */
export function mergeRapidSessionStart(
  prev: PlaytestLogEntry | undefined,
  next: PlaytestLogEntry,
): PlaytestLogEntry | null {
  if (prev?.kind !== "session_start" || next.kind !== "session_start") return null;
  if (Math.abs(next.wallMs - prev.wallMs) > SESSION_START_COALESCE_MS) return null;
  if (prev.detail?.["slot"] !== next.detail?.["slot"]) return null;
  if (prev.detail?.["act"] !== next.detail?.["act"]) return null;
  const prevCount = typeof prev.detail?.["reloads"] === "number" ? prev.detail["reloads"] : 1;
  return {
    ...next,
    detail: { ...prev.detail, ...next.detail, reloads: prevCount + 1 },
  };
}
