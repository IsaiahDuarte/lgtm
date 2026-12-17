/** Keyed, pooled reconciliation of `ol.hunks` rows: rebuild only rows whose signature changed. */
import type { EditorRow } from "./editor-model";
import { rowListSignature } from "./editor-model";

/** A live row: its `<li>`, the signature it was built for, and optional per-frame guarded updates. */
export interface RowView {
  readonly element: HTMLLIElement;
  readonly signature: string;
  /** Guarded-write refresh for rows whose content moves without a rebuild (streaming lines). */
  readonly update?: (row: EditorRow) => void;
  /** Clears timers / listeners owned by the row. */
  readonly destroy?: () => void;
}

/** Builds a fresh RowView for a row model. */
export type RowBuilder = (row: EditorRow) => RowView;

/** Pool handle returned by `createKeyedList`. */
export interface KeyedList {
  /** Applies a row list; returns true when the structure changed. */
  sync(rows: readonly EditorRow[]): boolean;
  /** Live view for a key, if any. */
  get(key: string): RowView | undefined;
  /** Destroys every row (used on view destroy). */
  clear(): void;
}

function disposeRow(view: RowView): void {
  view.destroy?.();
  view.element.remove();
}

function placeInOrder(host: HTMLOListElement, ordered: readonly RowView[]): void {
  let cursor = host.firstElementChild;
  for (const view of ordered) {
    if (view.element === cursor) {
      cursor = cursor.nextElementSibling;
      continue;
    }
    host.insertBefore(view.element, cursor);
  }
}

class PooledRowList implements KeyedList {
  private views = new Map<string, RowView>();
  private lastSignature: string | null = null;

  constructor(
    private readonly host: HTMLOListElement,
    private readonly build: RowBuilder,
  ) {}

  sync(rows: readonly EditorRow[]): boolean {
    const signature = rowListSignature(rows);
    if (signature === this.lastSignature) {
      for (const row of rows) this.views.get(row.key)?.update?.(row);
      return false;
    }
    this.lastSignature = signature;
    this.rebuild(rows);
    return true;
  }

  get(key: string): RowView | undefined {
    return this.views.get(key);
  }

  clear(): void {
    for (const view of this.views.values()) disposeRow(view);
    this.views = new Map();
    this.lastSignature = null;
  }

  private rebuild(rows: readonly EditorRow[]): void {
    const next = new Map<string, RowView>();
    const ordered: RowView[] = [];
    for (const row of rows) {
      const view = this.reuseOrBuild(row);
      view.update?.(row);
      next.set(row.key, view);
      ordered.push(view);
    }
    for (const [key, view] of this.views) {
      if (!next.has(key)) disposeRow(view);
    }
    this.views = next;
    placeInOrder(this.host, ordered);
  }

  private reuseOrBuild(row: EditorRow): RowView {
    const existing = this.views.get(row.key);
    if (existing?.signature === row.signature) return existing;
    const built = this.build(row);
    if (existing) disposeRow(existing);
    return built;
  }
}

/** Creates a pooled keyed list bound to `host`. */
export function createKeyedList(host: HTMLOListElement, build: RowBuilder): KeyedList {
  return new PooledRowList(host, build);
}
