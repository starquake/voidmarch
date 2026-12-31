package game_test

import (
	"slices"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// zapperLoadout is the default loadout with the zapper fitted.
var zapperLoadout = &pb.Loadout{
	Weapon: pb.Weapon_WEAPON_ZAPPER,
	Engine: pb.Engine_ENGINE_BASE,
	Shield: pb.Shield_SHIELD_FRONT,
}

// megaZapper owns the default parts plain, and the zapper at Mega.
func megaZapper() sim.Unlocks {
	u := sim.DefaultUnlocks()
	u[sim.Part(sim.WeaponZapper)] = sim.TierMega

	return u
}

// zapperShip is a ship report at (x, y) with the zapper fitted, hit damage times.
func zapperShip(x, y float32, damage uint32) *pb.ClientMessage {
	return &pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{
		X: x, Y: y, Damage: damage, Loadout: zapperLoadout,
	}}}
}

// goDown has s's ship fly at (x, y), then go down there.
func goDown(s *Session, x, y float32) {
	s.Send(zapperShip(x, y, 0))
	s.Send(zapperShip(x, y, sim.MaxDamage))
}

// unlockSaves collects the hub's unlock saves as "player part tier".
type unlockSaves chan string

func (u unlockSaves) save(player string, part sim.Part, tier sim.Tier) {
	u <- player + " " + string(part) + " " + tier.Name()
}

// next is the next save, failing if none comes.
func (u unlockSaves) next(t *testing.T) string {
	t.Helper()

	select {
	case got := <-u:
		return got
	case <-time.After(2 * time.Second):
		t.Fatal("no unlock was saved")

		return ""
	}
}

// droppedSince ticks the hub once, so it has handled what was sent, and
// returns the pickups s was told dropped.
func droppedSince(t *testing.T, s *Session, tick func(int)) []*pb.PickupDropped {
	t.Helper()

	tick(1)
	var out []*pb.PickupDropped
	for {
		select {
		case msg, ok := <-s.Out:
			if !ok {
				return out
			}
			if d := clientOf(s).message(t, msg).GetPickupDropped(); d != nil {
				out = append(out, d)
			}
		default:
			return out
		}
	}
}

// tierOf is the tier of part among unlocks, -1 if not owned.
func tierOf(unlocks []*pb.Unlock, part sim.Part) int {
	for _, u := range unlocks {
		if partOf(u.GetPart()) == part {
			return int(u.GetTier())
		}
	}

	return -1
}

func TestDroppedParts_GoingDownDropsAPartOneTierLower(t *testing.T) {
	t.Parallel()

	saves := make(unlockSaves, 8)
	hub, tick := testHub(t, WithSaveUnlock(saves.save))
	a, welcome := joinWith(t, hub, "a", megaZapper())
	b, _ := join(t, hub, "b")

	goDown(a, 300, 400)
	got := droppedSince(t, b, tick)
	if len(got) != 1 {
		t.Fatalf("b was told of %d dropped parts, want 1", len(got))
	}
	d := got[0]
	if partOf(d.GetPart()) != sim.Part(sim.WeaponZapper) || d.GetTier() != uint32(sim.TierMega) {
		t.Errorf(
			"dropped %v at tier %d, want the zapper going back at Mega",
			d.GetPart(),
			d.GetTier(),
		)
	}
	if d.GetOwnerId() != "a" || d.GetOwnerName() != "name-a" ||
		d.GetOwnerColor() != welcome.GetColor() {
		t.Errorf(
			"owner = %q %q %06x, want a, name-a, %06x",
			d.GetOwnerId(), d.GetOwnerName(), d.GetOwnerColor(), welcome.GetColor(),
		)
	}
	// a faces right, and lands its part behind it.
	if want := float32(300 - sim.DroppedPartSpacing); d.GetX() != want || d.GetY() != 400 {
		t.Errorf(
			"dropped at (%v, %v), want behind where a went down, (%v, 400)",
			d.GetX(),
			d.GetY(),
			want,
		)
	}
	lifetime := uint32(sim.DroppedPartLifetime * TickRate)
	if got := d.GetGoneTick() - d.GetTick(); got != lifetime {
		t.Errorf("it lasts %d ticks, want %d", got, lifetime)
	}
	if got, want := saves.next(t), "a zapper Super"; got != want {
		t.Errorf("saved %q, want %q: one tier lower at once", got, want)
	}

	// A reconnect has it one tier lower, and the part still lying there.
	_, again := joinWith(t, hub, "a", megaZapper())
	if got := tierOf(again.GetUnlocks(), sim.Part(sim.WeaponZapper)); got != int(sim.TierSuper) {
		t.Errorf("zapper tier after a reconnect = %d, want Super", got)
	}
	if got := again.GetPickups(); len(got) != 1 || got[0].GetOwnerId() != "a" ||
		got[0].GetTier() != uint32(sim.TierMega) {
		t.Errorf("welcome pickups = %v, want a's zapper going back at Mega", got)
	}
}

func TestDroppedParts_OneAtATime(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	u := megaZapper()
	u[sim.Part(sim.EngineBase)] = sim.TierHyper
	a, _ := joinWith(t, hub, "a", u)
	goDown(a, 0, 400)
	if got := droppedSince(t, a, tick); len(got) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(got))
	}

	// Down again while it's still there: nothing more drops.
	goDown(a, 0, 400)
	if got := droppedSince(t, a, tick); len(got) != 0 {
		t.Errorf("a second fall dropped %v, want nothing while the first part lies there", got)
	}
}

func TestDroppedParts_PlainPartsDropNothing(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := join(t, hub, "a")
	goDown(a, 0, 400)
	if got := droppedSince(t, a, tick); len(got) != 0 {
		t.Errorf("a ship with plain parts dropped %v, want nothing", got)
	}
}

func TestDroppedParts_TheOwnerOrASquadmateBringsItBack(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name, saver string
	}{
		{"the owner", "a"},
		{"a squadmate", "b"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			saves := make(unlockSaves, 8)
			hub, tick := testHub(t, WithSaveUnlock(saves.save))
			a, _ := joinWith(t, hub, "a", megaZapper())
			b, _ := join(t, hub, "b")
			stranger, _ := join(t, hub, "c")
			squadron := chooseAndWait(t, a, "").GetName()
			chooseAndWait(t, b, squadron)
			chooseAndWait(t, stranger, "")

			goDown(a, 0, 400)
			dropped := droppedSince(t, a, tick)
			if len(dropped) != 1 {
				t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
			}
			id := dropped[0].GetId()
			saver := map[string]*Session{"a": a, "b": b}[tc.saver]
			// Someone outside the squadron can't take it.
			stranger.Send(collect(id))
			saver.Send(collect(id))

			taken := nextPickupTaken(t, a)
			if taken.GetId() != id || taken.GetPlayerId() != tc.saver {
				t.Errorf(
					"pickup %d taken by %q, want %d by %q",
					taken.GetId(),
					taken.GetPlayerId(),
					id,
					tc.saver,
				)
			}
			gains := taken.GetGains()
			if len(gains) != 1 || gains[0].GetPlayerId() != "a" ||
				partOf(gains[0].GetUnlock().GetPart()) != sim.Part(sim.WeaponZapper) ||
				gains[0].GetUnlock().GetTier() != uint32(sim.TierMega) {
				t.Errorf("gains = %v, want a's zapper back at Mega", gains)
			}
			for _, want := range []string{"a zapper Super", "a zapper Mega"} {
				if got := saves.next(t); got != want {
					t.Errorf("saved %q, want %q", got, want)
				}
			}
		})
	}
}

func TestDroppedParts_BroughtBackRisesFromTheTierTheOwnerHasThen(t *testing.T) {
	t.Parallel()

	zapper := sim.Part(sim.WeaponZapper)
	for _, tc := range []struct {
		name       string
		start, end sim.Tier
	}{
		{"a tier gained meanwhile stays", sim.TierMega, sim.TierHyper},
		{"Hyper stays Hyper", sim.TierHyper, sim.TierHyper},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			hub, tick := testHub(t, WithEnemyAt(0, 200), WithDropChance(1))
			owned := sim.DefaultUnlocks()
			owned[zapper] = tc.start
			a, _ := joinWith(t, hub, "a", owned)
			// b can raise only the zapper, so b's kill drops one.
			nearlyAll := hyperEverything()
			nearlyAll[zapper] = sim.TierPlain
			b, _ := joinWith(t, hub, "b", nearlyAll)
			squadron := chooseAndWait(t, a, "").GetName()
			chooseAndWait(t, b, squadron)

			// a goes down far from the enemy, a tier lower.
			goDown(a, 0, -1500)
			dropped := droppedSince(t, b, tick)
			if len(dropped) != 1 {
				t.Fatalf("b was told of %d dropped parts, want 1", len(dropped))
			}

			// Meanwhile b collects a kill's zapper, which raises a's too.
			b.Send(state(0, 180))
			kill := killEnemy(t, b)
			if got := partOf(kill.GetPart()); got != zapper {
				t.Fatalf("the kill dropped %q, want the zapper", got)
			}
			b.Send(collect(kill.GetId()))
			if got := gainOf(nextPickupTaken(t, a), "a"); got != tc.start {
				t.Errorf("a's zapper after the kill's = %v, want %v", got.Name(), tc.start.Name())
			}

			b.Send(collect(dropped[0].GetId()))
			if got := gainOf(nextPickupTaken(t, a), "a"); got != tc.end {
				t.Errorf("a's zapper brought back = %v, want %v", got.Name(), tc.end.Name())
			}
		})
	}
}

// gainOf is the tier taken gives player, -1 for none.
func gainOf(taken *pb.PickupTaken, player string) sim.Tier {
	for _, g := range taken.GetGains() {
		if g.GetPlayerId() == player {
			return sim.Tier(g.GetUnlock().GetTier())
		}
	}

	return -1
}

func TestDroppedParts_TheOwnersSquadronNowCounts(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinWith(t, hub, "a", megaZapper())
	oldMate, _ := join(t, hub, "b")
	newMate, _ := join(t, hub, "c")
	first := chooseAndWait(t, a, "").GetName()
	chooseAndWait(t, oldMate, first)
	second := chooseAndWait(t, newMate, "").GetName()
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}

	// Down, a moves to the other squadron.
	chooseAndWait(t, a, second)
	oldMate.Send(collect(dropped[0].GetId()))
	newMate.Send(collect(dropped[0].GetId()))
	if got := nextPickupTaken(t, a).GetPlayerId(); got != "c" {
		t.Errorf("taken by %q, want c, in the squadron a is in now", got)
	}
}

func TestDroppedParts_APlayerWhoLeftKeepsTheSquadronTheyWereIn(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinWith(t, hub, "a", megaZapper())
	oldMate, _ := join(t, hub, "b")
	newMate, _ := join(t, hub, "c")
	first := chooseAndWait(t, a, "").GetName()
	chooseAndWait(t, oldMate, first)
	second := chooseAndWait(t, newMate, "").GetName()
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}

	// Down, a moves to the other squadron, then leaves the game.
	chooseAndWait(t, a, second)
	a.Leave()
	tick(1)
	oldMate.Send(collect(dropped[0].GetId()))
	newMate.Send(collect(dropped[0].GetId()))
	if got := nextPickupTaken(t, newMate).GetPlayerId(); got != "c" {
		t.Errorf("taken by %q, want c, in the squadron a left from", got)
	}
}

func TestDroppedParts_ASquadronNameUsedAgainIsNotTheOwners(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinWith(t, hub, "a", megaZapper())
	b, _ := join(t, hub, "b")
	squadron := chooseAndWait(t, a, "").GetName()
	chooseAndWait(t, b, squadron)
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}

	// Both leave, so the squadron is gone, and a stranger's new one gets its name.
	a.Leave()
	b.Leave()
	tick(1)
	stranger, w := join(t, hub, "c")
	if got := w.GetPickups(); len(got) != 1 || got[0].GetOwnerSquadron() != "" {
		t.Errorf("welcome pickups = %v, want a's part with no squadron kept", got)
	}
	if got := chooseAndWait(t, stranger, "").GetName(); got != squadron {
		t.Fatalf("the new squadron is %q, want %q again", got, squadron)
	}
	stranger.Send(collect(dropped[0].GetId()))
	a, _ = joinWith(t, hub, "a", megaZapper())
	a.Send(collect(dropped[0].GetId()))
	if got := nextPickupTaken(t, a).GetPlayerId(); got != "a" {
		t.Errorf("taken by %q, want a: c's squadron only has the name of a's", got)
	}
}

func TestDroppedParts_AnOwnerWhoRejoinsKeepsTheirSquadronUntilTheyPick(t *testing.T) {
	t.Parallel()

	// then runs after a reloads, in no squadron, and returns who tries to
	// take the part, and a's session.
	type then func(t *testing.T, hub *Hub, tick func(int), a, b *Session, squadron string) (*Session, *Session)
	for _, tc := range []struct {
		name string
		then then
		want string
	}{
		{
			"before a picks, b still can",
			func(_ *testing.T, _ *Hub, _ func(int), a, b *Session, _ string) (*Session, *Session) {
				return b, a
			},
			"b",
		},
		{
			"a picks the same squadron",
			func(t *testing.T, _ *Hub, _ func(int), a, b *Session, squadron string) (*Session, *Session) {
				t.Helper()
				chooseAndWait(t, a, squadron)

				return b, a
			},
			"b",
		},
		{
			"a picks another squadron",
			func(t *testing.T, _ *Hub, _ func(int), a, b *Session, _ string) (*Session, *Session) {
				t.Helper()
				chooseAndWait(t, a, "")

				return b, a
			},
			"a",
		},
		{
			"a reloads again before picking",
			func(t *testing.T, hub *Hub, tick func(int), a, b *Session, _ string) (*Session, *Session) {
				t.Helper()
				a.Leave()
				tick(1)
				again, _ := joinWith(t, hub, "a", megaZapper())

				return b, again
			},
			"b",
		},
		{
			"the squadron empties and a stranger's gets its name",
			func(t *testing.T, hub *Hub, tick func(int), a, b *Session, squadron string) (*Session, *Session) {
				t.Helper()
				b.Leave()
				tick(1)
				stranger, _ := join(t, hub, "c")
				if got := chooseAndWait(t, stranger, "").GetName(); got != squadron {
					t.Fatalf("the new squadron is %q, want %q again", got, squadron)
				}

				return stranger, a
			},
			"a",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			hub, tick := testHub(t)
			a, _ := joinWith(t, hub, "a", megaZapper())
			b, _ := join(t, hub, "b")
			squadron := chooseAndWait(t, a, "").GetName()
			chooseAndWait(t, b, squadron)
			goDown(a, 0, 400)
			dropped := droppedSince(t, b, tick)
			if len(dropped) != 1 {
				t.Fatalf("b was told of %d dropped parts, want 1", len(dropped))
			}

			// a reloads: the hub drops them, and they come back in no squadron.
			a.Leave()
			tick(1)
			a, _ = joinWith(t, hub, "a", megaZapper())
			taker, owner := tc.then(t, hub, tick, a, b, squadron)
			taker.Send(collect(dropped[0].GetId()))
			owner.Send(collect(dropped[0].GetId()))
			if got := nextPickupTaken(t, owner).GetPlayerId(); got != tc.want {
				t.Errorf("taken by %q, want %q", got, tc.want)
			}
		})
	}
}

func TestDroppedParts_PlayersWithNoSquadronSaveOnlyTheirOwn(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinWith(t, hub, "a", megaZapper())
	b, _ := join(t, hub, "b")
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}

	b.Send(collect(dropped[0].GetId()))
	a.Send(collect(dropped[0].GetId()))
	if got := nextPickupTaken(t, b).GetPlayerId(); got != "a" {
		t.Errorf("taken by %q, want a: b, in no squadron either, isn't a squadmate", got)
	}
}

func TestDroppedParts_TimeUpCostsATier(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t)
	a, _ := joinWith(t, hub, "a", megaZapper())
	goDown(a, 0, 400)
	dropped := droppedSince(t, a, tick)
	if len(dropped) != 1 {
		t.Fatalf("a was told of %d dropped parts, want 1", len(dropped))
	}

	// a stays down, and keeps talking, so the hub keeps them.
	stepEach(
		t,
		tick,
		int(dropped[0].GetGoneTick()-dropped[0].GetTick()),
		[]*Session{a},
		func(int) *pb.ClientMessage {
			return zapperShip(0, 400, sim.MaxDamage)
		},
	)
	a.Send(collect(dropped[0].GetId()))
	_, w := join(t, hub, "b")
	if got := w.GetPickups(); len(got) != 0 {
		t.Errorf("welcome pickups = %v after the minute, want none", got)
	}

	// The tier stays lost, and the next fall can drop again.
	goDown(a, 0, 400)
	again := droppedSince(t, a, tick)
	if len(again) != 1 || again[0].GetTier() != uint32(sim.TierSuper) {
		t.Errorf("the next fall dropped %v, want the zapper going back at Super", again)
	}
}

func TestDroppedParts_ASquadmateSavesItForAPlayerWhoLeft(t *testing.T) {
	t.Parallel()

	saves := make(unlockSaves, 8)
	hub, tick := testHub(t, WithSaveUnlock(saves.save))
	a, _ := joinWith(t, hub, "a", megaZapper())
	b, _ := join(t, hub, "b")
	squadron := chooseAndWait(t, a, "").GetName()
	chooseAndWait(t, b, squadron)
	goDown(a, 0, 400)
	dropped := droppedSince(t, b, tick)
	if len(dropped) != 1 {
		t.Fatalf("b was told of %d dropped parts, want 1", len(dropped))
	}
	a.Leave()
	tick(1)

	b.Send(collect(dropped[0].GetId()))
	taken := nextPickupTaken(t, b)
	if gains := taken.GetGains(); len(gains) != 1 || gains[0].GetPlayerId() != "a" {
		t.Errorf("gains = %v, want a's zapper back", gains)
	}
	// The record read at connect is older than the hub's copy.
	_, w := joinWith(t, hub, "a", sim.DefaultUnlocks())
	if got := tierOf(w.GetUnlocks(), sim.Part(sim.WeaponZapper)); got != int(sim.TierMega) {
		t.Errorf("zapper tier on rejoining = %d, want Mega, saved by b", got)
	}
	for _, want := range []string{"a zapper Super", "a zapper Mega"} {
		if got := saves.next(t); got != want {
			t.Errorf("saved %q, want %q", got, want)
		}
	}
}

func TestDroppedParts_GoBackWhenTheHubStops(t *testing.T) {
	t.Parallel()

	saves := make(unlockSaves, 8)
	hub, tick, stop := stoppableHub(t, WithSaveUnlock(saves.save))
	a, _ := joinWith(t, hub, "a", megaZapper())
	b, _ := joinWith(t, hub, "b", megaZapper())
	goDown(a, 0, 400)
	goDown(b, 0, -400)
	tick(1)
	// b's minute runs on after they leave.
	b.Leave()
	tick(1)
	stop()

	got := make([]string, 0, 4)
	for range 4 {
		got = append(got, saves.next(t))
	}
	slices.Sort(got)
	want := []string{"a zapper Mega", "a zapper Super", "b zapper Mega", "b zapper Super"}
	if !slices.Equal(got, want) {
		t.Errorf("saved %v, want %v: both parts back when the hub stops", got, want)
	}
}

func TestDroppedParts_ADevelopmentServerRaisesTheFittedWeapon(t *testing.T) {
	t.Parallel()

	raise := &pb.ClientMessage{
		Kind: &pb.ClientMessage_DevRaiseWeapon{DevRaiseWeapon: &pb.DevRaiseWeapon{}},
	}
	saves := make(unlockSaves, 8)
	dev, _ := testHub(t, WithDevelopment(), WithSaveUnlock(saves.save))
	u := sim.DefaultUnlocks()
	u[sim.Part(sim.WeaponZapper)] = sim.TierHyper
	a, _ := joinWith(t, dev, "a", u)
	a.Send(raise) // no ship yet: nothing
	a.Send(state(0, 400))
	a.Send(raise)
	taken := nextPickupTaken(t, a)
	gains := taken.GetGains()
	if taken.GetId() != 0 || len(gains) != 1 ||
		partOf(gains[0].GetUnlock().GetPart()) != sim.Part(sim.WeaponAutoCannon) ||
		gains[0].GetUnlock().GetTier() != uint32(sim.TierSuper) {
		t.Errorf("taken = %v, want pickup 0 raising a's auto cannon to Super", taken)
	}
	if got, want := saves.next(t), "a autoCannon Super"; got != want {
		t.Errorf("saved %q, want %q", got, want)
	}
	// A weapon at Hyper goes no higher.
	a.Send(zapperShip(0, 400, 0))
	a.Send(raise)
	select {
	case got := <-saves:
		t.Errorf("saved %q for a Hyper weapon, want nothing", got)
	case <-time.After(100 * time.Millisecond):
	}

	prodSaves := make(unlockSaves, 8)
	prod, tick := testHub(t, WithSaveUnlock(prodSaves.save))
	b, _ := joinWith(t, prod, "b", sim.DefaultUnlocks())
	b.Send(state(0, 400))
	b.Send(raise)
	// Down with the auto cannon still fitted: a raised one would drop.
	b.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_State{State: &pb.ShipState{
		X: 0, Y: 400, Damage: sim.MaxDamage,
	}}})
	if got := droppedSince(t, b, tick); len(got) != 0 {
		t.Errorf("a production server raised the weapon: going down dropped %v", got)
	}
	select {
	case got := <-prodSaves:
		t.Errorf("a production server saved %q, want nothing", got)
	case <-time.After(100 * time.Millisecond):
	}
}
