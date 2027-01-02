package game_test

import (
	"errors"
	"strconv"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/sim"
)

// ownsMegaZapper reports whether w's unlocks hold the Mega zapper.
func ownsMegaZapper(w *pb.Welcome) bool {
	for _, u := range w.GetUnlocks() {
		if u.GetPart().GetWeapon() == pb.Weapon_WEAPON_ZAPPER &&
			u.GetTier() == uint32(sim.TierMega) {
			return true
		}
	}

	return false
}

func TestHub_AJoinRefusedForAFullGameKeepsTheHubsNewestParts(t *testing.T) {
	t.Parallel()

	hub, _ := testHub(t)
	unlocks := sim.DefaultUnlocks()
	unlocks[sim.Part(sim.WeaponZapper)] = sim.TierMega
	a, _ := joinWith(t, hub, "a", unlocks)
	a.Leave()
	if !closed(a) {
		t.Fatal("the leaving session is still open")
	}
	others := make([]*Session, 0, MaxPlayers)
	for i := range MaxPlayers {
		s, _ := join(t, hub, strconv.Itoa(i))
		others = append(others, s)
	}

	// The stored record lacks the zapper, as when its save failed.
	stale := players.Player{ID: "a", Name: "name-a", Unlocks: sim.DefaultUnlocks()}
	if _, _, err := hub.Join(t.Context(), stale); !errors.Is(err, ErrFull) {
		t.Fatalf("Join() into a full game error = %v, want %v", err, ErrFull)
	}
	others[0].Leave()
	if !closed(others[0]) {
		t.Fatal("the leaving session is still open")
	}

	_, w, err := hub.Join(t.Context(), stale)
	if err != nil {
		t.Fatalf("Join() once there is room error = %v", err)
	}
	if !ownsMegaZapper(w) {
		t.Errorf("welcome unlocks = %v, want the Mega zapper the hub kept", w.GetUnlocks())
	}
}
