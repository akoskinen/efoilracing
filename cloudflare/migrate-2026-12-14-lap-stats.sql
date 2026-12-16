-- Top speed and the country a rider represents, for the leaderboard columns.
-- Apply once to the live board:
--   npx wrangler d1 execute efoil-racing --remote --file=migrate-2026-12-14-lap-stats.sql
-- Then deploy the worker: npx wrangler deploy

ALTER TABLE laps ADD COLUMN top_kmh REAL;
ALTER TABLE laps ADD COLUMN country TEXT;

-- Laps saved before this keep a ghost; its fastest frame is the top speed.
UPDATE laps
SET top_kmh = (SELECT MAX(json_extract(value, '$.speedKmh')) FROM json_each(laps.ghost_json))
WHERE top_kmh IS NULL AND ghost_json IS NOT NULL AND ghost_json != '' AND json_valid(ghost_json);
