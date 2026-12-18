package sim_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/sim"
)

// downed is a ship at the origin, facing up, taken down by hits from behind.
func downed() *Ship {
	s := facingUp(ShieldFront)
	for range MaxDamage {
		TakeHit(s, math.Pi/2)
	}

	return s
}

func TestTakeHit_GoingDown(t *testing.T) {
	t.Parallel()

	s := downed()
	if !s.Downed() || s.Shield != 0 || s.DownFor != 0 || s.Revive != 0 {
		t.Fatalf(
			"after %d hull hits: downed %v, shield %v, down for %v, revive %v; want down with no shield",
			MaxDamage,
			s.Downed(),
			s.Shield,
			s.DownFor,
			s.Revive,
		)
	}
	if TakeHit(s, -math.Pi/2) || s.Damage != MaxDamage {
		t.Errorf("a downed ship took a hit: damage %v", s.Damage)
	}
}

func TestRecover_NothingWhileDown(t *testing.T) {
	t.Parallel()

	s := downed()
	Recover(s, 60, NoSquadmate)
	if !s.Downed() || s.Shield != 0 {
		t.Errorf(
			"a minute down alone: damage %v, shield %v; want still down, no shield",
			s.Damage,
			s.Shield,
		)
	}
}

func TestReviveStep(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name              string
		friend, squadmate float64
		seconds           float64
		want              bool
	}{
		{name: "alone, it stays down", friend: NoSquadmate, squadmate: NoSquadmate, seconds: 60},
		{name: "a friend, not quite long enough", friend: ReviveRadius, squadmate: NoSquadmate, seconds: ReviveSeconds - 0.1},
		{name: "a friend near revives it", friend: ReviveRadius, squadmate: NoSquadmate, seconds: ReviveSeconds, want: true},
		{name: "a friend too far", friend: ReviveRadius + 1, squadmate: NoSquadmate, seconds: 60},
		{name: "a squadmate is quicker", friend: 10, squadmate: 10, seconds: ReviveSquadmateSeconds, want: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			s := downed()
			up := false
			// Tick by tick, as the sim steps it.
			for range int(math.Round(tc.seconds/TickSeconds)) + 1 {
				up = ReviveStep(s, TickSeconds, tc.friend, tc.squadmate) || up
			}
			if up != tc.want || s.Downed() == tc.want {
				t.Fatalf(
					"revived %v, downed %v, progress %v; want revived %v",
					up,
					s.Downed(),
					s.Revive,
					tc.want,
				)
			}
			if tc.want && (s.Damage != MaxDamage-1 || s.DownFor != 0 || s.Revive != 0) {
				t.Errorf(
					"revived: damage %v, down for %v, progress %v; want one step above down",
					s.Damage,
					s.DownFor,
					s.Revive,
				)
			}
		})
	}
}

func TestReviveStep_DrainsWithNobodyNear(t *testing.T) {
	t.Parallel()

	s := downed()
	for range int(ReviveSeconds / 2 / TickSeconds) {
		ReviveStep(s, TickSeconds, 10, NoSquadmate)
	}
	half := s.Revive
	for range int(ReviveSeconds / 4 / TickSeconds) {
		ReviveStep(s, TickSeconds, NoSquadmate, NoSquadmate)
	}
	if math.Abs(s.Revive-half/2) > 0.02 {
		t.Errorf(
			"after a quarter of ReviveSeconds alone, progress %v, want about half of %v",
			s.Revive,
			half,
		)
	}
	for range int(ReviveSeconds / TickSeconds) {
		ReviveStep(s, TickSeconds, NoSquadmate, NoSquadmate)
	}
	if s.Revive != 0 {
		t.Errorf("long alone, progress %v, want 0", s.Revive)
	}
}

func TestReviveStep_UpShipsReset(t *testing.T) {
	t.Parallel()

	s := facingUp(ShieldFront)
	s.DownFor, s.Revive = 2, 0.5
	if ReviveStep(s, TickSeconds, 0, 0) || s.DownFor != 0 || s.Revive != 0 {
		t.Errorf("a ship that is up: down for %v, progress %v; want both 0", s.DownFor, s.Revive)
	}
}

func TestRespawn(t *testing.T) {
	t.Parallel()

	s := downed()
	s.RotationSnap, s.VX = 16, 50
	if CanRespawn(s) {
		t.Error("could respawn the moment it went down")
	}
	for range int(RespawnDelay/TickSeconds) + 1 {
		ReviveStep(s, TickSeconds, NoSquadmate, NoSquadmate)
	}
	if !CanRespawn(s) {
		t.Fatalf("can't respawn %v s down", s.DownFor)
	}
	Respawn(s, 5, 6)
	full := ShieldStatsOf(ShieldFront).Strength
	if s.Downed() || s.Damage != 0 || s.Shield != full || s.X != 5 || s.Y != 6 || s.VX != 0 ||
		s.RotationSnap != 16 {
		t.Errorf("respawned: %+v; want whole at (5, 6), at rest, full shield, rotation kept", s)
	}
}

func TestSandbox_ADownedShipDrifts(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	for range MaxDamage {
		TakeHit(s.Ship, s.Ship.Angle+math.Pi)
	}
	s.Ship.VX = 100
	angle := s.Ship.Angle
	events := s.Advance(
		TickSeconds*3,
		Input{Up: true, Fire: true, PointerX: 500, PointerY: HomeSpawnY},
	)
	if len(events.Shots) != 0 || s.Ship.Thrusting || s.Ship.Angle != angle {
		t.Errorf("down: %d shots, thrusting %v, angle %v; want none, no thrust, facing %v kept",
			len(events.Shots), s.Ship.Thrusting, s.Ship.Angle, angle)
	}
	if s.Ship.VX <= 0 || s.Ship.VX >= 100 {
		t.Errorf("down: vx %v, want drifting and slowing", s.Ship.VX)
	}
	if s.Ship.DownFor <= 0 {
		t.Error("the sandbox didn't count the time down")
	}
}

func TestSandbox_ASquadmateNearRevives(t *testing.T) {
	t.Parallel()

	s := NewSandbox()
	for range MaxDamage {
		TakeHit(s.Ship, s.Ship.Angle+math.Pi)
	}
	s.SquadmateDistance, s.FriendDistance = 30, 30
	for range int(ReviveSquadmateSeconds/TickSeconds) + 1 {
		s.Advance(TickSeconds, Input{})
	}
	if s.Ship.Downed() {
		t.Errorf(
			"a squadmate %v px away for %v s: still down at %v",
			30,
			ReviveSquadmateSeconds,
			s.Ship.Revive,
		)
	}
}

func TestRescueStep(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name     string
		progress float64
		dt       float64
		helper   float64
		want     float64
		done     bool
	}{
		{"a helper in reach fills it", 0, 1, ReviveRadius, 1 / ReviveSeconds, false},
		{"nobody near drains it", 0.5, 1, ReviveRadius + 1, 0.5 - 1/ReviveSeconds, false},
		{"it never drains below empty", 0.1, 1, NoSquadmate, 0, false},
		{"a full bar is a rescue", 0.9, 1, 10, 1, true},
	}
	for _, tc := range tests {
		got, done := RescueStep(tc.progress, tc.dt, tc.helper)
		if !closeTo(got, tc.want) || done != tc.done {
			t.Errorf("%s: RescueStep() = %v, %t; want %v, %t", tc.name, got, done, tc.want, tc.done)
		}
	}
}
