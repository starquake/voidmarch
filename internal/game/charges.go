package game

import (
	"maps"
	"math"
	"slices"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/sim"
)

// WithSaveRespawnCharges saves a player's respawn charges, off the tick
// goroutine, whenever they change (#433).
func WithSaveRespawnCharges(save func(player string, charges int)) HubOption {
	return func(o *hubOptions) {
		o.saveCharges = save
	}
}

// keepCharges starts player's respawn charges from what they joined with,
// the first time they join; the hub's count is the newest after that, since
// a save may not have reached the database before they join again.
func (h *Hub) keepCharges(player players.Player) {
	if _, ok := h.charges[player.ID]; !ok {
		h.charges[player.ID] = min(max(player.RespawnCharges, 0), sim.MaxRespawnCharges)
	}
}

// chargeRescuers gives every player whose ship is up within
// sim.ReviveRadius of the rescued derelict at p a respawn charge, up to
// sim.MaxRespawnCharges.
func (h *Hub) chargeRescuers(p point) {
	for _, id := range slices.Sorted(maps.Keys(h.members)) {
		// Telling a slow rescuer can drop them, and another with them.
		m, ok := h.members[id]
		if !ok || m.state == nil || downed(m.state) {
			continue
		}
		x, y := float64(m.state.GetX()), float64(m.state.GetY())
		if math.Hypot(x-p.x, y-p.y) > sim.ReviveRadius || h.charges[id] >= sim.MaxRespawnCharges {
			continue
		}
		h.setCharges(id, h.charges[id]+1)
	}
}

// useCharge spends one of player's respawn charges on a respawn beside a
// squadmate; with none left it does nothing.
func (h *Hub) useCharge(player string) {
	if h.charges[player] > 0 {
		h.setCharges(player, h.charges[player]-1)
	}
}

// setCharges sets player's respawn charges, tells them and saves them.
func (h *Hub) setCharges(player string, charges int) {
	h.charges[player] = charges
	h.send(player, &pb.ServerMessage{Kind: &pb.ServerMessage_RespawnCharges{
		RespawnCharges: &pb.RespawnCharges{Charges: wireCharges(charges)},
	}})
	if h.saveCharges != nil {
		h.saves <- func() { h.saveCharges(player, charges) }
	}
}

// wireCharges is charges on the wire.
func wireCharges(charges int) uint32 {
	return uint32(min(max(charges, 0), sim.MaxRespawnCharges)) //nolint:gosec // clamped to 0..3.
}
