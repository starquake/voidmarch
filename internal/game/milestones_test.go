package game_test

import (
	"log/slog"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// testClock is a hub clock the test moves by hand.
type testClock struct {
	mu sync.Mutex
	at time.Time
}

func (c *testClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()

	return c.at
}

func (c *testClock) advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.at = c.at.Add(d)
}

// serverStart is when every milestone test's hub starts.
var serverStart = time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)

// milestoneHub is a hub logging to logs, timed by a clock that starts at
// serverStart.
func milestoneHub(
	t *testing.T,
	logs *syncBuffer,
	opts ...HubOption,
) (*Hub, func(int), *testClock) {
	t.Helper()

	clock := &testClock{at: serverStart}
	logger := slog.New(slog.NewTextHandler(logs, nil))
	hub, tick := loggedHub(t, logger, append([]HubOption{WithClock(clock.now)}, opts...)...)

	return hub, tick, clock
}

// milestoneLines are the "season milestone" lines among logs, from msg on.
func milestoneLines(logs *syncBuffer) []string {
	var out []string
	for line := range strings.Lines(logs.String()) {
		if i := strings.Index(line, `msg="season milestone"`); i >= 0 {
			out = append(out, strings.TrimSpace(line[i:]))
		}
	}

	return out
}

// ringOneBesideE4 names n of ring 1's sectors other than E4.
func ringOneBesideE4(n int) []string {
	var names []string
	for _, name := range ringOne(6) {
		if name != "E4" && len(names) < n {
			names = append(names, name)
		}
	}

	return names
}

func TestMilestones_ClearingARingsWakingSectorLogsItThenTheWake(t *testing.T) {
	t.Parallel()

	logs := &syncBuffer{}
	m := &world.Map{Name: "test", Garrisons: map[string]int{"E4": 2}, NoEvents: true}
	hub, tick, clock := milestoneHub(
		t,
		logs,
		WithEveryEnemy(),
		WithMap(m),
		WithCompanionsHoldingFire(),
		WithClearedSectors(ringOneBesideE4(sim.DreadnoughtWakesAt-1)),
		WithSeason(serverStart.Add(-2*time.Hour), time.Time{}),
	)
	a, _ := join(t, hub, "a")
	join(t, hub, "b")
	must(latest(t, a, tick, 1, 0, 0))
	chooseAndWait(t, a, "")
	grant(t, a)
	clock.advance(10 * time.Minute)
	snap, _ := latest(t, a, tick, 1, enterX, enterY)
	killAll(a, snap)
	must(latest(t, a, tick, 2, enterX, enterY))

	want := []string{
		`msg="season milestone" milestone=ring_sectors_cleared ring=1 faction=klaed ` +
			`players_online=2 companions=1 since_season_start=2h10m0s ` +
			`since_previous=10m0s previous=server_start`,
		`msg="season milestone" milestone=dreadnought_woke ring=1 faction=klaed ` +
			`players_online=2 companions=1 since_season_start=2h10m0s ` +
			`since_previous=0s previous=ring_sectors_cleared`,
	}
	if got := milestoneLines(logs); !slices.Equal(got, want) {
		t.Errorf("milestones logged = %q, want %q", got, want)
	}
}

func TestMilestones_ASectorPastTheWakingCountLogsNothing(t *testing.T) {
	t.Parallel()

	logs := &syncBuffer{}
	m := &world.Map{Name: "test", Garrisons: map[string]int{"E4": 2}, NoEvents: true}
	hub, tick, _ := milestoneHub(
		t,
		logs,
		WithEveryEnemy(),
		WithMap(m),
		WithClearedSectors(ringOneBesideE4(sim.DreadnoughtWakesAt)),
	)
	a, _ := join(t, hub, "a")
	snap, _ := latest(t, a, tick, 1, enterX, enterY)
	killAll(a, snap)
	must(latest(t, a, tick, 2, enterX, enterY))

	got := milestoneLines(logs)
	if len(got) != 1 || !strings.Contains(got[0], "milestone=dreadnought_woke ") {
		t.Errorf("milestones logged = %q, want only the Dreadnought waking", got)
	}
}

func TestMilestones_TheClockCountsFromTheSeasonAndTheLaterStart(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name    string
		started time.Time
		want    string
	}{
		{
			name:    "a season older than the server, as after a restart",
			started: serverStart.Add(-26 * time.Hour),
			want:    "since_season_start=26h5m0s since_previous=5m0s previous=server_start",
		},
		{
			name:    "a season younger than the server",
			started: serverStart.Add(2 * time.Minute),
			want:    "since_season_start=3m0s since_previous=3m0s previous=season_start",
		},
		{
			name: "no season known",
			want: "since_season_start=5m0s since_previous=5m0s previous=server_start",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			logs := &syncBuffer{}
			hub, tick, clock := milestoneHub(
				t,
				logs,
				WithClearedSectors(ringOne(sim.DreadnoughtWakesAt)),
				WithSeason(tc.started, time.Time{}),
				NoEvents,
			)
			a, _ := join(t, hub, "a")
			clock.advance(5 * time.Minute)
			must(latest(t, a, tick, 1, 0, 0))

			got := milestoneLines(logs)
			if len(got) != 1 || !strings.HasSuffix(got[0], " "+tc.want) {
				t.Errorf("milestones logged = %q, want one ending %q", got, tc.want)
			}
		})
	}
}

func TestMilestones_ADreadnoughtsFallLogsItsRing(t *testing.T) {
	t.Parallel()

	logs := &syncBuffer{}
	hub, tick, clock := milestoneHub(
		t,
		logs,
		WithClearedSectors(ringOne(sim.DreadnoughtWakesAt)),
		WithDreadnought(sim.Klaed, 0.0005),
		WithSeason(serverStart, time.Time{}),
		WithPoolStart(3),
		NoEvents,
	)
	a, _ := join(t, hub, "a")
	d := dreadnoughtIn(must(latest(t, a, tick, 1, 0, 0)))
	clock.advance(7 * time.Minute)
	felled(t, a, tick, d)
	must(latest(t, a, tick, 2, 0, 0))

	want := []string{
		`msg="season milestone" milestone=dreadnought_woke ring=1 faction=klaed ` +
			`players_online=1 companions=0 since_season_start=0s ` +
			`since_previous=0s previous=server_start`,
		`msg="season milestone" milestone=dreadnought_down ring=1 faction=klaed ` +
			`players_online=1 companions=0 since_season_start=7m0s ` +
			`since_previous=7m0s previous=dreadnought_woke`,
	}
	if got := milestoneLines(logs); !slices.Equal(got, want) {
		t.Errorf("milestones logged = %q, want %q", got, want)
	}
}

func TestMilestones_TheFinalesFallLogsTheWin(t *testing.T) {
	t.Parallel()

	logs := &syncBuffer{}
	hub, tick, clock := milestoneHub(
		t,
		logs,
		WithOpenRings(sim.GridRings),
		WithClearedSectors(finaleCleared()),
		WithDreadnought(sim.Nautolan, 0.0005),
		WithSeason(serverStart.Add(-time.Hour), time.Time{}),
		WithPoolStart(3),
		NoEvents,
	)
	a, _ := join(t, hub, "a")
	d := dreadnoughtIn(must(latest(t, a, tick, 1, 0, 0)))
	clock.advance(30 * time.Minute)
	felled(t, a, tick, d)
	clock.advance(time.Minute)
	must(latest(t, a, tick, 5, 0, 0))

	want := []string{
		`msg="season milestone" milestone=dreadnought_woke ring=3 faction=nautolan ` +
			`players_online=1 companions=0 since_season_start=1h0m0s ` +
			`since_previous=0s previous=server_start`,
		`msg="season milestone" milestone=dreadnought_down ring=3 faction=nautolan ` +
			`players_online=1 companions=0 since_season_start=1h30m0s ` +
			`since_previous=30m0s previous=dreadnought_woke`,
		`msg="season milestone" milestone=season_won ring=3 faction=nautolan ` +
			`players_online=1 companions=0 since_season_start=1h30m0s ` +
			`since_previous=0s previous=dreadnought_down`,
	}
	if got := milestoneLines(logs); !slices.Equal(got, want) {
		t.Errorf("milestones logged = %q, want %q", got, want)
	}
}
