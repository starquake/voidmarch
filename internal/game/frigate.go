package game

import (
	"maps"
	"math"
	"slices"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// The Frigate's fight, in hub ticks and world pixels (#89); its rules are
// the sim's.
const (
	frigateEscorts      = 3
	frigateEscortRadius = 120
	// frigateMargin keeps a Frigate's patrol this far in from its sector's
	// sides (#121).
	frigateMargin = 200
	// frigatePatrolSpeed is how fast a Frigate drifts around its sector, in
	// px/s, while no ship is within its fire range.
	frigatePatrolSpeed = 20
	// frigateQuarterTurnSeconds is how long a patrolling Frigate takes to
	// turn a quarter of the way round to where it's going.
	frigateQuarterTurnSeconds = 2
	// frigatePatrolTurn is that turn rate in radians per hub tick.
	frigatePatrolTurn = quarterTurn / (frigateQuarterTurnSeconds * TickRate)
	// frigateDerelictOffset is how far below its Frigate a held derelict
	// waits (#114).
	frigateDerelictOffset = 160
	frigateRingEvery      = sim.FrigateRingInterval * TickRate
	frigateShieldTicks    = sim.FrigateShieldDelay * TickRate
	frigateRespawnTicks   = sim.FrigateRespawn * TickRate
	// frigateFireRange stays inside the big bullet's reach (130 px/s for 3 s).
	frigateFireRange = 380
)

// frigateSpot is the sector the map puts a Frigate in (#89): the one there
// now, or the tick the next one arrives.
type frigateSpot struct {
	sector    sim.Sector
	enemyID   uint32
	respawnAt uint32
	// once marks an attack's Frigate (#102): it comes even to a cleared
	// sector, and never comes back.
	once bool
}

// bossHealth is an encounter boss's health and shield (#89, #94): its
// health follows the weight of the players online (#132), and its shield
// recharges all at once after a while without a hit.
type bossHealth struct {
	// full is its maximum health for a weight, fullShield its shield's.
	full       func(weight float64) float64
	fullShield int
	// shieldTicks is how long it goes without a hit before the shield is back.
	shieldTicks uint32
	maxHP       int
	shield      int
	lastHit     uint32
	weight      float64
	// engaged is whether a ship has been near since it last healed.
	engaged bool
}

// frigateFight is a Frigate's state beyond an enemy's.
type frigateFight struct {
	bossHealth

	spot int
	// goal is the point in its sector it patrols toward (#121).
	goal point
}

// frigateHealth is a fresh Frigate's health and shield, before reset.
func frigateHealth() bossHealth {
	return bossHealth{
		full:        sim.FrigateHP,
		fullShield:  sim.FrigateShield,
		shieldTicks: frigateShieldTicks,
	}
}

// boss is e's health and shield if it's an encounter boss, or nil.
func (e *enemy) boss() *bossHealth {
	switch {
	case e.frigate != nil:
		return &e.frigate.bossHealth
	case e.cruiser != nil:
		return &e.cruiser.bossHealth
	default:
		return nil
	}
}

// upShip is a ship that's up: its seat, where it is, and its weight, a
// player 1 and a companion sim.FrigateCompanionWeight.
type upShip struct {
	key    string
	at     point
	weight float64
}

// WithMap lays the world out from m: where its bosses sit (#89).
func WithMap(m *world.Map) HubOption {
	return func(o *hubOptions) {
		o.worldMap = m
	}
}

// frigateSpots are m's Frigate spots, free from the start; none without a map.
func frigateSpots(m *world.Map) []frigateSpot {
	if m == nil {
		return nil
	}
	var out []frigateSpot
	for _, s := range m.BossSectors("frigate") {
		out = append(out, frigateSpot{sector: s})
	}

	return out
}

// spawnFrigates puts a Frigate and its escorts at every free spot whose
// wait is over.
func (h *Hub) spawnFrigates() {
	for i := range h.frigates {
		spot := &h.frigates[i]
		if spot.enemyID != 0 || h.tick < spot.respawnAt || (h.cleared[spot.sector] && !spot.once) {
			continue
		}
		// Nothing happens in a closed sector (#123): it comes once its ring opens.
		if !h.frontier.Open(spot.sector) {
			continue
		}
		faction := sim.FactionOfRing(spot.sector.Ring())
		at := h.roamPoint(spot.sector, frigateMargin)
		h.nextEnemy++
		f := &enemy{
			id:       h.nextEnemy,
			kind:     pb.EnemyKind_ENEMY_KIND_FRIGATE,
			faction:  faction,
			x:        at.x,
			y:        at.y,
			angle:    quarterTurn,
			cooldown: frigateRingEvery,
			lastNear: h.tick,
			frigate:  &frigateFight{bossHealth: frigateHealth(), spot: i, goal: at},
		}
		f.frigate.reset(f, h.onlineWeight())
		h.enemies[f.id] = f
		spot.enemyID = f.id
		for n := range frigateEscorts {
			angle := fullTurnFloat * float64(n) / frigateEscorts
			slot := point{
				frigateEscortRadius * math.Cos(angle),
				frigateEscortRadius * math.Sin(angle),
			}
			escort := h.addEnemyOf(
				escortKind(faction, n),
				f.faction,
				at.x+slot.x,
				at.y+slot.y,
			)
			escort.escortOf, escort.post = f.id, slot
		}
		h.holdDerelictBeside(i, at)
	}
}

// escortKind is a Frigate's nth escort: Fighters, and for the later
// factions a Bomber as the last of them (#139).
func escortKind(faction sim.EnemyFaction, n int) pb.EnemyKind {
	if faction != sim.Klaed && n == frigateEscorts-1 {
		return pb.EnemyKind_ENEMY_KIND_BOMBER
	}

	return pb.EnemyKind_ENEMY_KIND_FIGHTER
}

// holdDerelictBeside puts a held derelict beside Frigate spot i's Frigate
// at at, unless its last one is still waiting (#114).
func (h *Hub) holdDerelictBeside(i int, at point) {
	for _, d := range h.derelicts {
		if d.frigateSpot == i+1 {
			return
		}
	}
	id := h.holdDerelict(at.x, at.y+frigateDerelictOffset)
	h.derelicts[id].frigateSpot = i + 1
}

// reset heals the boss fully, scaled for weight.
func (b *bossHealth) reset(e *enemy, weight float64) {
	b.maxHP = int(b.full(weight))
	b.shield = b.fullShield
	b.weight = weight
	b.engaged = false
	e.hp = b.maxHP
}

// scale rescales the boss to weight, keeping its share of health left.
func (b *bossHealth) scale(e *enemy, weight float64) {
	if weight == b.weight {
		return
	}
	maxHP := int(b.full(weight))
	if e.hp > 0 {
		e.hp = max(1, int(math.Round(float64(e.hp)*float64(maxHP)/float64(b.maxHP))))
	}
	b.maxHP, b.weight = maxHP, weight
}

// recharge puts the shield back once it's gone long enough without a hit.
func (b *bossHealth) recharge(tick uint32) {
	if b.shield < b.fullShield && tick-b.lastHit >= b.shieldTicks {
		b.shield = b.fullShield
	}
}

// stepFrigate scales it to the players online, heals it once no ship near
// is up, recharges the shield, and turns to the nearest ship and fires its
// ring.
func (h *Hub) stepFrigate(e *enemy, ships []upShip, online float64) {
	f := e.frigate
	f.scale(e, online)
	e.lastNear = h.tick
	at := point{e.x, e.y}
	var near []upShip
	for _, s := range ships {
		if math.Hypot(s.at.x-at.x, s.at.y-at.y) <= sim.FrigateReach {
			near = append(near, s)
		}
	}
	if !slices.ContainsFunc(near, func(s upShip) bool {
		return math.Hypot(s.at.x-e.x, s.at.y-e.y) < frigateFireRange
	}) {
		h.patrol(e)
	}
	if len(near) == 0 {
		if f.engaged {
			f.reset(e, online)
		}

		return
	}
	f.engaged = true
	f.recharge(h.tick)

	target, distance, _ := nearest(e, shipPoints(near))
	e.angle = math.Atan2(target.y-e.y, target.x-e.x)
	if e.cooldown > 0 {
		e.cooldown--
	}
	if e.cooldown <= 0 && distance < frigateFireRange {
		e.cooldown = frigateRingEvery
		h.fire(e)
	}
}

// patrol drifts a Frigate toward its goal, picking the next once there, and
// tows its held derelict along (#121).
func (h *Hub) patrol(e *enemy) {
	f := e.frigate
	h.drift(
		e,
		&f.goal,
		h.frigates[f.spot].sector,
		frigateMargin,
		frigatePatrolSpeed,
		frigatePatrolTurn,
	)
	for _, d := range h.derelicts {
		if d.held && d.frigateSpot == f.spot+1 {
			d.x, d.y = e.x, e.y+frigateDerelictOffset
		}
	}
}

// drift moves e at speed toward goal, turning by at most turn a tick, and
// picks the next goal in s, margin in from its sides, once there (#121).
func (h *Hub) drift(e *enemy, goal *point, s sim.Sector, margin, speed, turn float64) {
	dx, dy := goal.x-e.x, goal.y-e.y
	step := speed * tickDuration
	e.angle = turnToward(e.angle, math.Atan2(dy, dx), turn)
	if d := math.Hypot(dx, dy); d <= step {
		e.x, e.y = goal.x, goal.y
		*goal = h.roamPoint(s, margin)
	} else {
		e.x += dx / d * step
		e.y += dy / d * step
	}
}

// takeHit is the damage left after the shield takes what it can.
func (b *bossHealth) takeHit(damage int, tick uint32) int {
	b.lastHit = tick
	absorbed := min(b.shield, damage)
	b.shield -= absorbed

	return damage - absorbed
}

// frigateDestroyed frees its spot until the Frigate comes back.
func (h *Hub) frigateDestroyed(e *enemy) {
	spot := &h.frigates[e.frigate.spot]
	spot.enemyID = 0
	spot.respawnAt = h.tick + frigateRespawnTicks
	if spot.once {
		spot.respawnAt = math.MaxUint32
	}
	h.clearIfDone(spot.sector)
}

// upShips are the ships that are up, players and companions alike, with
// their weights.
func (h *Hub) upShips() []upShip {
	var out []upShip
	for _, id := range slices.Sorted(maps.Keys(h.members)) {
		m := h.members[id]
		if m.gone {
			continue
		}
		if m.state != nil && !downed(m.state) {
			out = append(
				out,
				upShip{id, point{float64(m.state.GetX()), float64(m.state.GetY())}, 1},
			)
		}
		for _, c := range m.wing.Companions {
			if !c.Ship.Downed() {
				out = append(out, upShip{
					seatID(id, uint32(c.Number)), //nolint:gosec // companion numbers are small.
					point{c.Ship.X, c.Ship.Y},
					sim.FrigateCompanionWeight,
				})
			}
		}
	}

	return out
}

// onlineWeight is the weight of everyone online, downed or not, and their
// companions: what the bosses scale for (#132).
func (h *Hub) onlineWeight() float64 {
	var weight float64
	for _, m := range h.members {
		if m.gone {
			continue
		}
		weight += 1 + sim.FrigateCompanionWeight*float64(len(m.wing.Companions))
	}

	return weight
}

func shipPoints(ships []upShip) []point {
	out := make([]point, 0, len(ships))
	for _, s := range ships {
		out = append(out, s.at)
	}

	return out
}
