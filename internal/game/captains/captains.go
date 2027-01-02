// Package captains has the bosses' captains (#417): who they are, which boss
// each commands in a season, and what they say. The server picks a line and
// the client shows its words, which cmd/simgen writes out for it.
package captains

import (
	"slices"

	"github.com/starquake/voidmarch/internal/sim"
)

// ID numbers a captain, from 1 as All lists them; 0 is no captain. It is on
// the wire and in the database, so a captain keeps their number.
type ID int

// Captain is one captain: their own fleet, name and title.
type Captain struct {
	ID    ID
	Fleet sim.EnemyFaction
	Name  string
	Title string
}

// All lists the captains, each at index ID-1.
func All() []Captain {
	all := []Captain{
		{Fleet: sim.Klaed, Name: "Ja'nokh Vi'zzar", Title: "Warlord of the First Ring"},
		{Fleet: sim.Klaed, Name: "Ba'rrak Wa'rmokh", Title: "Breaker of Shields"},
		{Fleet: sim.Klaed, Name: "E'rrok Gi'zrakh", Title: "Eater of Hulls"},
		{Fleet: sim.Klaed, Name: "Pi'thakh Kra'akh", Title: "Picker of Wrecks"},
		{Fleet: sim.Klaed, Name: "Sv'enn Ver'dinkh", Title: "Burner of a Hundred Ships"},
		{Fleet: sim.Klaed, Name: "Bo'bbokh Gra'vvak", Title: "Loudest Gun in the Fleet"},
		{Fleet: sim.Nairan, Name: "Yostan Naktiri", Title: "Ambassador of Bad News"},
		{Fleet: sim.Nairan, Name: "Thysian Damaran", Title: "Keeper of the Force Field"},
		{Fleet: sim.Nairan, Name: "Rhienar Sybaran", Title: "Your Host for This Defeat"},
		{Fleet: sim.Nairan, Name: "Abramar Balkiri", Title: "Collector of Derelicts"},
		{Fleet: sim.Nautolan, Name: "Ernosto Solun", Title: "Older Than the Void"},
		{
			Fleet: sim.Nautolan,
			Name:  "Olvero Wermulon",
			Title: "Survivor of Nine Wars, Bored by All",
		},
		{Fleet: sim.Nautolan, Name: "Tomolotan Schoonolan", Title: "Counter of Lost Pilots"},
		{Fleet: sim.Nautolan, Name: "Iddolan Havingul", Title: "Guard of the Last Ring, Again"},
		{Fleet: sim.Nautolan, Name: "Kaimo Tellun", Title: "Woken Up for This"},
	}
	for i := range all {
		all[i].ID = ID(i + 1)
	}

	return all
}

// Of returns the captain with id, and false for a number nobody has.
func Of(id ID) (Captain, bool) {
	all := All()
	if id < 1 || int(id) > len(all) {
		return Captain{}, false
	}

	return all[id-1], true
}

// Random draws numbers, as a [math/rand/v2.Rand] does.
type Random interface {
	IntN(n int) int
	Shuffle(n int, swap func(i, j int))
}

// Post is the ship a captain commands for a season.
type Post string

// BattlecruiserPost is the Battlecruiser.
const BattlecruiserPost Post = "battlecruiser"

// DreadnoughtPost is faction's Dreadnought, awake or on a raid.
func DreadnoughtPost(faction sim.EnemyFaction) Post {
	return Post("dreadnought:" + string(faction))
}

// FrigatePost is the Frigate that holds s.
func FrigatePost(s sim.Sector) Post {
	return Post("frigate:" + s.Name())
}

// Record is what is saved about a captain: their post this season, "" for
// none, whether they had a big boss in the current round of turns, and how
// many ships went down in their fights this season.
type Record struct {
	ID      ID
	Post    Post
	HadTurn bool
	Downs   int
}

// Assigned reports whether any of records has a post: the season's captains
// are picked.
func Assigned(records []Record) bool {
	return slices.ContainsFunc(records, func(r Record) bool { return r.Post != "" })
}

// Assign picks the season's captains, every captain once at most, given
// what is saved about them and the sectors with a Frigate (#417 decision 4).
// The big bosses go to the captains of their own fleet in turns; the
// Frigates get the names left in their fleet; and one Kla'ed captain who is
// still left takes a Nairan Frigate nobody has.
func Assign(rng Random, saved []Record, frigates []sim.Sector) []Record {
	all := All()
	out := make([]Record, len(all))
	for i, c := range all {
		out[i] = Record{ID: c.ID}
		for _, r := range saved {
			if r.ID == c.ID {
				out[i].HadTurn = r.HadTurn
			}
		}
	}

	left := map[sim.EnemyFaction][]*Record{}
	free := map[sim.EnemyFaction][]sim.Sector{}
	for _, s := range frigates {
		faction := sim.FactionOfRing(s.Ring())
		free[faction] = append(free[faction], s)
	}
	for _, faction := range sim.EnemyFactions() {
		var fleet []*Record
		for i := range out {
			if all[i].Fleet == faction {
				fleet = append(fleet, &out[i])
			}
		}
		left[faction] = takeTurns(rng, fleet, bigPosts(faction))
		left[faction], free[faction] = takeFrigates(rng, left[faction], free[faction])
	}
	if traitors := left[sim.Klaed]; len(traitors) > 0 {
		takeFrigates(rng, traitors[:1], free[sim.Nairan])
	}

	return out
}

// bigPosts are faction's big bosses.
func bigPosts(faction sim.EnemyFaction) []Post {
	posts := []Post{DreadnoughtPost(faction)}
	if faction == sim.Klaed {
		posts = append(posts, BattlecruiserPost)
	}

	return posts
}

// takeTurns gives posts to captains of fleet who didn't have a turn yet,
// starting a new round once everyone has, and returns those left without.
func takeTurns(rng Random, fleet []*Record, posts []Post) []*Record {
	left := slices.Clone(fleet)
	rng.Shuffle(len(left), func(i, j int) { left[i], left[j] = left[j], left[i] })
	for _, post := range posts {
		next := slices.IndexFunc(left, func(r *Record) bool { return !r.HadTurn })
		if next < 0 {
			for _, r := range fleet {
				r.HadTurn = false
			}
			next = 0
		}
		left[next].Post, left[next].HadTurn = post, true
		left = slices.Delete(left, next, next+1)
	}

	return left
}

// takeFrigates gives the Frigates in sectors to captains until either runs
// out, and returns what is left of both.
func takeFrigates(
	rng Random,
	captains []*Record,
	sectors []sim.Sector,
) ([]*Record, []sim.Sector) {
	sectors = slices.Clone(sectors)
	rng.Shuffle(len(sectors), func(i, j int) { sectors[i], sectors[j] = sectors[j], sectors[i] })
	n := min(len(captains), len(sectors))
	for i := range n {
		captains[i].Post = FrigatePost(sectors[i])
	}

	return captains[n:], sectors[n:]
}

// Traitor is the Kla'ed captain who commands a Nairan Frigate in records, 0
// for none.
func Traitor(records []Record) ID {
	for _, r := range records {
		c, ok := Of(r.ID)
		if !ok || c.Fleet != sim.Klaed {
			continue
		}
		for _, s := range sim.Sectors() {
			if r.Post == FrigatePost(s) && sim.FactionOfRing(s.Ring()) == sim.Nairan {
				return r.ID
			}
		}
	}

	return 0
}
