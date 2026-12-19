/**
 * Feedback float over the bottom of the editor (`p.editor-float`): ONLY a brief note when an action
 * resolves (bug caught, review clean, auto-scanned, line miss, PR bounced, shipped). It overlays
 * the code (never pushes layout) and holds no standing instructions — the dock says what to do.
 */
import { el, icon, writeAttr, writeHidden, writeText } from "./dom";
import type { StatusNote, StatusTone } from "./review-feedback";

/** Feedback float handle; `update` takes the current transient note (or null to hide it). */
export interface FeedbackFloatView {
  readonly element: HTMLParagraphElement;
  update(note: StatusNote | null): void;
}

const TONE_ICONS: Readonly<Record<StatusTone, string>> = {
  ok: "check",
  warn: "alert",
  info: "eye",
  shipped: "rocket",
};

/** Creates the float (hidden until a note arrives). */
export function createFeedbackFloat(): FeedbackFloatView {
  const element = el("p", "editor-float");
  element.hidden = true;
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "polite");
  const iconSlot = el("span", "editor-float-icon");
  iconSlot.setAttribute("aria-hidden", "true");
  const text = el("span");
  element.append(iconSlot, text);
  let lastIconId: string | null = null;
  return {
    element,
    update(note) {
      writeHidden(element, note === null);
      if (note === null) return;
      writeText(text, note.text);
      writeAttr(element, "data-tone", note.tone);
      const nextIconId = note.iconId ?? TONE_ICONS[note.tone];
      if (nextIconId !== lastIconId) {
        lastIconId = nextIconId;
        iconSlot.replaceChildren(icon(nextIconId, "icon-sm"));
      }
    },
  };
}
