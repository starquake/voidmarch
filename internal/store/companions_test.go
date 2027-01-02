package store_test

import (
	"path/filepath"
	"testing"

	"github.com/starquake/voidmarch/internal/players"
	. "github.com/starquake/voidmarch/internal/store"
)

func TestOpen_TheHangarAndCompanionKillsGo(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "voidmarch.db")
	db, err := Open(ctx, path)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	ps := players.NewStore(db)
	player, _, err := ps.Register(ctx, "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	// A version-10 file, with a hangar of 5 ships and companion kills saved.
	_, err = db.ExecContext(
		ctx,
		`CREATE TABLE hangar (id INTEGER PRIMARY KEY CHECK (id = 1), ships INTEGER NOT NULL) STRICT;
		INSERT INTO hangar (id, ships) VALUES (1, 5);
		ALTER TABLE season_stats ADD COLUMN companion_kills INTEGER NOT NULL DEFAULT 0;
		INSERT INTO season_stats (player_id, kills, companion_kills, rescues) VALUES (?, 4, 7, 2);
		DROP TABLE captains;
		PRAGMA user_version = 10`,
		player.ID,
	)
	if err != nil {
		t.Fatalf("rolling the file back to version 10: %v", err)
	}
	_ = db.Close()

	db, err = Open(ctx, path)
	if err != nil {
		t.Fatalf("Open() again error = %v", err)
	}
	defer func() { _ = db.Close() }()
	var tables int
	err = db.QueryRowContext(ctx, "SELECT count(*) FROM sqlite_schema WHERE name = 'hangar'").
		Scan(&tables)
	if err != nil || tables != 0 {
		t.Errorf("hangar tables after the migration = %d, %v; want none", tables, err)
	}
	standings, err := players.NewStore(db).Standings(ctx)
	if err != nil {
		t.Fatalf("Standings() error = %v", err)
	}
	want := players.Stats{Kills: 4, Rescues: 2}
	if len(standings) != 1 || standings[0].Stats != want {
		t.Errorf("Standings() = %+v, want Mo's kills and rescues kept: %+v", standings, want)
	}
}
