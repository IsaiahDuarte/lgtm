#!/usr/bin/env node
// Deploy the LGTM leaderboard to Cloudflare (Workers + D1, free plan) via the REST API (zero wrangler).
// Idempotent: creates the D1 database once, applies schema.sql, uploads worker.js, sets IP_SALT once,
// attaches the custom domain (workers.dev disabled), and verifies /v1/health.
//
//   CLOUDFLARE_API_TOKEN=... node server/deploy.mjs            deploy / update
//   CLOUDFLARE_API_TOKEN=... node server/deploy.mjs sql "SQL"  run SQL on the board
//
// Token permissions: Account > Workers Scripts: Edit, Account > D1: Edit,
// Zone > Workers Routes: Edit, Zone > Zone: Read.
// Optional env: CLOUDFLARE_ACCOUNT_ID, LGTM_API_HOST (default lgtm-api.onlyadmins.net).
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const HOST = process.env.LGTM_API_HOST || "lgtm-api.onlyadmins.net";
const ZONE = HOST.split(".").slice(-2).join(".");
const SCRIPT = "lgtm-leaderboard";
const DB_NAME = "lgtm-leaderboard";
const COMPAT = "2024-11-01";

if (!TOKEN) {
  console.error("CLOUDFLARE_API_TOKEN is not set");
  process.exit(1);
}

async function cf(path, opts = {}) {
  const headers = { Authorization: `Bearer ${TOKEN}`, ...(opts.headers || {}) };
  let { body } = opts;
  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: opts.method || "GET",
    headers,
    body,
  });
  let parsed;
  try {
    parsed = await res.json();
  } catch {
    parsed = { success: false, errors: [{ message: `HTTP ${res.status}` }] };
  }
  if (!parsed.success && !opts.soft) {
    const msg = (parsed.errors || []).map((e) => `${e.code || ""} ${e.message}`).join("; ");
    throw new Error(`${opts.method || "GET"} ${path}: ${msg || `HTTP ${res.status}`}`);
  }
  return parsed;
}

async function ids() {
  const zone = (await cf(`/zones?name=${ZONE}`)).result[0];
  if (!zone) throw new Error(`zone ${ZONE} not visible to this token`);
  return { account: process.env.CLOUDFLARE_ACCOUNT_ID || zone.account.id, zone: zone.id };
}

async function database(account) {
  const list = (await cf(`/accounts/${account}/d1/database?name=${DB_NAME}`)).result || [];
  const found = list.find((d) => d.name === DB_NAME);
  if (found) return found.uuid;
  console.log(`creating D1 database ${DB_NAME}`);
  const created = await cf(`/accounts/${account}/d1/database`, {
    method: "POST",
    json: { name: DB_NAME },
  });
  return created.result.uuid;
}

async function query(account, db, sqlText, params) {
  const r = await cf(`/accounts/${account}/d1/database/${db}/query`, {
    method: "POST",
    json: params ? { sql: sqlText, params } : { sql: sqlText },
  });
  return r.result;
}

async function uploadWorker(account, db) {
  const limiter = {
    type: "ratelimit",
    name: "LIMITER",
    namespace_id: "7312",
    simple: { limit: 60, period: 60 },
  };
  const upload = (bindings) => {
    const form = new FormData();
    const metadata = {
      main_module: "worker.js",
      compatibility_date: COMPAT,
      bindings,
      keep_bindings: ["secret_text"],
      observability: { enabled: true },
    };
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    const src = readFileSync(join(HERE, "worker.js"), "utf8");
    form.append(
      "worker.js",
      new Blob([src], { type: "application/javascript+module" }),
      "worker.js",
    );
    return cf(`/accounts/${account}/workers/scripts/${SCRIPT}`, { method: "PUT", body: form });
  };
  try {
    await upload([{ type: "d1", name: "DB", id: db }, limiter]);
    console.log(`worker ${SCRIPT} uploaded (with rate limiter)`);
  } catch (e) {
    console.log(`rate limiter not available (${e.message}); uploading without it`);
    await upload([{ type: "d1", name: "DB", id: db }]);
    console.log(`worker ${SCRIPT} uploaded`);
  }
}

async function waitForHealth() {
  for (let i = 0; i < 20; i += 1) {
    try {
      const r = await fetch(`https://${HOST}/v1/health`);
      if (r.ok) {
        console.log(`health: ${await r.text()}`);
        return;
      }
    } catch {
      /* DNS / certificate still coming up */
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`warning: https://${HOST}/v1/health is not answering yet`);
}

async function deploy() {
  const { account, zone } = await ids();
  const db = await database(account);
  console.log(`D1 ${DB_NAME}: ${db}`);
  await query(account, db, readFileSync(join(HERE, "schema.sql"), "utf8"));
  console.log("schema applied");

  await uploadWorker(account, db);

  const secrets = (await cf(`/accounts/${account}/workers/scripts/${SCRIPT}/secrets`)).result || [];
  if (!secrets.some((s) => s.name === "IP_SALT")) {
    await cf(`/accounts/${account}/workers/scripts/${SCRIPT}/secrets`, {
      method: "PUT",
      json: { name: "IP_SALT", text: randomBytes(32).toString("hex"), type: "secret_text" },
    });
    console.log("IP_SALT secret set");
  }

  await cf(`/accounts/${account}/workers/domains`, {
    method: "PUT",
    json: { environment: "production", hostname: HOST, service: SCRIPT, zone_id: zone },
  });
  console.log(`custom domain ${HOST} attached`);
  await cf(`/accounts/${account}/workers/scripts/${SCRIPT}/subdomain`, {
    method: "POST",
    json: { enabled: false, previews_enabled: false },
    soft: true,
  });
  await waitForHealth();
}

async function runSql(text) {
  const { account } = await ids();
  const db = await database(account);
  console.log(JSON.stringify(await query(account, db, text), null, 2));
}

const [cmd, arg] = process.argv.slice(2);
(cmd === "sql" ? runSql(arg) : deploy()).catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
