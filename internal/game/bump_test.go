package game_test

import (
	"math"
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

func TestBump_EnemiesLeavePlayersShips(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithEnemyAt(0, 700))
	a, _ := pilot(t, hub, "a")
	snap, _ := latest(t, a, tick, 2, 0, 700)
	for _, e := range snap.GetEnemies() {
		if e.GetEnemyId() != 1 {
			continue
		}
		reach := sim.ShipRadius + sim.EnemyRadius(sim.EnemyScout, sim.Klaed)
		if e.GetKind() == pb.EnemyKind_ENEMY_KIND_FIGHTER {
			reach = sim.ShipRadius + sim.EnemyRadius(sim.EnemyFighter, sim.Klaed)
		}
		if d := math.Hypot(float64(e.GetX()), float64(e.GetY())-700); d < reach-1e-3 {
			t.Errorf("enemy 1 %v from a, want at least %v: out of a's ship", d, reach)
		}

		return
	}
	t.Fatalf("enemies = %v, want enemy 1 near a", snap.GetEnemies())
}

func TestBump_ARamHitHasNoShotToEnd(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithEnemyAt(0, 700))
	a, _ := pilot(t, hub, "a")
	b, _ := pilot(t, hub, "b")
	latest(t, a, tick, 1, 0, 700)
	// Enough rams for a Fighter, the tougher kind.
	for range 3 {
		a.Send(
			&pb.ClientMessage{
				Kind: &pb.ClientMessage_Hit{Hit: &pb.Hit{EnemyId: 1, Damage: sim.RammingDamage}},
			},
		)
	}
	_, messages := latest(t, b, tick, 2, 0, 180)
	var destroyed bool
	for _, msg := range messages {
		if msg.GetShotEnded() != nil {
			t.Errorf("shot ended = %v, want none for a ram", msg.GetShotEnded())
		}
		destroyed = destroyed || msg.GetEnemyDestroyed().GetEnemyId() == 1
	}
	if !destroyed {
		t.Error("three rams didn't destroy the enemy; want them to count")
	}
}

func TestHit_PiercingAndShards(t *testing.T) {
	t.Parallel()

	hub, tick := testHub(t, WithEnemyAt(0, 700))
	a, _ := pilot(t, hub, "a")
	b, _ := pilot(t, hub, "b")
	latest(t, a, tick, 1, 0, 700)
	hit := func(h *pb.Hit) { a.Send(&pb.ClientMessage{Kind: &pb.ClientMessage_Hit{Hit: h}}) }
	// A zapper shot carrying on through, then a burst's third shard.
	hit(&pb.Hit{EnemyId: 1, ShotId: 5, Damage: 1, GoesOn: true})
	hit(&pb.Hit{EnemyId: 1, ShotId: 6, Shard: 3, Damage: 1})
	_, messages := latest(t, b, tick, 2, 0, 180)
	var ended []*pb.ShotEnded
	for _, msg := range messages {
		if e := msg.GetShotEnded(); e != nil {
			ended = append(ended, e)
		}
	}
	if len(ended) != 1 || ended[0].GetShotId() != 6 || ended[0].GetShard() != 3 {
		t.Errorf("shots ended = %v, want only shot 6's shard 3", ended)
	}
}
