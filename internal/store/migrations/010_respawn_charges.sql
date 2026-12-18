-- Each player's respawn charges (#433): a rescue earns one, respawning
-- beside a squadmate uses one. A new season sets them back to 0.
ALTER TABLE players ADD COLUMN respawn_charges INTEGER NOT NULL DEFAULT 0;
