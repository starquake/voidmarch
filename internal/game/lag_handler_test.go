package game_test

import (
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

const testLag = 100 * time.Millisecond

func TestHandleWS_LagHoldsTheHelloAndTheWelcome(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithLag(testLag, 0))
	start := time.Now()
	joinWS(t, s, "Sanne", wire.Binary)

	if got, want := time.Since(start), 2*testLag; got < want {
		t.Errorf(
			"welcome came after %v, want at least %v: the hello's way in and the welcome's way out",
			got,
			want,
		)
	}
}

func TestHandleWS_LagKeepsEveryFrameInOrder(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithLag(testLag, testLag))
	sanne, _ := joinWS(t, s, "Sanne", wire.Binary)

	// Far more frames than a session's queue holds, in much less time than
	// the lag: the lag must not leave them in the queue, or the hub drops the
	// player as too slow. A millisecond apart is still far faster than the
	// hub's real ticks.
	const frames = 200
	for range frames {
		s.tick(1)
		time.Sleep(time.Millisecond)
	}

	var last uint32
	for range frames {
		snap := wsSnapshot(t, sanne)
		if last != 0 && snap.GetTick() != last+1 {
			t.Fatalf("tick %d came after tick %d", snap.GetTick(), last)
		}
		last = snap.GetTick()
	}
}

func TestHandleWS_LagHoldsWhatPlayersSend(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithLag(testLag, testLag))
	sanne, welcome := joinWS(t, s, "Sanne", wire.Binary)
	mo, _ := joinWS(t, s, "Mo", wire.Binary)
	seen := newClient()

	ticking := make(chan struct{})
	ticked := make(chan struct{})
	defer func() {
		close(ticking)
		<-ticked
	}()
	go func() {
		defer close(ticked)
		for {
			select {
			case <-ticking:
				return
			case <-time.After(10 * time.Millisecond):
				s.tick(1)
			}
		}
	}()

	const sent = 20
	start := time.Now()
	for i := range sent {
		sanne.send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{
			State: &pb.ShipState{X: float32(1000 + i)},
		}})
	}

	var got []float32
	for len(got) == 0 || got[len(got)-1] < 1000+sent-1 {
		for _, p := range seen.read(t, wsSnapshot(t, mo)).GetPlayers() {
			if p.GetPlayerId() != welcome.GetPlayerId() || p.GetState().GetX() < 1000 {
				continue
			}
			if len(got) == 0 {
				if took, want := time.Since(start), 2*testLag; took < want {
					t.Errorf(
						"Mo saw Sanne move after %v, want at least %v: her way in and his way out",
						took,
						want,
					)
				}
			}
			got = append(got, p.GetState().GetX())
		}
	}
	for i := 1; i < len(got); i++ {
		if got[i] < got[i-1] {
			t.Fatalf("Mo saw Sanne at x %v, want her states in the order she sent them", got)
		}
	}
}

// wsSnapshot reads c's messages up to its next snapshot.
func wsSnapshot(t *testing.T, c *wsClient) *pb.Snapshot {
	t.Helper()

	for {
		if snap := c.must().GetSnapshot(); snap != nil {
			return snap
		}
	}
}
