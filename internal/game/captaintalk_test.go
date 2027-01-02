package game_test

import (
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/proto"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/game/captains"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

// heard is a captain's line a pilot got, and the tick of the test it came in.
type heard struct {
	*pb.CaptainSpoke

	at int
}

// captain is who spoke.
func (h heard) captain() captains.Captain {
	c, _ := captains.Of(captains.ID(h.GetCaptain()))

	return c
}

// text is the line's text, its places not filled in.
func (h heard) text(t *testing.T) string {
	t.Helper()

	lines := captains.Lines(h.captain().Fleet, captains.Moment(h.GetMoment()))
	if int(h.GetLine()) >= len(lines) {
		t.Fatalf("line %d of %d for %v", h.GetLine(), len(lines), h.GetMoment())
	}

	return lines[h.GetLine()].Text
}

// wingman is a player in a talk test: where their ship is, whether it's down,
// and what they heard.
type wingman struct {
	id    string
	s     *Session
	x, y  float32
	down  bool
	heard []heard
}

// crew is a hub and its pilots, stepped together.
type crew struct {
	t      *testing.T
	hub    *Hub
	tick   func(int)
	now    int
	pilots []*wingman
	snap   *snapshot
}

// newCrew has pilots a, b and so on join a hub made from opts.
func newCrew(t *testing.T, n int, opts ...HubOption) *crew {
	t.Helper()

	hub, tick := testHub(t, opts...)
	c := &crew{t: t, hub: hub, tick: tick}
	for i := range n {
		id := string(rune('a' + i))
		s, _ := join(t, hub, id)
		c.pilots = append(c.pilots, &wingman{id: id, s: s})
	}
	c.step(1)

	return c
}

// step has every pilot report their ship and steps the hub, n times.
func (c *crew) step(n int) {
	c.t.Helper()

	for range n {
		c.now++
		for _, p := range c.pilots {
			damage := uint32(0)
			if p.down {
				damage = sim.MaxDamage
			}
			p.s.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{
				State: &pb.ShipState{X: p.x, Y: p.y, Damage: damage},
			}})
		}
		c.tick(1)
		for _, p := range c.pilots {
			for {
				msg := next(c.t, p.s)
				if spoke := msg.GetCaptainSpoke(); spoke != nil {
					p.heard = append(p.heard, heard{spoke, c.now})
				}
				if msg.GetSnapshot() != nil {
					c.snap = msg.GetSnapshot()

					break
				}
			}
		}
	}
}

// fly puts who at distance below e.
func fly(e *enemy, distance float32, who ...*wingman) {
	for _, p := range who {
		p.x, p.y = e.GetX(), e.GetY()+distance
	}
}

// near is how many pilots are in the fight with e.
func (c *crew) near(e *enemy) int {
	n := 0
	for _, p := range c.pilots {
		if p.y == e.GetY()+inFightAt {
			n++
		}
	}

	return n
}

// one is the one line p heard since the last call, failing if there are
// none or more.
func (c *crew) one(p *wingman) heard {
	c.t.Helper()

	if len(p.heard) != 1 {
		c.t.Fatalf("%s heard %v by tick %d, want one line", p.id, p.heard, c.now)
	}
	out := p.heard[0]
	p.heard = nil

	return out
}

// silent fails when p heard something since the last call.
func (c *crew) silent(p *wingman) {
	c.t.Helper()

	if len(p.heard) != 0 {
		c.t.Errorf("%s heard %v by tick %d, want nothing", p.id, p.heard, c.now)
		p.heard = nil
	}
}

// siege is a hub with the Kla'ed Dreadnought awake in ring 2, nothing else
// to fight, and opts.
func siege(opts ...HubOption) []HubOption {
	return append([]HubOption{
		WithMap(emptyMap()),
		WithClearedSectors(ringOne(sim.DreadnoughtWakesAt)),
		NoEvents,
	}, opts...)
}

const (
	// inFightAt and awayAt are in and out of a boss's reach.
	inFightAt = sim.FrigateReach / 2
	awayAt    = sim.FrigateReach * 2
)

// damageOf reports p's hits on e, damage in all.
func damageOf(p *wingman, e *enemy, damage int) {
	for shot := uint32(1); damage > 0; shot++ {
		hitFrigate(p.s, e.GetEnemyId(), shot)
		damage -= MaxHitDamage
	}
}

func TestCaptain_GreetsEveryoneNearWithTheSameLineAndTheirNumber(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 4, siege()...)
	d := dreadnoughtIn(c.snap)
	a, b, late, far := c.pilots[0], c.pilots[1], c.pilots[2], c.pilots[3]
	fly(d, inFightAt, a, b)
	fly(d, awayAt, late, far)
	c.step(CaptainSettle - 1)
	c.silent(a)
	// A third one is in time to be counted.
	fly(d, inFightAt, late)
	c.step(2)
	got := c.one(a)
	if got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_ENTER || got.GetNumber() != 3 ||
		got.GetEnemyId() != d.GetEnemyId() || got.GetCaptain() != d.GetCaptain() ||
		got.GetKind() != pb.EnemyKind_ENEMY_KIND_DREADNOUGHT || got.GetLow() {
		t.Errorf("greeting %v, want the Dreadnought's captain greeting 3 ships", got)
	}
	for _, p := range []*wingman{b, late} {
		if other := c.one(p); !proto.Equal(other, got) {
			t.Errorf("%s heard %v, want the same as a, %v", p.id, other, got)
		}
	}
	c.silent(far)
}

func TestCaptain_OnePlayerAloneGetsALineOfTheirOwn(t *testing.T) {
	t.Parallel()

	for seed := range uint64(20) {
		c := newCrew(t, 2, siege(WithSeed(seed))...)
		fly(dreadnoughtIn(c.snap), inFightAt, c.pilots[0])
		fly(dreadnoughtIn(c.snap), awayAt, c.pilots[1])
		c.step(CaptainSettle + 1)
		got := c.one(c.pilots[0])
		line := captains.Lines(sim.Klaed, captains.Enter)[got.GetLine()]
		if got.GetNumber() != 1 || line.For != captains.Alone {
			t.Errorf(
				"seed %d: %q for %d ship, want a line for one alone",
				seed,
				line.Text,
				got.GetNumber(),
			)
		}
	}
}

func TestCaptain_TalksAboutWhoGoesDown(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 3, siege()...)
	a, b, far := c.pilots[0], c.pilots[1], c.pilots[2]
	d := dreadnoughtIn(c.snap)
	fly(d, inFightAt, a, b)
	fly(d, awayAt, far)
	c.step(CaptainSettle + 1)
	c.one(a)
	c.one(b)

	for i, tc := range []struct {
		name   string
		down   []*wingman
		moment pb.CaptainMoment
		about  string
		downs  uint32
	}{
		{"first time", []*wingman{b}, pb.CaptainMoment_CAPTAIN_MOMENT_DOWN, "name-b", 1},
		{"again", []*wingman{b}, pb.CaptainMoment_CAPTAIN_MOMENT_AGAIN, "name-b", 2},
		{"another", []*wingman{a}, pb.CaptainMoment_CAPTAIN_MOMENT_DOWN, "name-a", 3},
		{"with the other down", []*wingman{b, a}, pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN, "", 5},
	} {
		// Up again, for longer than the pause.
		a.down, b.down = false, false
		c.step(CaptainPause)
		if i < 3 {
			tc.down[0].down = true
			c.step(1)
		} else {
			// b was down before the pause was over, so only a's is talked about.
			b.down = true
			c.step(1)
			a.heard, b.heard = nil, nil
			c.step(CaptainPause)
			tc.about = "name-a"
			a.down = true
			c.step(1)
		}
		got := c.one(a)
		if other := c.one(b); !proto.Equal(got, other) {
			t.Errorf("%s: a heard %v, b %v, want the same line", tc.name, got, other)
		}
		if got.GetMoment() != tc.moment || got.GetPlayerName() != tc.about ||
			got.GetDowns() != tc.downs || got.GetNumber() != 2 {
			t.Errorf("%s: heard %v, want %v about %s, %d down this season, 2 near",
				tc.name, got, tc.moment, tc.about, tc.downs)
		}
	}
	c.silent(far)
}

func TestCaptain_WavesGoodbyeToWhoFliesAwayButNotToWhoWokeUpElsewhere(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 2, siege()...)
	a, b := c.pilots[0], c.pilots[1]
	d := dreadnoughtIn(c.snap)
	fly(d, inFightAt, a, b)
	c.step(CaptainSettle + CaptainPause + 1)
	a.heard, b.heard = nil, nil
	// b goes down and wakes up far away; then a flies off.
	b.down = true
	c.step(1)
	c.one(a)
	c.one(b)
	b.down = false
	fly(d, awayAt, b)
	c.step(CaptainPause + 1)
	c.silent(b)
	fly(d, awayAt, a)
	c.step(CaptainSettle + 1)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_LEAVE ||
		got.GetNumber() != 1 {
		t.Errorf("a heard %v flying off, want goodbye to one ship", got)
	}
	c.silent(b)
}

func TestCaptain_SaysItWhenTheBossIsLowAndWhenItFalls(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, siege(WithDreadnought(sim.Klaed, 0.2))...)
	a := c.pilots[0]
	d := dreadnoughtIn(c.snap)
	fly(d, inFightAt, a)
	c.step(CaptainSettle + 1)
	if got := c.one(a); !got.GetLow() {
		t.Errorf("greeting %v from a boss with a fifth left, want it low", got)
	}
	c.step(CaptainPause + 1)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_LOW {
		t.Errorf("heard %v, want the captain complain that the boss is low", got)
	}
	// Once a fight.
	c.step(CaptainPause + 1)
	c.silent(a)
	damageOf(a, d, sim.DreadnoughtShield+int(d.GetMaxHp()))
	c.step(1)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_FALL ||
		got.GetEnemyId() != d.GetEnemyId() {
		t.Errorf("heard %v, want the captain's last words", got)
	}
}

func TestCaptain_TheBattlecruisersTalksAndAFrigatesDoesNot(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, WithMap(&world.Map{
		Name:      "talk",
		NoEvents:  true,
		Garrisons: noGarrisons(),
		Bosses: []world.Boss{
			{Kind: world.Battlecruiser, Sector: "E3"},
			{Kind: "frigate", Sector: "C4"},
		},
	}))
	a := c.pilots[0]
	f := frigateIn(c.snap)
	if f.GetCaptain() == 0 {
		t.Fatal("the Frigate has no captain")
	}
	fly(f, inFightAt, a)
	c.step(CaptainSettle + 1)
	a.down = true
	c.step(CaptainPause + 1)
	a.down = false
	c.silent(a)

	b := cruiserIn(c.snap)
	fly(b, inFightAt, a)
	c.step(CaptainSettle + 1)
	if got := c.one(a); got.GetKind() != pb.EnemyKind_ENEMY_KIND_BATTLECRUISER ||
		got.GetCaptain() != b.GetCaptain() {
		t.Errorf("heard %v, want the Battlecruiser's captain", got)
	}
	damageOf(a, b, sim.BattlecruiserShield+int(b.GetMaxHp()))
	c.step(1)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_FALL {
		t.Errorf("heard %v, want the captain's last words", got)
	}
}

func TestCaptain_TalksOnARaidAndOverEveryoneDown(t *testing.T) {
	t.Parallel()

	hub, tick := raidHub(t)
	s, _ := join(t, hub, "a")
	_, raider := raided(t, s, tick, enterX, enterY)
	a := &wingman{id: "a", s: s}
	c := &crew{t: t, hub: hub, tick: tick, pilots: []*wingman{a}}
	fly(raider, inFightAt, a)
	c.step(CaptainSettle + 2)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_ENTER ||
		got.GetCaptain() != raider.GetCaptain() {
		t.Errorf("heard %v, want the raider's captain", got)
	}
	c.step(CaptainPause + 1)
	// The raider leaves at once when everyone near is down; the line comes.
	a.down = true
	c.step(1)
	if dreadnoughtIn(c.snap) != nil {
		t.Error("the raider is still there with everyone down")
	}
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN {
		t.Errorf("heard %v, want the captain over everyone down", got)
	}
}

func TestCaptain_CountsTheShipsDownThisSeasonAcrossARestart(t *testing.T) {
	t.Parallel()

	records := captains.Assign(seededRand(3), nil, nil)
	for i := range records {
		records[i].Downs = 4
	}
	saves := make(chan []captains.Record, 2)
	c := newCrew(t, 1, siege(
		WithCaptains(records),
		WithSaveCaptains(func(r []captains.Record) { saves <- r }),
	)...)
	a := c.pilots[0]
	fly(dreadnoughtIn(c.snap), inFightAt, a)
	a.down = true
	c.step(1)
	got := c.one(a)
	if got.GetDowns() != 5 {
		t.Errorf("heard %v, want the fifth ship down this season", got)
	}
	var saved []captains.Record
	select {
	case saved = <-saves:
	case <-time.After(5 * time.Second):
		t.Fatal("the ship down wasn't saved")
	}
	for _, r := range saved {
		want := 4
		if r.ID == captains.ID(got.GetCaptain()) {
			want = 5
		}
		if r.Downs != want {
			t.Errorf("saved captain %d with %d down, want %d", r.ID, r.Downs, want)
		}
	}
}

// checkTrue fails when h, said with near ships there, has a place with
// nothing real to put in it.
func checkTrue(t *testing.T, seed uint64, h heard, near int) {
	t.Helper()

	text := h.text(t)
	facts := captains.Facts{
		Number:  near,
		Name:    h.GetPlayerName(),
		Downs:   int(h.GetDowns()),
		Traitor: captains.ID(h.GetTraitor()),
	}
	line := captains.Lines(h.captain().Fleet, captains.Moment(h.GetMoment()))[h.GetLine()]
	if int(h.GetNumber()) != near || !line.Fits(facts) {
		t.Errorf("seed %d: %q with %v, %d near, isn't true", seed, text, h, near)
	}
	if strings.Contains(text, captains.NamePlace) &&
		!strings.HasPrefix(h.GetPlayerName(), "name-") {
		t.Errorf("seed %d: %q about %q, want a player", seed, text, h.GetPlayerName())
	}
}

func TestCaptain_SaysAtMostOneTrueLineEveryHalfMinuteInAnyFight(t *testing.T) {
	t.Parallel()

	const seconds = 300
	said := 0
	for seed := range uint64(12) {
		rng := rand.New(rand.NewPCG(seed, seed)) //nolint:gosec // a test's randomness.
		c := newCrew(t, 3, siege(WithSeed(seed))...)
		d := dreadnoughtIn(c.snap)
		last := map[string]int{}
		texts := map[string]int{}
		for range seconds * 2 {
			for _, p := range c.pilots {
				if rng.IntN(20) == 0 {
					p.down = !p.down
				}
				if !p.down && rng.IntN(40) == 0 {
					fly(d, []float32{inFightAt, awayAt}[rng.IntN(2)], p)
				}
			}
			c.step(TickRate / 2)
			for _, p := range c.pilots {
				for _, h := range p.heard {
					if at, ok := last[p.id]; ok && h.at-at < CaptainPause {
						t.Errorf("seed %d: %s heard two lines %d ticks apart", seed, p.id, h.at-at)
					}
					last[p.id] = h.at
					near := int(h.GetNumber())
					if h.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_LEAVE {
						near = c.near(d)
					}
					checkTrue(t, seed, h, near)
					texts[h.text(t)]++
					said++
				}
				p.heard = nil
			}
		}
		if len(texts) < 4 {
			t.Errorf("seed %d: only %v in %d s, want the lines to vary", seed, texts, seconds)
		}
	}
	if said < 12*10 {
		t.Errorf("%d lines heard in all, want the captains to talk", said)
	}
}

// twoBosses is a hub with the Battlecruiser and, 500 px above it, the Kla'ed
// Dreadnought with share of its health.
func twoBosses(share float64) []HubOption {
	cleared := slices.DeleteFunc(ringOne(6), func(name string) bool { return name == "E3" })

	return []HubOption{
		WithClearedSectors(cleared),
		WithMap(&world.Map{
			Name:      "two",
			NoEvents:  true,
			Garrisons: noGarrisons(),
			Bosses:    []world.Boss{{Kind: world.Battlecruiser, Sector: "E3"}},
		}),
		WithDreadnought(sim.Klaed, share),
		WithDreadnoughtByCruiser(500),
	}
}

func TestCaptain_RemembersALonePlayerWhoCameBackFromHome(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name string
		away int
		want pb.CaptainMoment
	}{
		{"soon", CaptainPause, pb.CaptainMoment_CAPTAIN_MOMENT_AGAIN},
		{"much later", CaptainRemembers, pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN},
	} {
		c := newCrew(t, 1, siege()...)
		a := c.pilots[0]
		d := dreadnoughtIn(c.snap)
		fly(d, inFightAt, a)
		a.down = true
		c.step(1)
		if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN {
			t.Errorf("%s: heard %v the first time, want everyone down", tc.name, got)
		}
		a.down = false
		fly(d, awayAt, a)
		c.step(tc.away)
		c.silent(a)
		fly(d, inFightAt, a)
		c.step(1)
		a.down = true
		c.step(1)
		if got := c.one(a); got.GetMoment() != tc.want || got.GetPlayerName() != "name-a" {
			t.Errorf("%s: heard %v the second time, want %v", tc.name, got, tc.want)
		}
	}
}

func TestCaptain_RemembersWhoWentDownAfterAllWere(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 2, siege()...)
	a, b := c.pilots[0], c.pilots[1]
	d := dreadnoughtIn(c.snap)
	fly(d, inFightAt, a, b)
	a.down, b.down = true, true
	c.step(1)
	a.down, b.down = false, false
	fly(d, awayAt, a, b)
	c.step(CaptainPause)
	a.heard, b.heard = nil, nil
	fly(d, inFightAt, a, b)
	c.step(1)
	b.down = true
	c.step(1)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_AGAIN ||
		got.GetPlayerName() != "name-b" {
		t.Errorf("heard %v, want b down again", got)
	}
}

func TestCaptain_LastWordsComeRightAfterAnotherLine(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, twoBosses(0.01)...)
	a := c.pilots[0]
	d, b := dreadnoughtIn(c.snap), cruiserIn(c.snap)
	fly(b, 100, a)
	c.step(CaptainSettle + 1)
	// One captain talks; the other waits for the player's pause.
	c.one(a)
	for _, e := range []*enemy{b, d} {
		damageOf(a, e, sim.DreadnoughtShield+sim.BattlecruiserShield+int(b.GetMaxHp()))
		c.step(1)
		if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_FALL ||
			got.GetEnemyId() != e.GetEnemyId() {
			t.Errorf("heard %v, want the last words on %v", got, e.GetKind())
		}
	}
}

func TestCaptain_OfTwoBossesTheNearestTalksAboutWhoGoesDown(t *testing.T) {
	t.Parallel()

	for _, kind := range []pb.EnemyKind{
		pb.EnemyKind_ENEMY_KIND_DREADNOUGHT,
		pb.EnemyKind_ENEMY_KIND_BATTLECRUISER,
	} {
		c := newCrew(t, 1, twoBosses(1)...)
		e := cruiserIn(c.snap)
		if kind == pb.EnemyKind_ENEMY_KIND_DREADNOUGHT {
			e = dreadnoughtIn(c.snap)
		}
		a := c.pilots[0]
		fly(e, 100, a)
		a.down = true
		c.step(1)
		if got := c.one(a); got.GetKind() != kind {
			t.Errorf("heard %v beside %v, want the nearest one's captain", got, kind)
		}
	}
}

func TestCaptain_TheBattlecruisersComplainsWhenItIsLow(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, twoBosses(1)...)
	a := c.pilots[0]
	b := cruiserIn(c.snap)
	// Out of the Dreadnought's reach.
	fly(b, inFightAt, a)
	damageOf(a, b, sim.BattlecruiserShield+int(b.GetMaxHp())*4/5)
	c.step(CaptainSettle + 1)
	c.one(a)
	c.step(CaptainPause)
	if got := c.one(a); got.GetMoment() != pb.CaptainMoment_CAPTAIN_MOMENT_LOW ||
		got.GetKind() != pb.EnemyKind_ENEMY_KIND_BATTLECRUISER || !got.GetLow() {
		t.Errorf("heard %v, want the Battlecruiser's captain complain", got)
	}
}

func TestCaptain_ABossWithMoreThanAQuarterLeftIsNotLow(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, siege(WithDreadnought(sim.Klaed, 0.3))...)
	a := c.pilots[0]
	fly(dreadnoughtIn(c.snap), inFightAt, a)
	c.step(CaptainSettle + 1)
	if got := c.one(a); got.GetLow() {
		t.Errorf("greeting %v, want a boss that isn't low", got)
	}
	c.step(CaptainPause + 1)
	c.silent(a)
}

func TestCaptain_WhoCannotBeGreetedHearsNothing(t *testing.T) {
	t.Parallel()

	t.Run("no goodbye without a greeting", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 1, siege()...)
		a := c.pilots[0]
		d := dreadnoughtIn(c.snap)
		fly(d, inFightAt, a)
		c.step(CaptainSettle - 1)
		fly(d, awayAt, a)
		c.step(2 * CaptainSettle)
		c.silent(a)
	})
	t.Run("no greeting for a ship that is down", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 1, siege()...)
		a := c.pilots[0]
		d := dreadnoughtIn(c.snap)
		fly(d, awayAt, a)
		a.down = true
		c.step(1)
		fly(d, inFightAt, a)
		c.step(2 * CaptainSettle)
		c.silent(a)
	})
}

func TestCaptain_SaysGoodbyeOnlyToWhoJustFlewOff(t *testing.T) {
	t.Parallel()

	t.Run("not to who went down", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 2, siege()...)
		a, b := c.pilots[0], c.pilots[1]
		d := dreadnoughtIn(c.snap)
		fly(d, inFightAt, a, b)
		c.step(CaptainSettle + CaptainPause + 1)
		b.down = true
		c.step(CaptainPause - CaptainSettle)
		a.heard, b.heard = nil, nil
		fly(d, awayAt, a, b)
		b.down = false
		c.step(CaptainSettle + 1)
		c.silent(b)
		if got := c.one(a); got.GetNumber() != 1 {
			t.Errorf("heard %v, want goodbye to one ship", got)
		}
	})
	t.Run("not to who left long ago", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 2, siege()...)
		a, b := c.pilots[0], c.pilots[1]
		d := dreadnoughtIn(c.snap)
		fly(d, inFightAt, a, b)
		c.step(CaptainSettle + 1)
		a.heard, b.heard = nil, nil
		fly(d, awayAt, b)
		c.step(CaptainPause)
		fly(d, awayAt, a)
		c.step(CaptainSettle + 1)
		c.silent(b)
		if got := c.one(a); got.GetNumber() != 1 {
			t.Errorf("heard %v, want goodbye to one ship", got)
		}
	})
}

func TestCaptain_PausesEachAlone(t *testing.T) {
	t.Parallel()

	t.Run("one captain, for another player", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 2, siege()...)
		a, b := c.pilots[0], c.pilots[1]
		d := dreadnoughtIn(c.snap)
		fly(d, inFightAt, a)
		fly(d, awayAt, b)
		c.step(CaptainSettle + 1)
		c.one(a)
		fly(d, awayAt, a)
		fly(d, inFightAt, b)
		b.down = true
		c.step(1)
		c.silent(b)
	})
	t.Run("one player, for another captain", func(t *testing.T) {
		t.Parallel()
		c := newCrew(t, 1, twoBosses(1)...)
		a := c.pilots[0]
		b, d := cruiserIn(c.snap), dreadnoughtIn(c.snap)
		fly(b, 100, a)
		c.step(CaptainSettle + 1)
		first := c.one(a)
		other := b
		if first.GetEnemyId() == b.GetEnemyId() {
			other = d
		}
		fly(other, 100, a)
		a.down = true
		c.step(1)
		c.silent(a)
	})
}

func TestCaptain_SaysEveryLineOnceBeforeOneComesAgainAndNoneTwiceInARow(t *testing.T) {
	t.Parallel()

	const lines, rounds = 5, 4
	for seed := range uint64(20) {
		said := CaptainLines(seed, captains.Fall, lines*rounds)
		for round := range rounds {
			seen := map[int]bool{}
			for _, line := range said[round*lines : (round+1)*lines] {
				seen[line] = true
			}
			if len(seen) != lines {
				t.Errorf("seed %d: lines %v, want each of %d once a round", seed, said, lines)
			}
		}
		for i := range said[1:] {
			if said[i] == said[i+1] {
				t.Errorf("seed %d: lines %v, want none twice in a row", seed, said)
			}
		}
	}
}

func TestCaptain_TheLinesAboutTheTraitorSayWhoItIs(t *testing.T) {
	t.Parallel()

	records := captains.Assign(seededRand(3), nil, nil)
	const traitor = captains.ID(2)
	sector, _ := sim.ParseSector("E2")
	for i := range records {
		if records[i].ID == traitor {
			records[i].Post = captains.FrigatePost(sector)
		}
	}
	about := 0
	for seed := range uint64(20) {
		c := newCrew(t, 1, siege(WithSeed(seed), WithCaptains(records))...)
		a := c.pilots[0]
		fly(dreadnoughtIn(c.snap), inFightAt, a)
		c.step(CaptainSettle + 1)
		got := c.one(a)
		if captains.ID(got.GetTraitor()) != traitor {
			t.Errorf("seed %d: heard %v, want the traitor in it, %d", seed, got, traitor)
		}
		if strings.Contains(got.text(t), captains.TraitorPlace) {
			about++
		}
	}
	if about == 0 {
		t.Error("no greeting in 20 fights was about the traitor")
	}
}

func TestCaptain_EachCaptainRemembersOnlyTheirOwn(t *testing.T) {
	t.Parallel()

	c := newCrew(t, 1, twoBosses(1)...)
	a := c.pilots[0]
	for _, tc := range []struct {
		boss func(*snapshot) *enemy
		want pb.CaptainMoment
	}{
		{cruiserIn, pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN},
		{dreadnoughtIn, pb.CaptainMoment_CAPTAIN_MOMENT_ALL_DOWN},
		{cruiserIn, pb.CaptainMoment_CAPTAIN_MOMENT_AGAIN},
	} {
		boss := tc.boss(c.snap)
		fly(boss, 100, a)
		a.down = true
		c.step(1)
		if got := c.one(a); got.GetEnemyId() != boss.GetEnemyId() || got.GetMoment() != tc.want {
			t.Errorf("heard %v by the %v, want %v", got, boss.GetKind(), tc.want)
		}
		a.down = false
		fly(boss, 3*awayAt, a)
		c.step(CaptainPause + CaptainSettle)
		a.heard = nil
	}
}
