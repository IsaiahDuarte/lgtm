/**
 * Event takeover host (`section.takeover`, mounted in the editor): while an incident, boss, The
 * Audit, a merge conflict, The Rewrite, the job-hop offer or The PR finale is live, it fills the editor region
 * (the header stays) with that event's `.band-*` top bar (TAKEOVER_VISUALS icon + title + timer),
 * a big timer bar and the event's pane, and hands the Clicker Dock its action buttons through
 * `dock()`. Owns the small local state the panes need (picked perk, "Stay" on the offer, the
 * post-incident result card). Sets `data-takeover` on the app so CSS hides the normal stage.
 */
import type { PerkId } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { findIncidentResolved, resolutionSummary } from "./incident-model";
import type { ResolutionSummary } from "./incident-model";
import { RESULT_DOCK, takeoverDock } from "./takeover-actions";
import type { TakeoverDockSpec, TakeoverEffect } from "./takeover-actions";
import { minigameEyebrow, pickTakeover, takeoverBand } from "./takeover-model";
import type { HostTakeoverKind, TakeoverBand } from "./takeover-model";
import { createTakeoverPanes } from "./takeover-panes";
import type { TakeoverPanes } from "./takeover-panes";
import type { CodeLineRenderer, TakeoverDock, TakeoverOffer } from "./takeover-types";
import type { UiContext, UiView } from "./view";

/** How long the MTTR result card stays before the editor comes back on its own. */
const RESULT_MS = 4000;

type HostKind = HostTakeoverKind | "result";

export interface TakeoverHostOptions {
  /** The `.app` playfield: receives `data-takeover` so CSS hides the normal stage. */
  readonly app: HTMLElement;
  readonly renderCode: CodeLineRenderer;
}

export interface TakeoverHostView extends UiView {
  dock(): TakeoverDock | null;
  offer(): TakeoverOffer | null;
  /** Era 3: the org map's conflict tile opens the deferred merge conflict now. */
  openConflict(): void;
}

const RESULT_BAND: TakeoverBand = {
  bandClass: "band-incident",
  iconId: "incident-siren",
  title: "Incident resolved",
  timer: "",
  timerCaption: "",
  ratio: null,
  spokenTimer: "",
};

interface BandParts {
  readonly band: HTMLElement;
  readonly glyph: HTMLSpanElement;
  readonly eyebrow: HTMLSpanElement;
  readonly title: HTMLHeadingElement;
  readonly timer: HTMLSpanElement;
  readonly caption: HTMLSpanElement;
  readonly clock: HTMLSpanElement;
  readonly bar: HTMLDivElement;
}

function buildBand(): BandParts {
  const band = el("header", "takeover-band");
  const glyph = el("span", "takeover-glyph");
  const title = el("h2", "takeover-title");
  title.id = "takeover-title";
  title.tabIndex = -1;
  const eyebrow = el("span", "takeover-eyebrow");
  eyebrow.hidden = true;
  const heading = el("div", "takeover-heading");
  heading.append(eyebrow, title);
  const timer = el("span", "takeover-timer num");
  const caption = el("span", "takeover-caption");
  const clock = el("span", "takeover-clock");
  timer.append(caption, clock);
  band.append(glyph, heading, timer);
  const bar = el("div", "takeover-timer-bar");
  bar.setAttribute("aria-hidden", "true");
  return { band, glyph, eyebrow, title, timer, caption, clock, bar };
}

function renderBand(parts: BandParts, band: TakeoverBand): void {
  writeAttr(parts.band, "class", `takeover-band ${band.bandClass}`);
  if (parts.glyph.dataset["icon"] !== band.iconId) {
    parts.glyph.dataset["icon"] = band.iconId;
    parts.glyph.replaceChildren(icon(band.iconId));
  }
  writeText(parts.title, band.title);
  writeHidden(parts.timer, band.timer === "");
  writeText(parts.caption, band.timerCaption);
  writeText(parts.clock, band.timer);
  writeAttr(parts.timer, "aria-label", band.spokenTimer || null);
  writeHidden(parts.bar, band.ratio === null);
  writeStyle(parts.bar, "--p", (band.ratio ?? 0).toFixed(3));
}

class TakeoverHost {
  readonly element = el("section", "takeover");
  private readonly band = buildBand();
  private readonly panes: TakeoverPanes;
  private kind: HostKind | null = null;
  private state: GameState | null = null;
  /** False until the first frame: a takeover restored from a save never steals boot focus. */
  private hasRendered = false;
  private selectedPerkId: PerkId | null = null;
  private dismissedOfferAt: number | null = null;
  private result: ResolutionSummary | null = null;
  private resultTimer: number | undefined;
  private openedConflictId: string | null = null;

  constructor(
    private readonly ctx: UiContext,
    private readonly options: TakeoverHostOptions,
  ) {
    this.element.hidden = true;
    this.element.setAttribute("aria-labelledby", this.band.title.id);
    this.panes = createTakeoverPanes(
      ctx,
      options.renderCode,
      (id) => {
        this.selectedPerkId = id;
      },
      (choice) => {
        this.ctx.dispatch({ type: "ResolveMergeConflict", choice });
      },
    );
    const body = el("div", "takeover-body");
    body.append(...this.panes.elements);
    this.element.append(this.band.band, this.band.bar, body);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    this.state = state;
    this.recordResult(events);
    const offer = state.jobHopOffer;
    const isDismissed = offer?.offeredAtSec === this.dismissedOfferAt;
    if (offer !== null && !offer.perkChoices.some((id) => id === this.selectedPerkId)) {
      this.selectedPerkId = offer.perkChoices[0] ?? null;
    }
    const picked = pickTakeover(state, isDismissed, this.openedConflictId);
    const next = picked ?? (this.result ? "result" : null);
    this.render(state, events, next);
  }

  dock(): TakeoverDock | null {
    const { kind, state } = this;
    if (kind === null || state === null) return null;
    const spec: TakeoverDockSpec =
      kind === "result"
        ? RESULT_DOCK
        : takeoverDock(state, kind, { selectedPerkId: this.selectedPerkId });
    return {
      kind,
      status: spec.status,
      actions: spec.actions.map((item) => ({
        ...item,
        run: () => {
          this.apply(item.effect);
        },
      })),
    };
  }

  openConflict(): void {
    this.openedConflictId = this.state?.mergeConflict?.id ?? null;
  }

  offer(): TakeoverOffer | null {
    const offer = this.state?.jobHopOffer ?? null;
    if (offer?.offeredAtSec !== this.dismissedOfferAt || this.kind !== null) {
      return null;
    }
    return {
      label: "Sprout offer letter · Open",
      run: () => {
        this.dismissedOfferAt = null;
      },
    };
  }

  destroy(): void {
    window.clearTimeout(this.resultTimer);
    this.panes.destroy();
    this.options.app.removeAttribute("data-takeover");
    this.options.app.removeAttribute("data-minigame");
    this.element.remove();
  }

  private incidentPhase: string | null = null;

  private render(state: GameState, events: readonly DomainEvent[], next: HostKind | null): void {
    const prevPhase = this.incidentPhase;
    const nextPhase =
      state.events.activeEvent?.kind === "incident" ? state.events.activeEvent.phase : null;
    this.incidentPhase = nextPhase;
    const switched = this.kind !== next && next !== null && this.hasRendered;
    const triageDone = prevPhase === "triage" && nextPhase === "choose_resolution";
    this.hasRendered = true;
    this.kind = next;
    writeHidden(this.element, next === null);
    writeAttr(this.options.app, "data-takeover", next);
    writeAttr(this.element, "data-kind", next);
    const eyebrow = next === null ? null : minigameEyebrow(next);
    writeAttr(this.options.app, "data-minigame", eyebrow === null ? null : "true");
    writeHidden(this.band.eyebrow, eyebrow === null);
    writeText(this.band.eyebrow, eyebrow ?? "");
    if (next === null) return;
    const band = next === "result" ? RESULT_BAND : takeoverBand(state, next);
    if (band) renderBand(this.band, band);
    this.panes.show(next, state, events, {
      selectedPerkId: this.selectedPerkId,
      result: this.result,
    });
    if (switched || triageDone) this.focusTitle();
  }

  /** Moves focus into the takeover only when it was on the playfield (never out of a dialog). */
  private focusTitle(): void {
    const active = document.activeElement;
    const isPlayfield =
      active === null || active === document.body || this.options.app.contains(active);
    if (isPlayfield) this.band.title.focus({ preventScroll: true });
  }

  private recordResult(events: readonly DomainEvent[]): void {
    const resolved = findIncidentResolved(events);
    if (resolved === null) return;
    this.result = resolutionSummary(resolved);
    window.clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => {
      this.result = null;
    }, RESULT_MS);
  }

  private apply(effect: TakeoverEffect): void {
    const offer = this.state?.jobHopOffer ?? null;
    switch (effect.kind) {
      case "command":
        this.ctx.dispatch(effect.command);
        return;
      case "stay":
        this.dismissedOfferAt = offer?.offeredAtSec ?? null;
        return;
      case "accept-offer":
        if (this.selectedPerkId !== null)
          this.ctx.dispatch({ type: "JobHop", perkId: this.selectedPerkId });
        return;
      case "close-result":
        window.clearTimeout(this.resultTimer);
        this.result = null;
        return;
    }
  }
}

/** Creates the takeover host; mount `element` in the editor's takeover slot. */
export function createTakeoverHost(ctx: UiContext, options: TakeoverHostOptions): TakeoverHostView {
  const host = new TakeoverHost(ctx, options);
  return {
    element: host.element,
    update: (state, events) => {
      host.update(state, events);
    },
    dock: () => host.dock(),
    offer: () => host.offer(),
    openConflict: () => {
      host.openConflict();
    },
    destroy: () => {
      host.destroy();
    },
  };
}
