import { err, ok } from "../core/assert";
import type { Result } from "../core/assert";
import {
  buildSubmitPayload,
  isRecord,
  parseBoardResponse,
  parseSubmitResponse,
  readJoinedIdentity,
  readPendingIdentity,
  writeStoredIdentity,
} from "./leaderboard-codec";
import type {
  BoardIdentity,
  BoardLimit,
  BoardRanksMap,
  BoardResponse,
  LeaderboardError,
  LeaderboardId,
  LeaderboardScores,
  SubmitResponse,
} from "./leaderboard-codec";
import type { StorageLike } from "./storage";

export type {
  BoardIdentity,
  BoardLimit,
  BoardMeRow,
  BoardRankSummary,
  BoardRanksMap,
  BoardResponse,
  BoardRow,
  LeaderboardError,
  LeaderboardId,
  LeaderboardScores,
  SubmitResponse,
} from "./leaderboard-codec";

/** Production Cloudflare Worker leaderboard endpoint. */
export const PRODUCTION_API_URL = "https://lgtm-api.onlyadmins.net";
/** Local dev server endpoint (`node server/test.mjs serve`), enabled via ?board=local on localhost. */
export const LOCAL_API_URL = "http://127.0.0.1:8787";
/** Persistent localStorage key for passwordless device leaderboard identity. */
export const BOARD_STORAGE_KEY = "lgtm:board:v1";
/** Isolated localStorage key used when ?board=local is active on localhost. */
export const LOCAL_BOARD_STORAGE_KEY = "lgtm:board:local";
/** Minimum client-side interval between score-update POSTs (matches server SUBMIT_GAP_MS). */
export const SUBMIT_GAP_MS = 60_000;
/** Default HTTP request timeout in milliseconds. */
export const REQUEST_TIMEOUT_MS = 8_000;

const LOCALHOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** Injectable dependencies for testing and browser execution. */
export interface LeaderboardClientOptions {
  readonly storage?: StorageLike | null;
  readonly fetchImpl?: typeof fetch;
  readonly nowMs?: () => number;
  readonly randomBytes?: (length: number) => Uint8Array;
  readonly locationHref?: string | null;
  readonly timeoutMs?: number;
}

/** High-level opt-in leaderboard client interface. */
export interface LeaderboardClient {
  readonly apiBaseUrl: string;
  readonly storageKey: string;
  getIdentity(): BoardIdentity | null;
  keepRanks(ranks: BoardRanksMap): void;
  fetchBoard(
    board: LeaderboardId,
    limit?: BoardLimit,
  ): Promise<Result<BoardResponse, LeaderboardError>>;
  join(name: string, scores: LeaderboardScores): Promise<Result<SubmitResponse, LeaderboardError>>;
  rename(
    name: string,
    scores: LeaderboardScores,
  ): Promise<Result<SubmitResponse, LeaderboardError>>;
  submitScores(scores: LeaderboardScores): Promise<Result<SubmitResponse, LeaderboardError>>;
  leave(): Promise<Result<void, LeaderboardError>>;
}

interface ClientContext {
  readonly apiBaseUrl: string;
  readonly storageKey: string;
  readonly storage: StorageLike | null;
  readonly fetchImpl: typeof fetch;
  readonly nowMs: () => number;
  readonly randomBytes: (length: number) => Uint8Array;
  readonly timeoutMs: number;
  lastWriteAtMs: number | null;
}

/** Resolves API URL and storage key (?board=local works only on localhost). */
export function resolveLeaderboardConfig(locationHref?: string | null): {
  readonly apiBaseUrl: string;
  readonly storageKey: string;
} {
  let href: string | null = null;
  if (locationHref !== undefined) href = locationHref;
  else if (typeof globalThis.location !== "undefined") href = globalThis.location.href;
  if (href !== null) {
    try {
      const url = new URL(href);
      if (LOCALHOST_RE.test(url.hostname) && url.searchParams.get("board") === "local") {
        return { apiBaseUrl: LOCAL_API_URL, storageKey: LOCAL_BOARD_STORAGE_KEY };
      }
    } catch {
      /* invalid URL falls back to production */
    }
  }
  return { apiBaseUrl: PRODUCTION_API_URL, storageKey: BOARD_STORAGE_KEY };
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

function resolveBrowserStorage(): StorageLike | null {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function parseHttpError(status: number, data: unknown): LeaderboardError {
  const code =
    isRecord(data) && typeof data["error"] === "string" ? data["error"] : `http_${String(status)}`;
  const retryAfter =
    isRecord(data) && typeof data["retryAfter"] === "number" ? data["retryAfter"] : undefined;
  return { code, status, ...(retryAfter !== undefined ? { retryAfter } : {}) };
}

async function requestJson(
  ctx: ClientContext,
  path: string,
  method: "GET" | "POST" | "DELETE",
  body?: unknown,
): Promise<Result<unknown, LeaderboardError>> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer =
    controller !== null
      ? setTimeout(() => {
          controller.abort();
        }, ctx.timeoutMs)
      : null;
  try {
    const init: RequestInit = {
      method,
      cache: "no-store",
      ...(controller !== null ? { signal: controller.signal } : {}),
      ...(body !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    };
    const fetchFn = ctx.fetchImpl;
    const res = await fetchFn(`${ctx.apiBaseUrl}${path}`, init);
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok || !isRecord(data) || data["ok"] === false) {
      return err(parseHttpError(res.status, data));
    }
    return ok(data);
  } catch {
    return err({ code: "offline", status: 0 });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function postSubmit(
  ctx: ClientContext,
  id: string,
  secret: string,
  name: string,
  scores: LeaderboardScores,
  fallbackRanks: BoardRanksMap | null,
): Promise<Result<SubmitResponse, LeaderboardError>> {
  const raw = await requestJson(
    ctx,
    "/v1/submit",
    "POST",
    buildSubmitPayload(id, secret, name, scores),
  );
  if (!raw.ok) return raw;
  const parsed = parseSubmitResponse(raw.value);
  if (parsed === null) return err({ code: "invalid_response", status: 200 });
  if (parsed.changed) ctx.lastWriteAtMs = ctx.nowMs();
  writeStoredIdentity(ctx.storage, ctx.storageKey, {
    id,
    secret,
    name: parsed.name,
    ranks: parsed.ranks ?? fallbackRanks,
  });
  return ok(parsed);
}

async function handleJoin(
  ctx: ClientContext,
  name: string,
  scores: LeaderboardScores,
): Promise<Result<SubmitResponse, LeaderboardError>> {
  if (scores.debugUsed === true) return err({ code: "debug_run", status: 0 });
  const existing = readPendingIdentity(ctx.storage, ctx.storageKey);
  const id = existing?.id ?? toHex(ctx.randomBytes(16));
  const secret = existing?.secret ?? toHex(ctx.randomBytes(32));
  // Save id + secret before first POST so network-dropped replies retry with the same identity.
  if (existing === null) writeStoredIdentity(ctx.storage, ctx.storageKey, { id, secret });
  return postSubmit(ctx, id, secret, name, scores, existing?.ranks ?? null);
}

async function handleSubmitScores(
  ctx: ClientContext,
  scores: LeaderboardScores,
): Promise<Result<SubmitResponse, LeaderboardError>> {
  if (scores.debugUsed === true) return err({ code: "debug_run", status: 0 });
  const cur = readJoinedIdentity(ctx.storage, ctx.storageKey);
  if (cur === null) return err({ code: "not_joined", status: 0 });
  if (ctx.lastWriteAtMs !== null) {
    const elapsed = ctx.nowMs() - ctx.lastWriteAtMs;
    if (elapsed < SUBMIT_GAP_MS) {
      return err({
        code: "too_soon",
        status: 429,
        retryAfter: Math.ceil((SUBMIT_GAP_MS - elapsed) / 1000),
      });
    }
  }
  return postSubmit(ctx, cur.id, cur.secret, cur.name, scores, cur.ranks);
}

async function handleLeave(ctx: ClientContext): Promise<Result<void, LeaderboardError>> {
  const cur = readJoinedIdentity(ctx.storage, ctx.storageKey);
  if (cur === null) return ok(undefined);
  const res = await requestJson(ctx, "/v1/me", "DELETE", { id: cur.id, secret: cur.secret });
  if (res.ok || res.error.code === "wrong_secret") {
    writeStoredIdentity(ctx.storage, ctx.storageKey, null);
    ctx.lastWriteAtMs = null;
    return ok(undefined);
  }
  return res;
}

/** Creates an opt-in LGTM global leaderboard client with passwordless local identity. */
export function createLeaderboardClient(options: LeaderboardClientOptions = {}): LeaderboardClient {
  const { apiBaseUrl, storageKey } = resolveLeaderboardConfig(options.locationHref);
  const ctx: ClientContext = {
    apiBaseUrl,
    storageKey,
    storage: options.storage !== undefined ? options.storage : resolveBrowserStorage(),
    fetchImpl: options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init)),
    nowMs: options.nowMs ?? (() => Date.now()),
    randomBytes: options.randomBytes ?? defaultRandomBytes,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    lastWriteAtMs: null,
  };
  return {
    apiBaseUrl,
    storageKey,
    getIdentity: () => readJoinedIdentity(ctx.storage, ctx.storageKey),
    keepRanks(ranks: BoardRanksMap): void {
      const cur = readJoinedIdentity(ctx.storage, ctx.storageKey);
      if (cur !== null) writeStoredIdentity(ctx.storage, ctx.storageKey, { ...cur, ranks });
    },
    async fetchBoard(board: LeaderboardId, limit: BoardLimit = 50) {
      const me = readJoinedIdentity(ctx.storage, ctx.storageKey);
      const path = `/v1/board?board=${encodeURIComponent(board)}&limit=${String(limit)}${me !== null ? `&me=${me.id}` : ""}`;
      const raw = await requestJson(ctx, path, "GET");
      if (!raw.ok) return raw;
      const parsed = parseBoardResponse(raw.value);
      return parsed === null ? err({ code: "invalid_response", status: 200 }) : ok(parsed);
    },
    join: (name, scores) => handleJoin(ctx, name, scores),
    async rename(name: string, scores: LeaderboardScores) {
      if (scores.debugUsed === true) return err({ code: "debug_run", status: 0 });
      const cur = readJoinedIdentity(ctx.storage, ctx.storageKey);
      if (cur === null) return err({ code: "not_joined", status: 0 });
      return postSubmit(ctx, cur.id, cur.secret, name, scores, cur.ranks);
    },
    submitScores: (scores) => handleSubmitScores(ctx, scores),
    leave: () => handleLeave(ctx),
  };
}
