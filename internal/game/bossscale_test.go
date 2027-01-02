package game_test

import (
	"fmt"
	"math"
	"strconv"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// scaledBoss is a boss that scales to the players near it (#610).
type scaledBoss struct {
	name   string
	m      *world.Map
	in     func(*snapshot) *enemy
	beside func(*testing.T, *snapshot) (x, y float32)
	health func(weight float64) float64
	shield int
}

// alone is m without its garrisons, which have Support Ships of their own
// that would repair the boss.
func alone(m *world.Map) *world.Map {
	return &world.Map{Name: m.Name, Bosses: m.Bosses, Garrisons: noGarrisons(), NoEvents: true}
}

var scaledBosses = []scaledBoss{
	{"Frigate", alone(frigateMap), frigateIn, belowFrigate, sim.FrigateHP, sim.FrigateShield},
	{
		"Battlecruiser", alone(cruiserMap), cruiserIn, nearCruiser,
		sim.BattlecruiserHP, sim.BattlecruiserShield,
	},
}

// bossFight is players fighting a boss beside it, or waiting at home.
type bossFight struct {
	boss     scaledBoss
	hub      *Hub
	tick     func(int)
	sessions []*Session
	ships    []*pb.ShipState
	// x and y are where the first ship fights the boss from, 300 px away,
	// and farX and farY where the others do, 750 px away: near its edge.
	// id is the boss's, and shots how many shots hit it.
	x, y       float32
	farX, farY float32
	id         uint32
	shots      uint32
}

// startBossFight has online players join with near of them beside boss.
func startBossFight(
	t *testing.T,
	boss scaledBoss,
	online, near int,
	opts ...HubOption,
) *bossFight {
	t.Helper()

	f := &bossFight{boss: boss}
	f.hub, f.tick = testHub(t, append([]HubOption{NoEvents, WithMap(boss.m)}, opts...)...)
	for n := range online {
		s, _ := join(t, f.hub, fmt.Sprint("p", n))
		f.sessions = append(f.sessions, s)
		f.ships = append(f.ships, &pb.ShipState{})
	}
	snap := f.step(t)
	f.x, f.y = boss.beside(t, snap)
	e := boss.in(snap)
	f.id = e.GetEnemyId()
	f.farX, f.farY = e.GetX()+2.5*(f.x-e.GetX()), e.GetY()+2.5*(f.y-e.GetY())
	for n := range near {
		f.flyIn(n)
	}
	f.step(t)

	return f
}

func (f *bossFight) flyIn(player int) {
	f.ships[player] = &pb.ShipState{X: f.farX, Y: f.farY}
	if player == 0 {
		f.ships[player] = &pb.ShipState{X: f.x, Y: f.y}
	}
}

func (f *bossFight) flyHome(player int) {
	f.ships[player] = &pb.ShipState{}
}

func (f *bossFight) goDown(player int) {
	f.ships[player].Damage = sim.MaxDamage
}

// step sends every ship's state, runs a tick and is the first player's
// snapshot of it.
func (f *bossFight) step(t *testing.T) *snapshot {
	t.Helper()

	for n, s := range f.sessions {
		s.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: f.ships[n]}})
	}
	f.tick(1)
	for _, s := range f.sessions[1:] {
		drain(s)
	}
	for {
		if snap := next(t, f.sessions[0]).GetSnapshot(); snap != nil {
			return snap
		}
	}
}

// hit has the first player do damage to the boss, in shots of at most the
// most a shot does, and is the boss a tick later, nil once it's destroyed.
func (f *bossFight) hit(t *testing.T, damage int) *enemy {
	t.Helper()

	for damage > 0 {
		shot := min(damage, MaxHitDamage)
		damage -= shot
		f.shots++
		hitFor(f.sessions[0], f.id, f.shots, uint32(shot)) //nolint:gosec // at most 12.
	}

	return f.find(t)
}

// find is the boss a tick later, nil once it's destroyed.
func (f *bossFight) find(t *testing.T) *enemy {
	t.Helper()

	return enemyByID(f.step(t), f.id)
}

// wantShown checks the health the players see: hp of a boss's for one player.
func (f *bossFight) wantShown(t *testing.T, e *enemy, hp float32, when string) {
	t.Helper()

	if full := float32(f.boss.health(1)); e.GetHp() != hp || e.GetMaxHp() != full {
		t.Errorf("%s shows %v / %v %s, want %v / %v",
			f.boss.name, e.GetHp(), e.GetMaxHp(), when, hp, full)
	}
}

func TestBossScale_TakesTheDamageOfThePlayersNear(t *testing.T) {
	t.Parallel()

	for _, boss := range scaledBosses {
		for _, tc := range []struct{ online, near int }{{1, 0}, {1, 1}, {12, 1}, {12, 4}, {12, 12}} {
			t.Run(fmt.Sprintf("%s %d of %d", boss.name, tc.near, tc.online), func(t *testing.T) {
				t.Parallel()

				f := startBossFight(t, boss, tc.online, tc.near)
				f.wantShown(t, f.find(t), float32(boss.health(1)), "when it is whole")
				// With nobody near it is as strong as for one.
				left := int(boss.health(float64(max(1, tc.near))))
				f.wantShown(t, f.hit(t, boss.shield+left-1), 1, "with its last point left")
				if e := f.hit(t, 1); e != nil {
					t.Errorf("%s shows %v after %d damage, want it destroyed",
						boss.name, e.GetHp(), boss.shield+left)
				}
			})
		}
	}
}

func TestBossScale_TheShownHealthStaysAsPlayersComeAndGo(t *testing.T) {
	t.Parallel()

	for _, boss := range scaledBosses {
		t.Run(boss.name, func(t *testing.T) {
			t.Parallel()

			f := startBossFight(t, boss, 2, 1)
			full := boss.health(1)
			half := float32(full / 2)
			f.wantShown(t, f.hit(t, boss.shield+int(full/2)), half, "at half")
			for range 200 {
				if t.Failed() {
					return
				}
				f.flyIn(1)
				f.wantShown(t, f.find(t), half, "once a friend flew in")
				f.flyHome(1)
				f.wantShown(t, f.find(t), half, "once the friend flew home")
			}
			f.flyIn(1)
			f.find(t)
			f.goDown(1)
			f.wantShown(t, f.find(t), half, "once the friend went down")

			// The shield is back by now. The friend who is down counts, so
			// half of two players' health is left behind it.
			left := boss.shield + int(boss.health(2)/2)
			f.wantShown(t, f.hit(t, left-1), 1, "with its last point left")
			f.sessions[1].Leave()
			f.sessions, f.ships = f.sessions[:1], f.ships[:1]
			f.wantShown(t, f.find(t), 1, "once the friend logged off")
			if e := f.hit(t, 1); e != nil {
				t.Errorf(
					"%s shows %v after its last point, want it destroyed",
					boss.name,
					e.GetHp(),
				)
			}
		})
	}
}

func TestBossScale_HealsForWhoComesBack(t *testing.T) {
	t.Parallel()

	for _, boss := range scaledBosses {
		t.Run(boss.name, func(t *testing.T) {
			t.Parallel()

			f := startBossFight(t, boss, 3, 2)
			full := float32(boss.health(1))
			f.hit(t, boss.shield+int(boss.health(2)/2))
			f.flyHome(0)
			f.flyHome(1)
			e := f.find(t)
			f.wantShown(t, e, full, "once nobody is near")
			if got, want := e.GetShield(), float32(boss.shield); got != want {
				t.Errorf("shield = %v once nobody is near, want %v", got, want)
			}
			f.flyIn(0)
			f.find(t)
			last := boss.shield + int(boss.health(1)) - 1
			f.wantShown(t, f.hit(t, last), 1, "with its last point left")
		})
	}
}

func TestBossScale_SomeoneJoiningInTheFightSeesWhatTheOthersSee(t *testing.T) {
	t.Parallel()

	for _, boss := range scaledBosses {
		t.Run(boss.name, func(t *testing.T) {
			t.Parallel()

			f := startBossFight(t, boss, 4, 4)
			f.hit(t, boss.shield+int(boss.health(4)/2))
			late, _ := join(t, f.hub, "late")
			seen := f.find(t)
			snap := next(t, late).GetSnapshot()
			for snap == nil {
				snap = next(t, late).GetSnapshot()
			}
			half := float32(boss.health(1) / 2)
			f.wantShown(t, seen, half, "to those who fight it")
			f.wantShown(t, enemyByID(snap, f.id), half, "to the one who just joined")
		})
	}
}

// supportFight is four players fighting the Frigate with a Support Ship
// beside it, and the snapshot once they're there.
func supportFight(t *testing.T) (*bossFight, *snapshot) {
	t.Helper()

	d3, _ := sim.ParseSector("D3")
	c := d3.Center()
	f := startBossFight(t, scaledBosses[0], 4, 4,
		WithEnemyOf(pb.EnemyKind_ENEMY_KIND_SUPPORT, sim.Klaed, c.X, c.Y-120))

	return f, f.step(t)
}

func TestBossScale_ASupportShipPicksTheMostWornByRealHealth(t *testing.T) {
	t.Parallel()

	f, snap := supportFight(t)
	// Both in reach of the Support Ship, with room to move a little.
	const reach = 180
	var fighter *enemy
	for range 20 * TickRate {
		support := heavyAt(snap, pb.EnemyKind_ENEMY_KIND_SUPPORT)
		inReach := func(e *enemy) bool {
			return math.Hypot(
				float64(e.GetX()-support.GetX()),
				float64(e.GetY()-support.GetY()),
			) < reach
		}
		for _, e := range snap.GetEnemies() {
			if e.GetKind() == pb.EnemyKind_ENEMY_KIND_FIGHTER && inReach(e) &&
				inReach(frigateIn(snap)) {
				fighter = e
			}
		}
		if fighter != nil {
			break
		}
		snap = f.step(t)
	}
	if fighter == nil {
		t.Fatal("the Support Ship never had the Frigate and a Fighter in reach")
	}
	// The Fighter loses 1 of its 6, more than the Frigate's shield is of its
	// health for four, but less than it is of the health shown.
	hitFor(f.sessions[0], fighter.GetEnemyId(), 1000, 1)
	hitFor(f.sessions[0], f.id, 1001, MaxHitDamage)
	hitFor(f.sessions[0], f.id, 1002, sim.FrigateShield-MaxHitDamage)
	snap = f.step(t)
	got := heavyAt(snap, pb.EnemyKind_ENEMY_KIND_SUPPORT).GetRepairing()
	if want := fighter.GetEnemyId(); got != want {
		t.Errorf("repairing %d, want the Fighter %d and not the Frigate %d", got, want, f.id)
	}
}

func TestBossScale_ASupportShipRepairsARealPoint(t *testing.T) {
	t.Parallel()

	f, _ := supportFight(t)
	f.hit(t, sim.FrigateShield+120)
	for range FrigateShieldTicks {
		f.step(t)
	}
	before := f.find(t)
	if before.GetShield() != sim.FrigateShield {
		t.Fatalf("shield %v after its wait, want it back", before.GetShield())
	}
	// The Support Ship keeps behind its pack, so at times it's out of reach.
	after, repaired := before, 0
	for range 60 * TickRate {
		snap := f.step(t)
		after = enemyByID(snap, f.id)
		if heavyAt(snap, pb.EnemyKind_ENEMY_KIND_SUPPORT).GetRepairing() == f.id {
			repaired++
		}
	}
	points := float64(repaired) / TickRate
	if points < 20 {
		t.Fatalf("%v s of repairs in a minute, want the Support Ship at it for longer", points)
	}
	want := float32(points * sim.FrigateHP(1) / sim.FrigateHP(4))
	if got := after.GetHp() - before.GetHp(); got < want-2 || got > want+2 {
		t.Errorf("shown health went up %v in %v s of repairs with four near, want %v",
			got, points, want)
	}
}

func TestBossScale_ADreadnoughtKeepsScalingToEveryoneOnline(t *testing.T) {
	t.Parallel()

	const share = 0.01
	for _, online := range []int{1, 3} {
		t.Run(strconv.Itoa(online), func(t *testing.T) {
			t.Parallel()

			m := &world.Map{Name: "test", DreadnoughtAwake: true, NoEvents: true}
			hub, tick := testHub(t, WithMap(m), WithDreadnought(sim.Klaed, share))
			a, _ := join(t, hub, "a")
			for n := range online - 1 {
				s, _ := join(t, hub, fmt.Sprint("p", n))
				s.Send(state(0, 0))
			}
			d := dreadnoughtIn(must(latest(t, a, tick, 1, 0, 0)))
			full := sim.DreadnoughtMaxHP(1)
			if d.GetHp() != float32(share*full) && d.GetHp() != float32(share*full)+1 ||
				d.GetMaxHp() != float32(full) {
				t.Fatalf("it shows %v / %v, want about %v / %v",
					d.GetHp(), d.GetMaxHp(), share*full, full)
			}
			health := int(share * sim.DreadnoughtMaxHP(float64(online)))
			f := &bossFight{
				hub: hub, tick: tick, sessions: []*Session{a},
				ships: []*pb.ShipState{{}}, id: d.GetEnemyId(),
			}
			if f.hit(t, sim.DreadnoughtShield+health-1) == nil {
				t.Fatalf("it's gone with a point of its %d health left", health)
			}
			if e := f.hit(t, 2); e != nil {
				t.Errorf("it shows %v after all its health, want it destroyed", e.GetHp())
			}
		})
	}
}
