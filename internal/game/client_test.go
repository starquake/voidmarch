package game_test

import (
	"testing"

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

// read takes in raw, the next snapshot, and returns it as the client sees
// it, failing tb for a seat or an enemy whose info never came.
func (c *client) read(tb testing.TB, raw *pb.Snapshot) *snapshot {
	tb.Helper()

	snap := &snapshot{raw: raw}
	for _, s := range raw.GetSeats() {
		if info := s.GetInfo(); info != nil {
			c.seats[s.GetSeat()] = info
		}
		info, ok := c.seats[s.GetSeat()]
		if !ok {
			tb.Errorf(
				"tick %d: seat %d came without its info, and none before",
				raw.GetTick(),
				s.GetSeat(),
			)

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
			tb.Errorf("tick %d: enemy %d came without its info, and wasn't in the last snapshot",
				raw.GetTick(), e.GetEnemyId())

			continue
		}
		enemies[e.GetEnemyId()] = info
		snap.enemies = append(snap.enemies, &enemy{info: info, status: e})
	}
	c.enemies = enemies

	return snap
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
