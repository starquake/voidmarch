package world_test

import (
	"errors"
	"math"
	"slices"
	"testing"

	"github.com/starquake/voidmarch/internal/sim"
	. "github.com/starquake/voidmarch/internal/world"
)

func TestLoad_TheEmbeddedMaps(t *testing.T) {
	t.Parallel()

	if got, want := Names(), []string{"e2e", "frontier"}; !slices.Equal(got, want) {
		t.Errorf("Names() = %v, want %v", got, want)
	}
	for _, name := range Names() {
		m, err := Load(name)
		if err != nil {
			t.Fatalf("Load(%q) error = %v", name, err)
		}
		if len(m.BossSectors("frigate")) == 0 {
			t.Errorf("%s has no Frigate", name)
		}
	}
	if _, err := Load(Default); err != nil {
		t.Errorf("the default map doesn't load: %v", err)
	}
}

func TestLoad_OnlyTheTestMapKeepsEventsAway(t *testing.T) {
	t.Parallel()

	for name, want := range map[string]bool{"e2e": true, "frontier": false} {
		if m, err := Load(name); err != nil || m.NoEvents != want {
			t.Errorf("Load(%q).NoEvents = %t, %v; want %t", name, m.NoEvents, err, want)
		}
	}
}

func TestLoad_OnlyTheTestMapHasADerelict(t *testing.T) {
	t.Parallel()

	for name, want := range map[string]int{"e2e": 1, "frontier": 0} {
		m, err := Load(name)
		if err != nil {
			t.Fatalf("Load(%q) error = %v", name, err)
		}
		if got := len(m.Derelicts); got != want {
			t.Errorf("%s has %d derelict spots, want %d", name, got, want)
		}
	}
}

func TestLoad_UnknownMap(t *testing.T) {
	t.Parallel()

	if _, err := Load("atlantis"); !errors.Is(err, ErrUnknownMap) {
		t.Errorf("Load(atlantis) error = %v, want %v", err, ErrUnknownMap)
	}
}

func TestParse(t *testing.T) {
	t.Parallel()

	m, err := Parse([]byte(`{"name":"t",
		"bosses":[{"kind":"frigate","sector":"C3"},{"kind":"other","sector":"E5"}],
		"garrisons":{"E4":2}}`))
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}
	if got := m.BossSectors("frigate"); len(got) != 1 || got[0].Name() != "C3" {
		t.Errorf("BossSectors(frigate) = %v, want [C3]", got)
	}
	e4, _ := sim.ParseSector("E4")
	c3, _ := sim.ParseSector("C3")
	if m.GarrisonSize(e4) != 2 || m.GarrisonSize(c3) != sim.GarrisonSize(1) {
		t.Errorf("garrisons E4 %d and C3 %d, want the map's 2 and ring 1's %d",
			m.GarrisonSize(e4), m.GarrisonSize(c3), sim.GarrisonSize(1))
	}
	for _, bad := range []string{
		`{`,
		`{"bosses":[]}`,
		`{"name":"t","bosses":[{"sector":"C3"}]}`,
		`{"name":"t","bosses":[{"kind":"frigate","sector":"Z9"}]}`,
		`{"name":"t","garrisons":{"Q1":2}}`,
		`{"name":"t","garrisons":{"C3":-1}}`,
		`{"name":"t","field":-1}`,
		`{"name":"t","bosses":[{"kind":"battlecruiser","sector":"C2"}]}`,
		`{"name":"t","bosses":[{"kind":"battlecruiser","sector":"D4"}]}`,
	} {
		if _, err = Parse([]byte(bad)); !errors.Is(err, ErrInvalidMap) {
			t.Errorf("Parse(%s) error = %v, want %v", bad, err, ErrInvalidMap)
		}
	}
}

func TestLoad_TheFrontierHasFrigatesInEveryRingEvenlySpaced(t *testing.T) {
	t.Parallel()

	m, err := Load("frontier")
	if err != nil {
		t.Fatalf("Load(frontier) error = %v", err)
	}
	byRing := map[int][]float64{}
	for _, s := range m.BossSectors("frigate") {
		c := s.Center()
		byRing[s.Ring()] = append(byRing[s.Ring()], math.Atan2(c.X, -c.Y))
	}
	for ring, want := range map[int]int{1: 3, 2: 4, 3: 6} {
		angles := byRing[ring]
		if len(angles) != want {
			t.Errorf("ring %d has %d Frigates, want %d", ring, len(angles), want)

			continue
		}
		// Evenly spaced: every pair of neighbours a whole turn / want apart.
		slices.Sort(angles)
		for i := range angles {
			next := angles[(i+1)%len(angles)]
			gap := math.Mod(next-angles[i]+2*math.Pi, 2*math.Pi)
			if math.Abs(gap-2*math.Pi/float64(want)) > 0.2 {
				t.Errorf(
					"ring %d: Frigates %.2f rad apart, want about %.2f",
					ring,
					gap,
					2*math.Pi/float64(want),
				)
			}
		}
	}
}

func TestLoad_TheFrontierHasOneBattlecruiserInRingOne(t *testing.T) {
	t.Parallel()

	m, err := Load("frontier")
	if err != nil {
		t.Fatalf("Load(frontier) error = %v", err)
	}
	cruisers := m.BossSectors(Battlecruiser)
	if len(cruisers) != 1 || cruisers[0].Ring() != 1 {
		t.Fatalf("Battlecruisers in %v, want one in ring 1 (#94)", cruisers)
	}
	if slices.Contains(m.BossSectors("frigate"), cruisers[0]) {
		t.Errorf("the Battlecruiser shares %s with a Frigate", cruisers[0].Name())
	}
}
