import { describe, expect, it, vi } from "vitest";
import {
  BOARD_STORAGE_KEY,
  createLeaderboardClient,
  LOCAL_API_URL,
  LOCAL_BOARD_STORAGE_KEY,
  PRODUCTION_API_URL,
  resolveLeaderboardConfig,
  SUBMIT_GAP_MS,
} from "./leaderboard";
import type { BoardRanksMap, LeaderboardClientOptions, LeaderboardScores } from "./leaderboard";
import { isRecord } from "./leaderboard-codec";
import { createMemoryStorage } from "./storage";

const SAMPLE_RANKS: BoardRanksMap = {
  arr: { rank: 3, total: 120 },
  act1_fast: { rank: 7, total: 80 },
  v1_fast: { rank: 2, total: 24 },
  bugs: { rank: 5, total: 95 },
};

const SAMPLE_SCORES: LeaderboardScores = {
  lifetimeArr: 12_500_000,
  careerTickets: 65,
  act1Fast: 1680,
  v1Fast: 9120,
  v1Incidents: 4,
  v1EndingId: "ending_review_true",
  bugsCaught: 112,
  cleanStreak: 15,
  playSeconds: 9300,
};

function fixedBytes(fill: number): (len: number) => Uint8Array {
  return (len) => new Uint8Array(len).fill(fill);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("resolveLeaderboardConfig", () => {
  it("uses production URL by default and ignores ?board=local off localhost", () => {
    expect(resolveLeaderboardConfig("https://lgtm.onlyadmins.net/?board=local")).toEqual({
      apiBaseUrl: PRODUCTION_API_URL,
      storageKey: BOARD_STORAGE_KEY,
    });
    expect(resolveLeaderboardConfig("http://localhost:5173/")).toEqual({
      apiBaseUrl: PRODUCTION_API_URL,
      storageKey: BOARD_STORAGE_KEY,
    });
  });

  it("switches to local server and isolated storage key on localhost with ?board=local", () => {
    for (const url of [
      "http://localhost:5173/?board=local",
      "http://127.0.0.1:4173/?board=local",
      "http://[::1]:5173/?board=local",
    ]) {
      expect(resolveLeaderboardConfig(url)).toEqual({
        apiBaseUrl: LOCAL_API_URL,
        storageKey: LOCAL_BOARD_STORAGE_KEY,
      });
    }
  });
});

const PROD_HREF = "https://lgtm.onlyadmins.net/";

function makeClient(options: LeaderboardClientOptions = {}) {
  return createLeaderboardClient({
    storage: createMemoryStorage(),
    locationHref: PROD_HREF,
    ...options,
  });
}

function extractUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

describe("createLeaderboardClient", () => {
  it("saves id + secret BEFORE first POST so dropped joins retry with the same identity", async () => {
    const storage = createMemoryStorage();
    const sentBodies: Record<string, unknown>[] = [];
    let attempt = 0;

    const fetchImpl: typeof fetch = (_url, init) => {
      attempt += 1;
      expect(storage.getItem(BOARD_STORAGE_KEY)).not.toBeNull();
      const parsed: unknown = JSON.parse(typeof init?.body === "string" ? init.body : "{}");
      if (isRecord(parsed)) sentBodies.push(parsed);
      if (attempt === 1) return Promise.reject(new Error("network dropped"));
      return Promise.resolve(
        jsonResponse({ ok: true, name: "Careful Dev", changed: true, ranks: SAMPLE_RANKS }),
      );
    };

    const client = makeClient({ storage, fetchImpl, randomBytes: fixedBytes(0xab) });
    expect(await client.join("Careful Dev", SAMPLE_SCORES)).toEqual({
      ok: false,
      error: { code: "offline", status: 0 },
    });
    expect(client.getIdentity()).toBeNull();

    const retry = await client.join("Careful Dev", SAMPLE_SCORES);
    expect(retry.ok).toBe(true);
    expect(sentBodies).toHaveLength(2);
    expect(sentBodies[0]?.["id"]).toBe("ab".repeat(16));
    expect(sentBodies[1]?.["id"]).toBe("ab".repeat(16));
    expect(sentBodies[0]?.["secret"]).toBe("ab".repeat(32));
    expect(sentBodies[1]?.["secret"]).toBe("ab".repeat(32));
    expect(client.getIdentity()?.name).toBe("Careful Dev");
    expect(client.getIdentity()?.ranks).toEqual(SAMPLE_RANKS);
  });

  it("blocks join, rename, and submitScores when debugUsed is true without calling fetch", async () => {
    let calls = 0;
    const client = makeClient({
      randomBytes: fixedBytes(0x11),
      fetchImpl: () => {
        calls += 1;
        return Promise.resolve(
          jsonResponse({ ok: true, name: "Clean", changed: true, ranks: SAMPLE_RANKS }),
        );
      },
    });
    const debugScores: LeaderboardScores = { ...SAMPLE_SCORES, debugUsed: true };
    const blocked = { ok: false, error: { code: "debug_run", status: 0 } };
    expect(await client.join("Cheater", debugScores)).toEqual(blocked);
    expect(calls).toBe(0);
    await client.join("Clean", SAMPLE_SCORES);
    expect(await client.rename("NewName", debugScores)).toEqual(blocked);
    expect(await client.submitScores(debugScores)).toEqual(blocked);
    expect(calls).toBe(1);
  });

  it("enforces SUBMIT_GAP_MS client-side throttle and permits submits after 60s", async () => {
    let now = 100_000;
    let calls = 0;
    const client = makeClient({
      nowMs: () => now,
      randomBytes: fixedBytes(0x22),
      fetchImpl: () => {
        calls += 1;
        return Promise.resolve(
          jsonResponse({ ok: true, name: "Runner", changed: true, ranks: SAMPLE_RANKS }),
        );
      },
    });
    await client.join("Runner", SAMPLE_SCORES);
    now += 15_000;
    expect(await client.submitScores(SAMPLE_SCORES)).toEqual({
      ok: false,
      error: { code: "too_soon", status: 429, retryAfter: 45 },
    });
    expect(calls).toBe(1);
    now += SUBMIT_GAP_MS;
    expect((await client.submitScores(SAMPLE_SCORES)).ok).toBe(true);
    expect(calls).toBe(2);
  });

  it("supports fetchBoard (with and without me), rename, keepRanks, and leave", async () => {
    const storage = createMemoryStorage();
    const seenUrls: string[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      const url = extractUrl(input);
      seenUrls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/v1/board")) {
        return Promise.resolve(
          jsonResponse({
            ok: true,
            board: "v1_fast",
            rows: [{ rank: 1, name: "Senior Dev", v: 8400, v2: 3, ending: "ending_review_true" }],
            me: { name: "Senior Dev", rank: 1, v: 8400, v2: 3, ending: "ending_review_true" },
            total: 1,
          }),
        );
      }
      if (init?.method === "DELETE") return Promise.resolve(jsonResponse({ ok: true }));
      const body = typeof init?.body === "string" ? init.body : "{}";
      const name = body.includes("Staff Dev") ? "Staff Dev" : "Senior Dev";
      return Promise.resolve(jsonResponse({ ok: true, name, changed: true, ranks: SAMPLE_RANKS }));
    };

    const client = makeClient({ storage, fetchImpl, randomBytes: fixedBytes(0x33) });
    expect((await client.fetchBoard("v1_fast", 50)).ok).toBe(true);
    expect(seenUrls[0]).toBe(`GET ${PRODUCTION_API_URL}/v1/board?board=v1_fast&limit=50`);

    await client.join("Senior Dev", SAMPLE_SCORES);
    const withMe = await client.fetchBoard("v1_fast", 10);
    expect(withMe.ok).toBe(true);
    if (withMe.ok) {
      expect(withMe.value.rows[0]?.ending).toBe("ending_review_true");
      expect(withMe.value.me?.v2).toBe(3);
    }
    expect(seenUrls[2]).toContain(`&me=${"33".repeat(16)}`);

    expect((await client.rename("Staff Dev", SAMPLE_SCORES)).ok).toBe(true);
    expect(client.getIdentity()?.name).toBe("Staff Dev");
    client.keepRanks({ ...SAMPLE_RANKS, arr: { rank: 1, total: 120 } });
    expect(client.getIdentity()?.ranks?.arr.rank).toBe(1);
    expect((await client.leave()).ok).toBe(true);
    expect(client.getIdentity()).toBeNull();
    expect(storage.getItem(BOARD_STORAGE_KEY)).toBeNull();
  });

  it("forgets local identity on wrong_secret during leave, but keeps it when offline", async () => {
    let mode: "join" | "offline" | "wrong_secret" = "join";
    const client = makeClient({
      randomBytes: fixedBytes(0x44),
      fetchImpl: () => {
        if (mode === "offline") return Promise.reject(new Error("offline"));
        if (mode === "wrong_secret") {
          return Promise.resolve(jsonResponse({ ok: false, error: "wrong_secret" }, 403));
        }
        return Promise.resolve(
          jsonResponse({ ok: true, name: "Dev", changed: true, ranks: SAMPLE_RANKS }),
        );
      },
    });
    await client.join("Dev", SAMPLE_SCORES);
    mode = "offline";
    expect((await client.leave()).ok).toBe(false);
    expect(client.getIdentity()).not.toBeNull();
    mode = "wrong_secret";
    expect((await client.leave()).ok).toBe(true);
    expect(client.getIdentity()).toBeNull();
  });

  it("handles server HTTP errors and invalid JSON cleanly without throwing", async () => {
    const client409 = makeClient({
      randomBytes: fixedBytes(0x55),
      fetchImpl: () => Promise.resolve(jsonResponse({ ok: false, error: "name_taken" }, 409)),
    });
    expect(await client409.join("Taken", SAMPLE_SCORES)).toEqual({
      ok: false,
      error: { code: "name_taken", status: 409 },
    });
    const clientBadJson = makeClient({
      fetchImpl: () => Promise.resolve(new Response("<html>502</html>", { status: 502 })),
    });
    expect(await clientBadJson.fetchBoard("arr")).toEqual({
      ok: false,
      error: { code: "http_502", status: 502 },
    });
  });

  it("invokes default globalThis.fetch with globalThis receiver (no browser Illegal invocation)", async () => {
    let sawGlobalThis = false;
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(function (this: unknown) {
      if (this !== globalThis) throw new TypeError("Illegal invocation");
      sawGlobalThis = true;
      return Promise.resolve(
        jsonResponse({ ok: true, board: "arr", rows: [], me: null, total: 0 }),
      );
    });
    try {
      const client = makeClient();
      const res = await client.fetchBoard("arr");
      expect(res).toEqual({ ok: true, value: { board: "arr", rows: [], me: null, total: 0 } });
      expect(sawGlobalThis).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
