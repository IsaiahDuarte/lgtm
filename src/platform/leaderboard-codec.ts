import type { GameEndingId } from "../core/domain-types";
import type { StorageLike } from "./storage";

/** Global leaderboard category identifiers. */
export type LeaderboardId = "arr" | "act1_fast" | "v1_fast" | "bugs";

/** Allowed top-N row limits supported by the Worker cache. */
export type BoardLimit = 10 | 50 | 100;

/** Rank and total entrant count on a single leaderboard. */
export interface BoardRankSummary {
  readonly rank: number | null;
  readonly total: number;
}

/** Rank summary map returned on join/rename/submit across all 4 boards. */
export type BoardRanksMap = Readonly<Record<LeaderboardId, BoardRankSummary>>;

/** Joined device identity persisted outside the 3 save slots. */
export interface BoardIdentity {
  readonly id: string;
  readonly secret: string;
  readonly name: string;
  readonly ranks: BoardRanksMap | null;
}

/** Pending or joined localStorage record (id + secret saved before first POST). */
export interface StoredBoardIdentity {
  readonly id: string;
  readonly secret: string;
  readonly name?: string;
  readonly ranks?: BoardRanksMap | null;
}

/** Single public leaderboard entry (never contains device IDs or secrets). */
export interface BoardRow {
  readonly rank: number;
  readonly name: string;
  readonly v: number;
  readonly v2?: number | null;
  readonly ending?: GameEndingId | null;
}

/** Current player's rank & value summary on a requested board. */
export interface BoardMeRow {
  readonly name: string;
  readonly rank: number | null;
  readonly v: number | null;
  readonly v2?: number | null;
  readonly ending?: GameEndingId | null;
}

/** Parsed response from GET /v1/board. */
export interface BoardResponse {
  readonly board: LeaderboardId;
  readonly rows: readonly BoardRow[];
  readonly me: BoardMeRow | null;
  readonly total: number;
}

/** Score payload submitted to POST /v1/submit. */
export interface LeaderboardScores {
  readonly lifetimeArr: number;
  readonly careerTickets: number;
  readonly act1Fast: number | null;
  readonly v1Fast: number | null;
  readonly v1Incidents: number | null;
  readonly v1EndingId: GameEndingId | null;
  readonly bugsCaught: number;
  readonly cleanStreak: number;
  readonly playSeconds: number;
  readonly debugUsed?: boolean | undefined;
}

/** Parsed response from POST /v1/submit. */
export interface SubmitResponse {
  readonly name: string;
  readonly changed: boolean;
  readonly ranks: BoardRanksMap | null;
}

/** Typed failure returned by all leaderboard client operations (never throws). */
export interface LeaderboardError {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;
}

const BOARD_IDS: readonly LeaderboardId[] = ["arr", "act1_fast", "v1_fast", "bugs"];
const ID_RE = /^[0-9a-f]{32}$/;
const SECRET_RE = /^[0-9a-f]{64}$/;

/** Runtime object guard for JSON boundary parsing without type assertions. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseEndingId(value: unknown): GameEndingId | null {
  return value === "ending_review_true" || value === "ending_lgtm_chaos" ? value : null;
}

function parseRankSummary(raw: unknown): BoardRankSummary | null {
  if (!isRecord(raw)) return null;
  const { rank, total } = raw;
  if (rank !== null && (typeof rank !== "number" || !Number.isFinite(rank))) return null;
  if (typeof total !== "number" || !Number.isFinite(total)) return null;
  return { rank, total };
}

/** Validates a server ranks map across all 4 LGTM boards. */
export function parseRanksMap(raw: unknown): BoardRanksMap | null {
  if (!isRecord(raw)) return null;
  const arr = parseRankSummary(raw["arr"]);
  const act1Fast = parseRankSummary(raw["act1_fast"]);
  const v1Fast = parseRankSummary(raw["v1_fast"]);
  const bugs = parseRankSummary(raw["bugs"]);
  if (arr === null || act1Fast === null || v1Fast === null || bugs === null) return null;
  return { arr, act1_fast: act1Fast, v1_fast: v1Fast, bugs };
}

function parseRow(raw: unknown): BoardRow | null {
  if (!isRecord(raw)) return null;
  const { rank, name, v, v2, ending } = raw;
  if (typeof rank !== "number" || typeof name !== "string" || typeof v !== "number") return null;
  return {
    rank,
    name,
    v,
    ...(typeof v2 === "number" || v2 === null ? { v2 } : {}),
    ...(ending === null || parseEndingId(ending) !== null ? { ending: parseEndingId(ending) } : {}),
  };
}

function parseMeRow(raw: unknown): BoardMeRow | null {
  if (!isRecord(raw)) return null;
  const { name, rank, v, v2, ending } = raw;
  if (typeof name !== "string") return null;
  if (rank !== null && typeof rank !== "number") return null;
  if (v !== null && typeof v !== "number") return null;
  return {
    name,
    rank,
    v,
    ...(typeof v2 === "number" || v2 === null ? { v2 } : {}),
    ...(ending === null || parseEndingId(ending) !== null ? { ending: parseEndingId(ending) } : {}),
  };
}

/** Validates a GET /v1/board JSON payload. */
export function parseBoardResponse(raw: unknown): BoardResponse | null {
  if (!isRecord(raw) || raw["ok"] !== true) return null;
  const boardId = raw["board"];
  const matchedBoard =
    typeof boardId === "string" ? BOARD_IDS.find((id) => id === boardId) : undefined;
  if (
    matchedBoard === undefined ||
    !Array.isArray(raw["rows"]) ||
    typeof raw["total"] !== "number"
  ) {
    return null;
  }
  const rows: BoardRow[] = [];
  for (const item of raw["rows"]) {
    const parsed = parseRow(item);
    if (parsed !== null) rows.push(parsed);
  }
  return {
    board: matchedBoard,
    rows,
    me: raw["me"] === null ? null : parseMeRow(raw["me"]),
    total: raw["total"],
  };
}

/** Validates a POST /v1/submit JSON payload. */
export function parseSubmitResponse(raw: unknown): SubmitResponse | null {
  if (!isRecord(raw) || raw["ok"] !== true) return null;
  if (typeof raw["name"] !== "string" || typeof raw["changed"] !== "boolean") return null;
  return { name: raw["name"], changed: raw["changed"], ranks: parseRanksMap(raw["ranks"]) };
}

/** Validates a stored localStorage identity record (pending or joined). */
export function parseStoredIdentity(raw: unknown): StoredBoardIdentity | null {
  if (!isRecord(raw)) return null;
  const { id, secret, name, ranks } = raw;
  if (typeof id !== "string" || !ID_RE.test(id)) return null;
  if (typeof secret !== "string" || !SECRET_RE.test(secret)) return null;
  return {
    id,
    secret,
    ...(typeof name === "string" && name.length > 0 ? { name } : {}),
    ...(ranks !== undefined ? { ranks: parseRanksMap(ranks) } : {}),
  };
}

/** Builds the POST /v1/submit request payload (omitting client-only debugUsed). */
export function buildSubmitPayload(
  id: string,
  secret: string,
  name: string,
  scores: LeaderboardScores,
): Record<string, unknown> {
  return {
    id,
    secret,
    name,
    lifetimeArr: scores.lifetimeArr,
    careerTickets: scores.careerTickets,
    act1Fast: scores.act1Fast,
    v1Fast: scores.v1Fast,
    v1Incidents: scores.v1Incidents,
    v1EndingId: scores.v1EndingId,
    bugsCaught: scores.bugsCaught,
    cleanStreak: scores.cleanStreak,
    playSeconds: scores.playSeconds,
  };
}

/** Reads a pending or joined identity from StorageLike, returning null on invalid/missing data. */
export function readPendingIdentity(
  storage: StorageLike | null,
  key: string,
): StoredBoardIdentity | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(key);
    return raw === null ? null : parseStoredIdentity(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Reads a fully joined identity (including name) from StorageLike. */
export function readJoinedIdentity(storage: StorageLike | null, key: string): BoardIdentity | null {
  const entry = readPendingIdentity(storage, key);
  if (entry?.name === undefined) return null;
  return { id: entry.id, secret: entry.secret, name: entry.name, ranks: entry.ranks ?? null };
}

/** Persists or clears the device leaderboard identity without throwing on storage failure. */
export function writeStoredIdentity(
  storage: StorageLike | null,
  key: string,
  value: StoredBoardIdentity | null,
): void {
  if (storage === null) return;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage write failures */
  }
}
