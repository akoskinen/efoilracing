-- The wings and propeller a lap was ridden on, as in 'havoc105/carve33/fixed'
-- (setupCode in foilSetup.js), and the board's colour (boards.js). Older laps stay empty: nobody knows.
-- Apply once to the live board, before the worker:
--   npx wrangler d1 execute efoil-racing --remote --file=migrate-2026-12-26-lap-setup.sql
-- Then deploy the worker: npx wrangler deploy

ALTER TABLE laps ADD COLUMN setup TEXT;
ALTER TABLE laps ADD COLUMN colour TEXT;
