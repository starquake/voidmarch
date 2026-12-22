package sim_test

import (
	"math"
	"slices"
	"testing"

	. "github.com/starquake/voidmarch/internal/sim"
)

var idle = Input{PointerY: -1000}

func TestSandbox_AdvanceRunsWholeTicks(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	if got := s.Advance(TickSeconds*2.5, idle).Ticks; got != 2 {
		t.Errorf("2.5 ticks' time: %d ticks, want 2", got)
	}
	if math.Abs(s.Alpha()-0.5) > 1e-6 {
		t.Errorf("Alpha() = %v, want 0.5", s.Alpha())
	}
	if got := s.Advance(TickSeconds*0.6, idle).Ticks; got != 1 {
		t.Errorf("with the remainder: %d ticks, want 1", got)
	}
	if got := NewSandbox().Advance(10, idle).Ticks; got != MaxTicksPerFrame {
		t.Errorf("after a stall: %d ticks, want %d", got, MaxTicksPerFrame)
	}
}

func TestSandbox_MovesAndRemembers(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	startY := s.Ship.Y
	s.Advance(0.5, Input{Up: true, PointerY: -1000})
	if s.Ship.Y >= startY || s.Previous.Y <= s.Ship.Y {
		t.Errorf(
			"holding W: y %v from %v, previous %v, want moving up",
			s.Ship.Y,
			startY,
			s.Previous.Y,
		)
	}
}

func TestSandbox_ChargeThenShot(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	s.Ship.Loadout.Weapon = WeaponBigSpaceGun
	first := s.Advance(TickSeconds, Input{Fire: true})
	if !slices.Equal(first.Charges, []WeaponID{WeaponBigSpaceGun}) || len(first.Shots) != 0 {
		t.Fatalf("first tick = %+v, want a charge and no shot", first)
	}
	shots := 0
	for tick := 0.0; tick < 1; tick += TickSeconds {
		shots += len(s.Advance(TickSeconds, idle).Shots)
	}
	if shots != 1 {
		t.Errorf("shots after the charge = %d, want 1", shots)
	}
}

func TestSandbox_ShotsAndExpiries(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	events := s.Advance(TickSeconds, Input{Fire: true, PointerY: -1000})
	if len(events.Shots) != 1 || s.Projectiles.ActiveCount() != 1 {
		t.Fatalf("firing: %+v, want one shot of the player's own", events.Shots)
	}
	expired := 0
	for tick := 0.0; tick < WeaponStatsOf(WeaponAutoCannon).Lifetime+0.2; tick += TickSeconds {
		expired += len(s.Advance(TickSeconds, idle).Expired)
	}
	if expired != 1 {
		t.Errorf("expired = %d, want 1", expired)
	}
}

func TestSandbox_ControlModes(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	startX := s.Ship.X
	aimRight := Input{Up: true, PointerX: 10_000, PointerY: s.Ship.Y}
	for range 30 {
		s.Advance(TickSeconds, aimRight)
	}
	if s.ControlMode != ControlShip || s.Ship.X <= startX+20 {
		t.Errorf(
			"ship-relative (the default): x %v from %v, want W to fly toward the aim",
			s.Ship.X,
			startX,
		)
	}

	s = NewSandbox()
	s.ControlMode = ControlScreen
	start := Vec{X: s.Ship.X, Y: s.Ship.Y}
	aimRight.PointerY = s.Ship.Y
	for range 30 {
		s.Advance(TickSeconds, aimRight)
	}
	if s.Ship.Y >= start.Y-20 || !closeTo(s.Ship.X, start.X) {
		t.Errorf(
			"screen-relative: at (%v, %v) from (%v, %v), want W to fly up",
			s.Ship.X,
			s.Ship.Y,
			start.X,
			start.Y,
		)
	}
}
