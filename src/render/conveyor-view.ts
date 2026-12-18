/**
 * CI → Review → Merge → Deploy → Prod conveyor (`div.conveyor`, bottom of the editor): one focused PR
 * stub riding a 4-segment track (`+N` for the rest), a one-shot warning pulse + 1-tap Fix CTA when it
 * bounces, and on `PrStageEntered` prod a ship flash at the Prod station plus a `+N users` burst that
 * floats toward the header `$/min`. Hosts the Product Preview at its right end. Guarded writes only.
 */
import type { Command } from "../core/commands";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeClass, writeHidden, writeStyle, writeText } from "./dom";
import { CONVEYOR_STATIONS, PROD_STATION, buildConveyor } from "./conveyor-model";
import type { ConveyorModel } from "./conveyor-model";
import type { ShippedPr } from "./pr-strip-model";
import { compactCount } from "./objective-model";

/** How long the ship flash and burst last. */
const SHIP_FLASH_MS = 1200;

export interface ConveyorParts {
  readonly root: HTMLDivElement;
  readonly track: HTMLDivElement;
  readonly stations: readonly HTMLLIElement[];
  readonly fill: HTMLSpanElement;
  readonly stub: HTMLSpanElement;
  readonly stubLabel: HTMLSpanElement;
  readonly more: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly cta: HTMLButtonElement;
}

function buildStations(): HTMLLIElement[] {
  return CONVEYOR_STATIONS.map((name, index) => {
    const item = el("li", "cv-station");
    const node = el("i", "cv-node");
    if (index === PROD_STATION) node.append(icon("rocket", "icon-xs"));
    item.append(node, el("span", "cv-lbl", name));
    return item;
  });
}

/** Builds the conveyor DOM; `onCta` runs the stub's Fix / Retry / advance command. */
export function buildConveyorParts(onCta: () => void, preview: HTMLElement): ConveyorParts {
  const root = el("div", "conveyor");
  root.setAttribute("role", "group");
  const track = el("div", "cv-track");
  track.setAttribute("aria-hidden", "true");
  const list = el("ol", "cv-stations");
  const stations = buildStations();
  list.append(...stations);
  const fill = el("span", "cv-fill");
  const stub = el("span", "cv-stub");
  const stubLabel = el("span", "num");
  stub.append(icon("pr-card", "icon-xs cv-stub-ico"), stubLabel, icon("x", "icon-xs cv-stub-x"));
  const more = el("span", "cv-more num");
  track.append(fill, list, stub);
  const status = el("span", "cv-status");
  status.setAttribute("aria-hidden", "true");
  const cta = button("tactile-btn tactile-sm tactile-danger cv-cta");
  cta.addEventListener("click", onCta);
  root.append(track, more, status, cta, preview);
  return { root, track, stations, fill, stub, stubLabel, more, status, cta };
}

function stationState(index: number, model: ConveyorModel): string {
  const stub = model.stub;
  if (stub === null) return "todo";
  if (index < stub.station) return "done";
  return index === stub.station ? "now" : "todo";
}

/** Writes the model (guarded): station states, stub position + state, `+N`, status and CTA. */
export function renderConveyor(parts: ConveyorParts, model: ConveyorModel): void {
  const stub = model.stub;
  writeAttr(parts.root, "aria-label", model.ariaLabel);
  writeAttr(parts.root, "data-idle", stub === null ? "true" : null);
  parts.stations.forEach((station, index) => {
    writeAttr(station, "data-state", stationState(index, model));
  });
  writeHidden(parts.stub, stub === null);
  const at = stub ? Math.min(PROD_STATION, stub.station + stub.progress01 * 0.5) : 0;
  writeStyle(parts.track, "--at", (at / PROD_STATION).toFixed(4));
  writeAttr(parts.stub, "data-state", stub?.state ?? null);
  writeText(parts.stubLabel, stub?.label ?? "");
  writeHidden(parts.more, model.extraCount === 0);
  writeText(parts.more, `+${String(model.extraCount)}`);
  writeText(parts.status, model.status);
  writeHidden(parts.cta, model.cta === null);
  writeText(parts.cta, model.cta?.label ?? "");
  const n = stub?.label ?? "";
  writeAttr(parts.cta, "aria-label", model.cta ? `${model.cta.label} PR ${n}` : null);
}

/** Floats `+N users` from the Prod station toward `target` (fades in place under reduced motion). */
export function spawnUserBurst(
  from: Element,
  target: Element | null,
  usersGained: number,
  active?: Map<HTMLElement, ReturnType<typeof setTimeout>>,
): void {
  const start = from.getBoundingClientRect();
  if (start.width === 0 && start.height === 0) return;
  const end = target?.getBoundingClientRect();
  const burst = el("span", "cv-burst num");
  burst.setAttribute("aria-hidden", "true");
  burst.append(icon("users", "icon-xs"), el("span", "", `+${compactCount(usersGained)}`));
  const x = start.left + start.width / 2;
  const y = start.top;
  writeStyle(burst, "left", `${x.toFixed(1)}px`);
  writeStyle(burst, "top", `${y.toFixed(1)}px`);
  const dx = end ? end.left + end.width / 2 - x : 0;
  const dy = end ? end.top + end.height / 2 - y : -40;
  writeStyle(burst, "--dx", `${dx.toFixed(1)}px`);
  writeStyle(burst, "--dy", `${dy.toFixed(1)}px`);
  document.body.append(burst);
  const timer = setTimeout(() => {
    active?.delete(burst);
    burst.remove();
  }, SHIP_FLASH_MS);
  active?.set(burst, timer);
}

export interface ConveyorView {
  readonly element: HTMLDivElement;
  update(state: GameState, events: readonly DomainEvent[], shipped: ShippedPr | null): void;
  destroy(): void;
}

function shippedUsers(events: readonly DomainEvent[]): number | null {
  if (!events.some((event) => event.type === "PrStageEntered" && event.stage === "prod"))
    return null;
  let total = 0;
  for (const event of events) if (event.type === "TicketShipped") total += event.usersGained;
  return total;
}

/** Creates the conveyor; `rateTarget` is the header `$/min` the user burst flies toward. */
export function createConveyor(
  dispatch: (command: Command) => void,
  preview: HTMLElement,
  rateTarget: () => Element | null,
): ConveyorView {
  let model: ConveyorModel | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  const bursts = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const parts = buildConveyorParts(() => {
    if (model?.cta) dispatch(model.cta.command);
  }, preview);
  const flash = (usersGained: number): void => {
    writeClass(parts.root, "is-shipping", true);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      writeClass(parts.root, "is-shipping", false);
    }, SHIP_FLASH_MS);
    const prod = parts.stations[PROD_STATION];
    if (prod && usersGained > 0) spawnUserBurst(prod, rateTarget(), usersGained, bursts);
  };
  return {
    element: parts.root,
    update(state, events, shipped) {
      model = buildConveyor(state, shipped);
      renderConveyor(parts, model);
      const users = shippedUsers(events);
      if (users !== null) flash(users);
    },
    destroy() {
      clearTimeout(flashTimer);
      for (const [node, timer] of bursts) {
        clearTimeout(timer);
        node.remove();
      }
      bursts.clear();
      parts.root.remove();
    },
  };
}
