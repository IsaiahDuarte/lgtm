/**
 * The set of per-event takeover panes and the switch that shows exactly one of them. Panes are built
 * once and only updated while visible, so an idle takeover does zero DOM work.
 */
import type { PerkId } from "../core/domain-types";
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
import type { TakeoverKind } from "./takeover-model";
import type { CodeLineRenderer } from "./takeover-types";
import type { UiContext } from "./view";

export interface PaneLocal {
  readonly selectedPerkId: PerkId | null;
  readonly result: ResolutionSummary | null;
}

export interface TakeoverPanes {
  readonly elements: readonly HTMLElement[];
  show(
    kind: TakeoverKind | "result",
    state: GameState,
    events: readonly DomainEvent[],
    local: PaneLocal,
  ): void;
  destroy(): void;
}

/** Builds every pane; `onSelectPerk` stores the job-hop perk choice in the host. */
export function createTakeoverPanes(
  ctx: UiContext,
  renderCode: CodeLineRenderer,
  onSelectPerk: (id: PerkId) => void,
): TakeoverPanes {
  const incident = createIncidentPane(ctx);
  const boss = createBossPane();
  const audit = createAuditPane(ctx, renderCode);
  const conflict = createConflictPane(renderCode);
  const jobhop = createJobHopPane(onSelectPerk);
  const finale = createFinalePane();
  const byKind: Readonly<Record<TakeoverKind | "result", HTMLElement>> = {
    incident: incident.element,
    result: incident.element,
    boss: boss.element,
    audit: audit.element,
    conflict: conflict.element,
    jobhop: jobhop.element,
    finale: finale.element,
  };
  const elements = [incident, boss, audit, conflict, jobhop, finale].map((pane) => pane.element);
  return {
    elements,
    show(kind, state, events, local) {
      for (const element of elements) writeHidden(element, element !== byKind[kind]);
      if (kind === "incident" || kind === "result") {
        incident.showResult(kind === "result" ? local.result : null);
        if (kind === "incident") incident.update(state);
      } else if (kind === "jobhop") jobhop.update(state, local.selectedPerkId);
      else if (kind === "boss") boss.update(state, events);
      else if (kind === "audit") audit.update(state, events);
      else if (kind === "conflict") conflict.update(state, events);
      else finale.update(state, events);
    },
    destroy() {
      audit.destroy?.();
    },
  };
}
