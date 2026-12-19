/**
 * Pure, DOM-free presentation helpers for editor hunks: file paths, diffstats, pseudo commit hashes,
 * ticket/model labels and the manual-commit rule. Kept separate from the views so they run in Vitest (node).
 */
import { brandedName } from "../core/content/brand";
import { ALL_HUNK_TEMPLATES, ALL_TICKETS, getModelDef } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import { resolveModelId, tierOf } from "../core/content/model-tiers";
import type {
  HunkBugVariant,
  HunkTemplateDef,
  TicketDef,
  TicketDomainSlots,
} from "../core/content/schemas";
import type {
  BugType,
  CodeLine,
  CodeLineKind,
  EditorHunk,
  HunkBug,
  HunkStatus,
} from "../core/domain-types";
import type { GameState } from "../core/state";

/** Fallback shown when a hunk's template (or path) cannot be resolved. */
export const UNTITLED_FILE_PATH = "untitled.ts";

const PSEUDO_HASH_LENGTH = 7;
const HEX_RADIX = 16;
const UINT32_HEX_DIGITS = 8;
/** FNV-1a 32-bit offset basis and prime: tiny, deterministic, well-spread for short ids. */
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const PERCENT = 100;

const TEMPLATE_BY_ID: ReadonlyMap<string, HunkTemplateDef> = new Map(
  ALL_HUNK_TEMPLATES.map((template) => [template.id, template]),
);
const TICKET_BY_ID: ReadonlyMap<string, TicketDef> = new Map(
  ALL_TICKETS.map((ticket) => [ticket.id, ticket]),
);

const SLOT_KEYS = [
  "entity",
  "entityType",
  "entityPlural",
  "field",
  "route",
  "component",
  "fnName",
] as const satisfies readonly (keyof TicketDomainSlots)[];

const BUG_TYPE_LABELS: Readonly<Record<BugType, string>> = {
  hallucinated_import: "Hallucinated import",
  off_by_one: "Off-by-one",
  null_check: "Missing null check",
  missing_await: "Missing await",
  type_escape: "Type escape",
  deleted_tests: "Deleted tests",
  hardcoded_secret: "Hardcoded secret",
  stub: "Stub",
  n_plus_one: "N+1 query",
  agent_wandered: "Agent wandered",
};

const LINE_SIGNS: Readonly<Record<CodeLineKind, string>> = {
  add: "+",
  remove: "\u2212",
  context: " ",
};

const LINE_CLASSES: Readonly<Record<CodeLineKind, string>> = {
  add: "add",
  remove: "del",
  context: "context",
};

/** Added / removed line counts shown as `+N −M`. */
export interface DiffStat {
  readonly added: number;
  readonly removed: number;
}

/** A path split into its muted directory prefix (with trailing slash) and the file name. */
export interface SplitPath {
  readonly dir: string;
  readonly name: string;
}

/** Looks up any Act 1-3 hunk template by id. */
export function findHunkTemplate(templateId: string): HunkTemplateDef | undefined {
  return TEMPLATE_BY_ID.get(templateId);
}

/** Looks up any Act 1-3 ticket by id, runtime `id#seq` included (null-tolerant for "no ticket"). */
export function findTicket(ticketId: string | null): TicketDef | undefined {
  if (ticketId === null) return undefined;
  return TICKET_BY_ID.get(ticketId) ?? TICKET_BY_ID.get(ticketId.split("#")[0] ?? "");
}

function slotValue(slots: TicketDomainSlots, name: string): string | undefined {
  const key = SLOT_KEYS.find((candidate) => candidate === name);
  return key === undefined ? undefined : slots[key];
}

/** Replaces `{{slot}}` placeholders with the ticket's domain slots; unknown slots stay verbatim. */
export function interpolateSlots(template: string, slots: TicketDomainSlots | undefined): string {
  if (slots === undefined) return template;
  return template.replace(
    /\{\{(\w+)\}\}/g,
    (match, name: string) => slotValue(slots, name) ?? match,
  );
}

/** Finds the template bug variant matching a hunk's bug (same type, preferring the same line). */
export function findBugVariant(
  template: HunkTemplateDef | undefined,
  bug: HunkBug | null,
): HunkBugVariant | undefined {
  if (template === undefined || bug === null) return undefined;
  const sameType = template.bugVariants.filter((variant) => variant.bugType === bug.bugType);
  return sameType.find((variant) => variant.lineIndex === bug.lineIndex) ?? sameType[0];
}

function wanderedVariant(hunk: EditorHunk): HunkBugVariant | undefined {
  if (hunk.bug?.bugType !== "agent_wandered") return undefined;
  return findBugVariant(findHunkTemplate(hunk.templateId), hunk.bug);
}

/** Resolves the display path of a hunk (core-provided path, wandered override, or template). */
export function resolveHunkFilePath(hunk: EditorHunk): string {
  if ("filePath" in hunk && typeof hunk.filePath === "string" && hunk.filePath !== "") {
    return hunk.filePath;
  }
  const override = wanderedVariant(hunk)?.filePathOverride;
  if (override !== undefined) return override;
  const template = findHunkTemplate(hunk.templateId);
  if (template === undefined) return UNTITLED_FILE_PATH;
  const path = interpolateSlots(template.filePathTemplate, findTicket(hunk.ticketId)?.domainSlots);
  return path === "" ? UNTITLED_FILE_PATH : path;
}

/** Splits `a/b/c.ts` into `{ dir: "a/b/", name: "c.ts" }`. */
export function splitFilePath(path: string): SplitPath {
  const slash = path.lastIndexOf("/");
  if (slash === -1) return { dir: "", name: path };
  return { dir: path.slice(0, slash + 1), name: path.slice(slash + 1) };
}

/** The line as it reads after a review fix (fixed hunks show the clean twin). */
export function effectiveLine(line: CodeLine, status: HunkStatus): CodeLine {
  if (status !== "fixed" || line.fixedText === undefined) return line;
  return { ...line, text: line.fixedText, kind: line.fixedKind ?? line.kind };
}

/** Counts added / removed lines. */
export function countDiffStat(lines: readonly CodeLine[]): DiffStat {
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind === "add") added += 1;
    if (line.kind === "remove") removed += 1;
  }
  return { added, removed };
}

/** Diffstat of a whole hunk, honouring fixes and the `agent_wandered` diffstat override. */
export function hunkDiffStat(hunk: EditorHunk): DiffStat {
  const override = wanderedVariant(hunk)?.diffStatOverride;
  if (override !== undefined) return { added: override.added, removed: override.removed };
  return countDiffStat(hunk.lines.map((line) => effectiveLine(line, hunk.status)));
}

/** `+N` and `−M` texts for the diffstat spans. */
export function formatDiffStat(stat: DiffStat): {
  readonly added: string;
  readonly removed: string;
} {
  return { added: `+${String(stat.added)}`, removed: `\u2212${String(stat.removed)}` };
}

/** Deterministic 7-hex pseudo commit hash for an uncommitted hunk id (FNV-1a). */
export function pseudoHash(id: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (const char of id) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(HEX_RADIX).padStart(UINT32_HEX_DIGITS, "0").slice(0, PSEUDO_HASH_LENGTH);
}

/** Real commit hash when the review queue knows it, else the pseudo hash. */
export function hunkHash(state: GameState, hunkId: string): string {
  const queued = state.reviewQueue.find((item) => item.hunkId === hunkId);
  return queued ? queued.commitHash.slice(0, PSEUDO_HASH_LENGTH) : pseudoHash(hunkId);
}

/** `#N` + title for the tab strip ticket label. */
export function ticketLabel(ticket: TicketDef | undefined): {
  readonly tid: string;
  readonly title: string;
} {
  if (ticket === undefined) return { tid: "", title: "No active ticket" };
  return { tid: `#${String(ticket.number)}`, title: ticket.title };
}

/** Human display name for a model id (canonical Teraflop brand, else Title Case fallback). */
export function modelDisplayName(modelId: string): string {
  const canonicalId = resolveModelId(modelId);
  if (getModelDef(canonicalId) !== undefined) return brandedName(tierOf(canonicalId));
  return modelId
    .split(/[-_\s]+/)
    .filter((word) => word !== "")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Readable bug category label (null-tolerant for bounce info without a type). */
export function bugTypeLabel(bugType: BugType | null): string {
  return bugType === null ? "Bug" : BUG_TYPE_LABELS[bugType];
}

/** Diff gutter sign for a line kind (`+`, `−`, space). */
export function lineSign(kind: CodeLineKind): string {
  return LINE_SIGNS[kind];
}

/** CSS class for a line kind (`add`, `del`, `context`). */
export function lineClass(kind: CodeLineKind): string {
  return LINE_CLASSES[kind];
}

/** True when an upgrade level map has the upgrade at level ≥ 1. */
export function isUpgradeOwned(
  levels: Readonly<Partial<Record<string, number>>>,
  upgradeId: string,
): boolean {
  return (levels[upgradeId] ?? 0) > 0;
}

/** First hunk awaiting judgement (pending or reviewing), the one the player acts on. */
export function findActiveHunk(hunks: readonly EditorHunk[]): EditorHunk | undefined {
  return hunks.find((hunk) => hunk.status === "pending" || hunk.status === "reviewing");
}

/** Accepted-uncommitted hunks needed before a manual commit is offered. */
export function commitThreshold(state: GameState): number {
  const remaining = state.sprint.hunksRequiredForTicket - state.sprint.hunksCommittedInTicket;
  return Math.min(CORE_TUNING.commit.hunksPerCommit, Math.max(1, remaining));
}

/** True when the quiet "Commit" row should be offered (enough accepts, no auto-commit tool). */
export function shouldOfferCommit(state: GameState): boolean {
  if (isUpgradeOwned(state.upgrades.tools, "auto_commit")) return false;
  const accepted = state.editor.hunksAcceptedSinceLastCommit;
  return accepted > 0 && accepted >= commitThreshold(state);
}

/** Visible line count of a streaming hunk. */
export function visibleLineCount(hunk: EditorHunk): number {
  if (hunk.status !== "streaming") return hunk.lines.length;
  const count = Math.floor(hunk.streamProgress * hunk.lines.length);
  return Math.max(0, Math.min(hunk.lines.length, count));
}

/** Integer percent (0..100) of a 0..1 ratio. */
export function toPercent(ratio: number): number {
  return Math.round(Math.max(0, Math.min(1, ratio)) * PERCENT);
}

/** `1 file`, `3 files` */
export function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}
