// LGTM leaderboard: Cloudflare Worker + D1 (schema.sql). Passwordless device identity:
// the game creates a random id + secret on first join; only sha-256(secret) is stored.
// Every metric is best-ever (monotonic), cached 30 s per PoP, and purged on write/delete.
//
// Bindings: DB (D1), IP_SALT (secret text, required for joins), LIMITER (optional rate limiter).
//   GET    /v1/board?board=arr|act1_fast|v1_fast|bugs[&limit=10|50|100][&me=<id>]
//   POST   /v1/submit  { id, secret, name, lifetimeArr, careerTickets, act1Fast, v1Fast,
//                        v1Incidents, v1EndingId, bugsCaught, cleanStreak, playSeconds }
//   DELETE /v1/me      { id, secret }
//   GET    /v1/health

const BOARDS = {
  arr: {
    col: "lifetime_arr",
    v2: "career_tickets",
    tieOnV2: true,
    order: "lifetime_arr DESC, career_tickets DESC, updated ASC",
    where: "1",
    ahead: "lifetime_arr > ?1 OR (lifetime_arr = ?1 AND career_tickets > ?2)",
    args: (p) => [p.lifetime_arr, p.career_tickets],
  },
  act1_fast: {
    col: "act1_fast",
    order: "act1_fast ASC, updated ASC",
    where: "act1_fast IS NOT NULL",
    ahead: "act1_fast IS NOT NULL AND act1_fast < ?1",
    args: (p) => [p.act1_fast],
    has: (p) => p.act1_fast != null,
  },
  v1_fast: {
    col: "v1_fast",
    v2: "v1_incidents",
    ending: "v1_ending_id",
    order: "v1_fast ASC, updated ASC",
    where: "v1_fast IS NOT NULL",
    ahead: "v1_fast IS NOT NULL AND v1_fast < ?1",
    args: (p) => [p.v1_fast],
    has: (p) => p.v1_fast != null,
  },
  bugs: {
    col: "bugs_caught",
    v2: "clean_streak",
    tieOnV2: true,
    order: "bugs_caught DESC, clean_streak DESC, updated ASC",
    where: "bugs_caught > 0",
    ahead: "bugs_caught > ?1 OR (bugs_caught = ?1 AND clean_streak > ?2)",
    args: (p) => [p.bugs_caught, p.clean_streak],
    has: (p) => p.bugs_caught > 0,
  },
};

const LIMITS = [10, 50, 100];
const CACHE_S = 30;
const SUBMIT_GAP_MS = 60_000;
const JOINS_PER_IP_PER_DAY = 10;
const JOINS_PER_DAY = 1000;
const MAX_BODY = 2048;
const VALID_ENDINGS = new Set(["ending_review_true", "ending_lgtm_chaos"]);
const PLAYER_COLS =
  "name, lifetime_arr, career_tickets, act1_fast, v1_fast, v1_incidents, v1_ending_id, bugs_caught, clean_streak";

// 3-16 chars, starts with letter/digit, no two spaces or punctuation marks in a row.
const NAME_RE = /^(?!.*[ _.'-]{2})[A-Za-z0-9][A-Za-z0-9 _.'-]{1,14}[A-Za-z0-9_.']$/;
const FOLD = { 0: "o", 1: "i", l: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s" };
const fold = (s) => s.toLowerCase().replace(/[0134578@$l]/g, (ch) => FOLD[ch]);
const BLOCK_ANYWHERE = [
  "fuck",
  "shit",
  "nigg",
  "fagg",
  "whore",
  "siut",
  "porn",
  "hitier",
  "nazi",
  "penis",
  "vagina",
];
const BLOCK_WORD = [
  "cunt",
  "fag",
  "rape",
  "rapist",
  "bitch",
  "cock",
  "dick",
  "admin",
  "moderator",
  "mod",
  "officiai",
  "staff",
];
const RAW_RESERVED = [
  "lgtm",
  "quill",
  "parallax",
  "bluefin",
  "sprout",
  "priya",
  "dana",
  "marcus",
  "theo",
  "squawk",
  "pagerbell",
  "admin",
  "system",
  "mod",
  "staff",
  "nobody",
  "anonymous",
];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
      ...extra,
    },
  });
const fail = (status, error, extra) => json({ ok: false, error, ...extra }, status);
const toHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) =>
  toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

async function hmac(key, text) {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
}

/** Normalizes an IP to its rate-limit key: IPv4 verbatim, IPv6 truncated to /64. */
export function ipKey(ip) {
  const raw = String(ip || "");
  if (!raw.includes(":")) return raw;
  const dbl = raw.includes("::");
  const [head, tail = ""] = raw.split("::");
  const h = head ? head.split(":") : [];
  const t = dbl && tail ? tail.split(":") : [];
  const groups = dbl ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(":")}::/64`;
}

/** Look-alike-folded letters-only handle key ("LGTM" -> "igtm", "Tra5h_Panda" -> "trashpanda"). */
export function nameKey(name) {
  return fold(name).replace(/[^a-z]/g, "");
}

const RESERVED = new Set(RAW_RESERVED.map(nameKey));

/** Validates and normalizes a player handle, returning null when rejected. */
export function cleanName(raw) {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!NAME_RE.test(name)) return null;
  const key = nameKey(name);
  if (key.length < 2 || RESERVED.has(key) || BLOCK_ANYWHERE.some((w) => key.includes(w)))
    return null;
  const words = fold(name)
    .split(/[^a-z]+/)
    .filter(Boolean);
  return words.some((w) => BLOCK_WORD.includes(w)) ? null : name;
}

const finiteIn = (v, lo, hi) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const intIn = (v, lo, hi) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

function isPlausible(s) {
  if (s.lifetime_arr > Math.max(50_000, s.play_seconds * 50_000)) return false;
  if (s.career_tickets > Math.max(5, Math.floor(s.play_seconds / 3))) return false;
  if (s.bugs_caught > Math.max(10, Math.floor(s.play_seconds * 2))) return false;
  if (s.clean_streak > s.career_tickets) return false;
  if (s.act1_fast != null && s.act1_fast > s.play_seconds + 120) return false;
  if (s.v1_fast != null && s.v1_fast > s.play_seconds + 120) return false;
  return !(s.act1_fast != null && s.v1_fast != null && s.act1_fast >= s.v1_fast);
}

/** Validates and normalizes submitted scores, returning a column map or an error code string. */
export function cleanScores(b) {
  const playSeconds = finiteIn(b.playSeconds, 0, 1e9);
  const lifetimeArr = finiteIn(b.lifetimeArr, 0, 1e15);
  const careerTickets = intIn(b.careerTickets, 0, 1e6);
  const bugsCaught = intIn(b.bugsCaught == null ? 0 : b.bugsCaught, 0, 1e7);
  const cleanStreak = intIn(b.cleanStreak == null ? 0 : b.cleanStreak, 0, 1e6);
  const act1Fast = b.act1Fast == null ? null : finiteIn(b.act1Fast, 300, 1e7);
  const v1Fast = b.v1Fast == null ? null : finiteIn(b.v1Fast, 1800, 1e7);
  const v1Incidents = b.v1Incidents == null ? null : intIn(b.v1Incidents, 0, 1e5);
  const badCore =
    playSeconds == null ||
    lifetimeArr == null ||
    careerTickets == null ||
    bugsCaught == null ||
    cleanStreak == null;
  const badOpt =
    (b.act1Fast != null && act1Fast == null) ||
    (b.v1Fast != null && v1Fast == null) ||
    (b.v1Incidents != null && v1Incidents == null);
  if (badCore || badOpt) return "bad_numbers";
  if (b.v1EndingId != null && !VALID_ENDINGS.has(b.v1EndingId)) return "bad_ending";
  const scores = {
    lifetime_arr: lifetimeArr,
    career_tickets: careerTickets,
    act1_fast: act1Fast,
    v1_fast: v1Fast,
    v1_incidents: v1Fast == null ? null : v1Incidents,
    v1_ending_id: v1Fast == null ? null : (b.v1EndingId ?? null),
    bugs_caught: bugsCaught,
    clean_streak: cleanStreak,
    play_seconds: playSeconds,
  };
  return isPlausible(scores) ? scores : "implausible";
}

async function readJson(req) {
  const len = parseInt(req.headers.get("Content-Length") || "0", 10);
  if (len > MAX_BODY || !req.body) return null;
  const reader = req.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const buf = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    buf.set(part, offset);
    offset += part.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const popCache = () => (typeof caches !== "undefined" && caches.default) || null;
const cacheKey = (boardId, limit, me) =>
  `https://cache.lgtm-board/${boardId}/${limit}/${me || "-"}`;

async function cached(key) {
  const c = popCache();
  if (!c) return null;
  try {
    const r = await c.match(key);
    return r ? await r.json() : null;
  } catch {
    return null;
  }
}

async function store(ctx, key, body) {
  const c = popCache();
  if (!c) return;
  const res = new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_S}` },
  });
  const p = c.put(key, res).catch(() => undefined);
  if (ctx?.waitUntil) ctx.waitUntil(p);
  else await p;
}

function purge(ctx, id) {
  const c = popCache();
  if (!c) return;
  const jobs = [];
  for (const b of Object.keys(BOARDS)) {
    for (const l of LIMITS) jobs.push(c.delete(cacheKey(b, l)));
    if (id) jobs.push(c.delete(cacheKey(b, 0, id)));
  }
  const p = Promise.all(jobs).catch(() => undefined);
  if (ctx?.waitUntil) ctx.waitUntil(p);
}

async function ranks(db, p) {
  const ids = Object.keys(BOARDS);
  const res = await db.batch([
    ...ids.map((id) =>
      db
        .prepare(`SELECT COUNT(*) AS n FROM players WHERE ${BOARDS[id].ahead}`)
        .bind(...BOARDS[id].args(p)),
    ),
    db.prepare("SELECT board, n FROM totals"),
  ]);
  const tot = Object.fromEntries(res[ids.length].results.map((r) => [r.board, r.n]));
  return Object.fromEntries(
    ids.map((id, i) => {
      const b = BOARDS[id];
      const on = !b.has || b.has(p);
      return [id, { rank: on ? res[i].results[0].n + 1 : null, total: tot[id] || 0 }];
    }),
  );
}

async function topRows(env, ctx, id, limit) {
  const key = cacheKey(id, limit);
  const hit = await cached(key);
  if (hit) return hit;
  const b = BOARDS[id];
  const cols = `${b.col} AS v${b.v2 ? `, ${b.v2} AS v2` : ""}${b.ending ? `, ${b.ending} AS ending` : ""}`;
  const [top, tot] = await env.DB.batch([
    env.DB.prepare(
      `SELECT name, ${cols} FROM players WHERE ${b.where} ORDER BY ${b.order} LIMIT ?1`,
    ).bind(limit),
    env.DB.prepare("SELECT n FROM totals WHERE board = ?1").bind(id),
  ]);
  const rows = [];
  let prev = null;
  top.results.forEach((r, i) => {
    const tie = b.tieOnV2 ? `${r.v}|${r.v2 ?? ""}` : String(r.v);
    const rank = prev && prev.tie === tie ? prev.rank : i + 1;
    prev = { tie, rank };
    rows.push({
      rank,
      name: r.name,
      v: r.v,
      ...(b.v2 ? { v2: r.v2 } : {}),
      ...(b.ending ? { ending: r.ending } : {}),
    });
  });
  const body = { rows, total: tot.results[0] ? tot.results[0].n : 0 };
  await store(ctx, key, body);
  return body;
}

async function myRow(env, ctx, id, meId) {
  const key = cacheKey(id, 0, meId);
  const hit = await cached(key);
  if (hit) return hit.me;
  const b = BOARDS[id];
  const p = await env.DB.prepare(`SELECT ${PLAYER_COLS} FROM players WHERE id = ?1`)
    .bind(meId)
    .first();
  let me = null;
  if (p) {
    const on = !b.has || b.has(p);
    const ahead = on
      ? await env.DB.prepare(`SELECT COUNT(*) AS n FROM players WHERE ${b.ahead}`)
          .bind(...b.args(p))
          .first("n")
      : null;
    me = {
      name: p.name,
      rank: on ? ahead + 1 : null,
      v: p[b.col],
      ...(b.v2 ? { v2: p[b.v2] } : {}),
      ...(b.ending ? { ending: p[b.ending] } : {}),
    };
  }
  await store(ctx, key, { me });
  return me;
}

async function board(env, ctx, url) {
  const id = url.searchParams.get("board") || "arr";
  if (!Object.hasOwn(BOARDS, id)) return fail(400, "bad_board");
  const want = parseInt(url.searchParams.get("limit"), 10) || 50;
  const limit = LIMITS.includes(want) ? want : 50;
  const me = url.searchParams.get("me");
  const meId = me && /^[0-9a-f]{32}$/.test(me) ? me : "";
  const top = await topRows(env, ctx, id, limit);
  const mine = meId ? await myRow(env, ctx, id, meId) : null;
  return json({ ok: true, board: id, rows: top.rows, me: mine, total: top.total }, 200, {
    "Cache-Control": "no-cache",
  });
}

const hasImprovement = (cur, name, s) =>
  cur.name !== name ||
  s.lifetime_arr > cur.lifetime_arr ||
  s.career_tickets > cur.career_tickets ||
  (s.act1_fast != null && (cur.act1_fast == null || s.act1_fast < cur.act1_fast)) ||
  (s.v1_fast != null && (cur.v1_fast == null || s.v1_fast < cur.v1_fast)) ||
  s.bugs_caught > cur.bugs_caught ||
  s.clean_streak > cur.clean_streak;

const UPDATE_PLAYER_SQL = `UPDATE players SET name = ?2, name_key = ?3,
  lifetime_arr = MAX(lifetime_arr, ?4), career_tickets = MAX(career_tickets, ?5),
  act1_fast = CASE WHEN ?6 IS NULL THEN act1_fast WHEN act1_fast IS NULL THEN ?6 ELSE MIN(act1_fast, ?6) END,
  v1_incidents = CASE WHEN ?7 IS NOT NULL AND (v1_fast IS NULL OR ?7 < v1_fast) THEN ?8 ELSE v1_incidents END,
  v1_ending_id = CASE WHEN ?7 IS NOT NULL AND (v1_fast IS NULL OR ?7 < v1_fast) THEN ?9 ELSE v1_ending_id END,
  v1_fast = CASE WHEN ?7 IS NULL THEN v1_fast WHEN v1_fast IS NULL THEN ?7 ELSE MIN(v1_fast, ?7) END,
  bugs_caught = MAX(bugs_caught, ?10), clean_streak = MAX(clean_streak, ?11),
  play_seconds = MAX(play_seconds, ?12), updated = ?13
 WHERE id = ?1`;

const INSERT_PLAYER_SQL = `INSERT INTO players (id, secret_hash, name, name_key, lifetime_arr,
  career_tickets, act1_fast, v1_fast, v1_incidents, v1_ending_id, bugs_caught, clean_streak,
  play_seconds, created, updated)
 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)`;

const scoreArgs = (s) => [
  s.lifetime_arr,
  s.career_tickets,
  s.act1_fast,
  s.v1_fast,
  s.v1_incidents,
  s.v1_ending_id,
  s.bugs_caught,
  s.clean_streak,
  s.play_seconds,
];

async function updateExisting(env, cur, id, hash, name, key, s, now) {
  if (cur.secret_hash !== hash) return fail(403, "wrong_secret");
  if (!hasImprovement(cur, name, s)) return json({ ok: true, name: cur.name, changed: false });
  if (cur.name === name && now - cur.updated < SUBMIT_GAP_MS) {
    return fail(429, "too_soon", {
      retryAfter: Math.ceil((SUBMIT_GAP_MS - (now - cur.updated)) / 1000),
    });
  }
  if (cur.name_key !== key) {
    const taken = await env.DB.prepare("SELECT id FROM players WHERE name_key = ?1")
      .bind(key)
      .first("id");
    if (taken) return fail(409, "name_taken");
  }
  try {
    await env.DB.prepare(UPDATE_PLAYER_SQL)
      .bind(id, name, key, ...scoreArgs(s), now)
      .run();
    return null;
  } catch (e) {
    if (String(e).includes("name_key")) return fail(409, "name_taken");
    throw e;
  }
}

async function insertPlayer(req, env, id, hash, name, key, s, now) {
  if (!env.IP_SALT) return fail(503, "not_ready");
  const ipHash = await hmac(env.IP_SALT, ipKey(req.headers.get("CF-Connecting-IP")));
  const day = now - 86_400_000;
  const [mine, all, taken] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM joins WHERE ip_hash = ?1 AND at > ?2").bind(
      ipHash,
      day,
    ),
    env.DB.prepare("SELECT COUNT(*) AS n FROM joins WHERE at > ?1").bind(day),
    env.DB.prepare("SELECT id FROM players WHERE name_key = ?1").bind(key),
  ]);
  if (mine.results[0].n >= JOINS_PER_IP_PER_DAY) return fail(429, "too_many_joins");
  if (all.results[0].n >= JOINS_PER_DAY) return fail(429, "busy");
  if (taken.results.length) return fail(409, "name_taken");
  try {
    await env.DB.batch([
      env.DB.prepare(INSERT_PLAYER_SQL).bind(id, hash, name, key, ...scoreArgs(s), now),
      env.DB.prepare("INSERT INTO joins (ip_hash, at) VALUES (?1, ?2)").bind(ipHash, now),
      env.DB.prepare("DELETE FROM joins WHERE at <= ?1").bind(day),
    ]);
    return null;
  } catch (e) {
    const msg = String(e);
    if (msg.includes("name_key")) return fail(409, "name_taken");
    if (msg.includes("players.id")) return fail(409, "bad_id");
    throw e;
  }
}

async function submit(req, env, ctx) {
  const body = await readJson(req);
  if (!body) return fail(400, "bad_json");
  const { id, secret } = body;
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) return fail(400, "bad_id");
  if (typeof secret !== "string" || !/^[0-9a-f]{64}$/.test(secret)) return fail(400, "bad_secret");
  const name = cleanName(body.name);
  if (!name) return fail(422, "bad_name");
  const s = cleanScores(body);
  if (typeof s === "string") return fail(422, s);
  const now = Date.now();
  const hash = await sha256(secret);
  const key = nameKey(name);
  const cur = await env.DB.prepare("SELECT * FROM players WHERE id = ?1").bind(id).first();
  const early = cur
    ? await updateExisting(env, cur, id, hash, name, key, s, now)
    : await insertPlayer(req, env, id, hash, name, key, s, now);
  if (early) return early;
  purge(ctx, id);
  const p = await env.DB.prepare(`SELECT ${PLAYER_COLS} FROM players WHERE id = ?1`)
    .bind(id)
    .first();
  return json({ ok: true, name: p.name, changed: true, ranks: await ranks(env.DB, p) });
}

async function leave(req, env, ctx) {
  const body = await readJson(req);
  if (!body || typeof body.id !== "string" || typeof body.secret !== "string")
    return fail(400, "bad_json");
  const cur = await env.DB.prepare("SELECT secret_hash FROM players WHERE id = ?1")
    .bind(body.id)
    .first();
  if (!cur) return json({ ok: true });
  if (cur.secret_hash !== (await sha256(body.secret))) return fail(403, "wrong_secret");
  await env.DB.prepare("DELETE FROM players WHERE id = ?1").bind(body.id).run();
  purge(ctx, body.id);
  return json({ ok: true });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (env.LIMITER && url.pathname !== "/v1/health") {
      const rlKey = `${ipKey(req.headers.get("CF-Connecting-IP"))}${req.method === "GET" ? ":r" : ":w"}`;
      if (!(await env.LIMITER.limit({ key: rlKey })).success) return fail(429, "slow_down");
    }
    try {
      if (url.pathname === "/v1/health") return json({ ok: true });
      if (url.pathname === "/v1/board" && req.method === "GET") return await board(env, ctx, url);
      if (url.pathname === "/v1/submit" && req.method === "POST")
        return await submit(req, env, ctx);
      if (url.pathname === "/v1/me" && req.method === "DELETE") return await leave(req, env, ctx);
      if (url.pathname === "/")
        return new Response("LGTM leaderboard API\n", {
          headers: { "Content-Type": "text/plain", ...CORS },
        });
      return fail(404, "not_found");
    } catch (e) {
      console.error(String(e?.message || e));
      return fail(500, "server_error");
    }
  },
};
