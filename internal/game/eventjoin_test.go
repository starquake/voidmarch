package game_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

// wantAttackOn fails unless e is an attack on sector.
func wantAttackOn(t *testing.T, what string, e *pb.WorldEvent, sector string) {
	t.Helper()

	if e.GetKind() != pb.WorldEventKind_WORLD_EVENT_KIND_ATTACK || e.GetSector() != sector {
		t.Fatalf("%s = %+v, want an attack on %s", what, e, sector)
	}
}

// wantFallen fails unless ended holds just the attack on sector, lost.
func wantFallen(t *testing.T, ended []*pb.EventEnded, sector string) {
	t.Helper()

	if len(ended) != 1 || ended[0].GetWon() {
		t.Fatalf("ended = %+v, want the attack on %s lost", ended, sector)
	}
	wantAttackOn(t, "the ended event", ended[0].GetEvent(), sector)
}

func TestEventJoin_AJoinerIsToldOfTheAttackRunningAndOfItsSectorFalling(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t,
		WithClearedSectors([]string{"E4"}),
		WithEventTimes(1, 40, 1<<30, 1<<30),
	)
	a, _ := join(t, hub, "a")
	if started, _, _ := eventMessages(t, a, tick, 3, 0, 0); len(started) != 1 {
		t.Fatalf("%d events started, want the attack", len(started))
	}

	b, w := join(t, hub, "b")
	wantAttackOn(t, "the joiner's world event", w.GetWorldEvent(), "E4")
	ended := make([]*pb.EventEnded, 0, 1)
	for range 45 {
		start, end, _ := eventMessages(t, b, tick, 1, 0, 0)
		ended = append(ended, end...)
		drain(a)
		// The next event may start once the attack is over; the attack itself came only in the Welcome.
		for _, s := range start {
			e := s.GetEvent()
			if e.GetKind() == pb.WorldEventKind_WORLD_EVENT_KIND_ATTACK && e.GetSector() == "E4" {
				t.Errorf("the joiner got EventStarted %+v, want the attack only in its Welcome", s)
			}
		}
	}
	wantFallen(t, ended, "E4")
}

func TestEventJoin_AJoinerIsToldOfAnAttackThatStartedWithNobodyOnline(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t,
		WithClearedSectors([]string{"E4"}),
		WithEventTimes(1<<30, 1<<30, 40, 30),
	)
	tick(32)

	a, w := join(t, hub, "a")
	wantAttackOn(t, "the joiner's world event", w.GetWorldEvent(), "E4")
	_, ended, _ := eventMessages(t, a, tick, 45, 0, 0)
	wantFallen(t, ended, "E4")
}

func TestEventJoin_ADevelopmentAttackCanBeShort(t *testing.T) {
	t.Parallel()

	const seconds = 2
	hub, tick := testHub(t, WithDevelopment(), WithClearedSectors([]string{"E4"}), NoEvents)
	a, _ := join(t, hub, "a")
	a.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_DevStartAttack{
		DevStartAttack: &pb.DevStartAttack{Sector: "E4", Seconds: seconds},
	}})
	started, _, snap := eventMessages(t, a, tick, 1, 0, 0)
	if len(started) != 1 {
		t.Fatalf("%d events started, want the attack", len(started))
	}
	wantAttackOn(t, "the started event", started[0].GetEvent(), "E4")
	got, want := started[0].GetEvent().GetEndsTick(), snap.GetTick()+seconds*TickRate
	if got < want-1 || got > want+1 {
		t.Errorf("ends at tick %d, want about %d", got, want)
	}

	_, ended, _ := eventMessages(t, a, tick, seconds*TickRate+2, 0, 0)
	wantFallen(t, ended, "E4")
}

func TestEventJoin_ADevelopmentAttackLastsAtMostAnHour(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithDevelopment(), WithClearedSectors([]string{"E4"}), NoEvents)
	a, _ := join(t, hub, "a")
	a.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_DevStartAttack{
		DevStartAttack: &pb.DevStartAttack{Sector: "E4", Seconds: math.MaxUint32},
	}})
	started, _, snap := eventMessages(t, a, tick, 1, 0, 0)
	if len(started) != 1 {
		t.Fatalf("%d events started, want the attack", len(started))
	}
	got, want := started[0].GetEvent().GetEndsTick(), snap.GetTick()+60*60*TickRate
	if got < want-1 || got > want+1 {
		t.Errorf("ends at tick %d, want about %d, an hour on", got, want)
	}
}
