package game

import "math"

// poolSlack is the health below which a boss counts as having none, and a
// shown point as whole: what rounding a share leaves over.
const poolSlack = 1e-6

// healthPool is a boss's health (#610): the share of its maximum left, and
// the weight of the players the maximum is for. A new weight leaves the
// share as it is. Everyone is shown the health for one player, whatever the
// weight.
type healthPool struct {
	// full is its maximum health for a weight.
	full   func(weight float64) float64
	share  float64
	weight float64
}

// pool is e's health if it's a boss, or nil.
func (e *enemy) pool() *healthPool {
	if b := e.boss(); b != nil {
		return &b.healthPool
	}
	if e.dread != nil {
		return &e.dread.healthPool
	}

	return nil
}

// destroyed reports whether e has no health left.
func (e *enemy) destroyed() bool {
	if p := e.pool(); p != nil {
		return p.share <= 0
	}

	return e.hp <= 0
}

// most is its maximum health.
func (p *healthPool) most() float64 {
	return p.full(p.weight)
}

// left is the health it has left.
func (p *healthPool) left() float64 {
	return p.share * p.most()
}

// hurt takes damage off its health.
func (p *healthPool) hurt(damage int) {
	p.share -= float64(damage) / p.most()
	if p.left() < poolSlack {
		p.share = 0
	}
}

// repair gives it a point of health back, never past the most.
func (p *healthPool) repair() {
	p.share = math.Min(1, p.share+1/p.most())
}

// shownMost is the maximum health everyone is shown.
func (p *healthPool) shownMost() float64 {
	return p.full(1)
}

// shown is the health everyone is shown, in whole points: never 0 while it
// has any left.
func (p *healthPool) shown() float64 {
	if p.share <= 0 {
		return 0
	}

	return math.Max(1, math.Ceil(p.share*p.shownMost()-poolSlack))
}
