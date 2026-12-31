package sim_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/sim"
)

func TestDownDrop_OnlyAPartAbovePlain(t *testing.T) {
	t.Parallel()

	l := DefaultLoadout()
	u := DefaultUnlocks()
	asked := false
	ask := func() uint32 {
		asked = true

		return 1
	}
	if part, ok := DownDrop(l, u, ask); ok || asked {
		t.Errorf(
			"DownDrop() = %q, asked for a seed %t, with three plain parts; want nothing, and no seed",
			part,
			asked,
		)
	}
	u[Part(l.Engine)] = TierMega
	for seed := range uint32(50) {
		part, ok := DownDrop(l, u, seedOf(seed))
		if !ok || part != Part(l.Engine) {
			t.Fatalf(
				"seed %d: DownDrop() = %q, %t, want the only fitted part above plain, %q",
				seed,
				part,
				ok,
				l.Engine,
			)
		}
	}
}

func TestDownDrop_AnyFittedPartAbovePlain(t *testing.T) {
	t.Parallel()

	l := DefaultLoadout()
	u := DefaultUnlocks()
	for _, p := range []Part{Part(l.Weapon), Part(l.Engine), Part(l.Shield)} {
		u[p] = TierSuper
	}
	// A part owned above plain but not fitted never drops.
	u[Part(WeaponZapper)] = TierHyper
	seen := map[Part]bool{}
	for seed := range uint32(200) {
		part, ok := DownDrop(l, u, seedOf(seed))
		if !ok {
			t.Fatalf("seed %d dropped nothing with three parts above plain", seed)
		}
		seen[part] = true
	}
	want := map[Part]bool{Part(l.Weapon): true, Part(l.Engine): true, Part(l.Shield): true}
	if len(seen) != len(want) {
		t.Errorf("DownDrop() dropped %v over 200 seeds, want each of %v", seen, want)
	}
	for p := range seen {
		if !want[p] {
			t.Errorf("DownDrop() dropped %q, which isn't fitted", p)
		}
	}
	// The same seed drops the same part.
	first, _ := DownDrop(l, u, seedOf(7))
	if again, _ := DownDrop(l, u, seedOf(7)); again != first {
		t.Errorf("seed 7 dropped %q, then %q", first, again)
	}
}

func TestDownDrop_SkipsAPartNotOwned(t *testing.T) {
	t.Parallel()

	// A development server fits any part: one the player doesn't own has no
	// tier to lose, whatever tier the ship reports for it.
	l := DefaultLoadout()
	l.Weapon, l.WeaponTier = WeaponZapper, TierHyper
	u := DefaultUnlocks()
	if part, ok := DownDrop(l, u, seedOf(1)); ok {
		t.Errorf("DownDrop() = %q for a fitted part the player doesn't own, want nothing", part)
	}
}

func TestUnlocks_Lower(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		tier    Tier
		owned   bool
		want    Tier
		lowered bool
	}{
		{"Hyper", TierHyper, true, TierMega, true},
		{"Super", TierSuper, true, TierPlain, true},
		{"plain", TierPlain, true, TierPlain, false},
		{"not owned", TierPlain, false, TierPlain, false},
	}
	for _, tc := range tests {
		u := Unlocks{}
		if tc.owned {
			u[Part(WeaponZapper)] = tc.tier
		}
		lowered := u.Lower(Part(WeaponZapper))
		if lowered != tc.lowered || u[Part(WeaponZapper)] != tc.want {
			t.Errorf(
				"%s: Lower() = %t, tier %d; want %t, tier %d",
				tc.name,
				lowered,
				u[Part(WeaponZapper)],
				tc.lowered,
				tc.want,
			)
		}
		if !tc.owned && !u.Lacks(Part(WeaponZapper)) {
			t.Errorf("%s: Lower() unlocked a part the player didn't own", tc.name)
		}
	}
}

func TestDownDropSpot(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name          string
		vx, vy, angle float64
		wantX, wantY  float64
	}{
		{"drifting right lands left", 50, 0, 0, 100 - DroppedPartSpacing, 200},
		{"drifting down lands above", 0, 30, math.Pi, 100, 200 - DroppedPartSpacing},
		{"still and facing right lands left", 0, 0, 0, 100 - DroppedPartSpacing, 200},
		{"still and facing down lands above", 0, 0, math.Pi / 2, 100, 200 - DroppedPartSpacing},
	}
	for _, tc := range tests {
		x, y := DownDropSpot(100, 200, tc.vx, tc.vy, tc.angle, Frontier{})
		if math.Abs(x-tc.wantX) > 1e-9 || math.Abs(y-tc.wantY) > 1e-9 {
			t.Errorf(
				"%s: DownDropSpot() = (%v, %v), want (%v, %v)",
				tc.name,
				x,
				y,
				tc.wantX,
				tc.wantY,
			)
		}
	}
}

func TestDownDropSpot_StaysWhereAShipCanReach(t *testing.T) {
	t.Parallel()

	// A ship in D3, ring 1, 20 px from D2, ring 2, drifting away from D2:
	// behind it is D2.
	d2, _ := ParseSector("D2")
	d3, _ := ParseSector("D3")
	in, out := d3.Center(), d2.Center()
	dx, dy := out.X-in.X, out.Y-in.Y
	gap := math.Hypot(dx, dy)
	t2 := 0.5 - 20/gap
	x, y := in.X+dx*t2, in.Y+dy*t2
	vx, vy := -dx/gap*40, -dy/gap*40

	if gx, gy := DownDropSpot(x, y, vx, vy, 0, Frontier{OpenRings: 1}); gx != x || gy != y {
		t.Errorf(
			"DownDropSpot() = (%v, %v) with D2 closed, want the ship's own (%v, %v)",
			gx,
			gy,
			x,
			y,
		)
	}
	if gx, gy := DownDropSpot(x, y, vx, vy, 0, Frontier{}); gx == x && gy == y {
		t.Error("DownDropSpot() = the ship's own spot with D2 open, want behind it")
	}

	// A ship at the world's edge, drifting in.
	ex, ey := WorldApothem-10, 0.0
	if gx, gy := DownDropSpot(ex, ey, -40, 0, 0, Frontier{}); gx != ex || gy != ey {
		t.Errorf(
			"DownDropSpot() = (%v, %v) past the world's edge, want the ship's own (%v, %v)",
			gx,
			gy,
			ex,
			ey,
		)
	}
}

// seedOf is a seed source that always gives n.
func seedOf(n uint32) func() uint32 {
	return func() uint32 { return n }
}
