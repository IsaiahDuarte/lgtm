# LGTM Leaderboard Server

Opt-in global leaderboard backend for **LGTM**, hosted on Cloudflare's free tier: one Worker (`lgtm-leaderboard` on `lgtm-api.onlyadmins.net`, `workers.dev` disabled) backed by one D1 SQLite database (`lgtm-leaderboard`).

## Boards

| Board ID        | Primary Metric (`v`) | Sub-stat (`v2`) | Extra                                                 | Sort   |
| --------------- | -------------------- | --------------- | ----------------------------------------------------- | ------ |
| `arr` (default) | `lifetimeArr`        | `careerTickets` | —                                                     | `DESC` |
| `act1_fast`     | `act1Fast` (seconds) | —               | —                                                     | `ASC`  |
| `v1_fast`       | `v1Fast` (seconds)   | `v1Incidents`   | `ending` (`ending_review_true` / `ending_lgtm_chaos`) | `ASC`  |
| `bugs`          | `bugsCaught`         | `cleanStreak`   | —                                                     | `DESC` |

## Endpoints

- `GET /v1/health` → `{ ok: true }`
- `GET /v1/board?board=arr|act1_fast|v1_fast|bugs&limit=10|50|100[&me=<id>]` → `{ ok, board, rows, me, total }`
- `POST /v1/submit` → `{ ok, name, changed, ranks? }`
- `DELETE /v1/me` `{ id, secret }` → `{ ok: true }`

## Security & Free-Tier Controls

- **Passwordless device identity**: client generates a random 16-byte `id` + 32-byte `secret` stored in `lgtm:board:v1` before the first POST. The server stores only `sha256(secret)` and rejects mismatches with `403`.
- **Monotonic best-ever updates**: lower scores never regress a player's row; no-op submits write nothing. Improvements are gated by `SUBMIT_GAP_MS = 60_000`.
- **Caching & counts**: 30 s PoP cache (`caches.default`), purged via `ctx.waitUntil` on write/delete; board totals are maintained by SQLite triggers in `totals` (no full-table `COUNT(*)`).
- **Abuse limits**: `MAX_BODY = 2048` streaming JSON reader, optional per-IP `LIMITER` binding (60 reads + 60 writes/min, IPv6 normalized to `/64`), and `joins` table storing 24 h `HMAC(IP_SALT, ipKey)` enforcing 10 joins/IP/day and 1000/day globally (not reset by Leave).
- **Handle hygiene**: 3–16 chars, NFKC normalized, no consecutive punctuation, look-alike folding (`0→o`, `1/l→i`, `3→e`, `4→a`, `5→s`, `7→t`, `8→b`, `@→a`, `$→s`), profanity filter, and LGTM reserved handles (`lgtm`, `quill`, `parallax`, `bluefin`, `sprout`, `priya`, `dana`, `marcus`, `theo`, `squawk`, `pagerbell`, `admin`, `system`, `mod`, `staff`, `nobody`, `anonymous`).
- **Anti-cheat bounds**: sanity-checks score ceilings against `playSeconds` (`lifetimeArr`, `careerTickets`, `bugsCaught`, `cleanStreak <= careerTickets`, `act1Fast >= 300`, `v1Fast >= 1800`, `act1Fast < v1Fast`). Runs using debug URL flags are skipped client-side.

## Local Development & Testing

```bash
node server/test.mjs          # run full in-memory node:sqlite test suite
node server/test.mjs serve    # local dev server at http://127.0.0.1:8787
```

Open the local game with `?board=local` on `localhost` to talk to `127.0.0.1:8787` using an isolated `lgtm:board:local` identity.

## Deployment & Moderation

Requires Node 22+ and a `CLOUDFLARE_API_TOKEN` with `Account › Workers Scripts: Edit`, `Account › D1: Edit`, `Zone › Workers Routes: Edit`, and `Zone › Zone: Read`:

```bash
CLOUDFLARE_API_TOKEN=... node server/deploy.mjs
CLOUDFLARE_API_TOKEN=... node server/deploy.mjs sql "SELECT name, lifetime_arr, v1_fast FROM players ORDER BY lifetime_arr DESC LIMIT 20"
CLOUDFLARE_API_TOKEN=... node server/deploy.mjs sql "DELETE FROM players WHERE name = 'Bad Name'"
```
