/*
 * The five enemies that are NOT zombies (docs/ENEMIES.md §2.1, §3; DESIGN_RULES INI-01..INI-04): the feral dog, the
 * crow, the rat swarm, the raider and the giant spider. They are types 6..10 of the zombie path on purpose -- the
 * same `ZombieState`, the same snapshot record, the same rewind, interest, netIds, separation and awareness marks --
 * so in the code a dog IS a `ZombieState`. The name misleads; it is never renamed (ENEMIES §12), and `isCreature` is
 * what tells the two apart wherever it matters:
 *
 *   - the brain: shared/sim/ai/zombieBrain.ts hands a type >= CREATURE_TYPE_MIN to shared/sim/ai/creatureBrain.ts
 *     before anything else;
 *   - the end: a real animal and a person never die nor bleed on screen (INI-02). At 0 hp they `surrender` (`routed`):
 *     they stop being a target, flee and leave in silence off every screen. The spider, a mutant like the bosses, dies
 *     like the horde;
 *   - the count: none of them is a zombie (INI-04). Their credit (server/sim/progress.ts `creatureBeaten`) never
 *     touches `zombieKills`, Horde Breaker, Tracker, the match board, BestNight nor the Leaderboard;
 *   - the ceiling: MAX_ZOMBIES (150, MP-09) counts every hostile, CREATURE_CAP (24) of them non-zombies, and at night
 *     the horde has the room (INI-01, shared/sim/ai/population.ts).
 *
 * Numbers in the units of shared/data/zombies.ts: `speed` in px per 30-fps frame (x30 = u/s), hp/damage at day 1 (the
 * day's difficulty raises both, never the speed: ENEMIES §3), radius in world units. Pure data: no services.
 *
 * RULES OF THE TABLE: one row per type, in type order; a new type is a new row at the END and a new id after 10 needs
 * a new wire decision (shared/net/protocol.ts note 28 has room up to 15).
 */
import type { ZombieDef } from "./zombies";

/** the first and last type id of a non-zombie on the zombie path */
export const CREATURE_TYPE_MIN = 6;
export const CREATURE_TYPE_MAX = 10;
/** how many kinds there are (the bits of TitleStat.CreatureKinds) */
export const CREATURE_KIND_COUNT = 5;

export const CreatureType = {
	Dog: 6,
	Crow: 7,
	Rats: 8,
	Raider: 9,
	Spider: 10,
} as const;
export type CreatureType = (typeof CreatureType)[keyof typeof CreatureType];

/** where the natural spawn puts one (ENEMIES §2.3): the population's ring, or a place of the town's seed */
export type CreaturePlace = "ring" | "seed";

/** the senses' profile over shared/sim/ai/perception.ts (ENEMIES §2.5) */
export interface CreatureSenses {
	/** how far it sees by day (u) */
	sight: number;
	/** half-angle of its eye cone (radians) */
	cone: number;
	/** sight left at full darkness, 0..1 (1 = the dark changes nothing; 0 = blind) */
	dark: number;
	/** how much farther than a zombie it hears (x the ring) */
	hear: number;
}

export interface CreatureDef extends ZombieDef {
	/** the analytics field (`Kind - <name>`, docs/ANALYTICS.md CreaturesBeaten) and the admin's label root */
	kindName: string;
	/** at 0 hp it surrenders (flees, leaves, never bleeds nor dies on screen); false: it dies like the horde */
	surrenders: boolean;
	/** what a hit throws instead of blood (shared/sim/types.ts DebrisMaterial); undefined: the horde's blood */
	hitDebris?: "fur" | "feather" | "cloth";
	/** seconds of the telegraphed wind-up before a bite, a stab or a peck lands */
	windup: number;
	/** seconds after a landed bite before the next wind-up */
	recover: number;
	/** first world day the natural spawn may put one in the town (never day 1: a newcomer's first day) */
	fromDay: number;
	/** world hours it is out, [from, to) -- `to` < `from` wraps past midnight; from = to means all day */
	hourFrom: number;
	hourTo: number;
	/** how one group arrives (a pack, a flock, a swarm, a pair, one spider) */
	group: number;
	/** most of this kind alive on one server at once, from the natural spawn */
	perServer: number;
	place: CreaturePlace;
	senses: CreatureSenses;
}

/**
 * ENEMIES §3, as numbers. What the F1 skeleton uses: hp, damage, speed, radius, XP, the wind-up, the hours and the
 * ceilings, the senses' range and cone. What the slices add (F2..F6): the pack, the flock, the swarm's count rules,
 * the raider's sack and pistol, the spider's building -- on the same rows.
 */
export const CREATURES: ReadonlyArray<CreatureDef> = [
	{
		id: CreatureType.Dog,
		name: "Feral dog",
		kindName: "Dog",
		// 240 u/s hunting: the one common enemy faster than a survivor (210)
		speed: 8,
		hp: 60,
		dmg: 6,
		exp: 8,
		ranged: false,
		explodes: false,
		rushDamage: 0,
		jumper: false,
		radius: 12,
		dropChance: 0,
		surrenders: true,
		hitDebris: "fur",
		windup: 0.2,
		recover: 0.9,
		fromDay: 2,
		// dawn and dusk (F2 adds the evening window and the daytime third)
		hourFrom: 5,
		hourTo: 8,
		group: 4,
		perServer: 10,
		place: "ring",
		senses: { sight: 600, cone: math.pi / 3, dark: 0.5, hear: 1.3 },
	},
	{
		id: CreatureType.Crow,
		name: "Crow",
		kindName: "Crow",
		// 270 u/s in flight
		speed: 9,
		hp: 15,
		dmg: 2,
		exp: 3,
		ranged: false,
		explodes: false,
		rushDamage: 0,
		jumper: false,
		radius: 8,
		dropChance: 0,
		surrenders: true,
		hitDebris: "feather",
		windup: 0.25,
		recover: 2.5,
		fromDay: 2,
		hourFrom: 7,
		hourTo: 18,
		group: 4,
		perServer: 12,
		// the perches are the town's (F3)
		place: "seed",
		senses: { sight: 900, cone: (math.pi * 3) / 4, dark: 0, hear: 1 },
	},
	{
		id: CreatureType.Rats,
		name: "Rat swarm",
		kindName: "Rats",
		// 150 u/s: a zone, not a hunter
		speed: 5,
		// one swarm of 6 at day 1; F4 makes every hit take rats instead of hp
		hp: 60,
		dmg: 2,
		exp: 12,
		ranged: false,
		explodes: false,
		rushDamage: 0,
		jumper: false,
		radius: 36,
		dropChance: 0,
		surrenders: true,
		hitDebris: "fur",
		windup: 0.3,
		recover: 0.6,
		fromDay: 2,
		// out at night (19:00-05:00); in the nest by day (F4)
		hourFrom: 19,
		hourTo: 5,
		group: 1,
		perServer: 3,
		// the nests are the town's (F4)
		place: "seed",
		senses: { sight: 160, cone: math.pi, dark: 1, hear: 1.2 },
	},
	{
		id: CreatureType.Raider,
		name: "Raider",
		kindName: "Raider",
		// 180 u/s running
		speed: 6,
		hp: 120,
		dmg: 14,
		exp: 25,
		ranged: false,
		explodes: false,
		rushDamage: 0,
		jumper: false,
		radius: 17,
		dropChance: 0,
		surrenders: true,
		hitDebris: "cloth",
		windup: 0.35,
		recover: 1.2,
		fromDay: 3,
		hourFrom: 8,
		hourTo: 18,
		group: 2,
		perServer: 4,
		place: "ring",
		senses: { sight: 520, cone: math.pi / 3, dark: 0, hear: 1 },
	},
	{
		id: CreatureType.Spider,
		name: "Giant spider",
		kindName: "Spider",
		// 110 u/s
		speed: 110 / 30,
		hp: 180,
		dmg: 12,
		exp: 40,
		ranged: false,
		explodes: false,
		rushDamage: 0,
		jumper: false,
		radius: 20,
		dropChance: 0,
		// a mutant like the bosses: it dies like the horde (INI-02)
		surrenders: false,
		windup: 0.6,
		recover: 4,
		fromDay: 2,
		hourFrom: 0,
		hourTo: 0,
		group: 1,
		perServer: 3,
		// the infested buildings are the town's (F6)
		place: "seed",
		senses: { sight: 120, cone: math.pi, dark: 1, hear: 1 },
	},
];

/** is this type one of the five non-zombies (types 6..10)? */
export function isCreature(typeId: number): boolean {
	return typeId >= CREATURE_TYPE_MIN && typeId <= CREATURE_TYPE_MAX;
}

/** the row of a creature type, or undefined for anything else (a zombie, garbage) */
export function creatureDef(typeId: number): CreatureDef | undefined {
	if (!isCreature(typeId)) return undefined;
	return CREATURES[typeId - CREATURE_TYPE_MIN];
}

/** at 0 hp: surrenders (dog, crow, rats, raider) instead of dying like the horde (spider, and every zombie) */
export function surrenders(typeId: number): boolean {
	return creatureDef(typeId)?.surrenders === true;
}

/** the bit of TitleStat.CreatureKinds a creature type sets (0..4), or -1 */
export function creatureKindBit(typeId: number): number {
	return isCreature(typeId) ? typeId - CREATURE_TYPE_MIN : -1;
}

/** is the world hour inside the type's window ([from, to), wrapping past midnight; from = to: all day) */
export function creatureOutAt(def: CreatureDef, hour: number): boolean {
	const from = def.hourFrom;
	const to = def.hourTo;
	if (from === to) return true;
	if (from < to) return hour >= from && hour < to;
	return hour >= from || hour < to;
}
