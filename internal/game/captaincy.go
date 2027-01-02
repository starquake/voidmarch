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
	// fights are the big bosses' fights under way, by enemy id; saidAt is
	// when each captain last said something, and heardAt when each player
	// last heard any of them; said are the lines they used.
	fights  map[uint32]*captainFight
	saidAt  map[captains.ID]uint32
	heardAt map[string]uint32
	said    map[spoken]bool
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
		fights:  make(map[uint32]*captainFight),
		saidAt:  make(map[captains.ID]uint32),
		heardAt: make(map[string]uint32),
		said:    make(map[spoken]bool),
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

// spoken is a line a captain has said.
type spoken struct {
	by     captains.ID
	moment captains.Moment
	line   int
}

// mayTalk reports whether captain id may say something to near at tick: not
// so soon after their last line, or after one any of near heard.
func (c *captaincy) mayTalk(id captains.ID, near []string, tick uint32) bool {
	if at, ok := c.saidAt[id]; ok && tick-at < captainPause {
		return false
	}

	return !slices.ContainsFunc(near, func(player string) bool {
		at, ok := c.heardAt[player]

		return ok && tick-at < captainPause
	})
}

// talked notes that captain id said something to near at tick.
func (c *captaincy) talked(id captains.ID, near []string, tick uint32) {
	c.saidAt[id] = tick
	for _, player := range near {
		c.heardAt[player] = tick
	}
}

// pick draws a line that fits facts, and false when none does. A captain
// says each once before one comes again.
func (c *captaincy) pick(
	who captains.Captain,
	moment captains.Moment,
	facts captains.Facts,
) (int, bool) {
	var fit, fresh []int
	for i, l := range captains.Lines(who.Fleet, moment) {
		if !l.Fits(facts) {
			continue
		}
		fit = append(fit, i)
		if !c.said[spoken{who.ID, moment, i}] {
			fresh = append(fresh, i)
		}
	}
	if len(fit) == 0 {
		return 0, false
	}
	if len(fresh) == 0 {
		for _, i := range fit {
			delete(c.said, spoken{who.ID, moment, i})
		}
		fresh = fit
	}
	line := fresh[c.rng.IntN(len(fresh))]
	c.said[spoken{who.ID, moment, line}] = true

	return line, true
}

// downsOf is how many ships went down in captain id's fights this season.
func (c *captaincy) downsOf(id captains.ID) int {
	for _, r := range c.records {
		if r.ID == id {
			return r.Downs
		}
	}

	return 0
}

// countDown counts a ship that went down in captain id's fight.
func (c *captaincy) countDown(id captains.ID) {
	for i := range c.records {
		if c.records[i].ID == id {
			c.records[i].Downs++
		}
	}
}
