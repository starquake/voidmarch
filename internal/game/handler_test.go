package game_test

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/testutil"
	"github.com/starquake/voidmarch/internal/wire"
)

// syncBuffer is a bytes.Buffer safe for the handler's goroutines to log into.
type syncBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()

	return b.buf.Write(p)
}

func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()

	return b.buf.String()
}

type wsServer struct {
	url   string
	hub   *Hub
	store *players.Store
	tick  func(n int)
	logs  *syncBuffer
}

func newWSServer(t *testing.T, opts ...WSOption) *wsServer {
	t.Helper()

	hub, tick := testHub(t)
	store := players.NewStore(testutil.OpenDB(t))
	logs := &syncBuffer{}
	logger := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	srv := httptest.NewServer(HandleWS(logger, hub, store, true, opts...))
	t.Cleanup(srv.Close)

	return &wsServer{
		url:   "ws" + strings.TrimPrefix(srv.URL, "http"),
		hub:   hub,
		store: store,
		tick:  tick,
		logs:  logs,
	}
}

func (s *wsServer) register(t *testing.T, name string) string {
	t.Helper()

	_, token, err := s.store.Register(t.Context(), name)
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	return token
}

type wsClient struct {
	t      *testing.T
	conn   *websocket.Conn
	format wire.Format
	// pending are the messages of the last frame that recv hasn't returned.
	pending []*pb.ServerMessage
}

func dialWS(t *testing.T, url string, format wire.Format) *wsClient {
	t.Helper()

	//nolint:bodyclose // coder/websocket closes the handshake response body itself.
	conn, _, err := websocket.Dial(t.Context(), url, nil)
	if err != nil {
		t.Fatalf("Dial() error = %v", err)
	}
	t.Cleanup(func() { _ = conn.CloseNow() })

	return &wsClient{t: t, conn: conn, format: format}
}

func (c *wsClient) send(msg *pb.ClientMessage) {
	c.t.Helper()

	data, err := c.format.Marshal(msg)
	if err != nil {
		c.t.Fatalf("Marshal() error = %v", err)
	}
	typ := websocket.MessageBinary
	if c.format == wire.JSON {
		typ = websocket.MessageText
	}
	if err = c.conn.Write(c.t.Context(), typ, data); err != nil {
		c.t.Fatalf("Write() error = %v", err)
	}
}

// recv returns the next message, a batch's one by one, or the error that
// ended the connection.
func (c *wsClient) recv() (*pb.ServerMessage, error) {
	for len(c.pending) == 0 {
		msgs, err := c.frame()
		if err != nil {
			return nil, err
		}
		c.pending = msgs
	}
	msg := c.pending[0]
	c.pending = c.pending[1:]

	return msg, nil
}

// frame reads the next frame and returns its messages, or the error that
// ended the connection.
func (c *wsClient) frame() ([]*pb.ServerMessage, error) {
	ctx, cancel := context.WithTimeout(c.t.Context(), 2*time.Second)
	defer cancel()

	typ, data, err := c.conn.Read(ctx)
	if err != nil {
		return nil, err
	}
	if got, want := typ == websocket.MessageText, c.format == wire.JSON; got != want {
		c.t.Errorf(
			"frame is text = %t, want %t: the server answers in the client's format",
			got,
			want,
		)
	}
	msg := &pb.ServerMessage{}
	if err = c.format.Unmarshal(data, msg); err != nil {
		c.t.Fatalf("Unmarshal() error = %v", err)
	}
	if batch := msg.GetBatch(); batch != nil {
		return batch.GetMessages(), nil
	}

	return []*pb.ServerMessage{msg}, nil
}

func (c *wsClient) must() *pb.ServerMessage {
	c.t.Helper()

	msg, err := c.recv()
	if err != nil {
		c.t.Fatalf("recv() error = %v", err)
	}

	return msg
}

func hello(token string) *pb.ClientMessage {
	return &pb.ClientMessage{Kind: &pb.ClientMessage_Hello{Hello: &pb.Hello{Token: token}}}
}

// joinWS dials, says hello and returns the client with its welcome.
func joinWS(t *testing.T, s *wsServer, name string, format wire.Format) (*wsClient, *pb.Welcome) {
	t.Helper()

	c := dialWS(t, s.url, format)
	c.send(hello(s.register(t, name)))
	welcome := c.must().GetWelcome()
	if welcome == nil {
		t.Fatal("the first message is not a welcome")
	}

	return c, welcome
}

// watch joins a player straight on the hub and returns a function that waits
// for the hub to tell them a message match accepts. The hub tells them without
// a tick, so a test waits for what another player's connection still brings,
// and no silent player is dropped meanwhile (#680).
func (s *wsServer) watch(t *testing.T) func(match func(*pb.ServerMessage) bool) {
	t.Helper()

	watcher, _ := join(t, s.hub, "watcher")

	return func(match func(*pb.ServerMessage) bool) {
		t.Helper()

		timeout := time.After(10 * time.Second)
		for {
			select {
			case msg, ok := <-watcher.Out:
				if !ok {
					t.Fatal("the watcher's session closed")
				}
				if match(msg) {
					return
				}
			case <-timeout:
				t.Fatal("the hub never told the watcher")
			}
		}
	}
}

func closeStatus(t *testing.T, c *wsClient) websocket.StatusCode {
	t.Helper()

	for {
		if _, err := c.recv(); err != nil {
			return websocket.CloseStatus(err)
		}
	}
}

func TestHandleWS_Welcome(t *testing.T) {
	t.Parallel()

	for _, format := range []wire.Format{wire.Binary, wire.JSON} {
		t.Run(format.String(), func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t)
			_, welcome := joinWS(t, s, "Sanne", format)

			if welcome.GetPlayerId() == "" {
				t.Error("empty player id")
			}
			if got, want := welcome.GetTickRate(), uint32(TickRate); got != want {
				t.Errorf("TickRate = %d, want %d", got, want)
			}
		})
	}
}

func TestHandleWS_PlayersSeeEachOther(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	sanne, _ := joinWS(t, s, "Sanne", wire.Binary)
	// Mo reads JSON: the snapshots' fixed-point numbers and infos too (#240).
	mo, _ := joinWS(t, s, "Mo", wire.JSON)
	seen := newClient()
	waitFor := s.watch(t)

	sanne.send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{X: 42, Y: 7}}})
	sanne.send(
		&pb.ClientMessage{
			Kind: &pb.ClientMessage_Shot{
				Shot: &pb.ShotFired{Id: 1, Weapon: pb.Weapon_WEAPON_ROCKETS},
			},
		},
	)

	waitFor(func(msg *pb.ServerMessage) bool { return msg.GetShot() != nil })

	var sawShot, sawShip bool
	for !sawShot || !sawShip {
		s.tick(1)
		msg := mo.must()
		if shot := msg.GetShot(); shot != nil {
			sawShot = shot.GetShot().GetWeapon() == pb.Weapon_WEAPON_ROCKETS
		}
		raw := msg.GetSnapshot()
		if raw == nil {
			continue
		}
		for _, p := range seen.read(t, raw).GetPlayers() {
			sawShip = sawShip || (p.GetName() == "Sanne" && p.GetState().GetX() == 42)
		}
	}
}

func TestHandleWS_ATicksMessagesComeInOneFrame(t *testing.T) {
	t.Parallel()

	for _, format := range []wire.Format{wire.Binary, wire.JSON} {
		t.Run(format.String(), func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t)
			sanne, _ := joinWS(t, s, "Sanne", wire.Binary)
			mo, _ := joinWS(t, s, "Mo", format)
			waitFor := s.watch(t)
			sanne.send(
				&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{X: 42}}},
			)
			for id := range uint32(3) {
				sanne.send(
					&pb.ClientMessage{
						Kind: &pb.ClientMessage_Shot{Shot: &pb.ShotFired{Id: id + 1}},
					},
				)
			}

			waitFor(func(msg *pb.ServerMessage) bool {
				return msg.GetShot().GetShot().GetId() == 3
			})

			var shots []uint32
			var batched bool
			for len(shots) < 3 {
				s.tick(1)
				msgs, err := mo.frame()
				if err != nil {
					t.Fatalf("frame() error = %v", err)
				}
				if got, want := snapshotsIn(msgs), []int{len(msgs) - 1}; !slices.Equal(got, want) {
					t.Fatalf(
						"frame %v has snapshots at %v, want one, at its end",
						kinds(msgs...),
						got,
					)
				}
				for _, msg := range msgs {
					if shot := msg.GetShot(); shot != nil {
						shots = append(shots, shot.GetShot().GetId())
					}
				}
				batched = batched || len(msgs) > 1
			}

			if got, want := shots, []uint32{1, 2, 3}; !slices.Equal(got, want) {
				t.Errorf("shots = %v, want %v, in the order they were fired", got, want)
			}
			if !batched {
				t.Error("no frame held more than one message")
			}
		})
	}
}

func TestHandleWS_UnknownToken(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	c := dialWS(t, s.url, wire.Binary)
	c.send(hello("not-a-token"))

	if got, want := closeStatus(t, c), StatusUnknownToken; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_SecondTabClosesTheFirst(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	token := s.register(t, "Mo")
	first := dialWS(t, s.url, wire.Binary)
	first.send(hello(token))
	if first.must().GetWelcome() == nil {
		t.Fatal("no welcome for the first tab")
	}
	second := dialWS(t, s.url, wire.Binary)
	second.send(hello(token))
	if second.must().GetWelcome() == nil {
		t.Fatal("no welcome for the second tab")
	}

	if got, want := closeStatus(t, first), StatusReplaced; got != want {
		t.Errorf("the first tab's close status = %d, want %d", got, want)
	}
}

func TestHandleWS_ReconnectAfterADropPlaysOn(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	token := s.register(t, "Mo")
	dropped := dialWS(t, s.url, wire.Binary)
	dropped.send(hello(token))
	if dropped.must().GetWelcome() == nil {
		t.Fatal("no welcome before the drop")
	}
	_ = dropped.conn.CloseNow()
	again := dialWS(t, s.url, wire.Binary)
	again.send(hello(token))
	if again.must().GetWelcome() == nil {
		t.Fatal("no welcome after the drop")
	}

	s.tick(1)
	if msg := again.must(); msg.GetSnapshot() == nil {
		t.Errorf("got %v, want a snapshot: the reconnect plays on", msg)
	}
}

func TestHandleWS_HelloFirst(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	c := dialWS(t, s.url, wire.Binary)
	c.send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{}}})

	if got, want := closeStatus(t, c), websocket.StatusPolicyViolation; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_Full(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	for i := range MaxPlayers {
		if _, _, err := s.hub.Join(t.Context(), players.Player{ID: strconv.Itoa(i)}); err != nil {
			t.Fatalf("Join() error = %v", err)
		}
	}

	c := dialWS(t, s.url, wire.Binary)
	c.send(hello(s.register(t, "Late")))

	if msg := c.must(); msg.GetFull() == nil {
		t.Errorf("got %v, want full", msg)
	}
	if got, want := closeStatus(t, c), websocket.StatusTryAgainLater; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_LeavingTellsOthers(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	sanne, welcome := joinWS(t, s, "Sanne", wire.Binary)
	mo, _ := joinWS(t, s, "Mo", wire.Binary)
	waitFor := s.watch(t)

	_ = sanne.conn.Close(websocket.StatusNormalClosure, "")
	waitFor(func(msg *pb.ServerMessage) bool {
		return msg.GetLeft().GetPlayerId() == welcome.GetPlayerId()
	})

	for {
		// The news goes out with the next tick's snapshot.
		s.tick(1)
		if mo.must().GetLeft().GetPlayerId() == welcome.GetPlayerId() {
			return
		}
	}
}

func TestHandleWS_RejectsOtherOrigins(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	header := http.Header{"Origin": {"https://evil.example"}}
	_, resp, err := websocket.Dial(t.Context(), s.url, &websocket.DialOptions{HTTPHeader: header})
	if resp != nil {
		_ = resp.Body.Close()
	}

	if err == nil {
		t.Fatal("Dial() from another origin succeeded")
	}
	if got, want := resp.StatusCode, http.StatusForbidden; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
}

func TestHandleWS_LogsTheWire(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	joinWS(t, s, "Sanne", wire.JSON)

	for _, want := range []string{"msg=wire", "dir=in", "dir=out", "format=json"} {
		if got := s.logs.String(); !strings.Contains(got, want) {
			t.Errorf("logs should contain %q", want)
		}
	}
}

func TestHandleWS_HubStopped(t *testing.T) {
	t.Parallel()

	ctx, cancel := context.WithCancel(t.Context())
	hub := NewHub(slog.New(slog.DiscardHandler))
	done := make(chan struct{})
	go func() {
		hub.Run(ctx, nil)
		close(done)
	}()
	cancel()
	<-done

	store := players.NewStore(testutil.OpenDB(t))
	_, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	srv := httptest.NewServer(HandleWS(slog.New(slog.DiscardHandler), hub, store, false))
	t.Cleanup(srv.Close)

	c := dialWS(t, "ws"+strings.TrimPrefix(srv.URL, "http"), wire.Binary)
	c.send(hello(token))

	if got, want := closeStatus(t, c), websocket.StatusGoingAway; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_HubStopClosesConnections(t *testing.T) {
	t.Parallel()

	ctx, cancel := context.WithCancel(t.Context())
	hub := NewHub(slog.New(slog.DiscardHandler))
	go hub.Run(ctx, nil)

	store := players.NewStore(testutil.OpenDB(t))
	_, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	srv := httptest.NewServer(HandleWS(slog.New(slog.DiscardHandler), hub, store, false))
	t.Cleanup(srv.Close)

	c := dialWS(t, "ws"+strings.TrimPrefix(srv.URL, "http"), wire.Binary)
	c.send(hello(token))
	if c.must().GetWelcome() == nil {
		t.Fatal("no welcome")
	}
	cancel()

	if got, want := closeStatus(t, c), websocket.StatusNormalClosure; got != want {
		t.Errorf("close status = %d, want %d", got, want)
	}
}

func TestHandleWS_BadFrameEndsConnection(t *testing.T) {
	t.Parallel()

	s := newWSServer(t)
	c, _ := joinWS(t, s, "Mo", wire.Binary)
	bad := []byte{0xff, 0xff, 0xff}
	if err := c.conn.Write(t.Context(), websocket.MessageBinary, bad); err != nil {
		t.Fatalf("Write() error = %v", err)
	}

	for {
		if _, err := c.recv(); err != nil {
			if errors.Is(err, context.DeadlineExceeded) {
				t.Fatal("the connection stayed open after a bad frame")
			}

			return
		}
		s.tick(1)
	}
}

func TestHandleWS_JoiningKeepsTheRegistration(t *testing.T) {
	t.Parallel()

	hub, _ := testHub(t)
	now := time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC)
	var mu sync.Mutex
	clock := func() time.Time {
		mu.Lock()
		defer mu.Unlock()

		return now
	}
	store := players.NewStore(testutil.OpenDB(t), players.WithClock(clock))
	_, token, err := store.Register(t.Context(), "Mo")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}
	srv := httptest.NewServer(HandleWS(slog.New(slog.DiscardHandler), hub, store, false))
	t.Cleanup(srv.Close)

	c := dialWS(t, "ws"+strings.TrimPrefix(srv.URL, "http"), wire.Binary)
	c.send(hello(token))
	if c.must().GetWelcome() == nil {
		t.Fatal("no welcome")
	}

	// A day on, only registrations that never played expire.
	mu.Lock()
	now = now.Add(2 * players.UnusedLifetime)
	mu.Unlock()
	if _, err = store.Expire(t.Context()); err != nil {
		t.Fatalf("Expire() error = %v", err)
	}
	if _, ok, err := store.ByToken(t.Context(), token); err != nil || !ok {
		t.Errorf("ByToken() after Expire = _, %t, %v: a player who joined was expired", ok, err)
	}
}

func TestHandleWS_WelcomeCarriesTheBuild(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		opts []WSOption
		want string
	}{
		{
			name: "a build",
			opts: []WSOption{WithBuild("0123456789abcdef")},
			want: "0123456789abcdef",
		},
		{name: "none", want: ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t, tc.opts...)
			_, welcome := joinWS(t, s, "Sanne", wire.Binary)

			if got, want := welcome.GetBuild(), tc.want; got != want {
				t.Errorf("Build = %q, want %q", got, want)
			}
		})
	}
}
