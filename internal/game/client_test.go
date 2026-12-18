package game_test

import (
	"fmt"
	"math"
	"sync"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

// client keeps what a browser knows from the snapshots it read, as
// frontend/src/net/snapshots.ts does (#240): the info of every seat it was
// told about, and of every enemy in its last snapshot.
type client struct {
	seats   map[uint32]*pb.PlayerInfo
	enemies map[uint32]*pb.EnemyInfo
}

func newClient() *client {
	return &client{seats: map[uint32]*pb.PlayerInfo{}, enemies: map[uint32]*pb.EnemyInfo{}}
}

// The most a snapshot's fixed point moves a position, in px, or an angle,
// in radians: half a unit.
const (
	pixelSlack = 0.5 / wire.UnitsPerPixel
	angleSlack = math.Pi / wire.UnitsPerTurn
)

// clients are the sessions' clients, each reading every message its
// session gets through next, drain or closed.
var clients sync.Map

// clientOf is s's client.
func clientOf(s *Session) *client {
	c, _ := clients.LoadOrStore(s, newClient())

	return c.(*client) //nolint:forcetypeassert,revive // only clients are stored.
}

// message is a server message as its client reads it: a snapshot comes with
// the info of every ship and enemy in it.
type message struct {
	*pb.ServerMessage

	snap *snapshot
}

// GetSnapshot is the message's snapshot as its client reads it, or nil.
func (m *message) GetSnapshot() *snapshot {
	if m == nil {
		return nil
	}

	return m.snap
}

// message is msg as c reads it, failing tb for a seat or an enemy whose
// info never came.
func (c *client) message(tb testing.TB, msg *pb.ServerMessage) *message {
	tb.Helper()

	out := &message{ServerMessage: msg}
	if raw := msg.GetSnapshot(); raw != nil {
		out.snap = c.read(tb, raw)
	}

	return out
}

// skim has c read msg, a message the test drops, unchecked.
func (c *client) skim(msg *pb.ServerMessage) {
	if raw := msg.GetSnapshot(); raw != nil {
		c.decode(raw)
	}
}

// read takes in raw, the next snapshot, and returns it as the client sees
// it, failing tb for a seat or an enemy whose info never came.
func (c *client) read(tb testing.TB, raw *pb.Snapshot) *snapshot {
	tb.Helper()

	snap, problems := c.decode(raw)
	for _, p := range problems {
		tb.Error(p)
	}

	return snap
}

// decode takes in raw, the next snapshot, and returns it as the client sees
// it, with each seat or enemy whose info never came, left out.
func (c *client) decode(raw *pb.Snapshot) (*snapshot, []string) {
	var problems []string
	snap := &snapshot{raw: raw}
	for _, s := range raw.GetSeats() {
		if info := s.GetInfo(); info != nil {
			c.seats[s.GetSeat()] = info
		}
		info, ok := c.seats[s.GetSeat()]
		if !ok {
			problems = append(problems, fmt.Sprintf(
				"tick %d: seat %d came without its info, and none before",
				raw.GetTick(),
				s.GetSeat(),
			))

			continue
		}
		snap.players = append(
			snap.players,
			&ship{seat: s.GetSeat(), info: info, state: shipState(s, info)},
		)
	}
	enemies := make(map[uint32]*pb.EnemyInfo, len(raw.GetEnemyStatuses()))
	for _, e := range raw.GetEnemyStatuses() {
		info := e.GetInfo()
		if info == nil {
			info = c.enemies[e.GetEnemyId()]
		}
		if info == nil {
			problems = append(problems, fmt.Sprintf(
				"tick %d: enemy %d came without its info, and wasn't in the last snapshot",
				raw.GetTick(),
				e.GetEnemyId(),
			))

			continue
		}
		enemies[e.GetEnemyId()] = info
		snap.enemies = append(snap.enemies, &enemy{info: info, status: e})
	}
	c.enemies = enemies

	return snap, problems
}

// shipState is s as the ShipState its client sent, as near as the fixed
// point keeps it.
func shipState(s *pb.SeatState, info *pb.PlayerInfo) *pb.ShipState {
	return &pb.ShipState{
		X:         float32(wire.FromPixels(s.GetX())),
		Y:         float32(wire.FromPixels(s.GetY())),
		Vx:        float32(wire.FromPixels(s.GetVx())),
		Vy:        float32(wire.FromPixels(s.GetVy())),
		Angle:     float32(wire.FromAngle(s.GetAngle())),
		Thrusting: s.GetThrusting(),
		Loadout:   info.GetLoadout(),
		Damage:    s.GetDamage(),
		Shield:    s.GetShield(),
		Revive:    s.GetRevive(),
	}
}

// snapshot is a snapshot as its client sees it, with every ship's and
// enemy's info.
type snapshot struct {
	raw     *pb.Snapshot
	players []*ship
	enemies []*enemy
}

func (s *snapshot) GetTick() uint32                   { return s.raw.GetTick() }
func (s *snapshot) GetPlayers() []*ship               { return s.players }
func (s *snapshot) GetEnemies() []*enemy              { return s.enemies }
func (s *snapshot) GetDerelicts() []*pb.DerelictState { return s.raw.GetDerelicts() }

// ship is the ship in a seat; a nil one reads as zeros, as a protobuf
// message does.
type ship struct {
	seat  uint32
	info  *pb.PlayerInfo
	state *pb.ShipState
}

//nolint:revive // named like the protobuf getter it stands in for.
func (s *ship) GetPlayerId() string { return s.get().info.GetPlayerId() }
func (s *ship) GetName() string     { return s.get().info.GetName() }
func (s *ship) GetColor() uint32    { return s.get().info.GetColor() }

//nolint:revive // named like the protobuf getter it stands in for.
func (s *ship) GetOwnerId() string      { return s.get().info.GetOwnerId() }
func (s *ship) GetSquadron() string     { return s.get().info.GetSquadron() }
func (s *ship) GetState() *pb.ShipState { return s.get().state }

// get is s, or an empty ship for nil.
func (s *ship) get() *ship {
	if s == nil {
		return &ship{}
	}

	return s
}

// enemy is an enemy with its info; a nil one reads as zeros, as a protobuf
// message does.
type enemy struct {
	info   *pb.EnemyInfo
	status *pb.EnemyStatus
}

//nolint:revive // named like the protobuf getter it stands in for.
func (e *enemy) GetEnemyId() uint32          { return e.get().status.GetEnemyId() }
func (e *enemy) GetKind() pb.EnemyKind       { return e.get().info.GetKind() }
func (e *enemy) GetFaction() pb.EnemyFaction { return e.get().info.GetFaction() }
func (e *enemy) GetMaxHp() float32           { return e.get().info.GetMaxHp() }
func (e *enemy) GetHp() float32              { return e.get().status.GetHp() }
func (e *enemy) GetShield() float32          { return e.get().status.GetShield() }
func (e *enemy) GetRepairing() uint32        { return e.get().status.GetRepairing() }
func (e *enemy) GetLeavesAt() float32        { return e.get().status.GetLeavesAt() }

func (e *enemy) GetX() float32 { return float32(wire.FromPixels(e.get().status.GetX())) }

func (e *enemy) GetY() float32 { return float32(wire.FromPixels(e.get().status.GetY())) }

func (e *enemy) GetVx() float32 { return float32(wire.FromPixels(e.get().status.GetVx())) }

func (e *enemy) GetVy() float32 { return float32(wire.FromPixels(e.get().status.GetVy())) }

func (e *enemy) GetAngle() float32 { return float32(wire.FromAngle(e.get().status.GetAngle())) }

// get is e, or an empty enemy for nil.
func (e *enemy) get() *enemy {
	if e == nil {
		return &enemy{}
	}

	return e
}
