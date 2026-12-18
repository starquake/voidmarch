-- Companions and the hangar their ships came from are gone (#433): the
-- hangar's count and the companions' kills go with them.
DROP TABLE IF EXISTS hangar;

ALTER TABLE season_stats DROP COLUMN companion_kills;
