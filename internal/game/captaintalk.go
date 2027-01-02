package game

import (
	"maps"
	"math"
	"slices"

	"github.com/starquake/voidmarch/internal/game/captains"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// The captains' talk in hub ticks and shares of health (#417).
const (
	// captainPause is the least time between two lines, from one captain and
	// to one player.
	captainPause = 30 * TickRate
	// captainSettle is how long a fight is on before the captain greets it,
	// so friends who fly in together are counted together, and how long
	// everyone is away before it's over.
	captainSettle = 3 * TickRate
	// captainLow is the share of health at which a boss is low.
	captainLow = 0.25
	// captainQuiet is the share at which a captain saves his breath, so the
	// pause isn't running when he falls. A Battlecruiser's last quarter
	// takes less than a pause, so its captain is quiet from there.
	captainQuiet        = 0.12
	captainQuietCruiser = captainLow
)

// foe is a player a captain has met in the fight under way.
type foe struct {
	// seen is the last tick they were near, and up whether their ship was.
	seen uint32
	up   bool
	// downs is how often they went down in this fight.
	downs int
}

// captainFight is a big boss's fight as its captain sees it.
type captainFight struct {
	// started is when the first ship came near, and seen when one last was.
	started, seen uint32
	greeted       bool
	saidLow       bool
	foes          map[string]*foe
}

// nearBoss are the players whose ships, up or down, are in the fight with
// e, in id order.
func (h *Hub) nearBoss(e *enemy) []string {
	var out []string
	for _, id := range slices.Sorted(maps.Keys(h.members)) {
		if s := h.members[id].state; s != nil && inFight(e, s) {
			out = append(out, id)
		}
	}

	return out
}

// inFight reports whether the ship in s is close enough to e to count as in
// the fight.
func inFight(e *enemy, s *pb.ShipState) bool {
	return math.Hypot(float64(s.GetX())-e.x, float64(s.GetY())-e.y) <= sim.FrigateReach
}

// bigBoss reports whether e is one of the bosses whose captains talk
// (#417 decision 5).
func bigBoss(e *enemy) bool {
	return e.dread != nil || e.cruiser != nil
}

// healthShare is the share of its health a big boss has left.
func healthShare(e *enemy) float64 {
	if e.dread != nil {
		return e.dread.share
	}
	b := e.boss()

	return float64(e.hp) / float64(b.maxHP)
}

// stepCaptains has the captains of the big bosses greet who comes near,
// complain when they're low, and wave goodbye to who leaves.
func (h *Hub) stepCaptains() {
	fights := h.captains.fights
	maps.DeleteFunc(fights, func(id uint32, _ *captainFight) bool { return h.enemies[id] == nil })
	for _, id := range slices.Sorted(maps.Keys(h.enemies)) {
		e := h.enemies[id]
		if !bigBoss(e) {
			continue
		}
		near := h.nearBoss(e)
		if len(near) > 0 {
			h.stepCaptainFight(e, near)
		} else if f := fights[id]; f != nil && h.tick-f.seen >= captainSettle {
			h.captainFightLeft(e, f)
			delete(fights, id)
		}
	}
}

// fightWith is the fight with e, started now if it wasn't on.
func (h *Hub) fightWith(e *enemy) *captainFight {
	f := h.captains.fights[e.id]
	if f == nil {
		f = &captainFight{started: h.tick, foes: map[string]*foe{}}
		h.captains.fights[e.id] = f
	}

	return f
}

// stepCaptainFight runs a tick of the fight with e, with near in it.
func (h *Hub) stepCaptainFight(e *enemy, near []string) {
	f := h.fightWith(e)
	f.seen = h.tick
	anyUp := false
	for _, id := range near {
		who := f.foe(id)
		who.seen, who.up = h.tick, !downed(h.members[id].state)
		anyUp = anyUp || who.up
	}
	switch {
	case !f.greeted:
		if h.tick-f.started < captainSettle {
			return
		}
		// Once, said or not: later it would be no greeting.
		f.greeted = true
		if anyUp {
			h.captainSays(e, captains.Enter, near, "")
		}
	case !f.saidLow && e.dread != nil && healthShare(e) < captainLow &&
		healthShare(e) >= captainQuiet:
		f.saidLow = h.captainSays(e, captains.Low, near, "")
	default:
	}
}

// foe is the player id in the fight, met now if they weren't before.
func (f *captainFight) foe(id string) *foe {
	who := f.foes[id]
	if who == nil {
		who = &foe{}
		f.foes[id] = who
	}

	return who
}

// captainFightLeft has e's captain wave goodbye to those who flew out of
// the fight, if it got as far as a greeting. Who was down and woke up
// somewhere else didn't fly away.
func (h *Hub) captainFightLeft(e *enemy, f *captainFight) {
	var left []string
	for _, id := range slices.Sorted(maps.Keys(f.foes)) {
		who := f.foes[id]
		if h.members[id] != nil && who.up && h.tick-who.seen < captainPause {
			left = append(left, id)
		}
	}
	if f.greeted && len(left) > 0 {
		h.captainSays(e, captains.Leave, left, "")
	}
}

// captainSeesDown tells the captain of the nearest big boss in the fight
// that player's ship, as m last reported it, went down.
func (h *Hub) captainSeesDown(player string, m *member) {
	var e *enemy
	nearest := math.Inf(1)
	for _, id := range slices.Sorted(maps.Keys(h.enemies)) {
		b := h.enemies[id]
		d := math.Hypot(float64(m.state.GetX())-b.x, float64(m.state.GetY())-b.y)
		if bigBoss(b) && inFight(b, m.state) && d < nearest {
			e, nearest = b, d
		}
	}
	if e == nil || h.captainOf(e) == 0 {
		return
	}
	h.captains.countDown(h.captainOf(e))
	h.saveCaptains()
	who := h.fightWith(e).foe(player)
	who.downs++

	near := h.nearBoss(e)
	anyUp := slices.ContainsFunc(near, func(id string) bool { return !downed(h.members[id].state) })
	again := who.downs > 1
	switch {
	case !anyUp && (len(near) > 1 || !again):
		h.captainSays(e, captains.AllDown, near, player)
	case again:
		h.captainSays(e, captains.Again, near, player)
	default:
		h.captainSays(e, captains.Down, near, player)
	}
}

// captainFalls gives e's captain their last words.
func (h *Hub) captainFalls(e *enemy) {
	if bigBoss(e) {
		h.captainSays(e, captains.Fall, h.nearBoss(e), "")
		delete(h.captains.fights, e.id)
	}
}

// savesBreath reports whether e is so low that its captain says nothing at
// moment, to have their last words ready.
func savesBreath(e *enemy, moment captains.Moment) bool {
	quiet := captainQuiet
	if e.cruiser != nil {
		quiet = captainQuietCruiser
	}

	return (moment == captains.Down || moment == captains.Again) && healthShare(e) < quiet
}

// captainSays sends near a line of e's captain that is true at moment, the
// same one to each, about player if it isn't "". It reports whether there
// was one: not within captainPause of this captain's last line, or of the
// last line from any captain to any of them (#417 decisions 7 and 8).
func (h *Hub) captainSays(
	e *enemy,
	moment captains.Moment,
	near []string,
	player string,
) bool {
	id := h.captainOf(e)
	c, ok := captains.Of(id)
	if !ok || len(near) == 0 || savesBreath(e, moment) || !h.captains.mayTalk(id, near, h.tick) {
		return false
	}
	facts := captains.Facts{Number: len(near), Downs: h.captains.downsOf(id)}
	if m := h.members[player]; m != nil {
		facts.Name = m.session.Player.Name
	}
	facts.Traitor = captains.Traitor(h.captains.records)
	line, ok := h.captains.pick(c, moment, facts)
	if !ok {
		return false
	}
	h.captains.talked(id, near, h.tick)
	msg := &pb.ServerMessage{Kind: &pb.ServerMessage_CaptainSpoke{CaptainSpoke: &pb.CaptainSpoke{
		EnemyId:    e.id,
		Kind:       e.kind,
		Captain:    uint32(id),               //nolint:gosec // 15 captains.
		Moment:     pb.CaptainMoment(moment), //nolint:gosec // 7 moments.
		Line:       uint32(line),             //nolint:gosec // a few lines.
		Number:     uint32(facts.Number),     //nolint:gosec // 16 players.
		PlayerName: facts.Name,
		Downs:      uint32(facts.Downs),   //nolint:gosec // a count.
		Traitor:    uint32(facts.Traitor), //nolint:gosec // 15 captains.
		Low:        healthShare(e) < captainLow,
	}}}
	for _, id := range near {
		h.send(id, msg)
	}

	return true
}
