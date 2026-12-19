package game_test

import (
	"fmt"
	"math"
	"slices"
	"testing"

	"google.golang.org/protobuf/proto"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// The client's limits on an enemy's warning, in frontend/src/sim/tuning.ts
// and tuning.test.ts.
const (
	clientVolleyRange   = 800
	clientWarningTravel = 60
)

func TestWarningTravel_StaysInsideTheClientsAllowance(t *testing.T) {
	t.Parallel()

	// The client's WARNING_TRAVEL must cover every enemy's move while its
	// weapon warns, so a volley it draws comes from an enemy it was sent.
	if got := WarningTravel(); got > clientWarningTravel {
		t.Errorf(
			"WarningTravel() = %v, should stay at most the client's %v",
			got,
			clientWarningTravel,
		)
	}
	if got, limit := clientVolleyRange+WarningTravel(), float64(sim.InterestRadius); got >= limit {
		t.Errorf(
			"client volley range + WarningTravel() = %v, should stay under sim.InterestRadius %v",
			got,
			limit,
		)
	}
}

// at is where a session's ship is for one tick of stepAll.
type at struct {
	s    *Session
	x, y float32
}

// stepAll reports each ship where it is, steps the hub one tick and returns
// each session's snapshot of it, in order, with the other messages each got.
// Each session must have read its snapshots of the earlier ticks: a drain
// right after a tick can miss one the hub has yet to send (#311).
func stepAll(t *testing.T, tick func(int), ships ...at) ([]*snapshot, [][]*message) {
	t.Helper()

	for _, ship := range ships {
		ship.s.Send(state(ship.x, ship.y))
	}
	tick(1)
	snaps := make([]*snapshot, len(ships))
	others := make([][]*message, len(ships))
	for i, ship := range ships {
		for snaps[i] == nil {
			msg := next(t, ship.s)
			if snaps[i] = msg.GetSnapshot(); snaps[i] == nil {
				others[i] = append(others[i], msg)
			}
		}
		if got, want := snaps[i].GetTick(), snaps[0].GetTick(); got != want {
			t.Fatalf("ship %d read its snapshot of tick %d, want tick %d like ship 0", i, got, want)
		}
	}

	return snaps, others
}

// enemyIDs are the ids of the enemies in snap, in its order.
func enemyIDs(snap *snapshot) []uint32 {
	ids := make([]uint32, 0, len(snap.GetEnemies()))
	for _, e := range snap.GetEnemies() {
		ids = append(ids, e.GetEnemyId())
	}

	return ids
}

// scoutAt is a Kla'ed Scout at (x, y) on a map with no garrisons.
func scoutAt(x, y float64) HubOption {
	return WithEnemyOf(pb.EnemyKind_ENEMY_KIND_SCOUT, sim.Klaed, x, y)
}

// interestHub is a hub with no garrisons or events, so its enemies are
// the ones a test puts there.
func interestHub(t *testing.T, opts ...HubOption) (*Hub, func(int)) {
	t.Helper()

	return testHub(t, append([]HubOption{WithMap(emptyMap()), NoEvents}, opts...)...)
}

func TestInterest_SendsTheEnemiesInRange(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, -1600))
	beside, _ := join(t, hub, "beside")
	near, _ := join(t, hub, "near")
	far, _ := join(t, hub, "far")
	snaps, _ := stepAll(t, tick,
		at{beside, 0, -1500},
		at{near, 1000, -1600},
		at{far, 2000, -1600},
	)

	if got, want := enemyIDs(snaps[1]), []uint32{1}; !slices.Equal(got, want) {
		t.Errorf("enemies 1000 px away = %v, want %v", got, want)
	}
	if got := enemyIDs(snaps[2]); len(got) != 0 {
		t.Errorf("enemies 2000 px away = %v, want none", got)
	}
}

func TestInterest_EachMemberGetsTheirOwn(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(-2000, 0), scoutAt(2000, 0))
	a, _ := join(t, hub, "a")
	b, _ := join(t, hub, "b")
	snaps, _ := stepAll(t, tick, at{a, -2000, 300}, at{b, 2000, 300})

	if got, want := enemyIDs(snaps[0]), []uint32{1}; !slices.Equal(got, want) {
		t.Errorf("a's enemies = %v, want %v", got, want)
	}
	if got, want := enemyIDs(snaps[1]), []uint32{2}; !slices.Equal(got, want) {
		t.Errorf("b's enemies = %v, want %v", got, want)
	}
}

func TestInterest_KeepsAnEnemyUntilItsPastTheMargin(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, -1600))
	beside, _ := join(t, hub, "beside")
	a, _ := join(t, hub, "a")
	// The Scout roams around the ship beside it, so a keeps its distance
	// from where the Scout was last.
	ex, ey := float32(0), float32(-1600)
	for _, tc := range []struct {
		distance float32
		want     bool
		why      string
	}{
		{sim.InterestRadius + 300, false, "out of range"},
		{sim.InterestRadius - 100, true, "inside the radius"},
		{sim.InterestRadius + 100, true, "inside the margin, once sent"},
		{sim.InterestRadius + sim.InterestMargin + 100, false, "past the margin"},
		{sim.InterestRadius + 100, false, "inside the margin, once dropped"},
		{sim.InterestRadius - 100, true, "inside the radius again"},
	} {
		snaps, _ := stepAll(t, tick, at{beside, 0, -1500}, at{a, ex + tc.distance, ey})
		if got := slices.Contains(enemyIDs(snaps[1]), 1); got != tc.want {
			t.Errorf("enemy sent %v %.0f px away, %s; want %v", got, tc.distance, tc.why, tc.want)
		}
		scout := snaps[0].GetEnemies()[0]
		ex, ey = scout.GetX(), scout.GetY()
	}
}

func TestInterest_BossesReachEveryone(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		m    *world.Map
		boss pb.EnemyKind
	}{
		{"the Frigate", frigateMap, pb.EnemyKind_ENEMY_KIND_FRIGATE},
		{
			"an awake Dreadnought",
			&world.Map{Name: "test", DreadnoughtAwake: true, NoEvents: true},
			pb.EnemyKind_ENEMY_KIND_DREADNOUGHT,
		},
	} {
		hub, tick := testHub(t, WithMap(tc.m), NoEvents)
		a, _ := join(t, hub, "a")
		snaps, _ := stepAll(t, tick, at{a, 0, 180})
		if !slices.ContainsFunc(snaps[0].GetEnemies(), func(e *enemy) bool {
			return e.GetKind() == tc.boss
		}) {
			t.Errorf("%s isn't sent to a player at home", tc.name)
		}
		for _, e := range snaps[0].GetEnemies() {
			d := math.Hypot(float64(e.GetX()), float64(e.GetY()-180))
			if e.GetKind() != tc.boss && d > sim.InterestRadius {
				t.Errorf(
					"%s's %s %.0f px away is sent too, want bosses only",
					tc.name,
					e.GetKind(),
					d,
				)
			}
		}
	}
}

func TestInterest_BeforeItsFirstStateAMemberGetsTheEnemiesNearItsSpawn(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, 900), scoutAt(0, 2500))
	a, w := join(t, hub, "a")
	tick(1)
	var snap *snapshot
	for snap == nil {
		snap = next(t, a).GetSnapshot()
	}

	if math.Hypot(float64(w.GetSpawnX()), float64(w.GetSpawnY()-180)) > 1 {
		t.Fatalf("spawned at (%v, %v), want below home at (0, 180)", w.GetSpawnX(), w.GetSpawnY())
	}
	if got, want := enemyIDs(snap), []uint32{1}; !slices.Equal(got, want) {
		t.Errorf("enemies before the first state = %v, want %v, the one near the spawn", got, want)
	}
}

// firedBy reports whether messages announce a volley by enemy id.
func firedBy(messages []*message, id uint32) bool {
	return slices.ContainsFunc(messages, func(msg *message) bool {
		return msg.GetEnemyFired().GetEnemyId() == id
	})
}

func TestInterest_AVolleyGoesToThoseWhoHaveItsEnemy(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, -1600))
	beside, _ := join(t, hub, "beside")
	far, _ := join(t, hub, "far")
	heard := false
	for range 10 * TickRate {
		_, others := stepAll(t, tick, at{beside, 0, -1500}, at{far, 2000, -1600})
		if firedBy(others[1], 1) {
			t.Fatal("a volley by an enemy 2000 px away was sent")
		}
		if firedBy(others[0], 1) {
			heard = true

			break
		}
	}
	if !heard {
		t.Error("the Scout never fired at the ship beside it")
	}
}

func TestInterest_ABossVolleyGoesToEveryone(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(frigateMap), NoEvents)
	fighting, _ := join(t, hub, "fighting")
	home, _ := join(t, hub, "home")
	first, _ := stepAll(t, tick, at{fighting, 0, 0}, at{home, 0, 180})
	x, y := belowFrigate(t, first[0])
	var frigate uint32
	for range 10 * TickRate {
		snaps, others := stepAll(t, tick, at{fighting, x, y}, at{home, 0, 180})
		frigate = frigateIn(snaps[0]).GetEnemyId()
		if firedBy(others[0], frigate) {
			if !firedBy(others[1], frigate) {
				t.Error("the Frigate's volley didn't reach the player at home")
			}

			return
		}
	}
	t.Error("the Frigate never fired at the ship in its range")
}

func TestInterest_AKillGoesToThoseWhoHadTheEnemy(t *testing.T) {
	t.Parallel()

	hub, tick := interestHub(t, scoutAt(0, -1600))
	beside, _ := join(t, hub, "beside")
	far, _ := join(t, hub, "far")
	stepAll(t, tick, at{beside, 0, -1500}, at{far, 2000, -1600})
	killAll(beside, &snapshot{enemies: []*enemy{{status: &pb.EnemyStatus{EnemyId: 1}}}})
	_, others := stepAll(t, tick, at{beside, 0, -1500}, at{far, 2000, -1600})

	destroyed := func(messages []*message) bool {
		return slices.ContainsFunc(messages, func(msg *message) bool {
			return msg.GetEnemyDestroyed().GetEnemyId() == 1
		})
	}
	if !destroyed(others[0]) {
		t.Error("the player who shot the Scout down wasn't told")
	}
	if destroyed(others[1]) {
		t.Error("a player 2000 px away was told of the kill")
	}
}

// The issue's measured world (#231): 16 players in four groups of four, at
// sector centers in ring 2, and 386 enemies over the other sectors.
const (
	benchmarkGroups    = 4
	benchmarkGroupSize = 4
	benchmarkEnemies   = 386
	benchmarkSpread    = 700
	goldenAngle        = 2.39996
)

// BenchmarkHub_SnapshotBytes measures the snapshots one tick sends, with
// every enemy sent to everyone as before #231 and with interest management.
func BenchmarkHub_SnapshotBytes(b *testing.B) {
	for _, bc := range []struct {
		name string
		opts []HubOption
	}{
		{"every-enemy", []HubOption{WithEveryEnemy()}},
		{"interest", nil},
	} {
		b.Run(bc.name, func(b *testing.B) {
			msgs := benchmarkSnapshots(b, bc.opts...)
			var total int
			for b.Loop() {
				total = 0
				for _, msg := range msgs {
					wire, err := proto.Marshal(msg)
					if err != nil {
						b.Fatalf("proto.Marshal() error = %v", err)
					}
					total += len(wire)
				}
			}
			perClient := float64(total) / float64(len(msgs))
			b.ReportMetric(perClient, "B/snapshot")
			b.ReportMetric(perClient*TickRate/1024, "KiB/s/client")
		})
	}
}

// benchmarkSnapshots steps the benchmark's world and returns the snapshot
// each player got of its second tick.
func benchmarkSnapshots(b *testing.B, opts ...HubOption) []*message {
	b.Helper()

	var ring2 []sim.Sector
	for _, s := range sim.Sectors() {
		if s.Ring() == 2 {
			ring2 = append(ring2, s)
		}
	}
	groups := make([]sim.Sector, 0, benchmarkGroups)
	for i := range benchmarkGroups {
		groups = append(groups, ring2[i*len(ring2)/benchmarkGroups])
	}
	others := slices.DeleteFunc(sim.Sectors(), func(s sim.Sector) bool {
		return s == sim.HomeSector() || slices.Contains(groups, s)
	})
	for i := range benchmarkEnemies {
		c := others[i%len(others)].Center()
		r := benchmarkSpread * math.Sqrt(float64(i)/benchmarkEnemies)
		a := float64(i) * goldenAngle
		opts = append(opts, scoutAt(c.X+r*math.Cos(a), c.Y+r*math.Sin(a)))
	}
	hub, tick := testHub(b, append([]HubOption{WithMap(emptyMap()), WithOpenRings(3)}, opts...)...)

	ships := make([]at, 0, benchmarkGroups*benchmarkGroupSize)
	for g, s := range groups {
		c := s.Center()
		for p := range benchmarkGroupSize {
			session, _ := join(b, hub, fmt.Sprintf("p%d-%d", g, p))
			ships = append(ships, at{session, float32(c.X) + float32(p*40), float32(c.Y)})
		}
	}
	var msgs []*message
	// The second tick's: the first comes with every ship's and enemy's info
	// (#240).
	for range 2 {
		for _, ship := range ships {
			drain(ship.s)
			ship.s.Send(state(ship.x, ship.y))
		}
		tick(1)
		msgs = make([]*message, 0, len(ships))
		for _, ship := range ships {
			for {
				if msg := next(b, ship.s); msg.GetSnapshot() != nil {
					msgs = append(msgs, msg)

					break
				}
			}
		}
	}

	return msgs
}
