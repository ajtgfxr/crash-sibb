-- Align an untouched legacy seed with the approved 1,000,000,000 CR reserve.
-- Existing deployments with player accounts or an already-adjusted seed are left unchanged.
UPDATE game_settings
SET value = 1000000000000
WHERE key = 'reserve_milli'
  AND (SELECT value FROM game_settings WHERE key = 'total_issued_milli') = 1000000000000000
  AND (SELECT COUNT(*) FROM users WHERE role = 'player') = 0;

UPDATE game_settings
SET value = 1000000000000
WHERE key = 'total_issued_milli'
  AND value = 1000000000000000
  AND (SELECT COUNT(*) FROM users WHERE role = 'player') = 0;
