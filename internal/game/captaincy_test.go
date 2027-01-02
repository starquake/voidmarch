package game_test

import (
	"math/rand/v2"
	"slices"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/game/captains"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// seededRand is a repeatable random source.
func seededRand(seed uint64) *rand.Rand {
	return rand.New(rand.NewPCG(seed, seed)) //nolint:gosec // a test's randomness.
}

// crewMap has a Battlecruiser, a Frigate of each ring and no garrisons.
func crewMap() *world.Map {
	return &world.Map{
		Name:      "crew",
		NoEvents:  true,
		Garrisons: noGarrisons(),
		Bosses: []world.Boss{
			{Kind: world.Battlecruiser, Sector: "E3"},
			{Kind: "frigate", Sector: "C4"},
			{Kind: "frigate", Sector: "E2"},
			{Kind: "frigate", Sector: "A4"},
		},
	}
}

// captainsIn are the captains in snap, by the kind and fleet of their ship,
// failing t when a name is there twice.
func captainsIn(t *testing.T, snap *snapshot) map[string]captains.ID {
	t.Helper()

	out := map[string]captains.ID{}
	seen := map[uint32]bool{}
	for _, e := range snap.GetEnemies() {
		id := e.GetCaptain()
		if id == 0 {
			continue
		}
		if seen[id] {
			t.Errorf("captain %d commands two ships", id)
		}
		seen[id] = true
		out[e.GetKind().String()+" "+e.GetFaction().String()] = captains.ID(id)
	}

	return out
}

func TestCaptains_TheBigBossesAndTheFrigatesHaveTheirSeasonsNames(t *testing.T) {
	t.Parallel()

	var cleared []string
	for _, name := range slices.Concat(ringOf(1, 6), ringOf(2, 12), ringOf(3, 18)) {
		if !slices.ContainsFunc(
			crewMap().Bosses,
			func(b world.Boss) bool { return b.Sector == name },
		) {
			cleared = append(cleared, name)
		}
	}
	saves := make(chan []captains.Record, 2)
	hub, tick := testHub(
		t,
		WithMap(crewMap()),
		WithOpenRings(3),
		WithClearedSectors(cleared),
		WithSaveCaptains(func(r []captains.Record) { saves <- r }),
	)
	a, _ := join(t, hub, "a")
	got := captainsIn(t, must(latest(t, a, tick, 2, 0, 0)))
	fleets := map[string]sim.EnemyFaction{
		"ENEMY_KIND_BATTLECRUISER ENEMY_FACTION_KLAED":  sim.Klaed,
		"ENEMY_KIND_DREADNOUGHT ENEMY_FACTION_NAUTOLAN": sim.Nautolan,
		"ENEMY_KIND_FRIGATE ENEMY_FACTION_KLAED":        sim.Klaed,
		"ENEMY_KIND_FRIGATE ENEMY_FACTION_NAIRAN":       sim.Nairan,
		"ENEMY_KIND_FRIGATE ENEMY_FACTION_NAUTOLAN":     sim.Nautolan,
	}
	if len(got) != len(fleets) {
		t.Errorf("captains in the snapshot %v, want one for each of %v", got, fleets)
	}
	for ship, id := range got {
		if c, _ := captains.Of(id); c.Fleet != fleets[ship] {
			t.Errorf("%s has captain %+v, want one of its own fleet", ship, c)
		}
	}
	if saved := <-saves; len(saved) != 15 || len(saves) != 0 {
		t.Errorf("saved %d captains, then %d times more; want all 15 once, at the start",
			len(saved), len(saves))
	}
}

func TestCaptains_ARestartInTheMiddleOfASeasonKeepsThem(t *testing.T) {
	t.Parallel()

	saves := make(chan []captains.Record, 1)
	hub, tick := testHub(
		t,
		WithMap(crewMap()),
		WithSaveCaptains(func(r []captains.Record) { saves <- r }),
	)
	a, _ := join(t, hub, "a")
	before := captainsIn(t, must(latest(t, a, tick, 2, 0, 0)))
	if len(before) != 2 {
		t.Fatalf("captains %v, want the Battlecruiser's and the Frigate's of ring 1", before)
	}

	saved := <-saves
	for seed := range uint64(5) {
		again, tickAgain := testHub(
			t,
			WithSeed(seed+2),
			WithMap(crewMap()),
			WithCaptains(saved),
			WithSaveCaptains(func(r []captains.Record) {
				t.Errorf("seed %d: the captains were picked again: %v", seed, r)
			}),
		)
		b, _ := join(t, again, "a")
		after := captainsIn(t, must(latest(t, b, tickAgain, 2, 0, 0)))
		for ship, id := range before {
			if after[ship] != id {
				t.Errorf(
					"seed %d: %s has captain %d after a restart, want %d",
					seed,
					ship,
					after[ship],
					id,
				)
			}
		}
	}
}

func TestCaptains_ARaidHasTheDreadnoughtsOwnCaptain(t *testing.T) {
	t.Parallel()

	records := captains.Assign(seededRand(7), nil, nil)
	at := slices.IndexFunc(records, func(r captains.Record) bool {
		return r.Post == captains.DreadnoughtPost(sim.Klaed)
	})
	hub, tick := raidHub(t, WithCaptains(records))
	a, _ := join(t, hub, "a")
	_, raider := raided(t, a, tick, enterX, enterY)
	if got, want := captains.ID(raider.GetCaptain()), records[at].ID; got != want {
		t.Errorf("the raider's captain = %d, want the Kla'ed Dreadnought's, %d", got, want)
	}
}

func TestCaptains_AnAttacksFrigateHasNoName(t *testing.T) {
	t.Parallel()

	// The attack comes to the sector whose own Frigate had a name.
	hub, tick := testHub(
		t,
		WithMap(&world.Map{
			Name:      "attack",
			Garrisons: noGarrisons(),
			Bosses:    []world.Boss{{Kind: "frigate", Sector: "E4"}},
		}),
		WithClearedSectors([]string{"E4"}),
		WithEventTimes(5, 1<<30, 1<<30, 1<<30),
	)
	a, _ := join(t, hub, "a")
	f := frigateIn(must(latest(t, a, tick, 10, 0, 0)))
	if f == nil {
		t.Fatal("no Frigate came with the attack")
	}
	if got := f.GetCaptain(); got != 0 {
		t.Errorf("the attack's Frigate has captain %d, want nobody", got)
	}
}

func TestCaptains_TheTraitorsNumberIsOnTheNairanFrigate(t *testing.T) {
	t.Parallel()

	records := captains.Assign(seededRand(7), nil, nil)
	const traitor = captains.ID(2)
	sector, _ := sim.ParseSector("E2")
	for i := range records {
		if records[i].ID == traitor {
			records[i].Post = captains.FrigatePost(sector)
		} else if records[i].Post == captains.FrigatePost(sector) {
			records[i].Post = ""
		}
	}
	hub, tick := testHub(
		t,
		WithMap(&world.Map{
			Name:      "traitor",
			NoEvents:  true,
			Garrisons: noGarrisons(),
			Bosses:    []world.Boss{{Kind: "frigate", Sector: "E2"}},
		}),
		WithOpenRings(2),
		WithCaptains(records),
	)
	a, _ := join(t, hub, "a")
	f := frigateIn(must(latest(t, a, tick, 2, 0, 0)))
	if got := captains.ID(f.GetCaptain()); got != traitor ||
		f.GetFaction() != pb.EnemyFaction_ENEMY_FACTION_NAIRAN {
		t.Errorf(
			"the %v Frigate's captain = %d, want the traitor, %d",
			f.GetFaction(),
			got,
			traitor,
		)
	}
}
