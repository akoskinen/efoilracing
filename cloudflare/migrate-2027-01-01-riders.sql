-- Who rode a lap: the name as it is compared, the guest's browser (as a hash) or the app,
-- whether the rider was signed in, and whether the lap is in a shared replay. And whose a
-- name is. Only adds: no lap changes or goes, and the older ones have no rider_id, so the
-- worker never clears them away.
-- Apply once to the live board, before the worker:
--   npx wrangler d1 execute efoil-racing --remote --file=migrate-2027-01-01-riders.sql
-- Then deploy the worker: npx wrangler deploy

ALTER TABLE laps ADD COLUMN name_key TEXT;
ALTER TABLE laps ADD COLUMN rider_id TEXT;
ALTER TABLE laps ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE laps ADD COLUMN shared INTEGER NOT NULL DEFAULT 0;

UPDATE laps SET name_key = lower(trim(nickname)) WHERE name_key IS NULL;

CREATE TABLE IF NOT EXISTS names (
  key TEXT PRIMARY KEY,
  owner TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS laps_track_name ON laps (track_key, name_key);
