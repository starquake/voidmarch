package sim_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/sim"
)

func TestBattlecruiserSeed_SaysItsVolleyAndStep(t *testing.T) {
	t.Parallel()

	for _, seed := range []uint32{0, 1, 7, 12345, math.MaxUint32} {
		for _, volley := range []BattlecruiserVolley{BattlecruiserBroadside, BattlecruiserTurrets} {
			for step := range BattlecruiserSweepSteps {
				said := BattlecruiserSeed(seed, volley, step)
				if v, s := BattlecruiserVolleyOf(said); v != volley || s != step {
					t.Errorf(
						"BattlecruiserVolleyOf(BattlecruiserSeed(%d, %d, %d)) = %d, %d",
						seed,
						volley,
						step,
						v,
						s,
					)
				}
				diff := math.Abs(float64(said) - float64(seed))
				if diff >= 4*BattlecruiserSweepSteps {
					t.Errorf("BattlecruiserSeed(%d, %d, %d) = %d, want most of the seed kept",
						seed, volley, step, said)
				}
			}
		}
	}
}

func TestEnemyPattern_ABattlecruiserBroadsideFiresOutOfBothSides(t *testing.T) {
	t.Parallel()

	// Heading along +x, so its right side is +y.
	first := EnemyPattern(
		EnemyBattlecruiser,
		Klaed,
		0,
		0,
		0,
		BattlecruiserSeed(99, BattlecruiserBroadside, 0),
	)
	last := EnemyPattern(EnemyBattlecruiser, Klaed, 0, 0, 0,
		BattlecruiserSeed(99, BattlecruiserBroadside, BattlecruiserSweepSteps-1))
	for name, volley := range map[string][]ProjectileSpawn{"first": first, "last": last} {
		if got, want := len(volley), 2*BattlecruiserGuns; got != want || got > MaxVolleyBullets {
			t.Fatalf("%s step: %d shots, want %d, at most %d", name, got, want, MaxVolleyBullets)
		}
		right := 0
		for _, b := range volley {
			if b.Kind != ProjectileKind(KlaedBigBullet) {
				t.Errorf("%s step fires %q, want the Kla'ed big bullet", name, b.Kind)
			}
			// Each shot flies out of the side it leaves from.
			if (b.Y > 0) != (math.Sin(b.Angle) > 0) || b.Y == 0 {
				t.Errorf(
					"%s step: a shot at y %v flies at %v, want out of its side",
					name,
					b.Y,
					b.Angle,
				)
			}
			if b.Y > 0 {
				right++
			}
		}
		if right != BattlecruiserGuns {
			t.Errorf(
				"%s step: %d shots out of the right side, want %d",
				name,
				right,
				BattlecruiserGuns,
			)
		}
	}
	for i := range first {
		if math.Cos(first[i].Angle) <= 0 || math.Cos(last[i].Angle) >= 0 {
			t.Errorf("shot %d flies at %v first and %v last, want swept from the bow to the stern",
				i, first[i].Angle, last[i].Angle)
		}
	}
}

func TestEnemyPattern_ABattlecruisersTurretsMeetOnTheAim(t *testing.T) {
	t.Parallel()

	const aim = 1.0
	shots := EnemyPattern(
		EnemyBattlecruiser,
		Klaed,
		100,
		50,
		aim,
		BattlecruiserSeed(5, BattlecruiserTurrets, 0),
	)
	if got, want := len(shots), 2*BattlecruiserBurst; got != want || got > MaxVolleyBullets {
		t.Fatalf("%d shots, want %d, at most %d", got, want, MaxVolleyBullets)
	}
	meetX, meetY := 100+BattlecruiserConverge*math.Cos(aim), 50+BattlecruiserConverge*math.Sin(aim)
	left := 0
	for _, b := range shots {
		// How far the meeting point is from the shot's line.
		dx, dy := meetX-b.X, meetY-b.Y
		if off := math.Abs(dx*math.Sin(b.Angle) - dy*math.Cos(b.Angle)); off > 1e-6 {
			t.Errorf(
				"shot from (%v, %v) at %v passes %v px from the aim point",
				b.X,
				b.Y,
				b.Angle,
				off,
			)
		}
		if math.Sin(aim)*(b.X-100)-math.Cos(aim)*(b.Y-50) > 0 {
			left++
		}
	}
	if left != BattlecruiserBurst {
		t.Errorf("%d shots from left of the aim, want one turret's %d", left, BattlecruiserBurst)
	}
}

func TestBattlecruiserHP_IsThreeFrigates(t *testing.T) {
	t.Parallel()

	for _, weight := range []float64{0, 1, 2.5, 12} {
		if got, want := BattlecruiserHP(weight), 3*FrigateHP(weight); got != want {
			t.Errorf("BattlecruiserHP(%v) = %v, want three Frigates' %v", weight, got, want)
		}
	}
}

func TestBattlecruiser_IsABoss(t *testing.T) {
	t.Parallel()

	if got := DropChance(EnemyBattlecruiser, nil); got != FrigateDropChance {
		t.Errorf("DropChance(battlecruiser) = %v, want a boss's %v", got, FrigateDropChance)
	}
	r := EnemyRadius(EnemyBattlecruiser, Klaed)
	if r <= EnemyRadius(EnemyFrigate, Klaed) || r >= EnemyRadius(EnemyDreadnought, Klaed) {
		t.Errorf(
			"EnemyRadius(battlecruiser) = %v, want between the Frigate's and the Dreadnought's",
			r,
		)
	}
}
