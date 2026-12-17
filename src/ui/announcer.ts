/**
 * Visually hidden aria-live regions (engineering.md §10). Announcements made in the same frame are
 * coalesced (identical text spoken once), and every flush clears the region first and writes on the
 * next frame so a repeated message ("Eagle Eye! +12 XP" twice) is still read.
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { announcementForEvent } from "./announcements";
import type { Politeness } from "./announcements";
import { el } from "./dom";

export type { Politeness };

export interface Announcer {
  readonly element: HTMLElement;
  announce(text: string, politeness?: Politeness): void;
  destroy(): void;
}

interface LiveRegion {
  readonly node: HTMLElement;
  pending: string[];
  frameId: number | null;
}

function createRegion(politeness: Politeness): LiveRegion {
  const node = el("div", "sr-only");
  node.setAttribute("aria-live", politeness);
  node.setAttribute("aria-atomic", "true");
  node.setAttribute("aria-relevant", "additions text");
  return { node, pending: [], frameId: null };
}

function flush(region: LiveRegion): void {
  region.frameId = null;
  region.node.textContent = region.pending.join(" ");
  region.pending = [];
}

function queue(region: LiveRegion, text: string): void {
  if (!region.pending.includes(text)) region.pending.push(text);
  if (region.frameId !== null) return;
  region.node.textContent = "";
  region.frameId = requestAnimationFrame(() => {
    flush(region);
  });
}

/** Creates the polite + assertive live regions; mount `element` once near the end of `<body>`. */
export function createAnnouncer(): Announcer {
  const element = el("div", "announcer");
  const regions: Readonly<Record<Politeness, LiveRegion>> = {
    polite: createRegion("polite"),
    assertive: createRegion("assertive"),
  };
  element.append(regions.polite.node, regions.assertive.node);

  return {
    element,
    announce(text, politeness = "polite") {
      const trimmed = text.trim();
      if (trimmed) queue(regions[politeness], trimmed);
    },
    destroy() {
      for (const region of [regions.polite, regions.assertive]) {
        if (region.frameId !== null) cancelAnimationFrame(region.frameId);
        region.frameId = null;
      }
      element.remove();
    },
  };
}

/** Speaks every announceable event from one update (identical texts in a frame coalesce). */
export function announceEvents(
  announcer: Announcer,
  state: GameState,
  events: readonly DomainEvent[],
): void {
  for (const event of events) {
    const announcement = announcementForEvent(event, state);
    if (announcement) announcer.announce(announcement.text, announcement.politeness);
  }
}
