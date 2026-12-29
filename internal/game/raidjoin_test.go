package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/sim"
)

func TestRaid_AJoinerDuringTheWarningIsWarnedButNotOnceTheRaiderIsThere(t *testing.T) {
	t.Parallel()

	hub, tick := raidHub(t)
	a, _ := join(t, hub, "a")
	warned, _, _ := raidMessages(t, a, tick, 2*raidEvery+2, enterX, enterY)
	if len(warned) != 1 {
		t.Fatalf("%d raid warnings in %d ticks, want one", len(warned), 2*raidEvery+2)
	}

	b, _ := join(t, hub, "b")
	got, _, _ := raidMessages(t, b, tick, 1, 0, sim.HomeSpawnY)
	if len(got) != 1 || got[0].GetSector() != warned[0].GetSector() ||
		got[0].GetFaction() != warned[0].GetFaction() || got[0].GetTick() != warned[0].GetTick() {
		t.Fatalf("the joiner's raid warnings %v, want the one under way, %v", got, warned[0])
	}

	arrived := false
	for range RaidWarnTicks + 2 {
		drain(b)
		if dreadnoughtIn(must(latest(t, a, tick, 1, enterX, enterY))) != nil {
			arrived = true

			break
		}
	}
	if !arrived {
		t.Fatal("no raider arrived after its warning")
	}
	c, _ := join(t, hub, "c")
	if got, _, _ := raidMessages(t, c, tick, 2, 0, sim.HomeSpawnY); len(got) != 0 {
		t.Errorf("a joiner once the raider is there got raid warnings %v, want none", got)
	}
}
