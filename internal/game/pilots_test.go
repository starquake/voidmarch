package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

func chooseSquadron(name string) *pb.ClientMessage {
	return &pb.ClientMessage{
		Kind: &pb.ClientMessage_ChooseSquadron{ChooseSquadron: &pb.ChooseSquadron{Name: name}},
	}
}

// chooseAndWait asks for a squadron ("" starts one) and returns the answer.
func chooseAndWait(t *testing.T, s *Session, name string) *pb.SquadronJoined {
	t.Helper()

	s.Send(chooseSquadron(name))
	for {
		msg := next(t, s)
		if j := msg.GetSquadronJoined(); j != nil {
			return j
		}
		if r := msg.GetSquadronRefused(); r != nil {
			t.Fatalf("squadron %q refused: %s", name, r.GetReason())
		}
	}
}

// pilot joins and starts a squadron of their own.
func pilot(t *testing.T, hub *Hub, id string) (*Session, *pb.Welcome) {
	t.Helper()

	s, w := join(t, hub, id)
	chooseAndWait(t, s, "")

	return s, w
}

// snapshotPlayers steps one tick and returns s's snapshot players by id.
func snapshotPlayers(t *testing.T, s *Session, tick func(int)) map[string]*ship {
	t.Helper()

	tick(1)
	for {
		if snap := next(t, s).GetSnapshot(); snap != nil {
			out := map[string]*ship{}
			for _, p := range snap.GetPlayers() {
				out[p.GetPlayerId()] = p
			}

			return out
		}
	}
}
