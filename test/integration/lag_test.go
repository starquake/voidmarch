package integration_test

import (
	"testing"
	"time"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

// TestWS_LagAddsToTheRoundTrip measures what LAG_MS adds (#168): the hello
// goes in and the welcome comes out, each way held, and so do one player's
// state on its way in and the snapshot that shows it to another.
func TestWS_LagAddsToTheRoundTrip(t *testing.T) {
	t.Parallel()

	const lag = 150 * time.Millisecond
	baseURL := startServer(t, map[string]string{"LAG_MS": "150", "LAG_JITTER_MS": "50"})
	token := registerPlayer(t, baseURL, "Sanne")

	start := time.Now()
	sanne, welcome := joinAs(t, baseURL, token)
	if got, want := time.Since(start), 2*lag; got < want {
		t.Errorf("welcome came after %v, want at least %v", got, want)
	}
	mo, _ := connect(t, baseURL, "Mo")

	seats := map[uint32]string{}
	start = time.Now()
	sanne.send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{X: 4242}}})
	for {
		for _, seat := range mo.recv().GetSnapshot().GetSeats() {
			if info := seat.GetInfo(); info != nil {
				seats[seat.GetSeat()] = info.GetPlayerId()
			}
			if seats[seat.GetSeat()] != welcome.GetPlayerId() ||
				wire.FromPixels(seat.GetX()) != 4242 {
				continue
			}
			if got, want := time.Since(start), 2*lag; got < want {
				t.Errorf("Mo saw Sanne's state after %v, want at least %v", got, want)
			}

			return
		}
	}
}
