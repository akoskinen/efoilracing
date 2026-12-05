-- Leaderboard laps and the courses they were ridden on.
-- Apply with: wrangler d1 execute efoil-racing --file=schema.sql

CREATE TABLE IF NOT EXISTS tracks (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS laps (
  id TEXT PRIMARY KEY,
  track_key TEXT NOT NULL,
  nickname TEXT NOT NULL,
  time_s REAL NOT NULL,
  distance_m REAL,
  ridden_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  brand TEXT NOT NULL,
  board TEXT NOT NULL,
  rider_name TEXT,
  ghost_json TEXT,
  rider_id TEXT,
  anon_id TEXT,
  expires_at TEXT
);

CREATE INDEX IF NOT EXISTS laps_track_time ON laps (track_key, time_s);
CREATE INDEX IF NOT EXISTS laps_track_ridden ON laps (track_key, ridden_at);
CREATE INDEX IF NOT EXISTS laps_rider ON laps (rider_id);
CREATE INDEX IF NOT EXISTS laps_anon ON laps (anon_id);

-- One row per Google or Apple account. The nickname is the name on the board.
CREATE TABLE IF NOT EXISTS riders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_sub TEXT NOT NULL,
  real_name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL,
  nickname_key TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (provider, provider_sub)
);

CREATE UNIQUE INDEX IF NOT EXISTS riders_nickname_key ON riders (nickname_key);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  rider_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
