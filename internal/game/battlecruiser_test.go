package game_test

import (
	"math"
	"slices"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// cruiserMap puts one Battlecruiser in E3, up and right of home.
var cruiserMap = &world.Map{
	Name:     "test",
	Bosses:   []world.Boss{{Kind: world.Battlecruiser, Sector: "E3"}},
	NoEvents: true,
}

// cruiserIn is the snapshot's Battlecruiser, or nil.
func cruiserIn(snap *snapshot) *enemy {
	for _, e := range snap.GetEnemies() {
		if e.GetKind() == pb.EnemyKind_ENEMY_KIND_BATTLECRUISER {
			return e
		}
	}

	return nil
}

// nearCruiser is a point 300 px from the Battlecruiser in snap toward E3's
// center: in its sector, in the fight and in its fire range, so a ship there
// holds it still.
func nearCruiser(t *testing.T, snap *snapshot) (x, y float32) {
	t.Helper()

	c := cruiserIn(snap)
	if c == nil {
		t.Fatal("no Battlecruiser in the snapshot")
	}
	e3, _ := sim.ParseSector("E3")
	center := e3.Center()
	toward := math.Atan2(center.Y-float64(c.GetY()), center.X-float64(c.GetX()))

	return c.GetX() + float32(300*math.Cos(toward)), c.GetY() + float32(300*math.Sin(toward))
}

// cruiserShot is one Battlecruiser volley as fired.
type cruiserShot struct {
	volley sim.BattlecruiserVolley
	step   int
	warned bool
	angle  float64
}

// cruiserShots are the Battlecruiser volleys among messages, in order.
func cruiserShots(messages []*message) []cruiserShot {
	var out []cruiserShot
	for _, msg := range messages {
		f := msg.GetEnemyFired()
		if f == nil || f.GetKind() != pb.EnemyKind_ENEMY_KIND_BATTLECRUISER {
			continue
		}
		volley, step := sim.BattlecruiserVolleyOf(f.GetSeed())
		out = append(out, cruiserShot{volley, step, f.GetWarnTicks() > 0, float64(f.GetAngle())})
	}

	return out
}

func TestBattlecruiser_TakesItsSpotAtFullHealth(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	s, _ := join(t, hub, "a")
	c := cruiserIn(must(latest(t, s, tick, 1, 0, 0)))
	if c == nil {
		t.Fatal("no Battlecruiser in the snapshot")
	}
	e3, _ := sim.ParseSector("E3")
	if !e3.Inside(float64(c.GetX()), float64(c.GetY()), BattlecruiserMargin-1) {
		t.Errorf("Battlecruiser at (%v, %v), want it in E3, %d px in from its sides",
			c.GetX(), c.GetY(), BattlecruiserMargin)
	}
	if full := float32(sim.BattlecruiserHP(1)); c.GetHp() != full || c.GetMaxHp() != full ||
		c.GetShield() != sim.BattlecruiserShield ||
		c.GetFaction() != pb.EnemyFaction_ENEMY_FACTION_KLAED {
		t.Errorf(
			"Battlecruiser %+v, want a Kla'ed one at full health for one player and a full shield",
			c,
		)
	}
}

func TestBattlecruiser_TurnsItsBroadsideAndFiresItsVolleysInTurn(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	first := must(latest(t, a, tick, 1, 0, 0))
	x, y := nearCruiser(t, first)
	c := cruiserIn(first)
	bearing := math.Atan2(float64(y-c.GetY()), float64(x-c.GetX()))
	all := make([]*message, 0, 8*TickRate)
	var snap *snapshot
	for range 8 * TickRate {
		s, others := latest(t, a, tick, 1, x, y)
		snap, all = s, append(all, others...)
	}
	b, t3 := sim.BattlecruiserBroadside, sim.BattlecruiserTurrets
	want := []cruiserShot{
		{b, 0, true, 0},
		{b, 1, false, 0},
		{t3, 0, false, 0},
		{b, 2, false, 0},
		{b, 3, false, 0},
		{t3, 0, false, 0},
		{b, 4, false, 0},
		{b, 5, false, 0},
		{t3, 0, false, 0},
		{t3, 0, true, 0},
		{t3, 0, false, 0},
		{t3, 0, false, 0},
		{b, 0, true, 0},
	}
	shots := cruiserShots(all)
	if len(shots) < len(want) {
		t.Fatalf("%d volleys in 8 s, want at least %d: %+v", len(shots), len(want), shots)
	}
	for i, w := range want {
		if got := shots[i]; got.volley != w.volley || got.step != w.step || got.warned != w.warned {
			t.Errorf("volley %d = %+v, want %+v", i, got, w)
		}
	}
	for i, s := range shots {
		if s.volley == t3 && math.Abs(sim.WrapAngle(s.angle-bearing)) > 0.01 {
			t.Errorf("turret burst %d aimed at %v, want at the ship, %v", i, s.angle, bearing)
		}
	}
	// By the second sweep it has turned a side to the ship.
	last := shots[len(want)-1]
	for _, angle := range []float64{last.angle, float64(cruiserIn(snap).GetAngle())} {
		if side := math.Abs(sim.WrapAngle(angle - bearing)); math.Abs(side-quarter) > 0.01 {
			t.Errorf("heading %v, want a side toward the ship at %v", angle, bearing)
		}
	}
}

// quarter is a quarter turn.
const quarter = math.Pi / 2

func TestBattlecruiser_PatrolsItsSectorWhileNoShipIsInRange(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	e3, _ := sim.ParseSector("E3")
	start := cruiserIn(must(latest(t, a, tick, 1, 0, 0)))
	c := start
	for range 30 {
		c = cruiserIn(must(latest(t, a, tick, TickRate, 0, 0)))
		if !e3.Inside(float64(c.GetX()), float64(c.GetY()), BattlecruiserMargin-1) {
			t.Fatalf("Battlecruiser at (%v, %v), out of its patrol in E3", c.GetX(), c.GetY())
		}
	}
	moved := math.Hypot(float64(c.GetX()-start.GetX()), float64(c.GetY()-start.GetY()))
	if moved < 15 {
		t.Errorf(
			"the Battlecruiser moved %.0f px in 30 s with nobody near, want it patrolling",
			moved,
		)
	}
}

func TestBattlecruiser_HoldsStillWhileAShipIsInRange(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	x, y := nearCruiser(t, must(latest(t, a, tick, 1, 0, 0)))
	before := cruiserIn(must(latest(t, a, tick, 1, x, y)))
	after := cruiserIn(must(latest(t, a, tick, 5*TickRate, x, y)))
	if after.GetX() != before.GetX() || after.GetY() != before.GetY() {
		t.Errorf("the Battlecruiser moved from (%v, %v) to (%v, %v) with a ship in range",
			before.GetX(), before.GetY(), after.GetX(), after.GetY())
	}
}

func TestBattlecruiser_HoldsFireOutOfRange(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	c := cruiserIn(must(latest(t, a, tick, 1, 0, 0)))
	x, y := c.GetX(), c.GetY()+BattlecruiserFireRange+10
	all := make([]*message, 0, 3*TickRate)
	for range 3 * TickRate {
		_, others := latest(t, a, tick, 1, x, y)
		all = append(all, others...)
	}
	if shots := cruiserShots(all); len(shots) > 0 {
		t.Errorf("fired %+v at a ship out of its range", shots)
	}
}

func TestBattlecruiser_ShieldTakesHitsFirstAndRecharges(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	x, y := nearCruiser(t, must(latest(t, a, tick, 1, 0, 0)))
	c := cruiserIn(must(latest(t, a, tick, 1, x, y)))
	full := c.GetHp()
	breaks := uint32(sim.BattlecruiserShield / MaxHitDamage)
	for shot := range breaks {
		hitFrigate(a, c.GetEnemyId(), shot+1)
	}
	c = cruiserIn(must(latest(t, a, tick, 1, x, y)))
	if c.GetShield() != 0 || c.GetHp() != full {
		t.Errorf(
			"after %d hits: shield %v, hp %v; want 0, %v",
			breaks,
			c.GetShield(),
			c.GetHp(),
			full,
		)
	}
	hitFrigate(a, c.GetEnemyId(), breaks+1)
	c = cruiserIn(must(latest(t, a, tick, 1, x, y)))
	if got, want := c.GetHp(), full-MaxHitDamage; got != want {
		t.Errorf("hp after the shield broke and one more hit = %v, want %v", got, want)
	}
	c = cruiserIn(must(latest(t, a, tick, BattlecruiserShieldTicks, x, y)))
	if got, want := c.GetShield(), float32(sim.BattlecruiserShield); got != want {
		t.Errorf("shield after a while without a hit = %v, want %v", got, want)
	}
}

func TestBattlecruiser_HealsOnceNoShipIsNear(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	x, y := nearCruiser(t, must(latest(t, a, tick, 1, 0, 0)))
	c := cruiserIn(must(latest(t, a, tick, 1, x, y)))
	for shot := range uint32(sim.BattlecruiserShield/MaxHitDamage + 2) {
		hitFrigate(a, c.GetEnemyId(), shot+1)
	}
	if hurt := cruiserIn(must(latest(t, a, tick, 1, x, y))); hurt.GetHp() >= c.GetHp() {
		t.Fatalf("hp %v after the hits, want below %v", hurt.GetHp(), c.GetHp())
	}
	c = cruiserIn(must(latest(t, a, tick, 1, 0, 0)))
	if c.GetHp() != c.GetMaxHp() || c.GetShield() != sim.BattlecruiserShield {
		t.Errorf("Battlecruiser %+v once its one ship left, want it healed", c)
	}
}

func TestBattlecruiser_StartsItsOrderAgainOnceNoShipIsNear(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap))
	a, _ := join(t, hub, "a")
	x, y := nearCruiser(t, must(latest(t, a, tick, 1, 0, 0)))
	var before []cruiserShot
	for range 4 * TickRate {
		_, others := latest(t, a, tick, 1, x, y)
		if before = append(before, cruiserShots(others)...); len(before) >= 2 {
			break
		}
	}
	if len(before) < 2 || before[1].step == 0 {
		t.Fatalf("volleys %+v before leaving, want the sweep under way", before)
	}
	latest(t, a, tick, 1, 0, 0)
	var after []cruiserShot
	for range 4 * TickRate {
		_, others := latest(t, a, tick, 1, x, y)
		if after = append(after, cruiserShots(others)...); len(after) > 0 {
			break
		}
	}
	want := cruiserShot{sim.BattlecruiserBroadside, 0, true, 0}
	if len(after) == 0 {
		t.Fatal("no volley once the ship came back")
	}
	if got := after[0]; got.volley != want.volley || got.step != want.step || !got.warned {
		t.Errorf("first volley once the ship came back = %+v, want %+v", got, want)
	}
}

// fell hits c until it falls, and is the messages a sees on the way.
func fell(t *testing.T, a *Session, tick func(int), c *enemy, x, y float32) []*message {
	t.Helper()

	shots := int(math.Ceil(float64(c.GetHp()+c.GetShield())/MaxHitDamage)) + 1
	for shot := range uint32(shots) { //nolint:gosec // a few dozen shots.
		hitFrigate(a, c.GetEnemyId(), shot+1)
	}
	_, others := latest(t, a, tick, 1, x, y)

	return others
}

func TestBattlecruiser_ItsFallRewardsThoseNearAndComesBack(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithMap(cruiserMap), WithPoolStart(3))
	near, _ := join(t, hub, "near")
	far, _ := join(t, hub, "far")
	x, y := nearCruiser(t, must(latest(t, near, tick, 1, 0, 0)))
	far.Send(state(0, 0))
	c := cruiserIn(must(latest(t, near, tick, 1, x, y)))
	drain(far)

	others := fell(t, near, tick, c, x, y)
	var boss *pb.BossFell
	for _, msg := range others {
		if f := msg.GetBossFell(); f != nil {
			boss = f
		}
	}
	if boss == nil || boss.GetKind() != pb.EnemyKind_ENEMY_KIND_BATTLECRUISER ||
		boss.GetFaction() != pb.EnemyFaction_ENEMY_FACTION_KLAED {
		t.Fatalf("BossFell = %+v, want the Kla'ed Battlecruiser's fall", boss)
	}
	got := map[string]bool{}
	for _, g := range boss.GetGains() {
		got[g.GetPlayerId()] = true
	}
	if !got["near"] || got["far"] {
		t.Errorf("parts went to %v, want the player near it and not the one far away", got)
	}
	snap := must(latest(t, near, tick, 1, x, y))
	free := 0
	for _, d := range snap.GetDerelicts() {
		if !d.GetHeld() &&
			math.Hypot(float64(d.GetX()-c.GetX()), float64(d.GetY()-c.GetY())) < 200 {
			free++
		}
	}
	if free != 1 {
		t.Errorf("%d free derelicts by the wreck, want 1", free)
	}
	if cruiserIn(snap) != nil {
		t.Fatal("the Battlecruiser is still there after its fall")
	}

	near.Leave()
	far.Leave()
	// Its fall was two ticks ago; the wait counts from there.
	tick(BattlecruiserRespawnTicks - 4)
	b, _ := join(t, hub, "b")
	if cruiserIn(must(latest(t, b, tick, 1, 0, 0))) != nil {
		t.Error("the Battlecruiser is back before its time")
	}
	var back *enemy
	for range 3 {
		if back = cruiserIn(must(latest(t, b, tick, 1, 0, 0))); back != nil {
			break
		}
	}
	if back == nil || back.GetEnemyId() == c.GetEnemyId() {
		t.Errorf("Battlecruiser = %+v after its time, want a new one", back)
	}
}

func TestGarrison_ABossSectorNeedsItsBattlecruiserDown(t *testing.T) {
	t.Parallel()

	m := &world.Map{
		Name:      "test",
		Bosses:    []world.Boss{{Kind: world.Battlecruiser, Sector: "E3"}},
		Garrisons: map[string]int{"E3": 1},
		NoEvents:  true,
	}
	hub, tick := testHub(t, WithEveryEnemy(), WithMap(m))
	a, _ := join(t, hub, "a")
	x, y := nearCruiser(t, must(latest(t, a, tick, 1, 0, 0)))
	snap, _ := latest(t, a, tick, 1, x, y)
	c := cruiserIn(snap)
	rest := slices.DeleteFunc(slices.Clone(snap.GetEnemies()), func(e *enemy) bool {
		return e.GetEnemyId() == c.GetEnemyId()
	})
	if len(rest) == 0 {
		t.Fatal("no garrison in E3")
	}
	killAll(a, &snapshot{enemies: rest})
	_, others := latest(t, a, tick, 1, x, y)
	if cleared := clearedIn(others); len(cleared) > 0 {
		t.Fatalf("cleared %v with the Battlecruiser still up", cleared)
	}

	others = fell(t, a, tick, c, x, y)
	for len(clearedIn(others)) == 0 {
		others = append(others, next(t, a))
	}
	if got := clearedIn(others); !slices.Equal(got, []string{"E3"}) {
		t.Errorf("cleared %v, want E3", got)
	}
	if back := cruiserIn(must(latest(t, a, tick, BattlecruiserRespawnTicks+1, x, y))); back != nil {
		t.Error("the Battlecruiser came back to a cleared sector")
	}
}
