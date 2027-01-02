package captains_test

import (
	"regexp"
	"testing"

	. "github.com/starquake/voidmarch/internal/game/captains"
	"github.com/starquake/voidmarch/internal/sim"
)

// fitting counts the lines of fleet at m that are true with f.
func fitting(fleet sim.EnemyFaction, m Moment, f Facts) int {
	n := 0
	for _, l := range Lines(fleet, m) {
		if l.Fits(f) {
			n++
		}
	}

	return n
}

func TestLines_EveryFleetHasFourOrMoreForEveryMomentAndCrowd(t *testing.T) {
	t.Parallel()

	const enough = 4
	for _, fleet := range sim.EnemyFactions() {
		for _, m := range Moments() {
			for _, number := range []int{1, 2, 3, 16} {
				f := Facts{Number: number}
				if m == Down || m == Again {
					f.Name = "Mo"
				}
				if got := fitting(fleet, m, f); got < enough {
					t.Errorf("%s has %d lines for moment %d with %d near, want %d or more",
						fleet, got, m, number, enough)
				}
			}
		}
	}
}

func TestLines_TheKlaedAndTheNairanTalkAboutTheTraitor(t *testing.T) {
	t.Parallel()

	for fleet, want := range map[sim.EnemyFaction]int{sim.Klaed: 3, sim.Nairan: 3, sim.Nautolan: 0} {
		without := fitting(fleet, Enter, Facts{Number: 1})
		with := fitting(fleet, Enter, Facts{Number: 1, Traitor: 3})
		if got := with - without; got != want {
			t.Errorf("%s has %d lines about the traitor, want %d", fleet, got, want)
		}
	}
}

func TestLines_ReadAsPlainTextWithKnownPlaces(t *testing.T) {
	t.Parallel()

	// 70 characters are two rows of the captain's box on a phone.
	const longest = 70
	place := regexp.MustCompile(`\{[^}]*\}`)
	digits := regexp.MustCompile(`[0-9<>&]`)
	all := regexp.MustCompile(`(?i)\ball \{number\}`)
	known := map[string]bool{
		NumberPlace:  true,
		NamePlace:    true,
		DownsPlace:   true,
		TraitorPlace: true,
	}
	for _, fleet := range sim.EnemyFactions() {
		seen := map[string]bool{}
		for _, m := range Moments() {
			for _, l := range Lines(fleet, m) {
				for _, p := range place.FindAllString(l.Text, -1) {
					if !known[p] {
						t.Errorf("%q has the unknown place %s", l.Text, p)
					}
				}
				if all.MatchString(l.Text) {
					t.Errorf("%q says all of a number, which two are not", l.Text)
				}
				if digits.MatchString(l.Text) || len(l.Text) > longest || seen[l.Text] {
					t.Errorf(
						"%q has a made-up number or a sign, is over %d characters, or is there twice",
						l.Text,
						longest,
					)
				}
				seen[l.Text] = true
			}
		}
	}
}

func TestLine_FitsOnlyWhatIsTrue(t *testing.T) {
	t.Parallel()

	for _, tc := range []struct {
		name  string
		line  Line
		facts Facts
		want  bool
	}{
		{"a group line for two", Line{"All down!", Group}, Facts{Number: 2}, true},
		{"a group line alone", Line{"All down!", Group}, Facts{Number: 1}, false},
		{"an alone line alone", Line{"Just you?", Alone}, Facts{Number: 1}, true},
		{"an alone line for two", Line{"Just you?", Alone}, Facts{Number: 2}, false},
		{"a number for two", Line{"{number}!", Anyone}, Facts{Number: 2}, true},
		{"a number alone", Line{"{number}!", Anyone}, Facts{Number: 1}, false},
		{"a name", Line{"{name}!", Anyone}, Facts{Number: 1, Name: "Mo"}, true},
		{"a name of nobody", Line{"{name}!", Anyone}, Facts{Number: 1}, false},
		{"two ships shot down", Line{"{downs}!", Anyone}, Facts{Number: 1, Downs: 2}, true},
		{"one ship shot down", Line{"{downs}!", Anyone}, Facts{Number: 1, Downs: 1}, false},
		{"a traitor", Line{"{traitor}!", Anyone}, Facts{Number: 1, Traitor: 2}, true},
		{"no traitor", Line{"{traitor}!", Anyone}, Facts{Number: 1}, false},
	} {
		if got := tc.line.Fits(tc.facts); got != tc.want {
			t.Errorf("%s: Fits() = %t, want %t", tc.name, got, tc.want)
		}
	}
}
