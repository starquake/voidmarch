-- name: ForgetClearedSectors :exec
DELETE FROM cleared_sectors;

-- name: ForgetFrontier :exec
DELETE FROM frontier;

-- name: ForgetDreadnoughts :exec
DELETE FROM dreadnoughts;

-- name: ForgetUnlocks :exec
DELETE FROM unlocks;

-- name: ForgetLoadouts :exec
UPDATE players SET weapon = '', engine = '', shield = '';

-- name: ForgetRespawnCharges :exec
UPDATE players SET respawn_charges = 0;

-- name: ForgetStats :exec
DELETE FROM season_stats;

-- name: StartSeason :exec
UPDATE season SET started_at = ?, won_at = NULL WHERE id = 1;

-- name: ReleaseCaptains :exec
UPDATE captains SET post = '', downs = 0;
