-- Add rider accounts to a database created before accounts existed.
-- Fresh databases already have these columns from schema.sql.
-- The worker also adds any missing column the first time it runs.

ALTER TABLE laps ADD COLUMN rider_id TEXT;
ALTER TABLE laps ADD COLUMN anon_id TEXT;
ALTER TABLE laps ADD COLUMN expires_at TEXT;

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

ALTER TABLE riders ADD COLUMN nickname_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS riders_nickname_key ON riders (nickname_key);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  rider_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS laps_rider ON laps (rider_id);
CREATE INDEX IF NOT EXISTS laps_anon ON laps (anon_id);
