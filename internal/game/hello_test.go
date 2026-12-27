package game_test

import (
	"strings"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/wire"
)

func TestHandleWS_WaitsHalfAMinuteForTheHello(t *testing.T) {
	t.Parallel()

	// A page sends its hello once the game is ready, which takes a slow phone a while (#560).
	if got, want := HelloTimeout, 30*time.Second; got != want {
		t.Errorf("HelloTimeout = %v, want %v", got, want)
	}
}

func TestHandleWS_ALateHelloJoinsOnItsFirstConnection(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithHelloTimeout(time.Second))
	token := s.register(t, "Sanne")
	c := dialWS(t, s.url, wire.Binary)
	time.Sleep(300 * time.Millisecond)
	c.send(hello(token))

	if c.must().GetWelcome() == nil {
		t.Error("the first message is not a welcome: a hello within the wait joins")
	}
}

func TestHandleWS_NoHelloIsClosed(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithHelloTimeout(100*time.Millisecond))
	c := dialWS(t, s.url, wire.Binary)
	start := time.Now()

	// The server's read gives up, which drops the connection with no close frame.
	if _, err := c.recv(); err == nil {
		t.Fatal("recv() error = nil, want the connection closed")
	}
	if got, limit := time.Since(start), time.Second; got >= limit {
		t.Errorf("the connection lasted %v, want it closed within %v of the wait", got, limit)
	}
	// The handler logs once its read has ended, around when the client sees it.
	const want = "connection closed before hello"
	deadline := time.Now().Add(time.Second)
	for !strings.Contains(s.logs.String(), want) && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if got := s.logs.String(); !strings.Contains(got, want) {
		t.Errorf("logs = %q, should contain %q", got, want)
	}
}
