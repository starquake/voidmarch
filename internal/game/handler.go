package game

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/wire"
)

const (
	// StatusUnknownToken closes a connection whose Hello token the server
	// doesn't know (a server restart forgets names); the client registers again.
	StatusUnknownToken websocket.StatusCode = 4001
	// StatusReplaced closes a connection whose player joined again from
	// another tab; the client waits for its player rather than reconnecting.
	StatusReplaced websocket.StatusCode = 4002

	// helloTimeout is how long a connection may wait for its Hello: a page
	// opens its socket before its last loading work and says hello once the
	// game is ready, which takes a slow phone a while (#560).
	helloTimeout = 30 * time.Second
	writeTimeout = 5 * time.Second
	// maxMessageSize caps a client frame; the largest real one is a ShipState.
	maxMessageSize = 4096
	// redacted stands in the wire log for a Hello's token.
	redacted = "redacted"
)

// WithBuild tells each joining client build, the id of the client the server
// serves (#462), so an open page with another id reloads. Without it, the
// server sends none.
func WithBuild(build string) WSOption {
	return func(o *wsOptions) {
		o.build = build
	}
}

// errNoHello is why a connection that doesn't open with Hello is closed.
var errNoHello = errors.New("the first message must be hello")

// HandleWS serves the game over a WebSocket: Hello with a player token, then
// ship states and shots in, snapshots and other players' shots out, a tick's
// worth per message. Each connection talks in the format its client uses;
// wireLog logs every message, and opts change how connections are served.
func HandleWS(
	logger *slog.Logger,
	hub *Hub,
	store *players.Store,
	wireLog bool,
	opts ...WSOption,
) http.Handler {
	o := wsOptions{helloTimeout: helloTimeout}
	for _, opt := range opts {
		opt(&o)
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The default origin check rejects other origins. Deflate keeps its
		// window across messages, since one snapshot is much like the last.
		conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
			CompressionMode: websocket.CompressionContextTakeover,
		})
		if err != nil {
			logger.InfoContext(r.Context(), "websocket upgrade refused", slog.Any("err", err))

			return
		}
		defer func() { _ = conn.CloseNow() }()
		conn.SetReadLimit(maxMessageSize)

		c := &connection{
			logger:       logger,
			conn:         conn,
			wireLog:      wireLog,
			lag:          o.lag,
			helloTimeout: o.helloTimeout,
			build:        o.build,
		}
		c.serve(r.Context(), hub, store)
	})
}

type connection struct {
	logger       *slog.Logger
	conn         *websocket.Conn
	format       wire.Format
	wireLog      bool
	lag          lag
	helloTimeout time.Duration
	build        string
	player       string
}

func (c *connection) serve(ctx context.Context, hub *Hub, store *players.Store) {
	hello, err := c.readHello(ctx)
	if err != nil {
		c.logger.InfoContext(ctx, "connection closed before hello", slog.Any("err", err))
		_ = c.conn.Close(websocket.StatusPolicyViolation, errNoHello.Error())

		return
	}
	if c.lag.wait(ctx) != nil {
		// The request ended: nobody is left to tell.
		return
	}

	player, ok, err := store.ByToken(ctx, hello.GetToken())
	if err != nil {
		c.logger.ErrorContext(ctx, "error finding player", slog.Any("err", err))
		_ = c.conn.Close(websocket.StatusInternalError, "server error")

		return
	}
	if !ok {
		_ = c.conn.Close(StatusUnknownToken, "unknown token")

		return
	}
	c.player = player.ID
	if err = store.Touch(ctx, player.ID); err != nil {
		c.logger.ErrorContext(ctx, "error touching player", slog.Any("err", err))
	}

	session, welcome, err := hub.Join(ctx, player)
	if errors.Is(err, ErrFull) {
		if c.lag.wait(ctx) != nil {
			return
		}
		_ = c.write(ctx, &pb.ServerMessage{Kind: &pb.ServerMessage_Full{Full: &pb.Full{}}})
		_ = c.conn.Close(websocket.StatusTryAgainLater, ErrFull.Error())

		return
	}
	if err != nil {
		_ = c.conn.Close(websocket.StatusGoingAway, "server stopping")

		return
	}
	welcome.Build = c.build
	welcomeMsg := &pb.ServerMessage{Kind: &pb.ServerMessage_Welcome{Welcome: welcome}}
	written := make(chan struct{})
	go func() {
		defer close(written)
		c.writeAll(ctx, welcomeMsg, session)
	}()

	c.readAll(ctx, session)
	session.Leave()
	<-written
}

// readHello reads the first message, which picks the connection's format.
func (c *connection) readHello(ctx context.Context) (*pb.Hello, error) {
	ctx, cancel := context.WithTimeout(ctx, c.helloTimeout)
	defer cancel()

	msg, format, err := c.read(ctx)
	if err != nil {
		return nil, err
	}
	// Fixed here, before the writer starts, so only the writer reads it after.
	c.format = format
	hello := msg.GetHello()
	if hello == nil {
		return nil, errNoHello
	}

	return hello, nil
}

// readAll passes messages to the hub until the connection ends.
func (c *connection) readAll(ctx context.Context, session *Session) {
	if !c.lag.off() {
		c.readHeld(ctx, session)

		return
	}
	for {
		msg, _, err := c.read(ctx)
		if err != nil {
			return
		}
		session.Send(msg)
	}
}

// readHeld is readAll through a delay line. What it holds when the
// connection ends is dropped.
func (c *connection) readHeld(ctx context.Context, session *Session) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	msgs := make(chan *pb.ClientMessage)
	go func() {
		defer cancel()
		for {
			msg, _, err := c.read(ctx)
			if err != nil {
				return
			}
			select {
			case msgs <- msg:
			case <-ctx.Done():
				return
			}
		}
	}()
	for msg := range delayLine(ctx, c.lag.next, msgs) {
		session.Send(msg)
	}
}

// writeAll sends the welcome, then the session's messages, a frame per tick,
// until the hub closes it, then closes the connection, saying why when
// another tab took over.
func (c *connection) writeAll(ctx context.Context, welcome *pb.ServerMessage, session *Session) {
	write := c.writeFrames
	if !c.lag.off() {
		write = c.writeHeld
	}
	if err := write(ctx, welcome, session); err != nil {
		_ = c.conn.CloseNow()

		return
	}
	if session.Replaced() {
		_ = c.conn.Close(StatusReplaced, "playing in another tab")

		return
	}
	_ = c.conn.Close(websocket.StatusNormalClosure, "")
}

// writeFrames writes the welcome, then the session's frames until the hub
// closes it.
func (c *connection) writeFrames(
	ctx context.Context,
	welcome *pb.ServerMessage,
	session *Session,
) error {
	if err := c.write(ctx, welcome); err != nil {
		return err
	}
	for {
		msgs, open := nextFrame(session.Out)
		if len(msgs) > 0 {
			if err := c.write(ctx, frame(msgs)); err != nil {
				return err
			}
		}
		if !open {
			return nil
		}
	}
}

// writeHeld is writeFrames through a delay line, which takes each frame as
// the hub sends it, so the lag never fills the session's queue.
func (c *connection) writeHeld(
	ctx context.Context,
	welcome *pb.ServerMessage,
	session *Session,
) error {
	var err error
	for msg := range delayLine(ctx, c.lag.next, framesOf(ctx, welcome, session)) {
		// Read on after a failure, so the session's queue empties until the hub
		// closes it.
		if err != nil {
			continue
		}
		if err = c.write(ctx, msg); err != nil {
			_ = c.conn.CloseNow()
		}
	}
	if err != nil {
		return err
	}
	if err = ctx.Err(); err != nil {
		return fmt.Errorf("error writing to %s: %w", c.player, err)
	}

	return nil
}

// framesOf passes on the welcome, then the session's frames as the hub sends
// them, until the hub closes the session or ctx ends.
func framesOf(
	ctx context.Context,
	welcome *pb.ServerMessage,
	session *Session,
) <-chan *pb.ServerMessage {
	frames := make(chan *pb.ServerMessage)
	pass := func(msg *pb.ServerMessage) bool {
		select {
		case frames <- msg:
			return true
		case <-ctx.Done():
			return false
		}
	}
	go func() {
		defer close(frames)
		if !pass(welcome) {
			return
		}
		for {
			msgs, open := nextFrame(session.Out)
			if len(msgs) > 0 && !pass(frame(msgs)) {
				return
			}
			if !open {
				return
			}
		}
	}()

	return frames
}

// read decodes one frame in the format its frame type says.
func (c *connection) read(ctx context.Context) (*pb.ClientMessage, wire.Format, error) {
	typ, data, err := c.conn.Read(ctx)
	if err != nil {
		return nil, wire.Binary, fmt.Errorf("error reading: %w", err)
	}
	format := wire.Binary
	if typ == websocket.MessageText {
		format = wire.JSON
	}

	msg := &pb.ClientMessage{}
	if err = format.Unmarshal(data, msg); err != nil {
		return nil, format, fmt.Errorf("error decoding frame from %s: %w", c.player, err)
	}
	c.log(ctx, "in", format, msg)

	return msg, format, nil
}

func (c *connection) write(ctx context.Context, msg *pb.ServerMessage) error {
	data, err := c.format.Marshal(msg)
	if err != nil {
		return fmt.Errorf("error encoding for %s: %w", c.player, err)
	}
	typ := websocket.MessageBinary
	if c.format == wire.JSON {
		typ = websocket.MessageText
	}

	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	c.log(ctx, "out", c.format, msg)

	if err = c.conn.Write(ctx, typ, data); err != nil {
		return fmt.Errorf("error writing to %s: %w", c.player, err)
	}

	return nil
}

func (c *connection) log(
	ctx context.Context,
	direction string,
	format wire.Format,
	msg proto.Message,
) {
	if !c.wireLog {
		return
	}
	c.logger.DebugContext(ctx, "wire",
		slog.String("dir", direction),
		slog.String("playerId", c.player),
		slog.String("format", format.String()),
		slog.String("msg", protojson.Format(withoutToken(msg))),
	)
}

// withoutToken is msg with a Hello's token blanked out, for the log: the
// token is the player's key. msg itself stays as it is.
func withoutToken(msg proto.Message) proto.Message {
	cm, ok := msg.(*pb.ClientMessage)
	if !ok || cm.GetHello().GetToken() == "" {
		return msg
	}
	logged := proto.CloneOf(cm)
	logged.GetHello().Token = redacted

	return logged
}
