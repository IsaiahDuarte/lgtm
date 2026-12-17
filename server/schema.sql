-- LGTM leaderboard (Cloudflare D1 / SQLite). One row per player (a device that joined the board).
-- Values are best-ever: the Worker only writes when a value improves (max, or min for clear times).
CREATE TABLE IF NOT EXISTS players (
  id              TEXT PRIMARY KEY,           -- random 32 hex chars, created by the game
  secret_hash     TEXT NOT NULL,              -- sha-256 hex of the player's random secret
  name            TEXT NOT NULL,
  name_key        TEXT NOT NULL UNIQUE,       -- look-alike-folded name (worker.js nameKey)
  lifetime_arr    REAL NOT NULL DEFAULT 0,    -- best career ARR
  career_tickets  INTEGER NOT NULL DEFAULT 0, -- career tickets shipped (arr tie-break + v2)
  act1_fast       REAL,                       -- fastest Act 1 clear in seconds (NULL = none yet)
  v1_fast         REAL,                       -- fastest V1 clear in seconds (NULL = none yet)
  v1_incidents    INTEGER,                    -- incidents survived on fastest V1 run
  v1_ending_id    TEXT,                       -- ending reached on fastest V1 run
  bugs_caught     INTEGER NOT NULL DEFAULT 0, -- bugs caught by review
  clean_streak    INTEGER NOT NULL DEFAULT 0, -- longest zero-bug ship streak (bugs tie-break + v2)
  play_seconds    REAL NOT NULL DEFAULT 0,    -- lifetime play time
  created         INTEGER NOT NULL,           -- unix ms
  updated         INTEGER NOT NULL            -- unix ms of last improvement (tie-break: earlier wins)
);
CREATE INDEX IF NOT EXISTS players_arr ON players (lifetime_arr DESC, career_tickets DESC);
CREATE INDEX IF NOT EXISTS players_act1_fast ON players (act1_fast ASC) WHERE act1_fast IS NOT NULL;
CREATE INDEX IF NOT EXISTS players_v1_fast ON players (v1_fast ASC) WHERE v1_fast IS NOT NULL;
CREATE INDEX IF NOT EXISTS players_bugs ON players (bugs_caught DESC, clean_streak DESC);

-- New players per day: HMAC of the IP (IPv6: its /64), kept 24 h, not cleared when a player leaves.
CREATE TABLE IF NOT EXISTS joins (ip_hash TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS joins_ip ON joins (ip_hash, at);
CREATE INDEX IF NOT EXISTS joins_at ON joins (at);

-- How many players are on each board, kept by triggers so no request counts the whole table.
CREATE TABLE IF NOT EXISTS totals (board TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO totals (board, n) VALUES
  ('arr', 0),
  ('act1_fast', 0),
  ('v1_fast', 0),
  ('bugs', 0);

CREATE TRIGGER IF NOT EXISTS players_ins AFTER INSERT ON players BEGIN
  UPDATE totals SET n = n + 1 WHERE board = 'arr';
  UPDATE totals SET n = n + 1 WHERE board = 'act1_fast' AND NEW.act1_fast IS NOT NULL;
  UPDATE totals SET n = n + 1 WHERE board = 'v1_fast' AND NEW.v1_fast IS NOT NULL;
  UPDATE totals SET n = n + 1 WHERE board = 'bugs' AND NEW.bugs_caught > 0;
END;

CREATE TRIGGER IF NOT EXISTS players_del AFTER DELETE ON players BEGIN
  UPDATE totals SET n = n - 1 WHERE board = 'arr';
  UPDATE totals SET n = n - 1 WHERE board = 'act1_fast' AND OLD.act1_fast IS NOT NULL;
  UPDATE totals SET n = n - 1 WHERE board = 'v1_fast' AND OLD.v1_fast IS NOT NULL;
  UPDATE totals SET n = n - 1 WHERE board = 'bugs' AND OLD.bugs_caught > 0;
END;

CREATE TRIGGER IF NOT EXISTS players_upd_act1_fast AFTER UPDATE OF act1_fast ON players
  WHEN OLD.act1_fast IS NULL AND NEW.act1_fast IS NOT NULL BEGIN
  UPDATE totals SET n = n + 1 WHERE board = 'act1_fast';
END;

CREATE TRIGGER IF NOT EXISTS players_upd_v1_fast AFTER UPDATE OF v1_fast ON players
  WHEN OLD.v1_fast IS NULL AND NEW.v1_fast IS NOT NULL BEGIN
  UPDATE totals SET n = n + 1 WHERE board = 'v1_fast';
END;

CREATE TRIGGER IF NOT EXISTS players_upd_bugs AFTER UPDATE OF bugs_caught ON players
  WHEN OLD.bugs_caught <= 0 AND NEW.bugs_caught > 0 BEGIN
  UPDATE totals SET n = n + 1 WHERE board = 'bugs';
END;
