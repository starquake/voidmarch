package integration_test

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/starquake/voidmarch/internal/game/captains"
	"github.com/starquake/voidmarch/internal/store"
)

// savedCaptains are the captains in the database at path, with no server
// running, after change, if any, ran on it.
func savedCaptains(t *testing.T, path, change string) []captains.Record {
	t.Helper()

	db, err := store.Open(t.Context(), path)
	if err != nil {
		t.Fatalf("store.Open() error = %v", err)
	}
	defer func() { _ = db.Close() }()
	if change != "" {
		if _, err = db.ExecContext(t.Context(), change); err != nil {
			t.Fatalf("%s: %v", change, err)
		}
	}
	saved, err := store.Captains(t.Context(), db)
	if err != nil {
		t.Fatalf("store.Captains() error = %v", err)
	}

	return saved
}

func TestCaptains_AServerPicksThemInTheMiddleOfASeasonAndKeepsThem(t *testing.T) {
	t.Parallel()

	dbPath := filepath.Join(t.TempDir(), "voidmarch.db")
	env := map[string]string{"DB_PATH": dbPath}
	// A season under way with ring 1 taken and its Dreadnought destroyed,
	// and no captains yet.
	savedCaptains(t, dbPath, `INSERT INTO frontier (id, open_rings) VALUES (1, 2);
		INSERT INTO dreadnoughts (faction, health, updated_at) VALUES ('nairan', 0.4, 1700000000)`)
	_, stop := runServer(t, env)
	stop()
	picked := savedCaptains(t, dbPath, "")
	if len(picked) != 15 || !captains.Assigned(picked) {
		t.Fatalf("captains after the first start %v, want all 15", picked)
	}

	_, stop = runServer(t, env)
	stop()
	if again := savedCaptains(t, dbPath, ""); !slices.Equal(again, picked) {
		t.Errorf("captains after a restart %v, want them kept, %v", again, picked)
	}

	db, err := store.Open(t.Context(), dbPath)
	if err != nil {
		t.Fatalf("store.Open() error = %v", err)
	}
	if err = store.NewSeason(t.Context(), db, time.Now()); err != nil {
		t.Fatalf("store.NewSeason() error = %v", err)
	}
	_ = db.Close()
	_, stop = runServer(t, env)
	stop()
	bigBosses := 0
	for i, r := range savedCaptains(t, dbPath, "") {
		if r.Post == "" || strings.HasPrefix(string(r.Post), "frigate:") {
			continue
		}
		bigBosses++
		if picked[i].HadTurn {
			t.Errorf("captain %d has a big boss two seasons in a row", r.ID)
		}
	}
	if bigBosses != 4 {
		t.Errorf("%d big bosses with a captain in the next season, want 4", bigBosses)
	}
}
