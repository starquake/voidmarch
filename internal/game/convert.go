package game

import (
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/sim"
)

// downed reports whether a player's reported ship is down (#47).
func downed(s *pb.ShipState) bool {
	return s.GetDamage() >= sim.MaxDamage
}

func simEnemyKind(kind pb.EnemyKind) sim.EnemyKind {
	switch kind {
	case pb.EnemyKind_ENEMY_KIND_FIGHTER:
		return sim.EnemyFighter
	case pb.EnemyKind_ENEMY_KIND_FRIGATE:
		return sim.EnemyFrigate
	case pb.EnemyKind_ENEMY_KIND_DREADNOUGHT:
		return sim.EnemyDreadnought
	case pb.EnemyKind_ENEMY_KIND_BATTLECRUISER:
		return sim.EnemyBattlecruiser
	case pb.EnemyKind_ENEMY_KIND_BOMBER:
		return sim.EnemyBomber
	case pb.EnemyKind_ENEMY_KIND_TORPEDO:
		return sim.EnemyTorpedo
	case pb.EnemyKind_ENEMY_KIND_SUPPORT:
		return sim.EnemySupport
	case pb.EnemyKind_ENEMY_KIND_UNSPECIFIED, pb.EnemyKind_ENEMY_KIND_SCOUT:
		fallthrough
	default:
		return sim.EnemyScout
	}
}

// pbEnemyFaction is faction on the wire.
func pbEnemyFaction(faction sim.EnemyFaction) pb.EnemyFaction {
	switch faction {
	case sim.Nairan:
		return pb.EnemyFaction_ENEMY_FACTION_NAIRAN
	case sim.Nautolan:
		return pb.EnemyFaction_ENEMY_FACTION_NAUTOLAN
	case sim.Klaed:
		fallthrough
	default:
		return pb.EnemyFaction_ENEMY_FACTION_KLAED
	}
}

func pbWeapon(id sim.WeaponID) pb.Weapon {
	switch id {
	case sim.WeaponRockets:
		return pb.Weapon_WEAPON_ROCKETS
	case sim.WeaponBigSpaceGun:
		return pb.Weapon_WEAPON_BIG_SPACE_GUN
	case sim.WeaponZapper:
		return pb.Weapon_WEAPON_ZAPPER
	case sim.WeaponAutoCannon:
		fallthrough
	default:
		return pb.Weapon_WEAPON_AUTO_CANNON
	}
}

func pbEngine(id sim.EngineID) pb.Engine {
	switch id {
	case sim.EngineBigPulse:
		return pb.Engine_ENGINE_BIG_PULSE
	case sim.EngineBurst:
		return pb.Engine_ENGINE_BURST
	case sim.EngineSupercharged:
		return pb.Engine_ENGINE_SUPERCHARGED
	case sim.EngineBase:
		fallthrough
	default:
		return pb.Engine_ENGINE_BASE
	}
}

func pbShield(id sim.ShieldID) pb.Shield {
	switch id {
	case sim.ShieldFrontAndSide:
		return pb.Shield_SHIELD_FRONT_AND_SIDE
	case sim.ShieldRound:
		return pb.Shield_SHIELD_ROUND
	case sim.ShieldInvincibility:
		return pb.Shield_SHIELD_INVINCIBILITY
	case sim.ShieldFront:
		fallthrough
	default:
		return pb.Shield_SHIELD_FRONT
	}
}

// simLoadout is a wire loadout as the sim's; unknown parts are the defaults.
func simLoadout(l *pb.Loadout) sim.Loadout {
	out := sim.DefaultLoadout()
	for _, w := range sim.Weapons() {
		if pbWeapon(w) == l.GetWeapon() {
			out.Weapon = w
		}
	}
	for _, e := range sim.Engines() {
		if pbEngine(e) == l.GetEngine() {
			out.Engine = e
		}
	}
	for _, s := range sim.Shields() {
		if pbShield(s) == l.GetShield() {
			out.Shield = s
		}
	}
	out.WeaponTier = simTier(l.GetWeaponTier())
	out.EngineTier = simTier(l.GetEngineTier())
	out.ShieldTier = simTier(l.GetShieldTier())

	return out
}

// simTier is a wire tier held to plain through Hyper.
func simTier(t uint32) sim.Tier {
	return sim.Tier(min(t, uint32(sim.TierHyper)))
}
