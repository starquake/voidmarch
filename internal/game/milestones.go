package game

import (
	"log/slog"

	"github.com/starquake/voidmarch/internal/sim"
)

// The season's milestones, as logged (#385).
const (
	milestoneRingCleared     = "ring_sectors_cleared"
	milestoneDreadnoughtWoke = "dreadnought_woke"
	milestoneDreadnoughtDown = "dreadnought_down"
	milestoneSeasonWon       = "season_won"
)

// What a first milestone's since_previous counts from.
const (
	fromSeasonStart = "season_start"
	fromServerStart = "server_start"
)

// logMilestone logs a step of the season in ring, the ring whose faction it
// belongs to, with who is online and how long it took, so a playtest's
// timings can be read from the server log (#385). since_season_start
// counts from the season's start, or the server's while none is known.
// since_previous counts from the milestone before, or from the later of
// the season's start and the server's, since a restart forgets the one
// before.
func (h *Hub) logMilestone(milestone string, ring int) {
	at := h.now()
	season := h.seasonStarted
	if season.IsZero() {
		season = h.started
	}
	previous, since := h.lastMilestone, h.lastMilestoneAt
	if previous == "" {
		previous, since = fromServerStart, h.started
		if season.After(since) {
			previous, since = fromSeasonStart, season
		}
	}
	h.lastMilestone, h.lastMilestoneAt = milestone, at
	players, companions := 0, 0
	for _, m := range h.members {
		if !m.gone {
			players++
			companions += len(m.companions)
		}
	}
	h.logger.Info(
		"season milestone",
		slog.String("milestone", milestone),
		slog.Int("ring", ring),
		slog.String("faction", string(sim.FactionOfRing(ring))),
		slog.Int("players_online", players),
		slog.Int("companions", companions),
		slog.Duration("since_season_start", at.Sub(season)),
		slog.Duration("since_previous", at.Sub(since)),
		slog.String("previous", previous),
	)
}

// logRingCleared logs s's ring once s makes its cleared count reach the
// count that wakes a Dreadnought, while one may wake: none is awake, and
// the season isn't won.
func (h *Hub) logRingCleared(s sim.Sector) {
	ring := s.Ring()
	if _, awake := h.enemies[h.dreadnoughtID]; awake || h.seasonWon || ring < 1 ||
		h.ringCleared(ring) != sim.DreadnoughtWakesAt {
		return
	}
	h.logMilestone(milestoneRingCleared, ring)
}

// logDreadnoughtWoke logs a Dreadnought waking in ring, unless it's the one
// the world started with: before any milestone, the wake restores the
// state from before the server started, and isn't a step of the season.
func (h *Hub) logDreadnoughtWoke(ring int) {
	if h.lastMilestone == "" {
		return
	}
	h.logMilestone(milestoneDreadnoughtWoke, ring)
}

// factionRing is the ring faction holds.
func factionRing(faction sim.EnemyFaction) int {
	for ring := 1; ring < sim.GridRings; ring++ {
		if sim.FactionOfRing(ring) == faction {
			return ring
		}
	}

	return sim.GridRings
}
