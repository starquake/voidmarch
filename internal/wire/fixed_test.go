package wire_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/wire"
)

func TestPixels(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		px   float64
		want int32
	}{
		{0, 0},
		{1, 8},
		{-2.5, -20},
		{0.06, 0},
		{0.07, 1},
		{5445.3, 43562},
		{1e12, math.MaxInt32},
		{-1e12, math.MinInt32},
		{math.Inf(1), math.MaxInt32},
		{math.NaN(), 0},
	} {
		if got := Pixels(tc.px); got != tc.want {
			t.Errorf("Pixels(%v) = %d, want %d", tc.px, got, tc.want)
		}
	}
}

func TestPixels_RoundTripsWithinAHalfUnit(t *testing.T) {
	t.Parallel()

	for _, px := range []float64{0, 0.3, -17.77, 300, -6000.01} {
		if got := FromPixels(Pixels(px)); math.Abs(got-px) > 0.5/UnitsPerPixel {
			t.Errorf("FromPixels(Pixels(%v)) = %v, want within %v", px, got, 0.5/UnitsPerPixel)
		}
	}
}

func TestAngle(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		radians float64
		want    int32
	}{
		{0, 0},
		{math.Pi / 2, 1024},
		{-math.Pi / 2, -1024},
		{math.Pi, -2048},
		{-math.Pi, -2048},
		{2*math.Pi + 0.5*math.Pi, 1024},
		{-3 * math.Pi, -2048},
		{1e9, Angle(math.Remainder(1e9, 2*math.Pi))},
		{math.Inf(1), 0},
		{math.NaN(), 0},
	} {
		if got := Angle(tc.radians); got != tc.want {
			t.Errorf("Angle(%v) = %d, want %d", tc.radians, got, tc.want)
		}
	}
}

func TestAngle_RoundTripsWithinAHalfUnit(t *testing.T) {
	t.Parallel()

	unit := 2 * math.Pi / UnitsPerTurn
	for _, radians := range []float64{0, 0.001, 1.25, -2.9, 3.14} {
		got := FromAngle(Angle(radians))
		if off := math.Abs(math.Remainder(got-radians, 2*math.Pi)); off > unit/2 {
			t.Errorf("FromAngle(Angle(%v)) = %v, %v off, want within %v", radians, got, off, unit/2)
		}
	}
}
