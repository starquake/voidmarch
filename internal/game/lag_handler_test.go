package game_test

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/testutil"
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

	// More frames than a session's queue holds, in much less time than the
	// lag: the lag must not leave them in the queue, or the hub drops the
	// player as too slow. A millisecond apart is still far faster than the
	// hub's real ticks, and Sanne, who sends nothing, stays short of silent.
	const frames = 2 * SendQueue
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
	// Mo sends nothing, so the ticks stop short of dropping him as silent.
	go func() {
		defer close(ticked)
		for range SilenceTicks / 2 {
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

func TestHandleWS_LagClosesAfterTheLastHeldFrame(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithLag(testLag, testLag))
	token := s.register(t, "Mo")
	first := dialWS(t, s.url, wire.Binary)
	first.send(hello(token))
	if first.must().GetWelcome() == nil {
		t.Fatal("no welcome for the first tab")
	}
	player, ok, err := s.store.ByToken(t.Context(), token)
	if err != nil || !ok {
		t.Fatalf("ByToken() = %v, %v", ok, err)
	}
	const frames = 5
	s.tick(frames)

	// Replaced at once, so the frames are still held when the hub closes the
	// first session.
	if _, _, err = s.hub.Join(t.Context(), player); err != nil {
		t.Fatalf("Join() error = %v", err)
	}

	for range frames {
		wsSnapshot(t, first)
	}
	if got, want := closeStatus(t, first), StatusReplaced; got != want {
		t.Errorf("the first tab's close status = %d, want %d", got, want)
	}
}

func TestHandleWS_LagHoldsFull(t *testing.T) {
	t.Parallel()

	s := newWSServer(t, WithLag(testLag, 0))
	for i := range MaxPlayers {
		if _, _, err := s.hub.Join(t.Context(), players.Player{ID: strconv.Itoa(i)}); err != nil {
			t.Fatalf("Join() error = %v", err)
		}
	}

	start := time.Now()
	c := dialWS(t, s.url, wire.Binary)
	c.send(hello(s.register(t, "Late")))
	if msg := c.must(); msg.GetFull() == nil {
		t.Errorf("got %v, want full", msg)
	}
	if got, want := time.Since(start), 2*testLag; got < want {
		t.Errorf("full came after %v, want at least %v", got, want)
	}
	if got, want := closeStatus(t, c), websocket.StatusTryAgainLater; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_EndingDuringTheHelloWaitIsQuiet(t *testing.T) {
	t.Parallel()

	hub, _ := testHub(t)
	store := players.NewStore(testutil.OpenDB(t))
	logs := &syncBuffer{}
	logger := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	ws := HandleWS(logger, hub, store, true, WithLag(time.Minute, 0))
	cancels := make(chan context.CancelFunc, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithCancel(r.Context())
		defer cancel()
		cancels <- cancel
		ws.ServeHTTP(w, r.WithContext(ctx))
	}))
	t.Cleanup(srv.Close)
	_, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	c := dialWS(t, "ws"+strings.TrimPrefix(srv.URL, "http"), wire.Binary)
	c.send(hello(token))
	// The hello is read, so the handler is in the hello's wait.
	for !strings.Contains(logs.String(), "dir=in") {
		time.Sleep(time.Millisecond)
	}
	(<-cancels)()

	if got, want := closeStatus(t, c), websocket.StatusCode(-1); got != want {
		t.Errorf("close status = %d, want none: the request ended", got)
	}
	if got := logs.String(); strings.Contains(got, "level=ERROR") {
		t.Errorf("logs = %q, want no error: the request ended", got)
	}
}

func TestWriteHeld_ReportsTheEndOfItsContext(t *testing.T) {
	t.Parallel()

	hub, _ := testHub(t)
	session, welcome, err := hub.Join(t.Context(), players.Player{ID: "1"})
	if err != nil {
		t.Fatalf("Join() error = %v", err)
	}
	errs := make(chan error, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, acceptErr := websocket.Accept(w, r, nil)
		if acceptErr != nil {
			errs <- acceptErr

			return
		}
		defer func() { _ = conn.CloseNow() }()
		ctx, cancel := context.WithCancel(r.Context())
		cancel()
		msg := &pb.ServerMessage{Kind: &pb.ServerMessage_Welcome{Welcome: welcome}}
		errs <- WriteHeld(ctx, conn, time.Minute, msg, session)
	}))
	t.Cleanup(srv.Close)

	dialWS(t, "ws"+strings.TrimPrefix(srv.URL, "http"), wire.Binary)
	if got := <-errs; !errors.Is(got, context.Canceled) {
		t.Errorf("WriteHeld() error = %v, want %v", got, context.Canceled)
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
