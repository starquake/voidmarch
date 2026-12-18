package wire

import "math"

// The fixed-point units of a snapshot's positions, velocities and angles
// (#240): small whole numbers take fewer bytes than floats.
const (
	// UnitsPerPixel puts positions in 1/8 px and velocities in 1/8 px/s.
	UnitsPerPixel = 8
	// UnitsPerTurn puts angles in 1/4096 of a turn.
	UnitsPerTurn = 4096

	fullTurn = 2 * math.Pi
)

// Pixels is px, or px/s, in fixed point, held to what an int32 holds; NaN
// is 0.
func Pixels(px float64) int32 {
	units := math.Round(px * UnitsPerPixel)
	switch {
	case math.IsNaN(units):
		return 0
	case units >= math.MaxInt32:
		return math.MaxInt32
	case units <= math.MinInt32:
		return math.MinInt32
	}

	return int32(units)
}

// FromPixels is fixed-point units back in px, or px/s.
func FromPixels(units int32) float64 {
	return float64(units) / UnitsPerPixel
}

// Angle is radians in fixed point, wrapped to [-UnitsPerTurn/2,
// UnitsPerTurn/2) so it takes two bytes at most; NaN and infinities are 0.
func Angle(radians float64) int32 {
	turn := math.Remainder(radians, fullTurn) / fullTurn
	if math.IsNaN(turn) {
		return 0
	}
	units := int32(math.Round(turn * UnitsPerTurn))
	if units >= UnitsPerTurn/2 {
		units -= UnitsPerTurn
	}

	return units
}

// FromAngle is fixed-point units back in radians.
func FromAngle(units int32) float64 {
	return float64(units) * fullTurn / UnitsPerTurn
}
