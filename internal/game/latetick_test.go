package game_test

import (
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
)

// steppingClock moves on by step every time it is read, so any work
// between two reads seems to take at least step.
type steppingClock struct {
	mu   sync.Mutex
	at   time.Time
	step time.Duration
}

func (c *steppingClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.at = c.at.Add(c.step)

	return c.at
}

func TestLateTickLogsAWarning(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		step time.Duration
		want bool
	}{
		{name: "a tick within its 50 ms", step: 0, want: false},
		{name: "a tick longer than 50 ms", step: 60 * time.Millisecond, want: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			logs := &syncBuffer{}
			clock := &steppingClock{at: serverStart, step: tc.step}
			logger := slog.New(slog.NewTextHandler(logs, nil))
			hub, tick := loggedHub(t, logger, WithClock(clock.now), WithEnemyAt(0, 0))
			join(t, hub, "a")
			tick(1)
			// A join waits for the hub, so the tick's log line is written once it answers.
			join(t, hub, "b")

			got := strings.Contains(logs.String(), `msg="late tick"`)
			if got != tc.want {
				t.Fatalf("late tick logged = %v, want %v; logs:\n%s", got, tc.want, logs.String())
			}
			if !tc.want {
				return
			}
			for _, field := range []string{"level=WARN", "tick=1", "took=", "players=1", "enemies="} {
				if !strings.Contains(logs.String(), field) {
					t.Errorf("logs = %q, should contain %q", logs.String(), field)
				}
			}
		})
	}
}
