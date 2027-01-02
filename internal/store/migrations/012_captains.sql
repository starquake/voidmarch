-- The bosses' captains (#417), by their number: the ship each commands this
-- season ('' for none), whether they had a big boss in the current round of
-- turns, and the ships that went down in their fights this season. Empty
-- until the server picks the season's captains, which it does at its start,
-- in the middle of a season too.
CREATE TABLE captains (
    id       INTEGER PRIMARY KEY,
    post     TEXT NOT NULL DEFAULT '',
    had_turn INTEGER NOT NULL DEFAULT 0,
    downs    INTEGER NOT NULL DEFAULT 0
) STRICT;
