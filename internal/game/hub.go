// Package game runs the shared world: who is in it, where their ships are, and
// what they fire. Clients are trusted for their own ships (docs/design.md,
// section 9), so the hub relays those; it simulates only the enemies.
package game

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"math"
	"math/rand/v2"
	"time"

	"github.com/starquake/voidmarch/internal/game/captains"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/sim"
	"github.com/starquake/voidmarch/internal/world"
)

const (
	// TickRate is how many snapshots a second the hub sends.
	TickRate = 20
	// tickInterval is the time between ticks; a tick's work should fit in it.
	tickInterval = time.Second / TickRate
	// MaxPlayers is how many players fit in the world at once.
	MaxPlayers = 16
	// silenceTicks is how long a player may send nothing before their ship
	// goes: long enough to ride out a reload, a short network blip, or a
	// hidden tab whose worker the browser slows too (#57).
	silenceTicks = 10 * TickRate
	// sendQueue is how many messages may wait for a slow client before it is
	// dropped rather than slowing everyone down.
	sendQueue = 64

	spawnRadius    = 180
	spawnSlots     = 16
	spawnClearance = 64
	quarterTurn    = math.Pi / 2
	fullTurn       = 2 * math.Pi
)

// ErrFull is returned by [Hub.Join] when the world has no room.
var ErrFull = errors.New("the frontier is full, try again soon")

// ErrStopped is returned by [Hub.Join] once the hub has stopped.
var ErrStopped = errors.New("the hub has stopped")

// colors are the name colors, one per player slot, readable on the dark
// background.
//
//nolint:revive // a color palette is data, not magic numbers.
func colors() [MaxPlayers]uint32 {
	return [MaxPlayers]uint32{
		0x8fd8ff, 0xffb070, 0xb4ff8c, 0xff8fc8, 0xfff08a, 0xb9a0ff, 0x7fffd4, 0xff9a8a,
		0xa0c4ff, 0xe0ff70, 0xffc0f0, 0x70e0ff, 0xffd0a0, 0x9affb0, 0xd8b0ff, 0xf0f0f0,
	}
}

// Session is one connected player. Messages for them arrive on Out, which the
// hub closes when they leave, are dropped or the hub stops.
type Session struct {
	Player players.Player
	Out    <-chan *pb.ServerMessage

	queue chan *pb.ServerMessage
	hub   *Hub
	// replaced is set by the hub before it closes queue.
	replaced bool
}

// Replaced reports whether the session ended because the player joined
// again, from another tab. It is only meaningful once Out is closed.
func (s *Session) Replaced() bool {
	return s.replaced
}

// Send passes a message from the player to the hub. It never blocks once the
// hub has stopped.
func (s *Session) Send(msg *pb.ClientMessage) {
	select {
	case s.hub.incoming <- inbound{session: s, msg: msg}:
	case <-s.hub.done:
	}
}

// Leave removes the player's ship.
func (s *Session) Leave() {
	select {
	case s.hub.leave <- s:
	case <-s.hub.done:
	}
}

type inbound struct {
	session *Session
	msg     *pb.ClientMessage
}

type joinRequest struct {
	player players.Player
	reply  chan joinResult
}

type joinResult struct {
	session *Session
	welcome *pb.Welcome
	err     error
}

type member struct {
	session  *Session
	color    uint32
	state    *pb.ShipState
	lastSeen uint32
	// squadron is the name of the player's squadron, "" until they choose.
	squadron string
	// unlocks are the parts the player owns, at their tiers (#77).
	unlocks sim.Unlocks
	// loadout is the loadout last saved for them (#78).
	loadout sim.Loadout
	// lastHitShot is the last shot counted as a hit, so a piercing shot
	// counts once (#154).
	lastHitShot uint32
	// near are the enemies sent in the last snapshot, with the info the
	// player has of each, and from is where the player's interest is
	// measured from until their first state (#231, #240).
	near map[uint32]enemyInfo
	from point
	// told is the info the player has of the ship in each seat (#240).
	told map[uint32]playerInfo
}

// Hub owns the shared world. All of its state is touched only by the goroutine
// running [Hub.Run]; everything else talks to it through channels.
type Hub struct {
	logger   *slog.Logger
	join     chan joinRequest
	leave    chan *Session
	incoming chan inbound
	done     chan struct{}

	tick    uint32
	members map[string]*member
	// seatNumbers are the seats of the ships in the snapshots, by id (#240).
	seatNumbers map[string]uint32
	enemies     map[uint32]*enemy
	nextEnemy   uint32
	rng         *rand.Rand
	squadrons   map[string]*squadron
	// pickups are the parts on the ground (#77). saves carries the unlocks
	// and loadouts to save, in order, to the saver goroutine.
	pickups    map[uint32]*pickup
	nextPickup uint32
	// derelicts wait to be rescued (#52).
	derelicts     map[uint32]*derelict
	nextDerelict  uint32
	derelictSpots []point
	// cleared are the sectors whose garrison is gone (#99).
	cleared       map[sim.Sector]bool
	garrisons     map[sim.Sector]*garrison
	lastStraggler map[sim.Sector]uint32
	// departed keeps what left players last had, for their rejoin.
	departed map[string]kept
	// event is the world event running, nil for none (#102), and the
	// schedule of the next.
	event        *worldEvent
	eventTimes   eventTimes
	nextEvent    uint32
	nextOffline  uint32
	lastOnline   uint32
	forgetSector func(name string)
	worldMap     *world.Map
	frontier     sim.Frontier
	// dreadnoughtID is the awake Dreadnought, 0 while none is (one wakes at
	// a time); dreadnoughtShares each faction's share of health left as
	// saved, for when it wakes (#124, #132, #140).
	dreadnoughtID     uint32
	dreadnoughtShares map[sim.EnemyFaction]float64
	saveDreadnought   func(faction sim.EnemyFaction, share float64)
	saveOpenRings     func(rings int)
	// raid is the Dreadnought raid under way, nextRaid the tick the next
	// may come, 0 while no raid may (#223), and raidEvery the bounds of the
	// ticks between them.
	raid      *raid
	nextRaid  uint32
	raidEvery [2]uint32
	// seasonWon is set once the finale falls (#153), seasonStarted and
	// seasonWonAt say when, and names are the players' names, for its
	// result (#156).
	seasonWon     bool
	seasonStarted time.Time
	seasonWonAt   time.Time
	saveSeasonWon func(at time.Time)
	names         map[string]string
	now           func() time.Time
	// started is when the hub started, and lastMilestone the season's
	// latest milestone since then and when it was, for the log (#385).
	started         time.Time
	lastMilestone   string
	lastMilestoneAt time.Time
	// stats are every player's season stats who joined since the hub
	// started, statsChanged those not saved since they changed (#154).
	stats        map[string]*players.Stats
	statsChanged map[string]bool
	// standingsChanged is set when a stat changed since the last Standings.
	standingsChanged bool
	saveStats        func(player string, s players.Stats)
	garrisonField    int
	saveSector       func(name string)
	dropChance       float64
	dropChanceSet    bool
	saveUnlock       func(player string, part sim.Part, tier sim.Tier)
	saveLoadout      func(player string, l sim.Loadout)
	saves            chan func()
	development      bool
	// frigates are the map's Frigate spots and the tick each may next have a
	// Frigate again (#89).
	frigates []frigateSpot
	// cruisers are the map's Battlecruiser spots (#94).
	cruisers []cruiserSpot
	// relayed are players' shots in flight, for the enemies that dodge
	// (#138).
	relayed []relayedShot
	// interestRadius is how near a member's ships an enemy is sent to them.
	interestRadius float64

	// charges are the respawn charges of every player who joined since the
	// hub started (#433).
	charges     map[string]int
	saveCharges func(player string, charges int)

	// captains are the season's captains and what they said (#417).
	captains *captaincy
}

// HubOption configures a [Hub].
type HubOption func(*hubOptions)

type hubOptions struct {
	seed   uint64
	seeded bool
	// dropChance replaces every kind's chance when dropChanceSet.
	dropChance        float64
	dropChanceSet     bool
	saveUnlock        func(player string, part sim.Part, tier sim.Tier)
	saveLoadout       func(player string, l sim.Loadout)
	development       bool
	worldMap          *world.Map
	openRings         int
	dreadnoughtShares map[sim.EnemyFaction]float64
	saveDreadnought   func(faction sim.EnemyFaction, share float64)
	saveOpenRings     func(rings int)
	seasonStarted     time.Time
	seasonWonAt       time.Time
	saveSeasonWon     func(at time.Time)
	standings         []players.Standing
	now               func() time.Time
	saveStats         func(player string, s players.Stats)
	saveCharges       func(player string, charges int)
	cleared           []string
	saveSector        func(name string)
	forgetSector      func(name string)
	eventTimes        *eventTimes
	raidEvery         [2]uint32
	captains          []captains.Record
	saveCaptains      func([]captains.Record)
	// setup runs on the new hub, for tests that start from a given world.
	setup []func(*Hub)
}

// WithSeed makes the hub's randomness (spawns, steering, fire timing)
// repeatable, for tests.
func WithSeed(seed uint64) HubOption {
	return func(o *hubOptions) {
		o.seed, o.seeded = seed, true
	}
}

// NewHub returns a hub; start it with [Hub.Run].
func NewHub(logger *slog.Logger, opts ...HubOption) *Hub {
	o := hubOptions{openRings: 1}
	for _, opt := range opts {
		opt(&o)
	}

	h := &Hub{
		logger:      logger,
		join:        make(chan joinRequest),
		leave:       make(chan *Session),
		incoming:    make(chan inbound),
		done:        make(chan struct{}),
		members:     make(map[string]*member),
		seatNumbers: make(map[string]uint32),
		enemies:     make(map[uint32]*enemy),
		rng:         newRand(o),

		squadrons: make(map[string]*squadron),

		pickups:       make(map[uint32]*pickup),
		derelicts:     make(map[uint32]*derelict),
		derelictSpots: derelictSpots(o.worldMap),
		cleared:       clearedSet(o.cleared),
		saveSector:    o.saveSector,
		dropChance:    o.dropChance,
		dropChanceSet: o.dropChanceSet,
		saveUnlock:    o.saveUnlock,
		saveLoadout:   o.saveLoadout,
		development:   o.development,
		frigates:      frigateSpots(o.worldMap),
		cruisers:      battlecruiserSpots(o.worldMap),

		interestRadius: sim.InterestRadius,
	}
	h.garrisons = newGarrisons(o.worldMap, h.cleared)
	h.lastStraggler = make(map[sim.Sector]uint32)
	h.departed = make(map[string]kept)
	h.worldMap = o.worldMap
	h.frontier = sim.Frontier{OpenRings: o.openRings}
	h.dreadnoughtShares = map[sim.EnemyFaction]float64{}
	maps.Copy(h.dreadnoughtShares, o.dreadnoughtShares)
	h.saveDreadnought = o.saveDreadnought
	h.saveOpenRings = o.saveOpenRings
	h.seasonStarted, h.seasonWonAt = o.seasonStarted, o.seasonWonAt
	h.seasonWon, h.saveSeasonWon = !o.seasonWonAt.IsZero(), o.saveSeasonWon
	h.now = clockOf(o)
	h.started = h.now()
	h.stats, h.statsChanged = make(map[string]*players.Stats), make(map[string]bool)
	h.names = make(map[string]string)
	for _, st := range o.standings {
		s := st.Stats
		h.stats[st.ID], h.names[st.ID] = &s, st.Name
	}
	h.saveStats, h.saveCharges, h.charges = o.saveStats, o.saveCharges, make(map[string]int)
	h.forgetSector = o.forgetSector
	h.eventTimes = defaultEventTimes()
	if o.worldMap != nil && o.worldMap.NoEvents {
		h.eventTimes.every, h.eventTimes.offlineEvery = math.MaxUint32, math.MaxUint32
	}
	if o.eventTimes != nil {
		h.eventTimes = *o.eventTimes
	}
	h.nextEvent = h.eventTimes.every
	h.nextOffline = h.eventTimes.offlineEvery
	h.garrisonField = garrisonField(o.worldMap)
	h.raidEvery = raidEveryOf(o)
	h.captains = newCaptaincy(o)
	for _, setup := range o.setup {
		setup(h)
	}

	return h
}

// newRand returns the hub's random source: seeded for tests, else random.
// It drives spawns, steering and fire timing, never anything secret.
func newRand(o hubOptions) *rand.Rand {
	seed := o.seed
	if !o.seeded {
		seed = rand.Uint64() //nolint:gosec // game randomness, not security.
	}
	const mix = 0x9e3779b97f4a7c15

	return rand.New(rand.NewPCG(seed, seed^mix)) //nolint:gosec // game randomness, not security.
}

// Join adds a player's ship to the world. A player who is already in (a
// second tab, a reconnect) replaces their old session, which then reports
// [Session.Replaced].
func (h *Hub) Join(ctx context.Context, player players.Player) (*Session, *pb.Welcome, error) {
	reply := make(chan joinResult, 1)
	select {
	case h.join <- joinRequest{player: player, reply: reply}:
	case <-h.done:
		return nil, nil, ErrStopped
	case <-ctx.Done():
		return nil, nil, fmt.Errorf("error joining: %w", context.Cause(ctx))
	}

	res := <-reply

	return res.session, res.welcome, res.err
}

// Run steps the hub on every tick until ctx is done, then closes every session.
func (h *Hub) Run(ctx context.Context, ticks <-chan time.Time) {
	savesDone := h.startSaver()
	h.saveNewCaptains()
	defer func() {
		h.saveChangedStats()
		h.saveAwakeDreadnoughts()
		h.giveBackDropped()
		for id := range h.members {
			h.remove(id)
		}
		if h.saves != nil {
			close(h.saves)
		}
		<-savesDone
		close(h.done)
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case req := <-h.join:
			req.reply <- h.admit(req.player)
		case s := <-h.leave:
			if m, ok := h.members[s.Player.ID]; ok && m.session == s {
				h.drop(s.Player.ID, "left")
			}
		case in := <-h.incoming:
			h.handleMessage(in)
		case <-ticks:
			started := h.now()
			h.step()
			h.expirePickups()
			if h.tick%statsSaveEvery == 0 {
				h.saveChangedStats()
				h.sendStandingsIfChanged()
			}
			h.warnIfLate(h.now().Sub(started))
		}
	}
}

func (h *Hub) handleJoin(player players.Player) joinResult {
	old, back := h.members[player.ID]
	// Before newestKept, which hands over what the hub kept only once.
	if !back && len(h.members) >= MaxPlayers {
		return joinResult{err: ErrFull}
	}
	// A player who is back (a reconnect, a second tab) keeps their squadron.
	var squadron string
	unlocks, loadout := h.newestKept(player)
	from := lastPlace(old)
	if back {
		// The hub's copies are the newest: saving them may still be under way.
		unlocks, loadout = old.unlocks, old.loadout
		squadron = old.squadron
		old.session.replaced = true
		close(old.session.queue)
		delete(h.members, player.ID)
	}

	out := make(chan *pb.ServerMessage, sendQueue)
	s := &Session{Player: player, Out: out, queue: out, hub: h}
	spawnX, spawnY := h.freeSpawn()
	m := &member{
		session:  s,
		color:    h.freeColor(),
		lastSeen: h.tick,
		squadron: squadron,
		unlocks:  unlocks,
		loadout:  loadout,
		from:     placeOr(from, spawnX, spawnY),
		told:     make(map[uint32]playerInfo),
	}
	h.members[player.ID] = m
	h.logger.Info(
		"player joined",
		slog.String("playerId", player.ID),
		slog.String("name", player.Name),
	)

	return joinResult{session: s, welcome: h.welcome(player, m, spawnX, spawnY)}
}

// welcome is what a joining player is told: who they are, where their ship
// starts, and the world as it stands.
func (h *Hub) welcome(player players.Player, m *member, spawnX, spawnY float32) *pb.Welcome {
	return &pb.Welcome{
		PlayerId:       player.ID,
		Name:           player.Name,
		Color:          m.color,
		SpawnX:         spawnX,
		SpawnY:         spawnY,
		Tick:           h.tick,
		TickRate:       TickRate,
		Squadrons:      h.squadronsMessage(),
		Squadron:       m.squadron,
		Unlocks:        pbUnlocks(m.unlocks),
		Pickups:        h.pickupMessages(),
		Loadout:        savedLoadout(m.loadout, m.unlocks),
		Development:    h.development,
		ClearedSectors: h.clearedNames(),
		WorldEvent:     eventMessage(h.event),
		MapName:        h.mapName(),
		Frontier:       h.frontierMessage(),
	}
}

// lastPlace is where a player who is back last was: their latest state;
// nil for a new player, or one who never sent a state.
func lastPlace(old *member) *point {
	if old == nil || old.state == nil {
		return nil
	}

	return &point{float64(old.state.GetX()), float64(old.state.GetY())}
}

// placeOr is p, or (x, y) when p is nil.
func placeOr(p *point, x, y float32) point {
	if p == nil {
		return point{float64(x), float64(y)}
	}

	return *p
}

func (h *Hub) handleMessage(in inbound) {
	m, ok := h.members[in.session.Player.ID]
	if !ok || m.session != in.session {
		return
	}
	m.lastSeen = h.tick

	switch kind := in.msg.GetKind().(type) {
	case *pb.ClientMessage_State:
		wentDown := m.state != nil && !downed(m.state) && downed(kind.State)
		if wentDown {
			h.countStat(in.session.Player.ID, func(s *players.Stats) { s.Deaths++ })
			h.dropOnDown(in.session.Player.ID, m, kind.State)
		}
		m.state = kind.State
		if wentDown {
			h.captainSeesDown(in.session.Player.ID, m)
		}
		h.saveFittedLoadout(in.session.Player.ID, m)
	case *pb.ClientMessage_Hit:
		id := in.session.Player.ID
		shot := shotHit{
			id:     kind.Hit.GetShotId(),
			shard:  kind.Hit.GetShard(),
			goesOn: kind.Hit.GetGoesOn(),
		}
		h.countHit(id, m, shot)
		h.hit(id, kind.Hit.GetEnemyId(), shot, kind.Hit.GetDamage())
	case *pb.ClientMessage_RespawnBeside:
		h.useCharge(in.session.Player.ID)
	case *pb.ClientMessage_ChooseSquadron:
		h.chooseSquadron(in.session.Player.ID, m, kind.ChooseSquadron.GetName())
	case *pb.ClientMessage_Collect:
		h.collect(in.session.Player.ID, m, kind.Collect.GetId())
	case *pb.ClientMessage_PickMission:
		h.pickMission(m, kind.PickMission.GetSector())
	case *pb.ClientMessage_DevStartAttack, *pb.ClientMessage_DevSeasonWon,
		*pb.ClientMessage_DevStartRaid, *pb.ClientMessage_DevRaiseWeapon:
		h.handleDevMessage(in.session.Player.ID, in.msg)
	case *pb.ClientMessage_Shot:
		shot := &pb.ServerMessage{Kind: &pb.ServerMessage_Shot{Shot: &pb.RemoteShot{
			PlayerId: in.session.Player.ID,
			Tick:     h.tick,
			Shot:     kind.Shot,
		}}}
		h.broadcast(shot, in.session.Player.ID)
		h.noteShot(kind.Shot)
		h.countStat(in.session.Player.ID, func(s *players.Stats) { s.Shots++ })
	default:
	}
}

// handleDevMessage runs player's development request; each checks for a
// development server itself.
func (h *Hub) handleDevMessage(player string, msg *pb.ClientMessage) {
	switch kind := msg.GetKind().(type) {
	case *pb.ClientMessage_DevStartAttack:
		h.devStartAttack(kind.DevStartAttack.GetSector(), kind.DevStartAttack.GetSeconds())
	case *pb.ClientMessage_DevSeasonWon:
		h.devSeasonWon(player)
	case *pb.ClientMessage_DevStartRaid:
		h.devStartRaid(player)
	case *pb.ClientMessage_DevRaiseWeapon:
		h.devRaiseWeapon(player)
	default:
	}
}

// warnIfLate logs a tick whose work took longer than the time between
// ticks, so a late snapshot shows whether it started on the server or on
// the network (#481).
func (h *Hub) warnIfLate(took time.Duration) {
	if took <= tickInterval {
		return
	}
	h.logger.Warn(
		"late tick",
		slog.Uint64("tick", uint64(h.tick)),
		slog.Duration("took", took),
		slog.Int("players", len(h.members)),
		slog.Int("enemies", len(h.enemies)),
	)
}

// step advances one tick: silent players leave, and everyone gets a snapshot
// of everyone else.
func (h *Hub) step() {
	h.tick++

	for id, m := range h.members {
		if h.tick-m.lastSeen > silenceTicks {
			h.drop(id, "silent")
		}
	}

	h.stepEnemies()
	h.stepCaptains()
	h.bumpShips()
	h.stepDerelicts()
	h.stepEvents()
	enemies := h.enemyViews()
	derelicts := h.derelictSnapshot()
	ships := h.seatShips()

	for id, m := range h.members {
		snapshot := &pb.Snapshot{Tick: h.tick, Derelicts: derelicts}
		h.addEnemies(m, snapshot, enemies)
		h.addShips(id, m, snapshot, ships)
		h.send(id, &pb.ServerMessage{Kind: &pb.ServerMessage_Snapshot{Snapshot: snapshot}})
	}
}

// broadcast sends msg to every member except the one with id except.
func (h *Hub) broadcast(msg *pb.ServerMessage, except string) {
	for id := range h.members {
		if id != except {
			h.send(id, msg)
		}
	}
}

// send queues msg for one member, dropping them if their queue is full.
func (h *Hub) send(id string, msg *pb.ServerMessage) {
	m, ok := h.members[id]
	if !ok {
		return
	}
	select {
	case m.session.queue <- msg:
	default:
		h.drop(id, "too slow")
	}
}

// drop takes a player's ship out of the world and tells everyone.
func (h *Hub) drop(id, reason string) {
	m, ok := h.members[id]
	if !ok {
		return
	}
	h.logger.Info("player left", slog.String("playerId", id), slog.String("reason", reason))
	h.saveStatsOf(id)
	h.keepDroppedSquadron(id, m)
	h.leaveSquadron(id, m)
	// Gone before anyone is told: telling a slow player drops them too,
	// and they tell this one (pinned by TestHub_TwoSlowPlayersAreBothDropped).
	h.remove(id)
	h.broadcast(left(id), id)
	h.broadcastSquadrons()
}

func left(id string) *pb.ServerMessage {
	return &pb.ServerMessage{Kind: &pb.ServerMessage_Left{Left: &pb.PlayerLeft{PlayerId: id}}}
}

func (h *Hub) remove(id string) {
	m := h.members[id]
	close(m.session.queue)
	h.departed[id] = kept{unlocks: m.unlocks, loadout: m.loadout}
	delete(h.members, id)
}

// newestKept is a joining player's unlocks and loadout: what the hub kept
// when they left, if it did, else their stored record.
func (h *Hub) newestKept(player players.Player) (sim.Unlocks, sim.Loadout) {
	if k, ok := h.departed[player.ID]; ok {
		delete(h.departed, player.ID)

		return k.unlocks, k.loadout
	}
	unlocks := sim.DefaultUnlocks()
	maps.Copy(unlocks, player.Unlocks)

	return unlocks, player.Loadout
}

// kept is what the hub last had for a player who left: newer than the
// stored record while its saves are still under way (#93).
type kept struct {
	unlocks sim.Unlocks
	loadout sim.Loadout
}

// freeColor returns the first palette color nobody is using.
func (h *Hub) freeColor() uint32 {
	palette := colors()
	used := make(map[uint32]bool, len(h.members))
	for _, m := range h.members {
		used[m.color] = true
	}
	for _, c := range palette {
		if !used[c] {
			return c
		}
	}

	return palette[0]
}

// freeSpawn returns the first spot on a ring around the home planet with no
// ship near it, starting below the planet.
func (h *Hub) freeSpawn() (x, y float32) {
	for slot := range spawnSlots {
		angle := quarterTurn + float64(slot)*fullTurn/spawnSlots
		x = float32(spawnRadius * math.Cos(angle))
		y = float32(spawnRadius * math.Sin(angle))
		if h.clear(x, y) {
			return x, y
		}
	}

	return 0, spawnRadius
}

func (h *Hub) clear(x, y float32) bool {
	for _, m := range h.members {
		if m.state == nil {
			continue
		}
		if math.Hypot(float64(m.state.GetX()-x), float64(m.state.GetY()-y)) < spawnClearance {
			return false
		}
	}

	return true
}
