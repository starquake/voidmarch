package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/sim"
)

// seatOf is the seat of the ship with id in snap, or nil.
func seatOf(snap *snapshot, id string) *ship {
	for _, s := range snap.GetPlayers() {
		if s.GetPlayerId() == id {
			return s
		}
	}

	return nil
}

// toldIn is the info raw carries for seat, or nil.
func toldIn(raw *pb.Snapshot, seat uint32) *pb.PlayerInfo {
	for _, s := range raw.GetSeats() {
		if s.GetSeat() == seat {
			return s.GetInfo()
		}
	}

	return nil
}

// enemyToldIn is the info raw carries for enemy id, or nil.
func enemyToldIn(raw *pb.Snapshot, id uint32) *pb.EnemyInfo {
	for _, e := range raw.GetEnemyStatuses() {
		if e.GetEnemyId() == id {
			return e.GetInfo()
		}
	}

	return nil
}

// withLoadout is a state at (x, y) with l fitted.
func withLoadout(x, y float32, l *pb.Loadout) *pb.ClientMessage {
	return &pb.ClientMessage{
		Kind: &pb.ClientMessage_State{State: &pb.ShipState{X: x, Y: y, Loadout: l}},
	}
}

func TestSnapshot_ASeatComesWithItsInfoOnce(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t)
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	seen := newClient()

	snaps, _ := stepAll(t, tick, at{a, 0, 180}, at{b, 100, 180})
	first := seen.read(t, snaps[0])
	mate := seatOf(first, "b")
	if mate == nil || mate.GetName() != "name-b" || mate.GetState().GetX() != 100 {
		t.Fatalf("a's first snapshot shows b as %+v, want b at x 100 named name-b", mate)
	}
	if toldIn(snaps[0], mate.seat) == nil {
		t.Errorf("b's seat %d came without its info in a's first snapshot", mate.seat)
	}

	snaps, _ = stepAll(t, tick, at{a, 0, 180}, at{b, 120, 180})
	if got := seatOf(seen.read(t, snaps[0]), "b"); got.GetState().GetX() != 120 {
		t.Errorf("b in a's second snapshot = %+v, want at x 120", got)
	}
	if info := toldIn(snaps[0], mate.seat); info != nil {
		t.Errorf("b's info came again, unchanged: %v", info)
	}
}

func TestSnapshot_AJoinerAndAReconnectGetEveryInfo(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(400, 600), WithCompanionsHoldingFire())
	a, _ := pilot(t, hub, "a")
	a.Send(state(0, 180))
	grant(t, a)
	for range 3 {
		stepAll(t, tick, at{a, 0, 180})
	}

	for _, again := range []bool{false, true} {
		// A reconnect replaces b's session: the new one knows nothing yet.
		b, _ := join(t, hub, "b")
		snaps, _ := stepAll(t, tick, at{a, 0, 180}, at{b, 200, 400})
		snap := newClient().read(t, snaps[1])
		if got := seatOf(snap, "a"); got.GetName() != "name-a" || got.GetOwnerId() != "" {
			t.Errorf("reconnect %t: b sees a as %+v, want a player named name-a", again, got)
		}
		if got := seatOf(snap, "a/1"); got.GetName() != "name-a" || got.GetOwnerId() != "a" {
			t.Errorf("reconnect %t: b sees a/1 as %+v, want a's companion", again, got)
		}
		if got := snap.GetEnemies(); len(got) != 1 ||
			got[0].GetKind() != pb.EnemyKind_ENEMY_KIND_SCOUT {
			t.Errorf("reconnect %t: b sees enemies %+v, want the Scout with its kind", again, got)
		}
	}
}

func TestSnapshot_AChangedInfoComesAgain(t *testing.T) {
	t.Parallel()

	zapper := &pb.Loadout{Weapon: pb.Weapon_WEAPON_ZAPPER, WeaponTier: 2}
	for _, tc := range []struct {
		name   string
		change func(t *testing.T, hub *Hub, b *Session) *Session
		check  func(info *pb.PlayerInfo) bool
	}{
		{
			"squadron",
			func(t *testing.T, _ *Hub, b *Session) *Session {
				t.Helper()
				chooseAndWait(t, b, "")

				return b
			},
			func(info *pb.PlayerInfo) bool { return info.GetSquadron() != "" },
		},
		{
			"loadout",
			func(_ *testing.T, _ *Hub, b *Session) *Session {
				b.Send(withLoadout(100, 180, zapper))

				return b
			},
			func(info *pb.PlayerInfo) bool {
				return info.GetLoadout().GetWeapon() == pb.Weapon_WEAPON_ZAPPER &&
					info.GetLoadout().GetWeaponTier() == 2
			},
		},
		{
			"name",
			func(t *testing.T, hub *Hub, _ *Session) *Session {
				t.Helper()
				s, _, err := hub.Join(t.Context(), players.Player{ID: "b", Name: "Bea"})
				if err != nil {
					t.Fatalf("Join() error = %v", err)
				}

				return s
			},
			func(info *pb.PlayerInfo) bool { return info.GetName() == "Bea" },
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			hub, tick := interestHub(t)
			a, _ := join(t, hub, "a")
			b, _ := join(t, hub, "b")
			seen := newClient()
			snaps, _ := stepAll(t, tick, at{a, 0, 180}, at{b, 100, 180})
			seat := seatOf(seen.read(t, snaps[0]), "b").seat

			b = tc.change(t, hub, b)
			var raw *pb.Snapshot
			// The change can take a tick to reach the hub's state.
			for range 2 {
				a.Send(state(0, 180))
				if tc.name != "loadout" {
					b.Send(state(100, 180))
				}
				tick(1)
				raw = nextSnapshot(t, a)
				seen.read(t, raw)
				if info := toldIn(raw, seat); info != nil && tc.check(info) {
					break
				}
			}
			if info := toldIn(raw, seat); info == nil || !tc.check(info) {
				t.Fatalf("b's seat %d after the %s changed came with info %v", seat, tc.name, info)
			}
			if got := seatOf(seen.read(t, nextTick(t, tick, a, b)), "b"); !tc.check(got.info) {
				t.Errorf("b after the %s changed reads as %v", tc.name, got.info)
			}
		})
	}
}

// nextTick has a report where it is, steps a tick, and returns a's
// snapshot of it; b's is read and dropped.
func nextTick(t *testing.T, tick func(int), a, b *Session) *pb.Snapshot {
	t.Helper()

	a.Send(state(0, 180))
	tick(1)
	nextSnapshot(t, b)

	return nextSnapshot(t, a)
}

func TestSnapshot_AFreedSeatGoesToTheNextShipWithItsInfo(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t)
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	seen := newClient()
	snaps, _ := stepAll(t, tick, at{a, 0, 180}, at{b, 100, 180})
	freed := seatOf(seen.read(t, snaps[0]), "b").seat

	b.Leave()
	c, _ := join(t, hub, "c")
	snaps, _ = stepAll(t, tick, at{a, 0, 180}, at{c, 300, 180})
	snap := seen.read(t, snaps[0])
	if got := seatOf(snap, "b"); got != nil {
		t.Errorf("b is still in a's snapshot after leaving: %+v", got)
	}
	took := seatOf(snap, "c")
	if took == nil || took.seat != freed {
		t.Fatalf("c is %+v, want it in b's freed seat %d", took, freed)
	}
	if info := toldIn(snaps[0], freed); info.GetPlayerId() != "c" {
		t.Errorf("seat %d came to a with info %v, want c's", freed, info)
	}
}

func TestSnapshot_AnEnemyBackInRangeComesWithItsInfo(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, -1600))
	beside, _ := join(t, hub, "beside")
	a, _ := join(t, hub, "a")
	seen := newClient()
	near, far := float32(-1600+sim.InterestRadius-200), float32(-1600+sim.InterestRadius+600)
	for i, tc := range []struct {
		y        float32
		sent     bool
		withInfo bool
	}{
		{near, true, true},
		{near, true, false},
		{far, false, false},
		{near, true, true},
	} {
		snaps, _ := stepAll(t, tick, at{beside, 0, -1500}, at{a, 0, tc.y})
		snap := seen.read(t, snaps[1])
		if got := len(snap.GetEnemies()); (got == 1) != tc.sent {
			t.Fatalf("step %d: a is sent %d enemies, want the Scout %t", i, got, tc.sent)
		}
		if got := enemyToldIn(snaps[1], 1) != nil; got != tc.withInfo {
			t.Errorf("step %d: the Scout came with its info %t, want %t", i, got, tc.withInfo)
		}
	}
}

func TestSnapshot_ABossesNewMaxHealthComesAgain(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(frigateMap))
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	x, y := inFrigateRange(t, a, tick)
	b.Send(state(0, 0))
	f := frigateIn(must(latest(t, a, tick, 1, x, y)))
	b.Leave()
	a.Send(state(x, y))
	tick(1)
	raw := nextSnapshot(t, a)
	info := enemyToldIn(raw, f.GetEnemyId())
	if got, want := info.GetMaxHp(), float32(sim.FrigateHP(1)); got != want {
		t.Errorf("the Frigate's info once b left = %v, want max hp %v", info, want)
	}
}
