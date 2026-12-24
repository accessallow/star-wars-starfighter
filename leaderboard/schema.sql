-- Rogue Starfighter leaderboards (Cloudflare D1 / SQLite). Apply with:
--   npm run db:init:local    (wrangler dev)
--   npm run db:init:remote   (the deployed database)
-- Every accepted run is one row; the boards show each pilot's best run per difficulty.

CREATE TABLE IF NOT EXISTS scores (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id      TEXT    NOT NULL UNIQUE,      -- from the signed run token: one score per run
  name        TEXT    NOT NULL,             -- pilot name as typed (1-15 chars)
  name_key    TEXT    NOT NULL,             -- lower-cased name: one board entry per pilot
  difficulty  TEXT    NOT NULL,             -- cadet | pilot | ace | master
  score       INTEGER NOT NULL,
  kills       INTEGER NOT NULL,
  wave        INTEGER NOT NULL,             -- wave reached at the first game over
  duration_s  INTEGER NOT NULL,             -- server-measured run time
  created_at  INTEGER NOT NULL,             -- ms since epoch
  ip_hash     TEXT    NOT NULL,             -- salted hash, only for rate limits and moderation
  hidden      INTEGER NOT NULL DEFAULT 0    -- 1 = removed by moderation (see README)
);
CREATE INDEX IF NOT EXISTS idx_scores_pilot ON scores (difficulty, hidden, name_key, score DESC);
CREATE INDEX IF NOT EXISTS idx_scores_time  ON scores (difficulty, hidden, created_at);

-- Per-device counters for rate limiting, one row per (device, hour, action)
CREATE TABLE IF NOT EXISTS rate (
  ip_hash TEXT    NOT NULL,
  bucket  INTEGER NOT NULL,
  action  TEXT    NOT NULL,
  n       INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, bucket, action)
);
