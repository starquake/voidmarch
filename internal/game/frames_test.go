package game_test

import (
	"fmt"
	"testing"

	"google.golang.org/protobuf/proto"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

// shotBy is a shot by player id, as the hub relays it.
func shotBy(id string) *pb.ServerMessage {
	return &pb.ServerMessage{Kind: &pb.ServerMessage_Shot{Shot: &pb.RemoteShot{PlayerId: id}}}
}

// snapshotAt is an empty snapshot of tick.
func snapshotAt(tick uint32) *pb.ServerMessage {
	return &pb.ServerMessage{Kind: &pb.ServerMessage_Snapshot{Snapshot: &pb.Snapshot{Tick: tick}}}
}

// kinds names msgs' kinds, a batch's messages each.
func kinds(msgs ...*pb.ServerMessage) []string {
	var out []string
	for _, msg := range msgs {
		if b := msg.GetBatch(); b != nil {
			out = append(out, "batch(")
			out = append(out, kinds(b.GetMessages()...)...)
			out = append(out, ")")

			continue
		}
		r := msg.ProtoReflect()
		out = append(out, string(r.WhichOneof(r.Descriptor().Oneofs().Get(0)).Name()))
	}

	return out
}

func TestNextFrame_ReadsUpToTheSnapshot(t *testing.T) {
	t.Parallel()

	out := make(chan *pb.ServerMessage, 8)
	for _, msg := range []*pb.ServerMessage{
		snapshotAt(1),
		shotBy("a"),
		{Kind: &pb.ServerMessage_Left{Left: &pb.PlayerLeft{PlayerId: "b"}}},
		snapshotAt(2),
		shotBy("c"),
	} {
		out <- msg
	}
	close(out)

	for _, tc := range []struct {
		frame string
		open  bool
	}{
		{"[snapshot]", true},
		{"[batch( shot left snapshot )]", true},
		{"[shot]", false},
	} {
		msgs, open := NextFrame(out)
		if got := fmt.Sprint(kinds(Frame(msgs))); got != tc.frame || open != tc.open {
			t.Errorf("frame = %s, open %t; want %s, open %t", got, open, tc.frame, tc.open)
		}
	}
	if msgs, open := NextFrame(out); len(msgs) != 0 || open {
		t.Errorf("NextFrame() of an empty closed queue = %v, %t; want nothing, false", msgs, open)
	}
}

// fires reports whether seat i's auto cannon fires in tick n: about every
// 2.6 ticks, its 0.13 s, at a time of its own.
func fires(n, i int) bool {
	const ticksPerShot = 2.6

	return (n*100+i*37)%int(ticksPerShot*100) < 100
}

// TestNextFrame_ATickIsOneFrame has one client read a busy world and a fight
// frame by frame, and logs how many messages each tick's frame holds, which
// were as many WebSocket messages before #242.
func TestNextFrame_ATickIsOneFrame(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		// fight is 16 players, all but the reader firing auto cannons;
		// otherwise four players with three companions each, holding fire,
		// as TestSnapshot_Size has.
		fight bool
	}{
		{"busy", false},
		{"fight", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			opts := append(
				[]HubOption{WithMap(emptyMap()), NoEvents, WithEveryEnemy()},
				crowd(180, -1500, 450)...)
			if !tc.fight {
				opts = append(opts, WithCompanionsHoldingFire())
			}
			hub, tick := testHub(t, opts...)
			var sessions []*Session
			if tc.fight {
				for i := range MaxPlayers {
					s, _ := pilot(t, hub, fmt.Sprintf("%016x", i+1))
					sessions = append(sessions, s)
				}
			} else {
				sessions = fillSeatsAs(
					t,
					hub,
					"3f9a1c07e2b4d856",
					"a0d7e4c91b3f2865",
					"5c2e8b0f7a16d4e9",
					"e71b9d3a04c8f25b",
				)
			}
			for _, s := range sessions {
				drain(s)
			}
			reader := sessions[0]

			var messages, most, apart, together int
			var last uint32
			const ticks = 3 * TickRate
			shot := uint32(0)
			for n := range ticks {
				for i, s := range sessions {
					x, y := float32(-1500), float32(i*300)
					if tc.fight {
						x, y = -1500+float32(i%4*60), float32(i/4*60)
					}
					s.Send(flying(x, y, n))
					if tc.fight && i > 0 && fires(n, i) {
						shot++
						s.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_Shot{Shot: &pb.ShotFired{
							Id:     shot,
							Weapon: pb.Weapon_WEAPON_AUTO_CANNON,
						}}})
					}
				}
				tick(1)
				for _, s := range sessions[1:] {
					nextSnapshot(t, s)
				}
				msgs, open := NextFrame(reader.Out)
				if !open {
					t.Fatalf("tick %d: the reader's session closed", n)
				}
				snap := msgs[len(msgs)-1].GetSnapshot()
				if snap == nil || (n > 0 && snap.GetTick() != last+1) {
					t.Fatalf(
						"tick %d: frame %v ends with the snapshot of tick %d, want the one after %d",
						n,
						kinds(msgs...),
						snap.GetTick(),
						last,
					)
				}
				last = snap.GetTick()
				messages += len(msgs)
				most = max(most, len(msgs))
				for _, msg := range msgs {
					apart += proto.Size(msg)
				}
				together += proto.Size(Frame(msgs))
			}

			t.Logf(
				"%s: %d frames, %.2f messages each, at most %d; %.0f bytes a tick apart, %.0f in one frame",
				tc.name,
				ticks,
				float64(messages)/ticks,
				most,
				float64(apart)/ticks,
				float64(together)/ticks,
			)
			if most < 2 {
				t.Errorf("%s: no frame held more than its snapshot", tc.name)
			}
		})
	}
}

// snapshotsIn is where msgs has a snapshot.
func snapshotsIn(msgs []*pb.ServerMessage) []int {
	var at []int
	for i, msg := range msgs {
		if msg.GetSnapshot() != nil {
			at = append(at, i)
		}
	}

	return at
}
