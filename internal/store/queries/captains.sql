-- name: Captains :many
SELECT id, post, had_turn, downs FROM captains ORDER BY id;

-- name: SaveCaptain :exec
INSERT INTO captains (id, post, had_turn, downs) VALUES (?, ?, ?, ?)
ON CONFLICT (id) DO UPDATE SET
    post = excluded.post,
    had_turn = excluded.had_turn,
    downs = excluded.downs;
