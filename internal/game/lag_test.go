package game_test

import (
	"context"
	"testing"
	"testing/synctest"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
)

// holds returns each of durations in turn, as a lag with jitter would.
func holds(durations ...time.Duration) func() time.Duration {
	return func() time.Duration {
		d := durations[0]
		durations = durations[1:]

		return d
	}
}

func TestDelayLine_HoldsEachValue(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		in := make(chan int)
		out := DelayLine(t.Context(), holds(250*time.Millisecond), in)

		start := time.Now()
		in <- 7
		if got, want := <-out, 7; got != want {
			t.Errorf("value = %d, want %d", got, want)
		}
		if got, want := time.Since(start), 250*time.Millisecond; got != want {
			t.Errorf("held %v, want %v", got, want)
		}
	})
}

func TestDelayLine_KeepsOrderUnderJitter(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		in := make(chan int)
		out := DelayLine(t.Context(), holds(
			300*time.Millisecond,
			100*time.Millisecond,
			200*time.Millisecond,
			400*time.Millisecond,
		), in)

		start := time.Now()
		for i := range 4 {
			in <- i
			time.Sleep(10 * time.Millisecond)
		}

		// The second and third may not pass the first; the fourth's own hold
		// is the longest.
		want := []time.Duration{
			300 * time.Millisecond,
			300 * time.Millisecond,
			300 * time.Millisecond,
			430 * time.Millisecond,
		}
		for i, at := range want {
			if got := <-out; got != i {
				t.Errorf("value %d came as number %d", got, i)
			}
			if got := time.Since(start); got != at {
				t.Errorf("value %d came at %v, want %v", i, got, at)
			}
		}
	})
}

func TestDelayLine_NeverBlocksTheSender(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		in := make(chan int)
		out := DelayLine(t.Context(), func() time.Duration { return time.Second }, in)

		start := time.Now()
		for i := range 1000 {
			in <- i
		}
		if got := time.Since(start); got != 0 {
			t.Errorf("sending took %v, want no wait", got)
		}

		for i := range 1000 {
			if got := <-out; got != i {
				t.Fatalf("value %d came as number %d", got, i)
			}
		}
	})
}

func TestDelayLine_PassesTheRestOnWhenTheInputCloses(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		in := make(chan int)
		out := DelayLine(t.Context(), func() time.Duration { return time.Second }, in)

		for i := range 3 {
			in <- i
		}
		close(in)

		var got []int
		for v := range out {
			got = append(got, v)
		}
		if len(got) != 3 || got[0] != 0 || got[1] != 1 || got[2] != 2 {
			t.Errorf("values = %v, want [0 1 2]", got)
		}
	})
}

func TestDelayLine_EndsWithTheContext(t *testing.T) {
	t.Parallel()

	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		in := make(chan int)
		out := DelayLine(ctx, func() time.Duration { return time.Second }, in)

		in <- 1
		cancel()
		if v, open := <-out; open {
			t.Errorf("got %d, want the line closed with what it held dropped", v)
		}
	})
}
