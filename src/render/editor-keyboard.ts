/** Desktop shortcuts for the active hunk: L = LGTM, R = Review, C = Looks clean. */
import type { EditorHunk } from "../core/domain-types";
import { shouldIgnoreShortcut } from "./dom";

/** Intents the shortcuts raise for the current active hunk. */
export interface EditorShortcutActions {
  readonly activeHunk: () => EditorHunk | undefined;
  readonly accept: (hunkId: string) => void;
  readonly startReview: (hunkId: string) => void;
  readonly markClean: (hunkId: string) => void;
}

type ShortcutHandler = (hunk: EditorHunk, actions: EditorShortcutActions) => boolean;

const SHORTCUTS: Readonly<Record<string, ShortcutHandler>> = {
  l: (hunk, actions) => {
    if (hunk.status !== "pending") return false;
    actions.accept(hunk.id);
    return true;
  },
  r: (hunk, actions) => {
    if (hunk.status !== "pending") return false;
    actions.startReview(hunk.id);
    return true;
  },
  c: (hunk, actions) => {
    if (hunk.status !== "reviewing") return false;
    actions.markClean(hunk.id);
    return true;
  },
};

/** Listens on `document` for editor shortcuts; returns a detach function. */
export function attachEditorShortcuts(actions: EditorShortcutActions): () => void {
  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    const handler = SHORTCUTS[event.key.toLowerCase()];
    const hunk = actions.activeHunk();
    if (handler === undefined || hunk === undefined) return;
    if (handler(hunk, actions)) event.preventDefault();
  }
  document.addEventListener("keydown", onKeyDown);
  return () => {
    document.removeEventListener("keydown", onKeyDown);
  };
}
