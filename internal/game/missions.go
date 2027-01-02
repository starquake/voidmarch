package game

import (
	"maps"
	"slices"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// shipAt is where m's ship is, or home before it has a state.
func shipAt(m *member) sim.Vec {
	if m == nil || m.state == nil {
		return sim.Vec{}
	}

	return sim.Vec{X: float64(m.state.GetX()), Y: float64(m.state.GetY())}
}

// pickMission sends m's squadron to the named sector, if it's on the grid,
// open, not home and not cleared (#101, #123), or under attack (#409).
func (h *Hub) pickMission(m *member, name string) {
	sq := h.squadrons[m.squadron]
	s, ok := sim.ParseSector(name)
	if sq == nil || !ok || s == sim.HomeSector() || !h.frontier.Open(s) ||
		h.cleared[s] && !h.underAttack(s) {
		return
	}
	sq.mission, sq.hasMission = s, true
	h.broadcastSquadrons()
}

// underAttack reports whether the event running is an attack on s.
func (h *Hub) underAttack(s sim.Sector) bool {
	e := h.event

	return e != nil && e.kind == pb.WorldEventKind_WORLD_EVENT_KIND_ATTACK && e.sector == s
}

// moveMissionsOn gives every squadron sent to s, now cleared or held, its
// next default mission, and reports whether any moved.
func (h *Hub) moveMissionsOn(s sim.Sector) bool {
	return h.moveMissionsFrom(func(mission sim.Sector) bool { return mission == s })
}

// moveMissionsFrom gives every squadron whose mission left reports true for
// its next default mission, near its first member, and reports whether any
// moved.
func (h *Hub) moveMissionsFrom(left func(mission sim.Sector) bool) bool {
	moved := false
	for _, name := range slices.Sorted(maps.Keys(h.squadrons)) {
		sq := h.squadrons[name]
		if !sq.hasMission || !left(sq.mission) {
			continue
		}
		var first *member
		if len(sq.members) > 0 {
			first = h.members[sq.members[0]]
		}
		sq.mission, sq.hasMission = sim.MissionFor(h.cleared, h.frontier, shipAt(first))
		moved = true
	}

	return moved
}

// rewardClear grants every player online a part they can use (#101,
// decision 7). It returns what each gained.
func (h *Hub) rewardClear() []*pb.PickupGain {
	var gains []*pb.PickupGain
	for _, id := range slices.Sorted(maps.Keys(h.members)) {
		if gain := h.grantPart(id, h.members[id]); gain != nil {
			gains = append(gains, gain)
		}
	}

	return gains
}

// grantPart grants m a part it can use and saves it, and returns the gain,
// or nil when there's none to give.
func (h *Hub) grantPart(id string, m *member) *pb.PickupGain {
	part, ok := sim.DropFor([]sim.Unlocks{m.unlocks}, nil, 1, h.rng.Uint32())
	if !ok || !m.unlocks.Grant(part) {
		return nil
	}
	tier := m.unlocks[part]
	if h.saveUnlock != nil {
		h.saves <- func() { h.saveUnlock(id, part, tier) }
	}

	return &pb.PickupGain{
		PlayerId: id,
		Unlock:   &pb.Unlock{Part: pbPart(part), Tier: wireTier(tier)},
	}
}
