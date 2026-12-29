package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

func TestCharges_ARescueThatDropsTwoSlowRescuersKeepsTheHubRunning(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithDerelictAt(0, -600))
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	c, _ := join(t, hub, "c")
	// a and b hover within the rescue range; c watches from past it.
	sends := func(i int) *pb.ClientMessage {
		switch i {
		case 0:
			return state(60, -600)
		case 1:
			return state(-90, -600)
		default:
			return state(0, -400)
		}
	}
	// The rescue ends on tick rescueTicks-1. a and b stop reading SendQueue
	// ticks before it, so their queues are full then: a's charge drops a,
	// and telling b that a left drops b too.
	stepEach(t, tick, rescueTicks-SendQueue-2, []*Session{a, b, c}, sends)
	var rescued bool
	for range SendQueue + 1 {
		c.Send(sends(2))
		tick(1)
		for {
			msg := next(t, c)
			rescued = rescued || msg.GetDerelictRescued() != nil
			if msg.GetSnapshot() != nil {
				break
			}
		}
	}

	if !rescued {
		t.Fatal("the derelict was never rescued")
	}
	if !closed(a) || !closed(b) {
		t.Error("a slow rescuer was kept")
	}
	// The hub still steps: c gets the next tick's snapshot.
	latest(t, c, tick, 1, 0, -400)
}
