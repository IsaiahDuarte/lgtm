/**
 * The set of per-event takeover panes and the switch that shows exactly one of them. Panes are built
 * once and only updated while visible, so an idle takeover does zero DOM work.
 */
import type { MergeConflictSide, PerkId } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { writeHidden } from "./dom";
import type { ResolutionSummary } from "./incident-model";
import { createAuditPane } from "./takeover-audit";
import { createBossPane } from "./takeover-boss";
import { createConflictPane } from "./takeover-conflict";
import { createFinalePane } from "./takeover-finale";
import { createIncidentPane } from "./takeover-incident";
import { createJobHopPane } from "./takeover-jobhop";
import type { HostTakeoverKind } from "./takeover-model";
import { createRewritePane } from "./takeover-rewrite";
import type { CodeLineRenderer } from "./takeover-types";
import type { UiContext } from "./view";

export interface PaneLocal {
  readonly selectedPerkId: PerkId | null;
  readonly result: ResolutionSummary | null;
}

export interface TakeoverPanes {
  readonly elements: readonly HTMLElement[];
  show(
    kind: HostTakeoverKind | "result",
    state: GameState,
    events: readonly DomainEvent[],
    local: PaneLocal,
  ): void;
  destroy(): void;
}

interface PaneSet {
  readonly incident: ReturnType<typeof createIncidentPane>;
  readonly boss: ReturnType<typeof createBossPane>;
  readonly audit: ReturnType<typeof createAuditPane>;
  readonly conflict: ReturnType<typeof createConflictPane>;
  readonly rewrite: ReturnType<typeof createRewritePane>;
  readonly jobhop: ReturnType<typeof createJobHopPane>;
  readonly finale: ReturnType<typeof createFinalePane>;
}

function updateActivePane(
  panes: PaneSet,
  kind: HostTakeoverKind | "result",
  state: GameState,
  events: readonly DomainEvent[],
  local: PaneLocal,
): void {
  if (kind === "incident" || kind === "result") {
    panes.incident.showResult(kind === "result" ? local.result : null);
    if (kind === "incident") panes.incident.update(state);
    return;
  }
  if (kind === "jobhop") panes.jobhop.update(state, local.selectedPerkId);
  else if (kind === "boss") panes.boss.update(state, events);
  else if (kind === "audit") panes.audit.update(state, events);
  else if (kind === "conflict") panes.conflict.update(state, events);
  else if (kind === "rewrite") panes.rewrite.update(state, events);
  else panes.finale.update(state, events);
}

function paneElements(set: PaneSet): readonly HTMLElement[] {
  return [
    set.incident.element,
    set.boss.element,
    set.audit.element,
    set.conflict.element,
    set.rewrite.element,
    set.jobhop.element,
    set.finale.element,
  ];
}

/** Builds every pane; `onSelectPerk` stores the job-hop perk choice in the host. */
export function createTakeoverPanes(
  ctx: UiContext,
  renderCode: CodeLineRenderer,
  onSelectPerk: (id: PerkId) => void,
  onResolveConflict: (choice: MergeConflictSide) => void,
): TakeoverPanes {
  const set: PaneSet = {
    incident: createIncidentPane(ctx),
    boss: createBossPane(),
    audit: createAuditPane(ctx, renderCode),
    conflict: createConflictPane(renderCode, onResolveConflict),
    rewrite: createRewritePane(ctx),
    jobhop: createJobHopPane(onSelectPerk),
    finale: createFinalePane(),
  };
  const byKind: Readonly<Record<HostTakeoverKind | "result", HTMLElement>> = {
    incident: set.incident.element,
    result: set.incident.element,
    boss: set.boss.element,
    audit: set.audit.element,
    conflict: set.conflict.element,
    rewrite: set.rewrite.element,
    jobhop: set.jobhop.element,
    finale: set.finale.element,
  };
  const elements = paneElements(set);
  return {
    elements,
    show(kind, state, events, local) {
      for (const element of elements) writeHidden(element, element !== byKind[kind]);
      updateActivePane(set, kind, state, events, local);
    },
    destroy() {
      set.audit.destroy?.();
    },
  };
}
