package game

import (
	"cmp"
	"maps"
	"slices"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/wire"
)

// playerInfo is what a client is told about the ship in a seat only when it
// doesn't have it yet, or it changed (#240). It is comparable, so a change
// shows.
type playerInfo struct {
	id, name, owner, squadron string
	color                     uint32
	loadout                   loadoutInfo
}

// loadoutInfo is a loadout as a comparable value.
type loadoutInfo struct {
	weapon                             pb.Weapon
	engine                             pb.Engine
	shield                             pb.Shield
	weaponTier, engineTier, shieldTier uint32
}

// seatShip is one ship in this tick's snapshots, its messages built once for
// every member: with its info, for those who need it, and without.
type seatShip struct {
	id   string
	info playerInfo
	// player is the ship as the snapshots before #240 sent it.
	player     *pb.PlayerSnapshot
	bare, told *pb.SeatState
}

// seatShips are the ships in this tick's snapshots, in seat order: every
// player with a state and every companion. Each keeps its seat while it's
// in them; a seat left free goes to the next new ship, the lowest first.
func (h *Hub) seatShips() []*seatShip {
	type ship struct {
		info  playerInfo
		state *pb.ShipState
	}
	var ships []ship
	for _, id := range slices.Sorted(maps.Keys(h.members)) {
		m := h.members[id]
		info := playerInfo{
			id:       id,
			name:     m.session.Player.Name,
			squadron: m.squadron,
			color:    m.color,
		}
		if m.state != nil {
			ships = append(ships, ship{info, m.state})
		}
		for _, number := range slices.Sorted(maps.Keys(m.companions)) {
			c := info
			c.id, c.owner = seatID(id, number), id
			ships = append(ships, ship{c, companionState(m.companions[number].flight)})
		}
	}

	present := make(map[string]bool, len(ships))
	for _, s := range ships {
		present[s.info.id] = true
	}
	maps.DeleteFunc(h.seatNumbers, func(id string, _ uint32) bool { return !present[id] })
	out := make([]*seatShip, 0, len(ships))
	for _, s := range ships {
		seat := h.seatOf(s.info.id)
		info := s.info
		info.loadout = loadoutOf(s.state.GetLoadout())
		out = append(out, &seatShip{
			id:   info.id,
			info: info,
			player: &pb.PlayerSnapshot{
				PlayerId: info.id,
				Name:     info.name,
				Color:    info.color,
				State:    s.state,
				OwnerId:  info.owner,
				Squadron: info.squadron,
			},
			bare: seatState(seat, s.state, nil),
			told: seatState(seat, s.state, info.message()),
		})
	}
	slices.SortFunc(
		out,
		func(a, b *seatShip) int { return cmp.Compare(a.bare.GetSeat(), b.bare.GetSeat()) },
	)

	return out
}

// seatOf is the seat of the ship with id, given the lowest free one if it
// has none.
func (h *Hub) seatOf(id string) uint32 {
	if seat, ok := h.seatNumbers[id]; ok {
		return seat
	}
	taken := make(map[uint32]bool, len(h.seatNumbers))
	for _, seat := range h.seatNumbers {
		taken[seat] = true
	}
	seat := uint32(1)
	for taken[seat] {
		seat++
	}
	h.seatNumbers[id] = seat

	return seat
}

// addShips puts every ship but the member's own in snapshot, with its info
// where the member doesn't have it yet or it changed.
func addShips(id string, m *member, snapshot *pb.Snapshot, ships []*seatShip) {
	for _, s := range ships {
		if s.id == id {
			continue
		}
		snapshot.Players = append(snapshot.Players, s.player)
		seat := s.bare.GetSeat()
		if told, ok := m.told[seat]; ok && told == s.info {
			snapshot.Seats = append(snapshot.Seats, s.bare)

			continue
		}
		m.told[seat] = s.info
		snapshot.Seats = append(snapshot.Seats, s.told)
	}
}

// seatState is a ship's state in the snapshot's fixed-point units, with
// info if it isn't nil.
func seatState(seat uint32, s *pb.ShipState, info *pb.PlayerInfo) *pb.SeatState {
	return &pb.SeatState{
		Seat:      seat,
		Info:      info,
		X:         wire.Pixels(float64(s.GetX())),
		Y:         wire.Pixels(float64(s.GetY())),
		Vx:        wire.Pixels(float64(s.GetVx())),
		Vy:        wire.Pixels(float64(s.GetVy())),
		Angle:     wire.Angle(float64(s.GetAngle())),
		Thrusting: s.GetThrusting(),
		Damage:    s.GetDamage(),
		Shield:    s.GetShield(),
		Revive:    s.GetRevive(),
	}
}

// message is the info as it goes out.
func (i playerInfo) message() *pb.PlayerInfo {
	return &pb.PlayerInfo{
		PlayerId: i.id,
		Name:     i.name,
		Color:    i.color,
		OwnerId:  i.owner,
		Squadron: i.squadron,
		Loadout: &pb.Loadout{
			Weapon:     i.loadout.weapon,
			Engine:     i.loadout.engine,
			Shield:     i.loadout.shield,
			WeaponTier: i.loadout.weaponTier,
			EngineTier: i.loadout.engineTier,
			ShieldTier: i.loadout.shieldTier,
		},
	}
}

// loadoutOf is l as a comparable value.
func loadoutOf(l *pb.Loadout) loadoutInfo {
	return loadoutInfo{
		weapon:     l.GetWeapon(),
		engine:     l.GetEngine(),
		shield:     l.GetShield(),
		weaponTier: l.GetWeaponTier(),
		engineTier: l.GetEngineTier(),
		shieldTier: l.GetShieldTier(),
	}
}

// enemyInfo is what a client is told about an enemy only when it is new to
// them, or it changed (#240): a Dreadnought's full health follows the
// players online.
type enemyInfo struct {
	kind    pb.EnemyKind
	faction pb.EnemyFaction
	maxHP   float32
}

// enemyView is one enemy in this tick's snapshots, its messages built once
// for every member: with its info, for those who need it, and without.
type enemyView struct {
	id   uint32
	x, y float64
	info enemyInfo
	// state is the enemy as the snapshots before #240 sent it.
	state      *pb.EnemyState
	bare, told *pb.EnemyStatus
}

// enemyStatus is e in the snapshot's fixed-point units, its health and
// repairs as in state, with info if it isn't nil.
func enemyStatus(e *enemy, state *pb.EnemyState, info *pb.EnemyInfo) *pb.EnemyStatus {
	return &pb.EnemyStatus{
		EnemyId:   e.id,
		Info:      info,
		X:         wire.Pixels(e.x),
		Y:         wire.Pixels(e.y),
		Angle:     wire.Angle(e.angle),
		Vx:        wire.Pixels(e.vx),
		Vy:        wire.Pixels(e.vy),
		Hp:        state.GetHp(),
		Shield:    state.GetShield(),
		Repairing: state.GetRepairing(),
		LeavesAt:  state.GetLeavesAt(),
	}
}

// message is the info as it goes out.
func (i enemyInfo) message() *pb.EnemyInfo {
	return &pb.EnemyInfo{Kind: i.kind, Faction: i.faction, MaxHp: i.maxHP}
}
