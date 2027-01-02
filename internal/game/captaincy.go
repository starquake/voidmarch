package game

import (
	"math/rand/v2"
	"slices"

	"github.com/starquake/voidmarch/internal/game/captains"
	"github.com/starquake/voidmarch/internal/sim"
)

// captaincy is the season's captains (#417).
type captaincy struct {
	// rng is the captains' own, so a joke never changes a seeded fight.
	rng     *rand.Rand
	records []captains.Record
	// fresh is set while the season's captains are picked but not saved.
	fresh bool
	save  func([]captains.Record)
}

// WithCaptains starts the hub with what is saved about the captains. With
// none picked yet, at the start of a season or in one from before they were
// there, the hub picks them.
func WithCaptains(saved []captains.Record) HubOption {
	return func(o *hubOptions) {
		o.captains = saved
	}
}

// WithSaveCaptains saves the captains, off the tick goroutine, when the
// season's are picked and when a ship goes down in their fight.
func WithSaveCaptains(save func([]captains.Record)) HubOption {
	return func(o *hubOptions) {
		o.saveCaptains = save
	}
}

// newCaptaincy is the season's captains: the saved ones, or a new pick.
func newCaptaincy(o hubOptions) *captaincy {
	c := &captaincy{
		rng:     captainRand(o),
		records: slices.Clone(o.captains),
		save:    o.saveCaptains,
	}
	if !captains.Assigned(c.records) {
		var frigates []sim.Sector
		if o.worldMap != nil {
			frigates = o.worldMap.BossSectors("frigate")
		}
		c.records = captains.Assign(c.rng, c.records, frigates)
		c.fresh = true
	}

	return c
}

// captainRand is the captains' random source: seeded for tests, else random.
func captainRand(o hubOptions) *rand.Rand {
	o.seed = ^o.seed

	return newRand(o)
}

// saveNewCaptains saves the season's captains if they were just picked.
func (h *Hub) saveNewCaptains() {
	if h.captains.fresh {
		h.captains.fresh = false
		h.saveCaptains()
	}
}

// saveCaptains saves the captains as they are now.
func (h *Hub) saveCaptains() {
	if save := h.captains.save; save != nil {
		records := slices.Clone(h.captains.records)
		h.saves <- func() { save(records) }
	}
}

// at is the captain who commands post this season, 0 for nobody.
func (c *captaincy) at(post captains.Post) captains.ID {
	for _, r := range c.records {
		if post != "" && r.Post == post {
			return r.ID
		}
	}

	return 0
}

// postOf is the post of e's captain, "" for a ship that can't have one: a
// small ship, an attack's Frigate, and any Battlecruiser past the map's
// first, since a captain commands one boss at a time.
func (h *Hub) postOf(e *enemy) captains.Post {
	switch {
	case e.dread != nil:
		return captains.DreadnoughtPost(e.faction)
	case e.cruiser != nil && e.cruiser.spot == 0:
		return captains.BattlecruiserPost
	case e.frigate != nil && !h.frigates[e.frigate.spot].once:
		return captains.FrigatePost(h.frigates[e.frigate.spot].sector)
	default:
		return ""
	}
}

// captainOf is the captain of e, 0 for a ship without one.
func (h *Hub) captainOf(e *enemy) captains.ID {
	return h.captains.at(h.postOf(e))
}
