package players_test

import (
	"errors"
	"maps"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/testutil"
)

// newStore is a store on a fresh temporary database.
func newStore(t *testing.T) *Store {
	t.Helper()

	return NewStore(testutil.OpenDB(t))
}

func TestStore_Register(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	player, token, err := store.Register(t.Context(), "  Sanne  ")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	if got, want := player.Name, "Sanne"; got != want {
		t.Errorf("player.Name = %q, want %q", got, want)
	}
	if got, want := len(token), 32; got != want {
		t.Errorf("len(token) = %d, want %d", got, want)
	}
	if player.ID == "" {
		t.Error("player.ID is empty")
	}

	found, ok, err := store.ByToken(t.Context(), token)
	if err != nil {
		t.Fatalf("ByToken() error = %v", err)
	}
	if got, want := ok, true; got != want {
		t.Fatalf("ByToken() ok = %t, want %t", got, want)
	}
	if found.ID != player.ID || found.Name != player.Name || len(found.Unlocks) != 0 ||
		found.Loadout != (sim.Loadout{}) {
		t.Errorf("ByToken() = %+v, want %+v with no unlocks yet", found, player)
	}
}

func TestStore_SaveUnlock(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	player, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	zapper := sim.Part(sim.WeaponZapper)
	for _, tier := range []sim.Tier{sim.TierPlain, sim.TierMega} {
		if err = store.SaveUnlock(t.Context(), player.ID, zapper, tier); err != nil {
			t.Fatalf("SaveUnlock(%v) error = %v", tier, err)
		}
	}

	found, _, err := store.ByToken(t.Context(), token)
	if err != nil {
		t.Fatalf("ByToken() error = %v", err)
	}
	if got, want := found.Unlocks, (sim.Unlocks{zapper: sim.TierMega}); !maps.Equal(got, want) {
		t.Errorf("ByToken().Unlocks = %v, want %v", got, want)
	}
}

func TestStore_RegisterGivesDistinctPlayers(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	a, tokenA, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	b, tokenB, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	if a.ID == b.ID || tokenA == tokenB {
		t.Errorf("two registrations share an id or token: %v %q, %v %q", a, tokenA, b, tokenB)
	}
}

func TestStore_ByTokenUnknown(t *testing.T) {
	t.Parallel()

	_, ok, err := newStore(t).ByToken(t.Context(), "nope")
	if err != nil || ok {
		t.Errorf("ByToken(unknown) = _, %t, %v, want false, nil", ok, err)
	}
}

func TestStore_Known(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	tokens := make([]string, 0, 2)
	for _, name := range []string{"Sanne", "Mo"} {
		_, token, err := store.Register(t.Context(), name)
		if err != nil {
			t.Fatalf("Register(%q) error = %v", name, err)
		}
		tokens = append(tokens, token)
	}

	tests := []struct {
		name   string
		tokens []string
		want   []string
	}{
		{name: "none asked", tokens: nil, want: []string{}},
		{name: "unknown", tokens: []string{"nope", ""}, want: []string{}},
		{name: "known", tokens: []string{tokens[0]}, want: []string{tokens[0]}},
		{
			name:   "mixed, in the order given",
			tokens: []string{tokens[1], "nope", tokens[0]},
			want:   []string{tokens[1], tokens[0]},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			got, err := store.Known(t.Context(), tc.tokens)
			if err != nil {
				t.Fatalf("Known() error = %v", err)
			}
			if !slices.Equal(got, tc.want) {
				t.Errorf("Known() = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestStore_KnownDatabaseFailure(t *testing.T) {
	t.Parallel()

	db := testutil.OpenDB(t)
	_ = db.Close()
	if _, err := NewStore(db).Known(t.Context(), []string{"nope"}); err == nil {
		t.Error("Known() on a closed database = nil error, want one")
	}
}

func TestStore_RegisterRejectsNames(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"", "   ", strings.Repeat("x", MaxNameLength+1), "Mo!", "<b>", "San\tne"} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			_, _, err := newStore(t).Register(t.Context(), name)
			if got, want := err, ErrInvalidName; !errors.Is(got, want) {
				t.Errorf("Register(%q) error = %v, want %v", name, got, want)
			}
		})
	}
}

func TestStore_RegisterAcceptsNames(t *testing.T) {
	t.Parallel()

	for _, name := range []string{"Mo", "Joost-2", "space_pilot", "Zo\u00eb", strings.Repeat("x", MaxNameLength)} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			if _, _, err := newStore(t).Register(t.Context(), name); err != nil {
				t.Errorf("Register(%q) error = %v", name, err)
			}
		})
	}
}

func TestStore_ConcurrentUse(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	var wg sync.WaitGroup
	for range 50 {
		wg.Go(func() {
			_, token, err := store.Register(t.Context(), "Mo")
			if err != nil {
				t.Errorf("Register() error = %v", err)

				return
			}
			if _, ok, err := store.ByToken(t.Context(), token); err != nil || !ok {
				t.Errorf("ByToken() = _, %t, %v, lost a registration", ok, err)
			}
		})
	}
	wg.Wait()
}

func TestStore_KeepsOnlyATokenHash(t *testing.T) {
	t.Parallel()

	db := testutil.OpenDB(t)
	_, token, err := NewStore(db).Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	var n int
	row := db.QueryRowContext(
		t.Context(),
		"SELECT count(*) FROM players WHERE token_hash = ?",
		token,
	)
	if err = row.Scan(&n); err != nil {
		t.Fatalf("counting: %v", err)
	}
	if n != 0 {
		t.Error("the database holds the token itself")
	}
}

func TestStore_Touch(t *testing.T) {
	t.Parallel()

	db := testutil.OpenDB(t)
	at := time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC)
	store := NewStore(db, WithClock(func() time.Time { return at }))
	player, _, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	if err = store.Touch(t.Context(), player.ID); err != nil {
		t.Fatalf("Touch() error = %v", err)
	}

	var seen int64
	row := db.QueryRowContext(
		t.Context(),
		"SELECT last_seen_at FROM players WHERE id = ?",
		player.ID,
	)
	if err = row.Scan(&seen); err != nil {
		t.Fatalf("reading last_seen_at: %v", err)
	}
	if got, wantSec := seen, at.Unix(); got != wantSec {
		t.Errorf("last_seen_at = %d, want %d", got, wantSec)
	}
}

func TestStore_Expire(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC)
	store := NewStore(testutil.OpenDB(t), WithClock(func() time.Time { return now }))
	register := func(name string) (Player, string) {
		t.Helper()
		player, token, err := store.Register(t.Context(), name)
		if err != nil {
			t.Fatalf("Register(%q) error = %v", name, err)
		}

		return player, token
	}
	_, unused := register("Unused")
	played, playedToken := register("Played")
	if err := store.Touch(t.Context(), played.ID); err != nil {
		t.Fatalf("Touch() error = %v", err)
	}
	now = now.Add(UnusedLifetime - time.Second)
	_, fresh := register("Fresh")

	now = now.Add(time.Second)
	n, err := store.Expire(t.Context())
	if err != nil {
		t.Fatalf("Expire() error = %v", err)
	}
	if got, want := n, 1; got != want {
		t.Errorf("Expire() = %d, want %d", got, want)
	}
	for token, want := range map[string]bool{unused: false, playedToken: true, fresh: true} {
		_, ok, err := store.ByToken(t.Context(), token)
		if err != nil || ok != want {
			t.Errorf("ByToken() after Expire = _, %t, %v, want %t, nil", ok, err, want)
		}
	}
}

func TestStore_SaveLoadout(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	player, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	want := sim.Loadout{Weapon: sim.WeaponZapper, Engine: sim.EngineBurst, Shield: sim.ShieldRound}
	if err = store.SaveLoadout(t.Context(), player.ID, want); err != nil {
		t.Fatalf("SaveLoadout() error = %v", err)
	}

	found, _, err := store.ByToken(t.Context(), token)
	if err != nil {
		t.Fatalf("ByToken() error = %v", err)
	}
	if got := found.Loadout; got != want {
		t.Errorf("ByToken().Loadout = %+v, want %+v", got, want)
	}
}

func TestStore_SaveStats(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	player, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	if found, _, _ := store.ByToken(t.Context(), token); found.Stats != (Stats{}) {
		t.Errorf("ByToken().Stats before any were saved = %+v, want all zero", found.Stats)
	}
	for _, want := range []Stats{
		{Kills: 1, Shots: 4, Hits: 2},
		{Kills: 9, Shots: 40, Hits: 17, Deaths: 2, Rescues: 1, Sectors: 5},
	} {
		if err = store.SaveStats(t.Context(), player.ID, want); err != nil {
			t.Fatalf("SaveStats(%+v) error = %v", want, err)
		}
		var found Player
		if found, _, err = store.ByToken(t.Context(), token); err != nil || found.Stats != want {
			t.Errorf("ByToken().Stats = %+v, %v; want %+v", found.Stats, err, want)
		}
	}
}

func TestStore_SaveRespawnCharges(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	player, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	if found, _, _ := store.ByToken(t.Context(), token); found.RespawnCharges != 0 {
		t.Errorf(
			"ByToken().RespawnCharges before any were saved = %d, want 0",
			found.RespawnCharges,
		)
	}
	for _, want := range []int{sim.MaxRespawnCharges, 1} {
		if err = store.SaveRespawnCharges(t.Context(), player.ID, want); err != nil {
			t.Fatalf("SaveRespawnCharges(%d) error = %v", want, err)
		}
		var found Player
		found, _, err = store.ByToken(t.Context(), token)
		if err != nil || found.RespawnCharges != want {
			t.Errorf("ByToken().RespawnCharges = %d, %v; want %d", found.RespawnCharges, err, want)
		}
	}
}

func TestStore_Standings(t *testing.T) {
	t.Parallel()

	store := newStore(t)
	var ids []string
	for i, name := range []string{"Mo", "Ilse", "Teun"} {
		player, _, err := store.Register(t.Context(), name)
		if err != nil {
			t.Fatalf("Register(%s) error = %v", name, err)
		}
		if i < 2 {
			ids = append(ids, player.ID)
			if err = store.SaveStats(t.Context(), player.ID, Stats{Kills: i + 1}); err != nil {
				t.Fatalf("SaveStats(%s) error = %v", name, err)
			}
		}
	}

	got, err := store.Standings(t.Context())
	if err != nil {
		t.Fatalf("Standings() error = %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("Standings() = %+v, want Mo and Ilse, and not Teun, who has no stats", got)
	}
	for _, s := range got {
		want := map[string]Stats{ids[0]: {Kills: 1}, ids[1]: {Kills: 2}}[s.ID]
		if s.Stats != want || s.Name == "" {
			t.Errorf("standing %+v, want named, with %+v", s, want)
		}
	}
}
