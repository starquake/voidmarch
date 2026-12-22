package game_test

import (
	"fmt"
	"math"
	"testing"

	"google.golang.org/protobuf/proto"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// crowd is n enemies of every kind and faction spread around (cx, cy), from
// 200 to 900 px away, so they close in on the ships there.
func crowd(n int, cx, cy float64) []HubOption {
	kinds := []pb.EnemyKind{
		pb.EnemyKind_ENEMY_KIND_SCOUT,
		pb.EnemyKind_ENEMY_KIND_FIGHTER,
		pb.EnemyKind_ENEMY_KIND_SCOUT,
		pb.EnemyKind_ENEMY_KIND_BOMBER,
		pb.EnemyKind_ENEMY_KIND_FIGHTER,
		pb.EnemyKind_ENEMY_KIND_TORPEDO,
		pb.EnemyKind_ENEMY_KIND_SUPPORT,
	}
	factions := sim.EnemyFactions()
	out := make([]HubOption, 0, n)
	for i := range n {
		r := 200 + 700*math.Sqrt(float64(i)/float64(n))
		a := float64(i) * goldenAngle
		out = append(out, WithEnemyOf(
			kinds[i%len(kinds)],
			factions[i%len(factions)],
			cx+r*math.Cos(a),
			cy+r*math.Sin(a),
		))
	}

	return out
}

// flying is a client's full state for a ship turning on the spot at
// (x, y), at tick n, as a real client sends it: moving, thrusting, with its
// loadout and shields.
func flying(x, y float32, n int) *pb.ClientMessage {
	angle := float64(n) / TickRate

	return &pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{
		X:         x + float32(20*math.Cos(angle)),
		Y:         y + float32(20*math.Sin(angle)),
		Vx:        float32(-20 * math.Sin(angle)),
		Vy:        float32(20 * math.Cos(angle)),
		Angle:     float32(sim.WrapAngle(angle + math.Pi/2)),
		Thrusting: true,
		Loadout: &pb.Loadout{
			Weapon: pb.Weapon_WEAPON_AUTO_CANNON,
			Engine: pb.Engine_ENGINE_BASE,
			Shield: pb.Shield_SHIELD_FRONT,
		},
		Shield: 1,
	}}}
}

// nextSnapshot reads s's messages up to its next snapshot.
func nextSnapshot(t *testing.T, s *Session) *snapshot {
	t.Helper()

	for {
		if snap := next(t, s).GetSnapshot(); snap != nil {
			return snap
		}
	}
}

// TestSnapshot_Size measures a busy snapshot and one with 386 enemies, as
// the network audit did (#240): every seat taken, and every enemy sent.
func TestSnapshot_Size(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name    string
		enemies int
		// first and most are the sizes in bytes the first snapshot and a
		// later one must stay within.
		first, most int
	}{
		{"busy", 180, 5800, 3800},
		{"386 enemies", 386, 10600, 7800},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			opts := append(
				[]HubOption{
					WithMap(emptyMap()),
					NoEvents,
					WithEveryEnemy(),
				},
				crowd(tc.enemies, -1500, 450)...,
			)
			hub, tick := testHub(t, opts...)
			sessions := make([]*Session, 0, MaxPlayers)
			for i := range MaxPlayers {
				// Ids as players.Store makes them, 16 hex digits, which every
				// snapshot before #240 carried for each ship.
				s, _ := pilot(t, hub, fmt.Sprintf("%016x", 0x3f9a1c07e2b4d856+i))
				sessions = append(sessions, s)
			}
			var first, snap *snapshot
			for n := range 3 * TickRate {
				for i, s := range sessions {
					s.Send(flying(-1500, float32(i*300), n))
				}
				tick(1)
				for i, s := range sessions {
					got := nextSnapshot(t, s)
					if i == 0 {
						snap = got
						if n == 0 {
							first = got
						}
					}
				}
			}

			// The first comes with the info of every ship and enemy.
			if got := snapshotSize(t, first, "first "+tc.name); got > tc.first {
				t.Errorf("first %s snapshot = %d bytes, want at most %d", tc.name, got, tc.first)
			}
			if got := snapshotSize(t, snap, tc.name); got > tc.most {
				t.Errorf("%s snapshot = %d bytes, want at most %d", tc.name, got, tc.most)
			}
		})
	}
}

// snapshotSize is the size of snap as sent, logged with what is in it.
func snapshotSize(t *testing.T, snap *snapshot, name string) int {
	t.Helper()

	size := proto.Size(&pb.ServerMessage{Kind: &pb.ServerMessage_Snapshot{Snapshot: snap.raw}})
	t.Logf(
		"%s: %d bytes, %d ships and %d enemies",
		name,
		size,
		len(snap.GetPlayers()),
		len(snap.GetEnemies()),
	)

	return size
}
