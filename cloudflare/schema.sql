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
  top_kmh REAL,
  country TEXT,
  setup TEXT,
  colour TEXT,
  name_key TEXT,
  rider_id TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  shared INTEGER NOT NULL DEFAULT 0
);

-- Whose a name is: a guest's browser, as a hash, or 'app' for a rider of the eFoil Racing app.
CREATE TABLE IF NOT EXISTS names (
  key TEXT PRIMARY KEY,
  owner TEXT NOT NULL
);


CREATE INDEX IF NOT EXISTS laps_track_time ON laps (track_key, time_s);
CREATE INDEX IF NOT EXISTS laps_track_ridden ON laps (track_key, ridden_at);
CREATE INDEX IF NOT EXISTS laps_track_name ON laps (track_key, name_key);
