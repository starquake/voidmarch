package game

import (
	"math"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// The Battlecruiser's fight, in hub ticks and world pixels (#94); its rules
// and its guns are the sim's.
const (
	// battlecruiserMargin keeps its patrol this far in from its sector's
	// sides.
	battlecruiserMargin = 240
	// battlecruiserPatrolSpeed is how fast it drifts around its sector, in
	// px/s, while no ship is within its fire range.
	battlecruiserPatrolSpeed = 15
	// battlecruiserQuarterTurnSeconds is how long it takes to turn a quarter
	// of the way round, patrolling or bringing its broadside to bear.
	battlecruiserQuarterTurnSeconds = 3
	battlecruiserTurn               = quarterTurn / (battlecruiserQuarterTurnSeconds * TickRate)
	// battlecruiserFireRange stays inside the big bullet's reach, as the
	// Frigate's does.
	battlecruiserFireRange = frigateFireRange
	// battlecruiserStepGap is the ticks between a sweep's steps and between
	// a salvo's bursts; battlecruiserVolleyGap the wait after each volley.
	battlecruiserStepGap      = 6
	battlecruiserVolleyGap    = 2 * TickRate
	battlecruiserShieldTicks  = sim.BattlecruiserShieldDelay * TickRate
	battlecruiserRespawnTicks = sim.BattlecruiserRespawn * TickRate
)

// cruiserSpot is a sector the map puts a Battlecruiser in: the one there now,
// or the tick the next one arrives.
type cruiserSpot struct {
	sector    sim.Sector
	enemyID   uint32
	respawnAt uint32
}

// cruiserFight is a Battlecruiser's state beyond an enemy's.
type cruiserFight struct {
	bossHealth

	spot int
	// goal is the point in its sector it patrols toward.
	goal point
	// salvo is whether its volley is a turret salvo rather than a broadside
	// sweep, and step how many of the volley's steps it has fired.
	salvo bool
	step  int
}

// battlecruiserSpots are m's Battlecruiser spots, free from the start; none
// without a map.
func battlecruiserSpots(m *world.Map) []cruiserSpot {
	if m == nil {
		return nil
	}
	var out []cruiserSpot
	for _, s := range m.BossSectors(world.Battlecruiser) {
		out = append(out, cruiserSpot{sector: s})
	}

	return out
}

// spawnBattlecruisers puts a Battlecruiser at every free spot whose wait is
// over, in a sector still hostile and open (#123).
func (h *Hub) spawnBattlecruisers() {
	for i := range h.cruisers {
		spot := &h.cruisers[i]
		if spot.enemyID != 0 || h.tick < spot.respawnAt || h.cleared[spot.sector] ||
			!h.frontier.Open(spot.sector) {
			continue
		}
		at := h.roamPoint(spot.sector, battlecruiserMargin)
		h.nextEnemy++
		e := &enemy{
			id:       h.nextEnemy,
			kind:     pb.EnemyKind_ENEMY_KIND_BATTLECRUISER,
			faction:  sim.FactionOfRing(spot.sector.Ring()),
			x:        at.x,
			y:        at.y,
			angle:    quarterTurn,
			lastNear: h.tick,
			cruiser: &cruiserFight{
				full:        sim.BattlecruiserHP,
				fullShield:  sim.BattlecruiserShield,
				shieldTicks: battlecruiserShieldTicks,
				spot:        i,
				goal:        at,
			},
		}
		e.cruiser.reset(e, h.onlineWeight())
		h.enemies[e.id] = e
		spot.enemyID = e.id
	}
}

// stepBattlecruiser scales it to the players online, heals it and starts its
// volleys over once no ship near is up, and recharges its shield. With no
// ship in its fire range it patrols; with one it holds still, turns its
// broadside toward the nearest, and fires its volleys in turn.
func (h *Hub) stepBattlecruiser(e *enemy, ships []upShip, online float64) {
	c := e.cruiser
	c.scale(e, online)
	e.lastNear = h.tick
	var near []upShip
	for _, s := range ships {
		if math.Hypot(s.at.x-e.x, s.at.y-e.y) <= sim.FrigateReach {
			near = append(near, s)
		}
	}
	target, distance, found := nearest(e, shipPoints(near))
	inRange := found && distance < battlecruiserFireRange
	if !inRange {
		h.drift(e, &c.goal, h.cruisers[c.spot].sector, battlecruiserMargin,
			battlecruiserPatrolSpeed, battlecruiserTurn)
	}
	if len(near) == 0 {
		if c.engaged {
			c.reset(e, online)
		}
		c.salvo, c.step = false, 0

		return
	}
	c.engaged = true
	c.recharge(h.tick)
	if e.cooldown > 0 {
		e.cooldown--
	}
	if !inRange {
		c.salvo, c.step = false, 0

		return
	}
	bearing := math.Atan2(target.y-e.y, target.x-e.x)
	e.angle = turnToward(e.angle, broadsideTo(e.angle, bearing), battlecruiserTurn)
	if e.cooldown <= 0 {
		h.cruiserVolley(e, bearing)
	}
}

// broadsideTo is the heading, nearer to heading, that puts a side toward
// bearing.
func broadsideTo(heading, bearing float64) float64 {
	right, left := bearing-quarterTurn, bearing+quarterTurn
	if math.Abs(sim.WrapAngle(right-heading)) <= math.Abs(sim.WrapAngle(left-heading)) {
		return right
	}

	return left
}

// cruiserVolley fires its volley's next step: a step of the broadside sweep,
// with a turret burst at bearing every second one, or a salvo's next burst.
// Only a volley's first shot is warned: restarting the weapon animation
// would hold it on its first frames (#273).
func (h *Hub) cruiserVolley(e *enemy, bearing float64) {
	c := e.cruiser
	fire := h.fireUnwarned
	if c.step == 0 {
		fire = h.fireAt
	}
	steps := sim.BattlecruiserSalvo
	if c.salvo {
		fire(e, bearing, sim.BattlecruiserSeed(h.rng.Uint32(), sim.BattlecruiserTurrets, 0))
	} else {
		steps = sim.BattlecruiserSweepSteps
		fire(e, e.angle, sim.BattlecruiserSeed(h.rng.Uint32(), sim.BattlecruiserBroadside, c.step))
		if c.step%2 == 1 {
			h.fireUnwarned(
				e,
				bearing,
				sim.BattlecruiserSeed(h.rng.Uint32(), sim.BattlecruiserTurrets, 0),
			)
		}
	}
	c.step++
	e.cooldown = battlecruiserStepGap
	if c.step == steps {
		c.salvo, c.step = !c.salvo, 0
		e.cooldown = battlecruiserVolleyGap
	}
}

// battlecruiserFell rewards the players near e with a part each, leaves a
// derelict at the wreck and tells everyone (#94 decision 5), and frees its
// spot until it comes back.
func (h *Hub) battlecruiserFell(e *enemy) {
	gains := h.partsNear(e)
	h.releaseDerelict(e.x, e.y, 0)
	h.broadcast(&pb.ServerMessage{Kind: &pb.ServerMessage_BossFell{BossFell: &pb.BossFell{
		Kind: e.kind, Gains: gains, Tick: h.tick, Faction: pbEnemyFaction(e.faction),
	}}}, "")
	spot := &h.cruisers[e.cruiser.spot]
	spot.enemyID = 0
	spot.respawnAt = h.tick + battlecruiserRespawnTicks
	h.clearIfDone(spot.sector)
}
