package integration_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"google.golang.org/protobuf/proto"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

// wsPlayer is a player connected over a real WebSocket, in binary protobuf.
type wsPlayer struct {
	t    *testing.T
	conn *websocket.Conn
	// pending are the messages of the last frame that recv hasn't returned.
	pending []*pb.ServerMessage
}

func connect(t *testing.T, baseURL, name string) (*wsPlayer, *pb.Welcome) {
	t.Helper()

	return joinAs(t, baseURL, registerPlayer(t, baseURL, name))
}

// joinAs connects with a token registered earlier.
func joinAs(t *testing.T, baseURL, token string) (*wsPlayer, *pb.Welcome) {
	t.Helper()

	wsURL := "ws" + strings.TrimPrefix(baseURL, "http") + "/ws"
	//nolint:bodyclose // coder/websocket closes the handshake response body itself.
	conn, _, err := websocket.Dial(t.Context(), wsURL, nil)
	if err != nil {
		t.Fatalf("Dial() error = %v", err)
	}
	t.Cleanup(func() { _ = conn.CloseNow() })

	p := &wsPlayer{t: t, conn: conn}
	p.send(&pb.ClientMessage{Kind: &pb.ClientMessage_Hello{Hello: &pb.Hello{Token: token}}})
	welcome := p.recv().GetWelcome()
	if welcome == nil {
		t.Fatal("no welcome")
	}

	return p, welcome
}

func (p *wsPlayer) send(msg *pb.ClientMessage) {
	p.t.Helper()

	data, err := proto.Marshal(msg)
	if err != nil {
		p.t.Fatalf("Marshal() error = %v", err)
	}
	if err = p.conn.Write(p.t.Context(), websocket.MessageBinary, data); err != nil {
		p.t.Fatalf("Write() error = %v", err)
	}
}

// recv returns the next message, a batch's one by one.
func (p *wsPlayer) recv() *pb.ServerMessage {
	p.t.Helper()

	for len(p.pending) == 0 {
		p.pending = p.frame()
	}
	msg := p.pending[0]
	p.pending = p.pending[1:]

	return msg
}

// frame reads the next frame and returns its messages.
func (p *wsPlayer) frame() []*pb.ServerMessage {
	p.t.Helper()

	ctx, cancel := context.WithTimeout(p.t.Context(), 5*time.Second)
	defer cancel()
	_, data, err := p.conn.Read(ctx)
	if err != nil {
		p.t.Fatalf("Read() error = %v", err)
	}
	msg := &pb.ServerMessage{}
	if err = proto.Unmarshal(data, msg); err != nil {
		p.t.Fatalf("Unmarshal() error = %v", err)
	}
	if batch := msg.GetBatch(); batch != nil {
		return batch.GetMessages()
	}

	return []*pb.ServerMessage{msg}
}

func TestWS_TwoPlayersSeeEachOther(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	sanne, welcome := connect(t, baseURL, "Sanne")
	mo, _ := connect(t, baseURL, "Mo")

	sanne.send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{X: 42, Y: 7}}})

	// A seat's info comes once (#240): the first snapshot with Sanne has it.
	seats := map[uint32]*pb.PlayerInfo{}
	for {
		for _, seat := range mo.recv().GetSnapshot().GetSeats() {
			if info := seat.GetInfo(); info != nil {
				seats[seat.GetSeat()] = info
			}
			info, ok := seats[seat.GetSeat()]
			if !ok {
				t.Fatalf("seat %d came without its info", seat.GetSeat())
			}
			if info.GetPlayerId() == welcome.GetPlayerId() && wire.FromPixels(seat.GetX()) == 42 {
				if got, want := info.GetName(), "Sanne"; got != want {
					t.Errorf("name = %q, want %q", got, want)
				}

				return
			}
		}
	}
}
