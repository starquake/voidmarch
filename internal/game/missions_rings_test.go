package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/sim"
)

// sendTo starts a squadron of s's own, sent to sector, and returns its name.
func sendTo(t *testing.T, s *Session, sector string) string {
	t.Helper()

	name := chooseAndWait(t, s, "").GetName()
	s.Send(pickMission(sector))
	for {
		if missionOf(nextSquadrons(t, s), name) == sector {
			return name
		}
	}
}

// centerOf is the middle of the named sector.
func centerOf(t *testing.T, name string) (x, y float32) {
	t.Helper()

	s, ok := sim.ParseSector(name)
	if !ok {
		t.Fatalf("no sector %q", name)
	}
	c := s.Center()

	return float32(c.X), float32(c.Y)
}

func TestMissions_AClosingRingMovesItsMissionsOn(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name    string
		cleared []string
		// closed is a's mission, in the ring that closes, and open b's.
		closed, open string
		// near is where a's ship is, the sector a's next mission should be.
		near string
	}{
		{"ring 2, when ring 1 falls back", ringOne(3), "F4", "E4", "D5"},
		{"ring 3, when ring 1 falls back", ringOne(3), "G4", "E4", "D5"},
		{
			"ring 3, when ring 2 falls back",
			append(ringOne(6), ringOf(2, 3)...), "G4", "B5", "D6",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			hub, tick := testHub(t, WithOpenRings(3), WithClearedSectors(tc.cleared), NoEvents)
			a, _ := join(t, hub, "a")
			b, _ := join(t, hub, "b")
			moved, kept := sendTo(t, a, tc.closed), sendTo(t, b, tc.open)

			x, y := centerOf(t, tc.near)
			_, toA := latest(t, a, tick, 1, x, y)
			_, toB := latest(t, b, tick, 1, 0, 0)
			if frontierIn(toA) == nil {
				t.Fatal("no ring closed")
			}
			for player, messages := range map[string][]*message{"a": toA, "b": toB} {
				var gotMoved, gotKept string
				for _, msg := range messages {
					if list := msg.GetSquadrons(); list != nil {
						gotMoved, gotKept = missionOf(list, moved), missionOf(list, kept)
					}
				}
				if gotMoved != tc.near {
					t.Errorf(
						"%s was told a's mission is %q after %s closed, want %s",
						player, gotMoved, tc.closed, tc.near,
					)
				}
				if gotKept != tc.open {
					t.Errorf(
						"%s was told b's mission is %q, want %s kept: it's open",
						player, gotKept, tc.open,
					)
				}
			}
		})
	}
}

func TestMissions_ALostAttackThatClosesARingMovesItsMissionsOn(t *testing.T) {
	t.Parallel()

	lost := ringOne(4)[0]
	hub, tick := testHub(t,
		WithDevelopment(),
		WithOpenRings(2),
		WithClearedSectors(ringOne(4)),
		WithEventTimes(1<<30, 20, 1<<30, 1<<30),
	)
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	a.Send(devAttack(lost))
	moved, defending := sendTo(t, a, "F4"), sendTo(t, b, lost)

	x, y := centerOf(t, "D5")
	var gotMoved, gotDefending string
	closed := false
	for range 25 {
		_, others := latest(t, a, tick, 1, x, y)
		closed = closed || frontierIn(others).GetOpenRings() == 1
		for _, msg := range others {
			if list := msg.GetSquadrons(); list != nil {
				gotMoved, gotDefending = missionOf(list, moved), missionOf(list, defending)
			}
		}
	}
	if !closed {
		t.Fatalf("ring 2 is still open after %s fell, want it closed", lost)
	}
	if gotMoved != "D5" {
		t.Errorf("mission = %q after ring 2 closed on F4, want D5, nearest the ship", gotMoved)
	}
	if gotDefending != lost {
		t.Errorf("mission = %q after %s fell, want it kept, to clear it", gotDefending, lost)
	}
}
