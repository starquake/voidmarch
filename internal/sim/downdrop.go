package sim

import "math"

// DownDrop is the part a ship drops when it goes down (#413), pure and
// seeded: one of its fitted weapon, engine and shield, by chance, among
// those the player owns above plain. Three plain parts drop nothing.
func DownDrop(l Loadout, u Unlocks, seed uint32) (Part, bool) {
	var candidates []Part
	for _, p := range []Part{Part(l.Weapon), Part(l.Engine), Part(l.Shield)} {
		if tier, owned := u[p]; owned && tier > TierPlain {
			candidates = append(candidates, p)
		}
	}
	if len(candidates) == 0 {
		return "", false
	}

	return candidates[int(NewRandom(seed).Next()*float64(len(candidates)))], true
}

// Lower takes part down one tier, and reports whether it changed: a plain
// part, or one the player doesn't own, stays as it is.
func (u Unlocks) Lower(part Part) bool {
	tier, owned := u[part]
	if !owned || tier <= TierPlain {
		return false
	}
	u[part] = tier - 1

	return true
}

// DownDropSpot is where the part a ship at (x, y) drops lands: behind it,
// against its velocity (vx, vy), which a downed ship drifts on, or against
// its facing angle when it is still.
func DownDropSpot(x, y, vx, vy, angle float64) (spotX, spotY float64) {
	away := math.Atan2(-vy, -vx)
	if math.Hypot(vx, vy) < 1 {
		away = angle + math.Pi
	}

	return x + DroppedPartSpacing*math.Cos(away), y + DroppedPartSpacing*math.Sin(away)
}
