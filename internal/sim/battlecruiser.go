package sim

import "math"

// BattlecruiserVolley is which of its attacks a Battlecruiser volley is
// (#94): the seed says, with the step of a sweep, so every client expands it
// the same way.
type BattlecruiserVolley int

// The Battlecruiser's volleys.
const (
	// BattlecruiserBroadside is one step of a sweep: a shot out of every gun
	// port on both sides, the angle being its heading.
	BattlecruiserBroadside BattlecruiserVolley = iota
	// BattlecruiserTurrets is a burst from each of its two turrets, the
	// angle being the aim.
	BattlecruiserTurrets
	battlecruiserVolleys
)

// battlecruiserSeedSpan is how many seeds in a row say each volley and step
// once.
const battlecruiserSeedSpan = uint32(battlecruiserVolleys) * BattlecruiserSweepSteps

// BattlecruiserSeed is seed made to say volley and, for a broadside, the
// step of its sweep, from 0.
func BattlecruiserSeed(seed uint32, volley BattlecruiserVolley, step int) uint32 {
	step = max(0, min(step, BattlecruiserSweepSteps-1))
	base := seed - seed%battlecruiserSeedSpan
	// 2^32 isn't a multiple of the span: the top seeds' span would wrap.
	if base > math.MaxUint32-(battlecruiserSeedSpan-1) {
		base -= battlecruiserSeedSpan
	}

	//nolint:gosec // both are small and not negative.
	return base + uint32(step)*uint32(battlecruiserVolleys) + uint32(volley)
}

// BattlecruiserVolleyOf is the volley a Battlecruiser's seed says, and the
// step of its sweep.
func BattlecruiserVolleyOf(seed uint32) (BattlecruiserVolley, int) {
	volleys := uint32(battlecruiserVolleys)

	return BattlecruiserVolley(seed % volleys), int(seed % battlecruiserSeedSpan / volleys)
}

// battlecruiserPattern is the volley the seed names: a broadside step along
// heading angle, or the turrets' bursts aimed along it.
func battlecruiserPattern(
	x, y, angle float64,
	seed uint32,
	bullet EnemyBulletID,
) []ProjectileSpawn {
	volley, step := BattlecruiserVolleyOf(seed)
	if volley == BattlecruiserTurrets {
		return turretBursts(x, y, angle, bullet)
	}

	return broadside(x, y, angle, step, bullet)
}

// broadside is step of a sweep: every gun port on both sides fires out of
// its side, turned from the bow at step 0 to the stern at the last.
func broadside(x, y, heading float64, step int, bullet EnemyBulletID) []ProjectileSpawn {
	const quarter = Tau / 4
	turn := BattlecruiserSweep * (float64(step)/float64(BattlecruiserSweepSteps-1) - half)
	sides := []float64{1, -1}
	out := make([]ProjectileSpawn, 0, len(sides)*BattlecruiserGuns)
	for _, side := range sides {
		aim := heading + side*(quarter+turn)
		for gun := range BattlecruiserGuns {
			ahead := BattlecruiserGunFirst - float64(gun)*BattlecruiserGunSpacing
			muzzle := RotateOffset(ahead, side*BattlecruiserGunSide, heading)
			out = append(out, ProjectileSpawn{
				Kind: ProjectileKind(bullet), X: x + muzzle.X, Y: y + muzzle.Y, Angle: aim,
			})
		}
	}

	return out
}

// turretBursts is a burst from each turret, either side of the aim, both
// meeting on it BattlecruiserConverge px out.
func turretBursts(x, y, aim float64, bullet EnemyBulletID) []ProjectileSpawn {
	meet := Vec{
		X: x + BattlecruiserConverge*math.Cos(aim),
		Y: y + BattlecruiserConverge*math.Sin(aim),
	}
	sides := []float64{1, -1}
	out := make([]ProjectileSpawn, 0, len(sides)*BattlecruiserBurst)
	for _, side := range sides {
		turret := RotateOffset(0, side*BattlecruiserTurretSpread, aim)
		from := Vec{X: x + turret.X, Y: y + turret.Y}
		toward := math.Atan2(meet.Y-from.Y, meet.X-from.X)
		for shot := range BattlecruiserBurst {
			d := float64(shot) * BattlecruiserBurstSpacing
			out = append(out, ProjectileSpawn{
				Kind:  ProjectileKind(bullet),
				X:     from.X + d*math.Cos(toward),
				Y:     from.Y + d*math.Sin(toward),
				Angle: toward,
			})
		}
	}

	return out
}
