package game_test

import (
	"slices"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

// defending is a hub on a development server with E4 and C4 cleared and no
// events on schedule, and a squadron of a's sent to E4 under attack (#409).
func defending(t *testing.T) (*Session, func(int), string) {
	t.Helper()

	hub, tick := testHub(t, WithDevelopment(), WithClearedSectors([]string{"E4", "C4"}), NoEvents)
	a, _ := join(t, hub, "a")
	j := chooseAndWait(t, a, "")
	nextSquadrons(t, a)
	a.Send(devAttack("E4"))
	a.Send(pickMission("E4"))
	if got := missionOf(nextSquadrons(t, a), j.GetName()); got != "E4" {
		t.Fatalf("mission = %q after a pick of E4 under attack, want E4", got)
	}

	return a, tick, j.GetName()
}

// missionAfter steps the hub n ticks with s's ship at (x, y), and returns
// the squadron's last mission sent meanwhile and the events that ended.
func missionAfter(
	t *testing.T,
	s *Session,
	tick func(int),
	n int,
	squadron string,
	x, y float32,
) (mission string, ended []*pb.EventEnded) {
	t.Helper()

	for range n {
		_, others := latest(t, s, tick, 1, x, y)
		for _, msg := range others {
			if list := msg.GetSquadrons(); list != nil {
				mission = missionOf(list, squadron)
			}
			if e := msg.GetEventEnded(); e != nil {
				ended = append(ended, e)
			}
		}
	}

	return mission, ended
}

func TestDefend_OnlyASectorUnderAttackCanBePickedOfTheCleared(t *testing.T) {
	t.Parallel()

	hub, _ := testHub(t, WithDevelopment(), WithClearedSectors([]string{"E4", "C4"}), NoEvents)
	a, _ := join(t, hub, "a")
	j := chooseAndWait(t, a, "")
	nextSquadrons(t, a)

	a.Send(pickMission("E4"))
	a.Send(pickMission("E3"))
	if got := missionOf(nextSquadrons(t, a), j.GetName()); got != "E3" {
		t.Fatalf("mission = %q after picks of E4 (cleared, no attack) and E3, want E3", got)
	}

	a.Send(devAttack("E4"))
	a.Send(pickMission("C4"))
	a.Send(pickMission("E4"))
	if got := missionOf(nextSquadrons(t, a), j.GetName()); got != "E4" {
		t.Errorf(
			"mission = %q after picks of C4 (cleared, no attack) and E4 (under attack), want E4",
			got,
		)
	}
}

func TestDefend_AWonAttackMovesTheMissionOnWithNoClear(t *testing.T) {
	t.Parallel()

	a, tick, squadron := defending(t)
	var mission string
	var ended []*pb.EventEnded
	var clears []string
	for i := range 60 * TickRate {
		snap, others := latest(t, a, tick, 1, 1100, 0)
		for _, msg := range others {
			if list := msg.GetSquadrons(); list != nil {
				mission = missionOf(list, squadron)
			}
			if e := msg.GetEventEnded(); e != nil {
				ended = append(ended, e)
			}
			if c := msg.GetSectorCleared(); c != nil {
				clears = append(clears, c.GetSector())
			}
		}
		if len(ended) > 0 {
			break
		}
		for _, e := range snap.GetEnemies() {
			if e.GetKind() == pb.EnemyKind_ENEMY_KIND_FRIGATE {
				hitFrigate(a, e.GetEnemyId(), uint32(1000+i)) //nolint:gosec // few shots.
			}
		}
		killAll(a, snap)
	}

	if len(ended) != 1 || !ended[0].GetWon() {
		t.Fatalf("ended = %+v, want the attack on E4 won", ended)
	}
	if mission == "E4" || mission == "" {
		t.Errorf("mission = %q once the attack was won, want the next default one", mission)
	}
	// The attack's Frigate drops its part; a held sector gives nothing more (#409, decision 2).
	if slices.Contains(clears, "E4") {
		t.Errorf(
			"sectors cleared = %v when the attack was won, want no clear of E4 and no reward",
			clears,
		)
	}
}

func TestDefend_ALostAttackKeepsTheMissionToClearTheSector(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t,
		WithDevelopment(),
		WithClearedSectors([]string{"E4", "C4"}),
		WithEventTimes(1<<30, 20, 1<<30, 1<<30),
	)
	a, _ := join(t, hub, "a")
	j := chooseAndWait(t, a, "")
	nextSquadrons(t, a)
	a.Send(devAttack("E4"))
	a.Send(pickMission("E4"))
	if got := missionOf(nextSquadrons(t, a), j.GetName()); got != "E4" {
		t.Fatalf("mission = %q after a pick of E4 under attack, want E4", got)
	}

	mission, ended := missionAfter(t, a, tick, 25, j.GetName(), 0, 0)
	if len(ended) != 1 || ended[0].GetWon() {
		t.Fatalf("ended = %+v, want the attack on E4 lost", ended)
	}
	if mission != "E4" {
		t.Errorf("mission = %q once E4 fell, want E4 kept, to clear it", mission)
	}
}

func TestDefend_ACalledOffAttackMovesTheMissionOn(t *testing.T) {
	t.Parallel()

	a, tick, squadron := defending(t)
	a.Send(devAttack("C4"))
	mission, ended := missionAfter(t, a, tick, 2, squadron, 0, 0)
	if len(ended) != 0 {
		t.Errorf("ended = %+v, want none: the attack was called off", ended)
	}
	if mission == "E4" || mission == "" {
		t.Errorf(
			"mission = %q once the attack on E4 was called off, want the next default one",
			mission,
		)
	}
}
