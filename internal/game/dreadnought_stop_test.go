package game_test

import (
	"context"
	"log/slog"
	"math"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// stoppableHub is testHub with a stop function, which returns once Run has.
func stoppableHub(tb testing.TB, opts ...HubOption) (*Hub, func(n int), func()) {
	tb.Helper()

	ctx, cancel := context.WithCancel(tb.Context())
	ticks := make(chan time.Time)
	hub := NewHub(slog.New(slog.DiscardHandler), append([]HubOption{WithSeed(1)}, opts...)...)
	done := make(chan struct{})
	go func() {
		hub.Run(ctx, ticks)
		close(done)
	}()
	stop := func() {
		cancel()
		<-done
	}
	tb.Cleanup(stop)

	return hub, func(n int) {
		for range n {
			ticks <- time.Time{}
		}
		hub.Settle()
	}, stop
}

func TestDreadnought_SavesItsHealthWhenTheHubStops(t *testing.T) {
	t.Parallel()

	const start = 0.5
	for _, tc := range []struct {
		name string
		opts []HubOption
		// hurt damages the awake Dreadnought and returns it as the last
		// snapshot shows it.
		hurt func(t *testing.T, s *Session, tick func(int)) *enemy
	}{
		{
			name: "the gate fight",
			opts: []HubOption{
				WithMap(&world.Map{Name: "test", DreadnoughtAwake: true, NoEvents: true}),
			},
			hurt: func(t *testing.T, s *Session, tick func(int)) *enemy {
				t.Helper()
				d := dreadnoughtIn(must(latest(t, s, tick, 1, 0, 0)))
				for shot := range uint32(sim.DreadnoughtShield/MaxHitDamage + 5) { //nolint:gosec // a few shots.
					hitFrigate(s, d.GetEnemyId(), shot+1)
				}

				return dreadnoughtIn(must(latest(t, s, tick, 1, 0, 0)))
			},
		},
		{
			name: "a raider",
			opts: []HubOption{
				WithMap(emptyMap()),
				WithRaidEvery(raidEvery, raidEvery),
				WithClearedSectors(ringOne(1)),
			},
			hurt: func(t *testing.T, s *Session, tick func(int)) *enemy {
				t.Helper()
				_, d := raided(t, s, tick, enterX, enterY)
				x, y := d.GetX(), d.GetY()+300
				must(latest(t, s, tick, 1, x, y))
				hitRaider(s, d, sim.DreadnoughtShield/MaxHitDamage+5)

				return dreadnoughtIn(must(latest(t, s, tick, 1, x, y)))
			},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			saves := &saved{}
			hub, tick, stop := stoppableHub(t, append(tc.opts,
				WithDreadnought(sim.Klaed, start),
				WithSaveDreadnought(saves.share),
			)...)
			a, _ := join(t, hub, "a")
			d := tc.hurt(t, a, tick)
			if d == nil || float64(d.GetHp()) >= start*float64(d.GetMaxHp()) {
				t.Fatalf("Dreadnought %+v after the hits, want it hurt", d)
			}
			stop()

			shares, _ := saves.all()
			if len(shares) == 0 {
				t.Fatal("no share saved, want the share left when the hub stopped")
			}
			last := shares[len(shares)-1]
			if got, want := last*float64(d.GetMaxHp()), float64(d.GetHp()); math.Abs(got-want) > 1 {
				t.Errorf("last saved share %v is %v health, want about %v (saved shares %v)",
					last, got, want, shares)
			}
		})
	}
}
