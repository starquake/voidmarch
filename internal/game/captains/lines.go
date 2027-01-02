package captains

import (
	"strings"

	"github.com/starquake/voidmarch/internal/sim"
)

// Moment is when a captain talks (#417).
type Moment int

// The moments, numbered as the wire's CaptainMoment.
const (
	// Enter is a fight that starts.
	Enter Moment = iota + 1
	// Down is a ship that goes down, and Again one that already did in the
	// last 10 minutes, in this fight or an earlier one with this captain.
	Down
	Again
	// AllDown is the last ship near that goes down.
	AllDown
	// Leave is everyone flying out of the fight.
	Leave
	// Low is a boss with little health left, and Fall a boss destroyed.
	Low
	Fall
)

// Moments lists the moments in order.
func Moments() []Moment {
	return []Moment{Enter, Down, Again, AllDown, Leave, Low, Fall}
}

// Crowd is how many ships a line is for.
type Crowd int

// The crowds: any number, one ship alone, or two and more.
const (
	Anyone Crowd = iota
	Alone
	Group
)

// Line is one line: its text, with places the client fills in, and the
// number of ships it is for.
type Line struct {
	Text string
	For  Crowd
}

// The places in a line that the client fills in: how many ships are near, a
// player's name, how many ships this captain shot down this season, and the
// name of the Kla'ed captain who switched sides.
const (
	NumberPlace  = "{number}"
	NamePlace    = "{name}"
	DownsPlace   = "{downs}"
	TraitorPlace = "{traitor}"
)

// Facts are what is true when a captain talks.
type Facts struct {
	Number  int
	Name    string
	Downs   int
	Traitor ID
}

// group is the fewest ships a line can talk about as many.
const group = 2

// Fits reports whether l is true with f: a line never has a place with
// nothing to put in it, and its numbers read as more than one.
func (l Line) Fits(f Facts) bool {
	switch l.For {
	case Alone:
		if f.Number != 1 {
			return false
		}
	case Group:
		if f.Number < group {
			return false
		}
	case Anyone:
		fallthrough
	default:
	}

	return (f.Number >= group || !strings.Contains(l.Text, NumberPlace)) &&
		(f.Name != "" || !strings.Contains(l.Text, NamePlace)) &&
		(f.Downs >= group || !strings.Contains(l.Text, DownsPlace)) &&
		(f.Traitor != 0 || !strings.Contains(l.Text, TraitorPlace))
}

// Lines are what fleet's captains say at m. A line's index is its number on
// the wire.
func Lines(fleet sim.EnemyFaction, m Moment) []Line {
	switch fleet {
	case sim.Nairan:
		return nairanLines()[m]
	case sim.Nautolan:
		return nautolanLines()[m]
	case sim.Klaed:
		fallthrough
	default:
		return klaedLines()[m]
	}
}

// klaedLines are the Kla'ed's: loud bullies.
//
//nolint:dupl // the same shape, other words.
func klaedLines() map[Moment][]Line {
	return map[Moment][]Line{
		Enter: {
			{"{number} of you? I expected a challenge.", Group},
			{"Only {number}? My gunners will fight over you!", Group},
			{"{number} little ships! Line up! I HATE aiming!", Group},
			{"{number} of you? Out of my space! NOW!", Group},
			{"Look! {number} ships and not one plan!", Group},
			{"Just you? Did nobody else dare?", Alone},
			{"One ship? I had a bigger breakfast!", Alone},
			{"Alone? HA! Are you brave, or lost?", Alone},
			{"You came alone? Great! No witnesses!", Alone},
			{"One of you, and ALL my guns! I love math!", Alone},
			{"Seen {traitor}? That traitor flies for the Nairan now!", Anyone},
			{"If you meet {traitor}, shoot twice! From me!", Anyone},
			{"{traitor} left us for the Nairan! They have better snacks!", Anyone},
		},
		Down: {
			{"{name} has left the chat.", Anyone},
			{"HA! Bye, {name}! Mind your head!", Anyone},
			{"{name} flew right into that one!", Anyone},
			{"Hey! Who parked {name} there?", Anyone},
			{"Did you see that, {name}? No? I did!", Anyone},
			{"{downs} ships down this season! I LOVE my job!", Anyone},
		},
		Again: {
			{"{name} again? HA! I drew a target there for you!", Anyone},
			{"{name}! Back so soon? BOOM! Again!", Anyone},
			{"{name}! Dodge LEFT! No, the OTHER left!", Anyone},
			{"Stop it, {name}! My belly hurts from laughing!", Anyone},
			{"I should name a gun after {name}!", Anyone},
		},
		AllDown: {
			{"I didn't even use the big gun.", Anyone},
			{"Who wants to fight me? Nobody? HA!", Anyone},
			{"That was it? I did not even stand up!", Anyone},
			{"{number} down! Somebody sweep this up!", Group},
			{"Quiet at last! I can hear my own engine!", Anyone},
		},
		Leave: {
			{"Bye! I'll just heal a little.", Anyone},
			{"HA! Run! Best move you made all day!", Anyone},
			{"Come back! I was not done shouting!", Anyone},
			{"Your engines work better than your guns!", Anyone},
			{"Go! Tell your friends who won!", Anyone},
		},
		Low: {
			{"That was my good side!", Anyone},
			{"HEY! I just had that painted!", Anyone},
			{"Stop shooting! I said STOP!", Anyone},
			{"That smoke is normal! It is ALWAYS there!", Anyone},
			{"I am not losing! I am resting my shield!", Anyone},
		},
		Fall: {
			{"Tell nobody about this.", Anyone},
			{"You win! But I was LOUDER!", Anyone},
			{"My ship! My big, loud, beautiful ship!", Anyone},
			{"Who put all those holes in my ship?", Anyone},
			{"This is not over! Oh. Yes, it is.", Anyone},
		},
	}
}

// nairanLines are the Nairan's: polite and mean.
//
//nolint:dupl // the same shape, other words.
func nairanLines() map[Moment][]Line {
	return map[Moment][]Line{
		Enter: {
			{"Ah, {number} guests. Please form a line to lose.", Group},
			{"Welcome. {number} guests, and no manners.", Group},
			{"{number} ships, and not one good pilot. How brave.", Group},
			{"How kind of you to come. I will miss the {number} of you.", Group},
			{"Do come in. I cooked defeat for {number}.", Group},
			{"Only you? I set the table for more.", Alone},
			{"You came alone? How sweet. And how short.", Alone},
			{"One guest. I shall try not to yawn.", Alone},
			{"Were your friends busy? I do understand.", Alone},
			{"Just you. Then I need only one napkin.", Alone},
			{"{traitor} came to us from the Kla'ed. So very loud.", Anyone},
			{"Do forgive the noise. {traitor} is new with us.", Anyone},
			{"We have {traitor} on loan. We kept the receipt.", Anyone},
		},
		Down: {
			{"{name} is leaving us early. Such a shame.", Anyone},
			{"Thank you for your visit, {name}.", Anyone},
			{"Oh dear, {name}. Was that the plan?", Anyone},
			{"Hold still, {name}. Ah. You already do.", Anyone},
			{"{name}, I did say mind the bullets.", Anyone},
			{"{downs} ships down this season. You are all so generous.", Anyone},
		},
		Again: {
			{"{name} again? I kept your parking spot warm.", Anyone},
			{"{name} again. You must like it down there.", Anyone},
			{"Practice makes perfect, {name}. Do keep practicing.", Anyone},
			{"Once more, {name}? You are too kind.", Anyone},
			{"{name}, you really do not have to do this for me.", Anyone},
		},
		AllDown: {
			{"All finished? I had only just started.", Anyone},
			{"Please, do not get up for me.", Anyone},
			{"So quiet. So tidy. So lovely.", Anyone},
			{"I hope you enjoyed that. I did.", Anyone},
			{"Thank you for coming. Do mind the wrecks.", Group},
		},
		Leave: {
			{"Leaving so soon? You forgot to win.", Anyone},
			{"Thank you for flying so slowly.", Anyone},
			{"Do come again. Bring better luck.", Anyone},
			{"Goodbye. I shall polish this tiny scratch.", Anyone},
			{"A wise choice. Your first one today.", Anyone},
		},
		Low: {
			{"How rude. I was still talking.", Anyone},
			{"Please stop. Think of my carpet.", Anyone},
			{"Ah. So you do know which button shoots.", Anyone},
			{"May I suggest a short break?", Anyone},
			{"That was quite unnecessary.", Anyone},
		},
		Fall: {
			{"Well played. I hated every moment.", Anyone},
			{"How embarrassing. Please look away.", Anyone},
			{"I would like to make a complaint.", Anyone},
			{"You win. Do not be smug about it.", Anyone},
			{"Do save the good plates. Goodbye.", Anyone},
		},
	}
}

// nautolanLines are the Nautolan's: bored, they have seen it all. The
// traitor changed sides between the other two, so they have nothing to say
// about it.
//
//nolint:dupl // the same shape, other words.
func nautolanLines() map[Moment][]Line {
	return map[Moment][]Line{
		Enter: {
			{"{number} ships. Fine. Let us get this over with.", Group},
			{"{number} of you. I was having a nap.", Group},
			{"Yes, yes. {number} heroes. It is always heroes.", Group},
			{"{number} this time. It will not help.", Group},
			{"Oh good. {number} more to forget.", Group},
			{"One ship. I will not even sit up.", Alone},
			{"Just you? I will use half an eye.", Alone},
			{"You came alone. That never ends well.", Alone},
			{"Oh. A visitor. Do not touch anything.", Alone},
			{"One ship. They do not even try now.", Alone},
		},
		Down: {
			{"There goes {name}. What a surprise.", Anyone},
			{"Good night, {name}.", Anyone},
			{"{name} found a bullet. It happens.", Anyone},
			{"{name} is down. Somebody write it in the book.", Anyone},
			{"{name} gets to lie down. I have to work.", Anyone},
			{"{downs} ships down this season. I still feel nothing.", Anyone},
		},
		Again: {
			{"{name} again. Did we not just do this?", Anyone},
			{"Again, {name}? I am too old for this.", Anyone},
			{"Down again, {name}. You sleep more than I do.", Anyone},
			{"{name} again. Wake me when it is somebody new.", Anyone},
			{"I saw that coming, {name}. You did not. Again.", Anyone},
		},
		AllDown: {
			{"Silence. Finally.", Anyone},
			{"Is that all? Good. Back to my nap.", Anyone},
			{"It always ends like this.", Anyone},
			{"Done already? My tea is still hot.", Anyone},
			{"All gone, the {number} of you. Turn off the lights.", Group},
		},
		Leave: {
			{"Leaving? Good. Close the door.", Anyone},
			{"Go. I will be here. I am always here.", Anyone},
			{"You run. I rest. A good day.", Anyone},
			{"Come back in a hundred years.", Anyone},
			{"Oh, is it over? I was not looking.", Anyone},
		},
		Low: {
			{"Hm. I felt that one.", Anyone},
			{"Now I have to wake up. I hate that.", Anyone},
			{"That part was old anyway.", Anyone},
			{"Shooting at an old ship. Shame on you.", Anyone},
			{"Interesting. That is a new hole.", Anyone},
		},
		Fall: {
			{"Finally. I can sleep.", Anyone},
			{"Well. That is new.", Anyone},
			{"I wanted to retire anyway.", Anyone},
			{"So that is how it ends. I was close.", Anyone},
			{"Do not wake me up again.", Anyone},
		},
	}
}
