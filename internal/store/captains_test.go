package store_test

import (
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/starquake/voidmarch/internal/game/captains"
	. "github.com/starquake/voidmarch/internal/store"
)

func TestCaptains_ANewSeasonKeepsTheirTurnsAndNothingElse(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	db, err := Open(ctx, filepath.Join(t.TempDir(), "voidmarch.db"))
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	defer func() { _ = db.Close() }()

	if got, readErr := Captains(ctx, db); readErr != nil || len(got) != 0 {
		t.Errorf("Captains() on a fresh file = %v, %v; want none", got, readErr)
	}
	want := []captains.Record{
		{ID: 1, Post: captains.BattlecruiserPost, HadTurn: true, Downs: 2},
		{ID: 2, Post: "frigate:E4"},
	}
	// The second save is later in the season: one more ship shot down.
	for range 2 {
		want[0].Downs++
		if err = SaveCaptains(ctx, db, want); err != nil {
			t.Fatalf("SaveCaptains() error = %v", err)
		}
		got, readErr := Captains(ctx, db)
		if readErr != nil || !slices.Equal(got, want) {
			t.Errorf("Captains() = %v, %v; want %v", got, readErr, want)
		}
	}

	if err = NewSeason(ctx, db, time.Unix(1, 0)); err != nil {
		t.Fatalf("NewSeason() error = %v", err)
	}
	got, err := Captains(ctx, db)
	if want = []captains.Record{{ID: 1, HadTurn: true}, {ID: 2}}; err != nil ||
		!slices.Equal(got, want) {
		t.Errorf("Captains() after a new season = %v, %v; want %v", got, err, want)
	}
}

func TestOpen_ASeasonFromBeforeTheCaptainsGoesOn(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "voidmarch.db")
	db, err := Open(ctx, path)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	if err = SaveOpenRings(ctx, db, 2); err != nil {
		t.Fatalf("SaveOpenRings() error = %v", err)
	}
	if _, err = db.ExecContext(ctx, "DROP TABLE captains; PRAGMA user_version = 11"); err != nil {
		t.Fatalf("rolling the file back to version 11: %v", err)
	}
	_ = db.Close()

	db, err = Open(ctx, path)
	if err != nil {
		t.Fatalf("Open() again error = %v", err)
	}
	defer func() { _ = db.Close() }()
	rings, _, err := OpenRings(ctx, db)
	if err != nil || rings != 2 {
		t.Errorf("OpenRings() = %d, %v; want 2, the season as it was", rings, err)
	}
	if got, readErr := Captains(ctx, db); readErr != nil || len(got) != 0 {
		t.Errorf("Captains() = %v, %v; want none yet", got, readErr)
	}
}
