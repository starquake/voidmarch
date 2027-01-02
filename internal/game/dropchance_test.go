package game_test

import (
	"log/slog"
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// everythingAt owns every part at tier.
func everythingAt(tier sim.Tier) sim.Unlocks {
	u := sim.Unlocks{}
	for _, p := range sim.Parts() {
		u[p] = tier
	}

	return u
}

func TestDropPickup_UpgradesDropHalfAsOften(t *testing.T) {
	t.Parallel()

	const (
		scout   = pb.EnemyKind_ENEMY_KIND_SCOUT
		fighter = pb.EnemyKind_ENEMY_KIND_FIGHTER
		frigate = pb.EnemyKind_ENEMY_KIND_FRIGATE
		far     = sim.DropReach + 1
	)
	fresh := NearDrop{Unlocks: sim.DefaultUnlocks()}
	owner := NearDrop{Unlocks: everythingAt(sim.TierPlain)}
	maxed := NearDrop{Unlocks: everythingAt(sim.TierHyper)}
	behind := NearDrop{Unlocks: everythingAt(sim.TierPlain), Squadron: "Alpha"}
	ahead := NearDrop{Unlocks: everythingAt(sim.TierMega), Squadron: "Alpha"}
	newMate := NearDrop{Unlocks: sim.DefaultUnlocks(), Squadron: "Alpha"}

	tests := []struct {
		name    string
		kind    pb.EnemyKind
		players []NearDrop
		opts    []HubOption
		want    float64
	}{
		{"scout, new part", scout, []NearDrop{fresh}, nil, 0.1},
		{"fighter, new part", fighter, []NearDrop{fresh}, nil, 0.3},
		{"scout, upgrade", scout, []NearDrop{owner}, nil, 0.05},
		{"fighter, upgrade", fighter, []NearDrop{owner}, nil, 0.15},
		{"fighter, one of two lacks a part", fighter, []NearDrop{owner, fresh}, nil, 0.3},
		{
			"fighter, who lacks a part is far away", fighter,
			[]NearDrop{owner, {Unlocks: sim.DefaultUnlocks(), X: far}},
			nil, 0.15,
		},
		{"scout, upgrade for a player behind", scout, []NearDrop{behind, ahead}, nil, 0.1},
		{"fighter, upgrade for a player behind", fighter, []NearDrop{behind, ahead}, nil, 0.3},
		{"fighter, new part for a player behind", fighter, []NearDrop{newMate, ahead}, nil, 0.6},
		{"fighter, every part at Hyper", fighter, []NearDrop{maxed}, nil, 0},
		{
			"fighter, nobody near",
			fighter,
			[]NearDrop{{Unlocks: sim.DefaultUnlocks(), X: far}},
			nil,
			0,
		},
		{"frigate, upgrade", frigate, []NearDrop{owner}, nil, 1},
		{
			"scout, upgrade at DROP_CHANCE=1",
			scout,
			[]NearDrop{owner},
			[]HubOption{WithDropChance(1)},
			1,
		},
		{
			"scout, upgrade at DROP_CHANCE=0.4",
			scout,
			[]NearDrop{owner},
			[]HubOption{WithDropChance(0.4)},
			0.4,
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			const rolls = 20000
			hub := NewHub(
				slog.New(slog.DiscardHandler),
				append([]HubOption{WithSeed(1)}, tc.opts...)...)
			got := float64(hub.DropsOf(tc.kind, rolls, tc.players...)) / rolls
			tolerance := 0.015
			if tc.want == 0 || tc.want == 1 {
				tolerance = 0
			}
			if math.Abs(got-tc.want) > tolerance {
				t.Errorf("share of kills that drop = %v, want about %v", got, tc.want)
			}
		})
	}
}

func TestRewardClear_AlwaysGivesAnUpgrade(t *testing.T) {
	t.Parallel()

	everyone := make([]sim.Unlocks, MaxPlayers)
	for i := range everyone {
		everyone[i] = everythingAt(sim.TierPlain)
	}
	hub := NewHub(slog.New(slog.DiscardHandler), WithSeed(1))
	if got, want := hub.ClearRewards(everyone...), len(everyone); got != want {
		t.Errorf("a cleared sector gave %d players a part, want all %d", got, want)
	}
}
