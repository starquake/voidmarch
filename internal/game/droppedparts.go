package game

import (
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// droppedPartTicks is how long a dropped part waits, in hub ticks.
const droppedPartTicks = sim.DroppedPartLifetime * TickRate

// droppedBy is the ship a part on the ground came from (#413): its owner, as
// they were when it dropped, and the tier the part goes back to.
type droppedBy struct {
	owner, name string
	color       uint32
	// squadron is the owner's squadron while they are away, or back in none
	// yet: whoever is in it can still bring the part back, until it empties.
	squadron string
	tier     sim.Tier
}

// dropOnDown has the ship of id, which just went down at state, drop one of
// its fitted parts above plain (#413). The part is a tier lower at once,
// until the owner or a squadmate brings it back, but that is saved only when
// its time is up, so a crash costs no tier (#666). A player with a part
// still lying there drops nothing more.
func (h *Hub) dropOnDown(id string, m *member, state *pb.ShipState) {
	if h.droppedOf(id) != 0 {
		return
	}
	part, ok := sim.DownDrop(simLoadout(state.GetLoadout()), m.unlocks, h.rng.Uint32)
	if !ok {
		return
	}
	tier := m.unlocks[part]
	m.unlocks.Lower(part)
	x, y := sim.DownDropSpot(
		float64(state.GetX()), float64(state.GetY()),
		float64(state.GetVx()), float64(state.GetVy()), float64(state.GetAngle()), h.frontier,
	)
	h.nextPickup++
	p := &pickup{
		part:     part,
		x:        x,
		y:        y,
		tick:     h.tick,
		goneTick: h.tick + droppedPartTicks,
		dropped: &droppedBy{
			owner:    id,
			name:     m.session.Player.Name,
			color:    m.color,
			squadron: m.squadron,
			tier:     tier,
		},
	}
	h.pickups[h.nextPickup] = p
	h.broadcast(&pb.ServerMessage{Kind: &pb.ServerMessage_PickupDropped{
		PickupDropped: h.pickupMessage(h.nextPickup, p),
	}}, "")
}

// droppedOf is the id of the part id's ship dropped that is still lying
// there, 0 for none.
func (h *Hub) droppedOf(id string) uint32 {
	for pickupID, p := range h.pickups {
		if p.dropped != nil && p.dropped.owner == id {
			return pickupID
		}
	}

	return 0
}

// bringBack gives the dropped part p back to its owner, when id, who flew
// over it, is the owner or in their squadron.
func (h *Hub) bringBack(id string, m *member, pickupID uint32, p *pickup) {
	if id != p.dropped.owner && (m.squadron == "" || m.squadron != h.ownerSquadron(p.dropped)) {
		return
	}
	gain := h.giveBack(pickupID, p)
	h.broadcast(&pb.ServerMessage{Kind: &pb.ServerMessage_PickupTaken{PickupTaken: &pb.PickupTaken{
		Id:       pickupID,
		PlayerId: id,
		Gains:    []*pb.PickupGain{gain},
	}}}, "")
}

// giveBack takes the dropped part p off the ground, raises it a tier for its
// owner, here or away, and saves it. It raises from the tier the owner has
// now, so a tier they gained meanwhile stays theirs.
func (h *Hub) giveBack(pickupID uint32, p *pickup) *pb.PickupGain {
	delete(h.pickups, pickupID)
	owner := p.dropped.owner
	tier := p.dropped.tier
	if unlocks := h.unlocksOf(owner); unlocks != nil {
		unlocks.Grant(p.part)
		tier = unlocks[p.part]
	}
	h.queueUnlockSave(owner, p.part, tier)

	return &pb.PickupGain{
		PlayerId: owner,
		Unlock:   &pb.Unlock{Part: pbPart(p.part), Tier: wireTier(tier)},
	}
}

// giveBackDropped gives every dropped part still lying there back to its
// owner, as the hub stops: a restart is no player's fault (#413).
func (h *Hub) giveBackDropped() {
	for pickupID, p := range h.pickups {
		if p.dropped != nil {
			h.giveBack(pickupID, p)
		}
	}
}

// unlocksOf are the hub's unlocks of a player here or away, nil for one it
// never had.
func (h *Hub) unlocksOf(id string) sim.Unlocks {
	if m, ok := h.members[id]; ok {
		return m.unlocks
	}
	if k, ok := h.departed[id]; ok {
		return k.unlocks
	}

	return nil
}

// ownerSquadron is the squadron whose players can bring a dropped part
// back: its owner's, or, while they are away or back in none yet, the one
// they were in when they left.
func (h *Hub) ownerSquadron(d *droppedBy) string {
	if m, ok := h.members[d.owner]; ok && m.squadron != "" {
		return m.squadron
	}

	return d.squadron
}

// keepDroppedSquadron keeps the squadron of id, who is leaving, on the part
// their ship dropped, if one is still lying there. Leaving from no squadron
// keeps the one kept before.
func (h *Hub) keepDroppedSquadron(id string, m *member) {
	if p, ok := h.pickups[h.droppedOf(id)]; ok && m.squadron != "" {
		p.dropped.squadron = m.squadron
	}
}

// forgetDroppedSquadron clears name, a squadron that just emptied, from the
// dropped parts that kept it: a new squadron may get the name, and its
// players are strangers to the owner (#413, decision 5).
func (h *Hub) forgetDroppedSquadron(name string) {
	for _, p := range h.pickups {
		if p.dropped != nil && p.dropped.squadron == name {
			p.dropped.squadron = ""
		}
	}
}

// loseDropped saves the lower tier of the dropped part p, whose time is up
// and which is off the ground.
func (h *Hub) loseDropped(p *pickup) {
	if unlocks := h.unlocksOf(p.dropped.owner); unlocks != nil {
		h.queueUnlockSave(p.dropped.owner, p.part, unlocks[p.part])
	}
}

// queueUnlockSave saves that player owns part at tier, off the tick
// goroutine, if the hub has a saver. While their own dropped one still lies
// there, it saves the tier they would have with that one back, as when the
// hub stops (#666).
func (h *Hub) queueUnlockSave(player string, part sim.Part, tier sim.Tier) {
	if h.saveUnlock == nil {
		return
	}
	if p, ok := h.pickups[h.droppedOf(player)]; ok && p.part == part {
		tier = min(tier+1, sim.TierHyper)
	}
	h.saves <- func() { h.saveUnlock(player, part, tier) }
}

// devRaiseWeapon raises the weapon player's ship has fitted one tier, on a
// development server only, and tells them, as a pickup with id 0 (#413).
func (h *Hub) devRaiseWeapon(player string) {
	m := h.members[player]
	if !h.development || m == nil || m.state == nil {
		return
	}
	part := sim.Part(simLoadout(m.state.GetLoadout()).Weapon)
	if m.unlocks.Lacks(part) || !m.unlocks.Grant(part) {
		return
	}
	tier := m.unlocks[part]
	h.queueUnlockSave(player, part, tier)
	h.send(
		player,
		&pb.ServerMessage{Kind: &pb.ServerMessage_PickupTaken{PickupTaken: &pb.PickupTaken{
			PlayerId: player,
			Gains: []*pb.PickupGain{{
				PlayerId: player,
				Unlock:   &pb.Unlock{Part: pbPart(part), Tier: wireTier(tier)},
			}},
		}}},
	)
}
