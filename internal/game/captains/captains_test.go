package captains_test

import (
	"math/rand/v2"
	"slices"
	"strings"
	"testing"

	. "github.com/starquake/voidmarch/internal/game/captains"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// seeded is a repeatable random source.
func seeded(seed uint64) *rand.Rand {
	return rand.New(rand.NewPCG(seed, seed)) //nolint:gosec // a test's randomness.
}

// frontierFrigates are the sectors with a Frigate on the map the game is
// played on.
func frontierFrigates(t *testing.T) []sim.Sector {
	t.Helper()

	m, err := world.Load(world.Default)
	if err != nil {
		t.Fatalf("world.Load() error = %v", err)
	}

	return m.BossSectors("frigate")
}

// fleetOf is the fleet whose ship post is.
func fleetOf(t *testing.T, post Post) sim.EnemyFaction {
	t.Helper()

	kind, what, _ := strings.Cut(string(post), ":")
	switch kind {
	case "battlecruiser":
		return sim.Klaed
	case "dreadnought":
		return sim.EnemyFaction(what)
	default:
	}
	s, ok := sim.ParseSector(what)
	if !ok {
		t.Fatalf("post %q names no sector", post)
	}

	return sim.FactionOfRing(s.Ring())
}

// bigPost reports whether post is a big boss.
func bigPost(post Post) bool {
	return post != "" && !strings.HasPrefix(string(post), "frigate:")
}

func TestAll_HasTheFifteenCaptainsOfTheThreeFleets(t *testing.T) {
	t.Parallel()

	count := map[sim.EnemyFaction]int{}
	names := map[string]bool{}
	for i, c := range All() {
		count[c.Fleet]++
		names[c.Name] = true
		if got, ok := Of(c.ID); !ok || got != c || int(c.ID) != i+1 {
			t.Errorf("Of(%d) = %+v, %t, want captain %d, %+v", c.ID, got, ok, i+1, c)
		}
		if c.Title == "" {
			t.Errorf("%s has no title", c.Name)
		}
	}
	if count[sim.Klaed] != 6 || count[sim.Nairan] != 4 || count[sim.Nautolan] != 5 ||
		len(names) != 15 {
		t.Errorf(
			"captains per fleet = %v, %d names, want 6, 4 and 5, all different",
			count,
			len(names),
		)
	}
	for _, id := range []ID{0, -1, 16} {
		if c, ok := Of(id); ok {
			t.Errorf("Of(%d) = %+v, want nobody", id, c)
		}
	}
}

func TestAssign_EverySeasonHasAllFifteenOnceAndOneTraitor(t *testing.T) {
	t.Parallel()

	frigates := frontierFrigates(t)
	for seed := range uint64(50) {
		rng := seeded(seed)
		var saved []Record
		for season := range 12 {
			saved = Assign(rng, saved, frigates)
			posts := map[Post]ID{}
			var traitors []ID
			for _, r := range saved {
				c, _ := Of(r.ID)
				if other, taken := posts[r.Post]; taken || r.Post == "" {
					t.Fatalf(
						"seed %d, season %d: %s has post %q, taken by %d",
						seed,
						season,
						c.Name,
						r.Post,
						other,
					)
				}
				posts[r.Post] = r.ID
				if fleet := fleetOf(t, r.Post); fleet != c.Fleet {
					traitors = append(traitors, r.ID)
					if c.Fleet != sim.Klaed || fleet != sim.Nairan || bigPost(r.Post) {
						t.Errorf("seed %d, season %d: %s commands %s", seed, season, c.Name, r.Post)
					}
				}
			}
			if len(saved) != 15 {
				t.Fatalf("seed %d, season %d: %d captains, want 15", seed, season, len(saved))
			}
			for _, p := range []Post{
				BattlecruiserPost,
				DreadnoughtPost(sim.Klaed),
				DreadnoughtPost(sim.Nairan),
				DreadnoughtPost(sim.Nautolan),
			} {
				if posts[p] == 0 {
					t.Errorf("seed %d, season %d: nobody commands %s", seed, season, p)
				}
			}
			if len(traitors) != 1 || Traitor(saved) != traitors[0] {
				t.Errorf("seed %d, season %d: traitors %v, Traitor() = %d, want the same one",
					seed, season, traitors, Traitor(saved))
			}
			// 13 Frigates, with 11 names left for them.
			nameless := 0
			for _, s := range frigates {
				if posts[FrigatePost(s)] == 0 {
					nameless++
					if sim.FactionOfRing(s.Ring()) != sim.Nautolan {
						t.Errorf(
							"seed %d, season %d: the Frigate in %s has no name",
							seed,
							season,
							s.Name(),
						)
					}
				}
			}
			if nameless != 2 {
				t.Errorf(
					"seed %d, season %d: %d Frigates without a name, want 2",
					seed,
					season,
					nameless,
				)
			}
		}
	}
}

func TestAssign_ANameComesBackToABigBossOnlyAfterItsWholeFleetHadATurn(t *testing.T) {
	t.Parallel()

	frigates := frontierFrigates(t)
	// How many seasons a round takes: 6 Kla'ed for 2 ships, 4 Nairan and 5
	// Nautolan for 1 each.
	round := map[sim.EnemyFaction]int{sim.Klaed: 3, sim.Nairan: 4, sim.Nautolan: 5}
	size := map[sim.EnemyFaction]int{sim.Klaed: 6, sim.Nairan: 4, sim.Nautolan: 5}
	for seed := range uint64(50) {
		rng := seeded(seed)
		var saved []Record
		turns := map[sim.EnemyFaction]map[ID]int{}
		for season := 1; season <= 60; season++ {
			saved = Assign(rng, saved, frigates)
			for _, r := range saved {
				if c, _ := Of(r.ID); bigPost(r.Post) {
					if turns[c.Fleet] == nil {
						turns[c.Fleet] = map[ID]int{}
					}
					turns[c.Fleet][r.ID]++
				}
			}
			for fleet, seasons := range round {
				if season%seasons != 0 {
					continue
				}
				for id, n := range turns[fleet] {
					if n != season/seasons || len(turns[fleet]) != size[fleet] {
						t.Fatalf(
							"seed %d: after %d seasons captain %d had %d turns, of %v, want %d each",
							seed,
							season,
							id,
							n,
							turns[fleet],
							season/seasons,
						)
					}
				}
			}
		}
	}
}

func TestAssign_IsRepeatableAndDiffersBetweenSeeds(t *testing.T) {
	t.Parallel()

	frigates := frontierFrigates(t)
	first := Assign(seeded(1), nil, frigates)
	if again := Assign(seeded(1), nil, frigates); !slices.Equal(first, again) {
		t.Errorf("seed 1 gave %v, then %v", first, again)
	}
	if other := Assign(seeded(2), nil, frigates); slices.Equal(first, other) {
		t.Errorf("seeds 1 and 2 both gave %v", first)
	}
	if !Assigned(first) || Assigned(nil) || Assigned([]Record{{ID: 1, HadTurn: true}}) {
		t.Error("Assigned() should tell a season with captains from one without")
	}
}

func TestAssign_WithNoNairanFrigateThereIsNoTraitor(t *testing.T) {
	t.Parallel()

	d3, _ := sim.ParseSector("D3")
	records := Assign(seeded(1), nil, []sim.Sector{d3})
	if got := Traitor(records); got != 0 {
		t.Errorf("Traitor() = %d on a map with one Kla'ed Frigate, want none", got)
	}
	frigates := 0
	for _, r := range records {
		if r.Post == FrigatePost(d3) {
			frigates++
		}
	}
	if frigates != 1 {
		t.Errorf("%d captains on D3's Frigate, want one", frigates)
	}
}
