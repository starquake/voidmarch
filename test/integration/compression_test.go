package integration_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

// upgrade asks baseURL's /ws for a WebSocket with this Sec-WebSocket-Extensions
// offer, as a browser does, and returns the handshake's response.
func upgrade(t *testing.T, baseURL, offer string) response {
	t.Helper()

	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, baseURL+"/ws", nil)
	if err != nil {
		t.Fatalf("http.NewRequestWithContext() error = %v", err)
	}
	req.Header.Set("Connection", "Upgrade")
	req.Header.Set("Upgrade", "websocket")
	req.Header.Set("Sec-WebSocket-Version", "13")
	req.Header.Set("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")
	if offer != "" {
		req.Header.Set("Sec-WebSocket-Extensions", offer)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("GET /ws error = %v", err)
	}
	_ = resp.Body.Close()

	return response{status: resp.StatusCode, header: resp.Header}
}

func TestWS_CompressionIsNegotiated(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	for _, tc := range []struct {
		name, offer, want string
	}{
		{"chrome", "permessage-deflate; client_max_window_bits", "permessage-deflate"},
		{"firefox", "permessage-deflate", "permessage-deflate"},
		{"no offer", "", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			resp := upgrade(t, baseURL, tc.offer)
			if got, want := resp.status, http.StatusSwitchingProtocols; got != want {
				t.Fatalf("status = %d, want %d", got, want)
			}
			if got := resp.header.Get("Sec-WebSocket-Extensions"); got != tc.want {
				t.Errorf("Sec-WebSocket-Extensions = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestWS_CompressedConnectionPlaysInBothFormats(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	wsURL := "ws" + strings.TrimPrefix(baseURL, "http") + "/ws"
	for _, tc := range []struct {
		name   string
		format wire.Format
		typ    websocket.MessageType
	}{
		{"binary", wire.Binary, websocket.MessageBinary},
		{"json", wire.JSON, websocket.MessageText},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			token := registerPlayer(t, baseURL, "Deflate "+tc.name)
			//nolint:bodyclose // coder/websocket closes the handshake response body itself.
			conn, resp, err := websocket.Dial(t.Context(), wsURL, &websocket.DialOptions{
				CompressionMode: websocket.CompressionContextTakeover,
			})
			if err != nil {
				t.Fatalf("Dial() error = %v", err)
			}
			t.Cleanup(func() { _ = conn.CloseNow() })
			ext := resp.Header.Get("Sec-WebSocket-Extensions")
			if got, want := ext, "permessage-deflate"; got != want {
				t.Fatalf("Sec-WebSocket-Extensions = %q, want %q", got, want)
			}

			hello, err := tc.format.Marshal(&pb.ClientMessage{
				Kind: &pb.ClientMessage_Hello{Hello: &pb.Hello{Token: token}},
			})
			if err != nil {
				t.Fatalf("Marshal() error = %v", err)
			}
			if err = conn.Write(t.Context(), tc.typ, hello); err != nil {
				t.Fatalf("Write() error = %v", err)
			}

			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			typ, data, err := conn.Read(ctx)
			if err != nil {
				t.Fatalf("Read() error = %v", err)
			}
			if typ != tc.typ {
				t.Errorf("frame type = %v, want %v", typ, tc.typ)
			}
			msg := &pb.ServerMessage{}
			if err = tc.format.Unmarshal(data, msg); err != nil {
				t.Fatalf("Unmarshal() error = %v", err)
			}
			if msg.GetWelcome() == nil {
				t.Errorf("first message = %v, want a welcome", msg)
			}
		})
	}
}
