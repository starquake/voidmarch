package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// want fails unless want is the next unlock saved. The saves are in
// order, so it also shows that nothing else was saved before it.
func (u unlockSaves) want(t *testing.T, want, why string) {
	t.Helper()

	if got := u.next(t); got != want {
		t.Errorf("saved %q, want %q: %s", got, want, why)
	}
}

// A server that crashes runs nothing more, so what a crash leaves is what
// was saved until then (#666).
func TestDroppedParts_TheLowerTierIsSavedWhenTheMinuteIsOver(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name   string
		leaves bool
	}{
		{"the owner stays", false},
		{"the owner leaves", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			saves := make(unlockSaves, 8)
			hub, tick := testHub(t, WithDevelopment(), WithSaveUnlock(saves.save))
			a, _ := joinWith(t, hub, "a", megaZapper())
			b, _ := join(t, hub, "b")
			goDown(a, 0, 400)
			dropped := droppedSince(t, a, tick)
			if len(dropped) != 1 {
				t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
			}
			if tc.leaves {
				a.Leave()
			}
			// wait lets n ticks pass, with the players still there talking.
			wait := func(n uint32) {
				for range n {
					b.Send(state(0, 0))
					if !tc.leaves {
						a.Send(zapperShip(0, 400, sim.MaxDamage))
					}
					droppedSince(t, b, tick)
					droppedSince(t, a, tick)
				}
			}

			// wait ticks twice a round.
			lifetime := dropped[0].GetGoneTick() - dropped[0].GetTick()
			wait(lifetime/2 - 1)
			b.Send(&pb.ClientMessage{
				Kind: &pb.ClientMessage_DevRaiseWeapon{DevRaiseWeapon: &pb.DevRaiseWeapon{}},
			})
			saves.want(t, "b autoCannon Super", "a's zapper is not saved lower while it lies there")
			wait(2)
			saves.want(t, "a zapper Super", "the minute is over")
		})
	}
}

func TestDroppedParts_ATierGainedMeanwhileIsSavedWithTheOneThatLiesThere(t *testing.T) {
	t.Parallel()

	zapper := sim.Part(sim.WeaponZapper)
	for _, tc := range []struct {
		name                 string
		start                sim.Tier
		meanwhile, back, end string
	}{
		{"Super", sim.TierSuper, "a zapper Mega", "a zapper Mega", "a zapper Super"},
		{"Mega", sim.TierMega, "a zapper Hyper", "a zapper Hyper", "a zapper Mega"},
		{"Hyper", sim.TierHyper, "a zapper Hyper", "a zapper Hyper", "a zapper Hyper"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			for _, brought := range []bool{true, false} {
				saves := make(unlockSaves, 8)
				hub, tick := testHub(
					t, WithEnemyAt(0, 200), WithDropChance(1), WithSaveUnlock(saves.save),
				)
				owned := sim.DefaultUnlocks()
				owned[zapper] = tc.start
				a, _ := joinWith(t, hub, "a", owned)
				// b can raise only the zapper, so b's kill drops one.
				nearlyAll := hyperEverything()
				nearlyAll[zapper] = sim.TierPlain
				b, _ := joinWith(t, hub, "b", nearlyAll)
				chooseAndWait(t, b, chooseAndWait(t, a, "").GetName())

				goDown(a, 0, -1500)
				dropped := droppedSince(t, b, tick)
				if len(dropped) != 1 {
					t.Fatalf("b was told of %d dropped parts, want 1", len(dropped))
				}
				b.Send(state(0, 180))
				b.Send(collect(killEnemy(t, b).GetId()))
				saves.want(t, "b zapper Super", "b took the kill's zapper")
				saves.want(t, tc.meanwhile, "a stop now would give a's own zapper back too")

				if brought {
					b.Send(collect(dropped[0].GetId()))
					saves.want(t, tc.back, "a's own zapper is back")

					continue
				}
				a.Leave()
				b.Leave()
				tick(int(dropped[0].GetGoneTick() - dropped[0].GetTick()))
				saves.want(t, tc.end, "the minute is over")
			}
		})
	}
}

func TestDroppedParts_AnotherPartGainedMeanwhileIsSavedAtItsOwnTier(t *testing.T) {
	t.Parallel()

	saves := make(unlockSaves, 8)
	hub, tick := testHub(t, WithDevelopment(), WithSaveUnlock(saves.save))
	a, _ := joinWith(t, hub, "a", megaZapper())
	goDown(a, 0, 400)
	if got := droppedSince(t, a, tick); len(got) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(got))
	}

	// With the auto cannon fitted, that is the part raised.
	a.Send(state(0, 400))
	a.Send(&pb.ClientMessage{
		Kind: &pb.ClientMessage_DevRaiseWeapon{DevRaiseWeapon: &pb.DevRaiseWeapon{}},
	})
	saves.want(t, "a autoCannon Super", "only the zapper lies there")
}

func TestDroppedParts_AClearedSectorsRewardIsSavedWithTheOneThatLiesThere(t *testing.T) {
	t.Parallel()

	zapper := sim.Part(sim.WeaponZapper)
	saves := make(unlockSaves, 8)
	m := &world.Map{Name: "test", Garrisons: map[string]int{"E4": 1}}
	hub, tick := testHub(t, WithEveryEnemy(), WithMap(m), WithSaveUnlock(saves.save))
	// The reward can only be the zapper.
	owned := hyperEverything()
	owned[zapper] = sim.TierMega
	a, _ := joinWith(t, hub, "a", owned)
	b, _ := joinWith(t, hub, "b", hyperEverything())
	goDown(a, 0, 0)
	dropped := droppedSince(t, b, tick)
	if len(dropped) != 1 || partOf(dropped[0].GetPart()) != zapper {
		t.Fatalf("a dropped %v, want the zapper: pick another seed", dropped)
	}

	snap, _ := latest(t, b, tick, 1, enterX, enterY)
	killAll(b, snap)
	saves.want(t, "a zapper Hyper", "Super, the reward's tier, and the one that lies there")
}

func TestDroppedParts_ASecondFallSavesItsOwnTier(t *testing.T) {
	t.Parallel()

	saves := make(unlockSaves, 8)
	hub, tick, stop := stoppableHub(t, WithSaveUnlock(saves.save))
	a, _ := joinWith(t, hub, "a", megaZapper())
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}
	// The minute runs out while a is away.
	a.Leave()
	tick(int(dropped[0].GetGoneTick() - dropped[0].GetTick()))
	saves.want(t, "a zapper Super", "the minute is over")

	a, _ = joinWith(t, hub, "a", megaZapper())
	goDown(a, 0, 400)
	if got := droppedSince(t, a, tick); len(got) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(got))
	}
	stop()
	saves.want(t, "a zapper Super", "the second fall's tier is back as the hub stops")
}
