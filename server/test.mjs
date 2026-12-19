#!/usr/bin/env node
// Local test suite for worker.js against in-memory SQLite (node:sqlite, Node 22.5+).
//   node server/test.mjs        run all Worker unit & integration checks
//   node server/test.mjs serve  serve the Worker on http://127.0.0.1:8787 (?board=local)
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker, { cleanName, cleanScores, ipKey, nameKey } from "./worker.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Minimal D1-compatible wrapper over in-memory node:sqlite. */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(HERE, "schema.sql"), "utf8"));
  const norm = (a) => {
    if (typeof a === "boolean") return Number(a);
    return a === undefined ? null : a;
  };
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async all() {
      return { results: db.prepare(sql).all(...args.map(norm)) };
    },
    async first(col) {
      const r = db.prepare(sql).get(...args.map(norm));
      if (r == null) return null;
      return col ? r[col] : r;
    },
    async run() {
      db.prepare(sql).run(...args.map(norm));
      return { success: true };
    },
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (list) => Promise.all(list.map((s) => s.all())),
    raw: db,
  };
}

const env = { DB: fakeD1(), IP_SALT: "test-salt" };
const call = async (method, path, body, ip = "1.1.1.1", customEnv = env) => {
  const res = await worker.fetch(
    new Request(`https://x${path}`, {
      method,
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
      body: body ? JSON.stringify(body) : undefined,
    }),
    customEnv,
  );
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
};
const player = () => ({
  id: randomBytes(16).toString("hex"),
  secret: randomBytes(32).toString("hex"),
});

async function test() {
  // Health, CORS preflight, root text, and 404.
  let r = await call("GET", "/v1/health");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
  const opt = await worker.fetch(new Request("https://x/v1/board", { method: "OPTIONS" }), env);
  assert.equal(opt.status, 204);
  const root = await worker.fetch(new Request("https://x/", { method: "GET" }), env);
  assert.equal(root.status, 200);
  assert.match(await root.text(), /LGTM leaderboard API/);
  r = await call("GET", "/v1/unknown");
  assert.equal(r.status, 404);

  // Reserved handles & look-alike folding.
  assert.equal(nameKey("LGTM"), "igtm");
  assert.equal(nameKey("P4r4ll4x"), "paraiiax");
  for (const reserved of [
    "LGTM",
    "Quill",
    "P4r4ll4x",
    "Bluefin",
    "Sprout",
    "Priya",
    "Dana",
    "Marcus",
    "Theo",
    "Squawk",
    "PagerBell",
    "Admin",
    "System",
    "Mod",
    "Staff",
    "Nobody",
    "Anonymous",
  ]) {
    assert.equal(cleanName(reserved), null, `reserved handle should fail: ${reserved}`);
  }
  assert.equal(cleanName("Badminton Ace"), "Badminton Ace");
  assert.equal(cleanName("Grapefruit"), "Grapefruit");
  assert.equal(cleanName("Fvck Sh1t"), null);
  assert.equal(cleanName("a--b"), null);
  assert.equal(cleanName("x"), null);

  // Anti-cheat score bounds (cleanScores).
  const valid = {
    lifetimeArr: 12_000_000,
    careerTickets: 65,
    act1Fast: 1700,
    v1Fast: 9200,
    v1Incidents: 5,
    v1EndingId: "ending_review_true",
    bugsCaught: 120,
    cleanStreak: 14,
    playSeconds: 9500,
  };
  assert.equal(typeof cleanScores(valid), "object");
  assert.equal(cleanScores({ ...valid, lifetimeArr: 1e9, playSeconds: 10 }), "implausible");
  assert.equal(cleanScores({ ...valid, careerTickets: 500, playSeconds: 60 }), "implausible");
  assert.equal(cleanScores({ ...valid, bugsCaught: 500, playSeconds: 10 }), "implausible");
  assert.equal(cleanScores({ ...valid, cleanStreak: 66 }), "implausible");
  assert.equal(cleanScores({ ...valid, act1Fast: 299 }), "bad_numbers");
  assert.equal(cleanScores({ ...valid, act1Fast: 9900 }), "implausible");
  assert.equal(cleanScores({ ...valid, v1Fast: 1799 }), "bad_numbers");
  assert.equal(cleanScores({ ...valid, v1Fast: 9900 }), "implausible");
  assert.equal(cleanScores({ ...valid, act1Fast: 9200, v1Fast: 9200 }), "implausible");
  assert.equal(cleanScores({ ...valid, v1EndingId: "ending_fake" }), "bad_ending");
  assert.equal(cleanScores({ ...valid, v1Incidents: -1 }), "bad_numbers");
  assert.equal(cleanScores({ ...valid, careerTickets: 12.5 }), "bad_numbers");

  // Join, duplicate/look-alike rejection, and ranking across all 4 boards.
  const a = player();
  const b = player();
  const c = player();

  r = await call("POST", "/v1/submit", { ...a, name: "Careful Dev", ...valid });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.changed, true);
  assert.equal(r.body.ranks.arr.rank, 1);
  assert.equal(r.body.ranks.act1_fast.rank, 1);
  assert.equal(r.body.ranks.v1_fast.rank, 1);
  assert.equal(r.body.ranks.bugs.rank, 1);

  r = await call("POST", "/v1/submit", { ...b, name: "careful dev", ...valid });
  assert.equal(r.status, 409, "case-insensitive duplicate rejected");
  r = await call("POST", "/v1/submit", { ...b, name: "C4r3fu1_D3v", ...valid });
  assert.equal(r.status, 409, "look-alike duplicate rejected");

  r = await call("POST", "/v1/submit", {
    ...b,
    name: "Speed Runner",
    lifetimeArr: 15_000_000,
    careerTickets: 70,
    act1Fast: 1500,
    v1Fast: 8400,
    v1Incidents: 18,
    v1EndingId: "ending_lgtm_chaos",
    bugsCaught: 40,
    cleanStreak: 5,
    playSeconds: 8600,
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ranks.arr.rank, 1);
  assert.equal(r.body.ranks.act1_fast.rank, 1);
  assert.equal(r.body.ranks.v1_fast.rank, 1);
  assert.equal(r.body.ranks.bugs.rank, 2);

  // No-op submit writes nothing and does not trigger SUBMIT_GAP_MS.
  r = await call("POST", "/v1/submit", { ...a, name: "Careful Dev", ...valid });
  assert.equal(r.status, 200);
  assert.equal(r.body.changed, false);

  // Improvement within 60s returns 429 too_soon with retryAfter.
  r = await call("POST", "/v1/submit", {
    ...a,
    name: "Careful Dev",
    ...valid,
    lifetimeArr: 20_000_000,
  });
  assert.equal(r.status, 429);
  assert.equal(r.body.error, "too_soon");
  assert.ok(r.body.retryAfter > 0);

  // Wrong secret rejected with 403.
  r = await call("POST", "/v1/submit", { id: b.id, secret: c.secret, name: "Thief", ...valid });
  assert.equal(r.status, 403);

  // Newbie with no clears and 0 bugs only appears on arr board.
  r = await call("POST", "/v1/submit", {
    ...c,
    name: "Intern Dev",
    lifetimeArr: 25_000,
    careerTickets: 2,
    act1Fast: null,
    v1Fast: null,
    v1Incidents: null,
    v1EndingId: null,
    bugsCaught: 0,
    cleanStreak: 0,
    playSeconds: 180,
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.ranks.arr.rank, 3);
  assert.equal(r.body.ranks.arr.total, 3);
  assert.equal(r.body.ranks.act1_fast.rank, null);
  assert.equal(r.body.ranks.act1_fast.total, 2);
  assert.equal(r.body.ranks.v1_fast.rank, null);
  assert.equal(r.body.ranks.v1_fast.total, 2);
  assert.equal(r.body.ranks.bugs.rank, null);
  assert.equal(r.body.ranks.bugs.total, 2);

  // Monotonic best-ever: lower ARR / slower times never regress, faster V1 updates ending + incidents.
  env.DB.raw.exec("UPDATE players SET updated = 0");
  r = await call("POST", "/v1/submit", {
    ...b,
    name: "Speed Runner",
    lifetimeArr: 1000,
    careerTickets: 1,
    act1Fast: 5000,
    v1Fast: 9500,
    v1Incidents: 0,
    v1EndingId: "ending_review_true",
    bugsCaught: 1,
    cleanStreak: 1,
    playSeconds: 9600,
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.changed, false);

  r = await call("POST", "/v1/submit", {
    ...b,
    name: "Speed Runner",
    lifetimeArr: 15_000_000,
    careerTickets: 70,
    act1Fast: 1500,
    v1Fast: 8100,
    v1Incidents: 3,
    v1EndingId: "ending_review_true",
    bugsCaught: 40,
    cleanStreak: 5,
    playSeconds: 8600,
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.changed, true);

  // Verify board responses, privacy (no id in rows), and v1_fast metadata.
  r = await call("GET", `/v1/board?board=arr&me=${b.id}`);
  assert.deepEqual(
    r.body.rows.map((x) => [x.rank, x.name, x.v, x.v2]),
    [
      [1, "Speed Runner", 15_000_000, 70],
      [2, "Careful Dev", 12_000_000, 65],
      [3, "Intern Dev", 25_000, 2],
    ],
  );
  assert.equal(r.body.me.rank, 1);
  assert.equal(r.body.total, 3);
  assert.ok(!("id" in r.body.rows[0]), "public rows must not expose player id");

  r = await call("GET", `/v1/board?board=v1_fast&me=${b.id}`);
  assert.deepEqual(
    r.body.rows.map((x) => [x.rank, x.name, x.v, x.v2, x.ending]),
    [
      [1, "Speed Runner", 8100, 3, "ending_review_true"],
      [2, "Careful Dev", 9200, 5, "ending_review_true"],
    ],
  );
  assert.equal(r.body.me.ending, "ending_review_true");

  r = await call("GET", `/v1/board?board=bugs&me=${c.id}`);
  assert.equal(r.body.me.rank, null);
  assert.deepEqual(
    r.body.rows.map((x) => [x.rank, x.name, x.v, x.v2]),
    [
      [1, "Careful Dev", 120, 14],
      [2, "Speed Runner", 40, 5],
    ],
  );

  // Bad board names including prototype keys rejected with 400.
  for (const badBoard of ["nope", "__proto__", "toString", "constructor"]) {
    r = await call("GET", `/v1/board?board=${badBoard}`);
    assert.equal(r.status, 400);
  }

  // Competition ranking on ties.
  env.DB.raw.exec(`UPDATE players SET bugs_caught = 120, clean_streak = 14 WHERE id = '${b.id}'`);
  r = await call("GET", "/v1/board?board=bugs");
  assert.deepEqual(
    r.body.rows.map((x) => x.rank),
    [1, 1],
  );

  // Rename succeeds immediately after a recent sync (not blocked by score SUBMIT_GAP_MS),
  // and leave decrements totals cleanly.
  r = await call("POST", "/v1/submit", { ...a, name: "Senior Dev", ...valid });
  assert.equal(r.status, 200);
  assert.equal(r.body.name, "Senior Dev");
  r = await call("DELETE", "/v1/me", { id: a.id, secret: b.secret });
  assert.equal(r.status, 403);
  r = await call("DELETE", "/v1/me", a);
  assert.equal(r.status, 200);
  r = await call("GET", "/v1/board?board=arr");
  assert.equal(r.body.total, 2);
  r = await call("GET", "/v1/board?board=v1_fast");
  assert.equal(r.body.total, 1);

  // Oversized body rejected.
  r = await call("POST", "/v1/submit", {
    ...player(),
    name: "Oversize",
    pad: "x".repeat(3000),
    ...valid,
  });
  assert.equal(r.status, 400);

  // IPv6 /64 normalization + 10 joins/IP/24h cap (not reset by leave).
  assert.equal(ipKey("2001:db8:1:2:aaaa::1"), ipKey("2001:db8:1:2:ffff:1:2:3"));
  assert.notEqual(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:3::1"));
  for (let i = 0; i < 9; i += 1) {
    const res = await call(
      "POST",
      "/v1/submit",
      { ...player(), name: `Bot ${"abcdefghi"[i]}`, ...valid },
      `2001:db8:9:9::${i}`,
    );
    assert.equal(res.status, 200);
  }
  const quitter = player();
  r = await call(
    "POST",
    "/v1/submit",
    { ...quitter, name: "Bot X", ...valid },
    "2001:db8:9:9:1::5",
  );
  assert.equal(r.status, 200);
  await call("DELETE", "/v1/me", quitter);
  r = await call(
    "POST",
    "/v1/submit",
    { ...player(), name: "Bot Y", ...valid },
    "2001:db8:9:9:2::7",
  );
  assert.equal(r.status, 429);
  assert.equal(r.body.error, "too_many_joins");

  // Missing IP_SALT blocks new joins with 503.
  r = await call("POST", "/v1/submit", { ...player(), name: "No Salt", ...valid }, "9.9.9.9", {
    DB: env.DB,
  });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, "not_ready");

  // Rate limiter binding returns 429 slow_down, while /v1/health bypasses limiter.
  const limitedEnv = { ...env, LIMITER: { limit: async () => ({ success: false }) } };
  r = await call("GET", "/v1/board?board=arr", null, "4.4.4.4", limitedEnv);
  assert.equal(r.status, 429);
  assert.equal(r.body.error, "slow_down");
  r = await call("GET", "/v1/health", null, "4.4.4.4", limitedEnv);
  assert.equal(r.status, 200);

  console.log("lgtm leaderboard worker: all checks passed");
}

function serve() {
  createServer(async (req, res) => {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const method = req.method || "GET";
    const r = await worker.fetch(
      new Request(`http://127.0.0.1:8787${req.url || "/"}`, {
        method,
        headers: req.headers,
        body: method === "GET" || method === "HEAD" ? undefined : body,
      }),
      env,
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(8787, "127.0.0.1", () => console.log("lgtm leaderboard on http://127.0.0.1:8787"));
}

if (process.argv[2] === "serve") {
  serve();
} else {
  test().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
