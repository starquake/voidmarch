package game

import (
	"context"
	"fmt"
	"math/rand/v2"
	"time"
)

// WSOption changes how HandleWS serves its connections.
type WSOption func(*wsOptions)

// wsOptions is how HandleWS serves its connections.
type wsOptions struct {
	lag          lag
	helloTimeout time.Duration
	build        func() string
}

// WithLag holds every message of every connection, both ways, for delay
// plus up to jitter more at random, keeping each direction's order. It is for
// trying the game on a slow link (#168).
func WithLag(delay, jitter time.Duration) WSOption {
	return func(o *wsOptions) {
		o.lag = lag{delay: delay, jitter: jitter}
	}
}

// lag is how long a connection holds each message.
type lag struct {
	delay  time.Duration
	jitter time.Duration
}

// off reports whether messages go through as they come.
func (l lag) off() bool {
	return l.delay <= 0 && l.jitter <= 0
}

// next is one message's hold: the delay and a random part of the jitter.
func (l lag) next() time.Duration {
	if l.jitter <= 0 {
		return l.delay
	}

	return l.delay + rand.N(l.jitter+1) //nolint:gosec // network noise, not security.
}

// wait holds the caller for one message's lag, or returns an error when ctx
// ends first. Only for a connection with no session yet, since nothing can
// queue behind it.
func (l lag) wait(ctx context.Context) error {
	if l.off() {
		return nil
	}
	timer := time.NewTimer(l.next())
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return fmt.Errorf("error waiting out the lag: %w", ctx.Err())
	}
}

// heldValue is a value in a delay line and when it may go on.
type heldValue[T any] struct {
	value T
	due   time.Time
}

// delayLine passes each value from in on after hold, in order, so a value
// held less than the one ahead of it goes right after that one. It takes each
// value at once, so its sender never waits for the hold. It closes once in
// is closed and everything it held has gone on, or, dropping what it holds,
// when ctx ends.
func delayLine[T any](ctx context.Context, hold func() time.Duration, in <-chan T) <-chan T {
	out := make(chan T)
	go func() {
		defer close(out)
		// In arrival order: only the first may go, so jitter can't reorder.
		var held []heldValue[T]
		timer := time.NewTimer(time.Hour)
		timer.Stop()
		defer timer.Stop()
		for in != nil || len(held) > 0 {
			var release chan<- T
			var next T
			if len(held) > 0 {
				if wait := time.Until(held[0].due); wait > 0 {
					timer.Reset(wait)
				} else {
					release, next = out, held[0].value
				}
			}
			select {
			case v, ok := <-in:
				if !ok {
					in = nil

					continue
				}
				held = append(held, heldValue[T]{value: v, due: time.Now().Add(hold())})
			case release <- next:
				held[0] = heldValue[T]{}
				held = held[1:]
			case <-timer.C:
			case <-ctx.Done():
				return
			}
		}
	}()

	return out
}
