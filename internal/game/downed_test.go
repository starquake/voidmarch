package game_test

import (
	"slices"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// downAt is a ship report of a player down at (x, y).
func downAt(x, y float32) *pb.ClientMessage {
	return &pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{
		X: x, Y: y, Damage: sim.MaxDamage,
	}}}
}

var respawnBeside = &pb.ClientMessage{
	Kind: &pb.ClientMessage_RespawnBeside{RespawnBeside: &pb.RespawnBeside{}},
}

func TestDowned_RespawnBesideUsesAChargeAndNoneAtZero(t *testing.T) {
	t.Parallel()

	saves := make(chargeSaves, 10)
	hub, tick := testHub(t, WithSaveRespawnCharges(saves.save))
	a, _ := joinCharged(t, hub, 2)
	sends := []*pb.ClientMessage{respawnBeside, respawnBeside, respawnBeside}
	var got []uint32
	for _, msg := range sends {
		a.Send(downAt(0, 0))
		a.Send(msg)
		got = append(got, stepEach(t, tick, 1, []*Session{a}, func(int) *pb.ClientMessage {
			return state(0, 0)
		})[0].charges...)
	}

	if want := []uint32{1, 0}; !slices.Equal(got, want) {
		t.Errorf("respawn charges sent = %v after three RespawnBeside from 2, want %v", got, want)
	}
	for _, want := range []string{"a=1", "a=0", ""} {
		if got := saves.next(); got != want {
			t.Errorf("saved respawn charges %q, want %q", got, want)
		}
	}
}

func TestDowned_RespawnChargesOutliveALeave(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinCharged(t, hub, 2)
	a.Send(respawnBeside)
	tick(1)
	a.Leave()
	tick(1)

	// The database may not have the 1 yet: the hub's count is the newest.
	_, w := joinCharged(t, hub, 2)
	if got := w.GetRespawnCharges(); got != 1 {
		t.Errorf("Welcome respawn charges after leaving with 1 = %d, want 1", got)
	}
}
