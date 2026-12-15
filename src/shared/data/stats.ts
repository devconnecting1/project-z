/*
 * The account's STATISTICS: the numbers the Statistics window shows (docs/DESIGN_RULES.md UI-23, client/ui/statistics.ts)
 * that no other part of the save already keeps (`zombieKills`, `bossKills`, `bestDay` and the title counters are read
 * where they are).
 *
 * Every number here is counted by the SERVER, on events it decided, and written only by server/save/stats.ts; the client
 * only reads (`PlayerSaveData.stats`, save v9). A report cannot move one (`sanitizeClientReport` copies the array from
 * the trusted save), and the wallet only ever lets a client copy grow.
 *
 * Three kinds, each with its own rule:
 *   - a COUNT only grows (`+n`), and has a ceiling PER MINUTE of play: no honest minute adds more than `perMinute`, so a
 *     bug or a flood of one event cannot write a number a person could not have played (the same plausibility the day,
 *     level and boss credits have, server/main.server.ts);
 *   - a BEST only rises (the most zombies put down in one night lived);
 *   - a STAMP is a time (os.time) only moving forward: the last time the server closed this survivor's session.
 *
 * RULES OF THE TABLE: one number per id, in the save at `stats[id]`; a new stat is a new row at the END (never
 * reordered, as `TitleStat` and the title ids), and `STAT_COUNT` follows it. What each one counts, and where:
 *
 *   PlaySeconds      seconds spent in the world (alive or on the ground), counted by the simulation's tick
 *   Distance         metres walked on foot (never on a vehicle, which the Rider achievement counts): the SERVER's own
 *                    steps, 55 u to the metre (DESIGN_RULES ESC)
 *   DamageDealt      health taken off zombies and bosses by this survivor's weapons and rams (a turret's is the
 *                    machine's, not theirs)
 *   DamageTaken      health the horde, the bosses, blasts and crashes took from this survivor (armour already off;
 *                    hunger and poison are the body's, not a blow)
 *   ShotsFired       gun shots: rifles, pistols, machine guns, shotguns, snipers -- a trigger pull is one shot, whatever
 *                    the pellets. A blade, a bow, a flame and the stun gun are not shots
 *   ShotsHit         shots of which at least one pellet reached a zombie or a boss (never more than ShotsFired)
 *   ItemsLooted      items the server put in the backpack from the street, a search or a pile
 *   MedicinesUsed    medicines used (the kit, the bandage, the pills, the injection: `isMedicine`)
 *   HealthRestored   health the body got back by a usable or by healing by itself
 *   Deaths           deaths of the survivor, every life (the ones the server decided)
 *   NewLives         lives begun after the first one (a New game, the end of a world, a room's start)
 *   BestNight        the most zombies put down in one night lived whole (the biggest horde faced)
 *   LastSeen         the time the server last closed this survivor's session (the last visit)
 *   CreaturesBeaten  non-zombies this survivor beat with the killing blow -- a dog, a crow, a rat swarm or a raider put
 *                    to flight, a spider brought down (docs/ENEMIES.md §2.6; never a zombie, INI-04)
 *   RaidersRouted    of those, the raiders who gave up (ENEMIES §3.4)
 */
import type { UsableDef } from "./usables";

export const PlayStat = {
	PlaySeconds: 0,
	Distance: 1,
	DamageDealt: 2,
	DamageTaken: 3,
	ShotsFired: 4,
	ShotsHit: 5,
	ItemsLooted: 6,
	MedicinesUsed: 7,
	HealthRestored: 8,
	Deaths: 9,
	NewLives: 10,
	BestNight: 11,
	LastSeen: 12,
	CreaturesBeaten: 13,
	RaidersRouted: 14,
} as const;
export type PlayStat = (typeof PlayStat)[keyof typeof PlayStat];

/** how many numbers `stats` holds */
export const STAT_COUNT = 15;

export type StatKind = "count" | "best" | "stamp";

/** the ceiling of a count: far past anything played, and a whole number in a double */
export const STAT_COUNT_MAX = 2000000000;
/** the ceiling of a best: a night's zombies (the horde stops at 150 at a time, MP-09) */
export const STAT_BEST_MAX = 1000000;
/** the ceiling of a stamp: an os.time() with room for centuries (SAVE_LIMITS.EPOCH_MAX) */
export const STAT_STAMP_MAX = 99999999999;

export interface StatDef {
	id: number;
	/** the name the code and the tests use */
	key: string;
	kind: StatKind;
	/**
	 * The most a COUNT may grow in one minute of play (0 = no limit: a best or a stamp). Generous on purpose -- it is
	 * the ceiling of what a person could play, not an average -- so an honest minute never meets it.
	 */
	perMinute: number;
}

export const STATS: ReadonlyArray<StatDef> = [
	// seconds in a minute, with room for the ticks a late server repays
	{ id: PlayStat.PlaySeconds, key: "playSeconds", kind: "count", perMinute: 90 },
	// the fastest walker (speed skill, boots, adrenaline, a knock-back) covers ~28,800 u a minute, ~520 m
	{ id: PlayStat.Distance, key: "distance", kind: "count", perMinute: 1000 },
	// a shotgun's pellets at the fastest cadence, a whole horde in reach: ~2,000 a second
	{ id: PlayStat.DamageDealt, key: "damageDealt", kind: "count", perMinute: 120000 },
	{ id: PlayStat.DamageTaken, key: "damageTaken", kind: "count", perMinute: 20000 },
	// one resolution per command, SIM_HZ a second (server/sim/combat.ts)
	{ id: PlayStat.ShotsFired, key: "shotsFired", kind: "count", perMinute: 3600 },
	{ id: PlayStat.ShotsHit, key: "shotsHit", kind: "count", perMinute: 3600 },
	{ id: PlayStat.ItemsLooted, key: "itemsLooted", kind: "count", perMinute: 5000 },
	// a usable every 0.25 s (USE_COOLDOWN_S)
	{ id: PlayStat.MedicinesUsed, key: "medicinesUsed", kind: "count", perMinute: 240 },
	{ id: PlayStat.HealthRestored, key: "healthRestored", kind: "count", perMinute: 15000 },
	{ id: PlayStat.Deaths, key: "deaths", kind: "count", perMinute: 30 },
	{ id: PlayStat.NewLives, key: "newLives", kind: "count", perMinute: 6 },
	{ id: PlayStat.BestNight, key: "bestNight", kind: "best", perMinute: 0 },
	{ id: PlayStat.LastSeen, key: "lastSeen", kind: "stamp", perMinute: 0 },
	// a pack, a flock and a pair in one minute is about the most a fight can beat (ENEMIES §6.5)
	{ id: PlayStat.CreaturesBeaten, key: "creaturesBeaten", kind: "count", perMinute: 60 },
	{ id: PlayStat.RaidersRouted, key: "raidersRouted", kind: "count", perMinute: 30 },
];

/** the largest value stat `i` holds in the save (anything past it is read back clamped) */
export function statMax(i: number): number {
	const def = STATS[i];
	if (def === undefined) return STAT_COUNT_MAX;
	if (def.kind === "best") return STAT_BEST_MAX;
	if (def.kind === "stamp") return STAT_STAMP_MAX;
	return STAT_COUNT_MAX;
}

/** is stat `i` a time (the last visit): the one the wallet never carries, because it only moves when a session closes */
export function statIsStamp(i: number): boolean {
	return STATS[i]?.kind === "stamp";
}

/** world units to a metre (DESIGN_RULES ESC: 1 m ~ 55 u) */
export const UNITS_PER_METRE = 55;

/**
 * Is this usable a MEDICINE (what MedicinesUsed counts)? Not food: nothing that fills the stomach, and it either
 * heals or gives a timed effect (the first aid kit, the bandage, the pain killer, the adrenaline, the sedative).
 * Read off the data, so a new medicine counts without a line here.
 */
export function isMedicine(u: UsableDef): boolean {
	return u.hunger === 0 && (u.hp > 0 || u.speed > 0 || u.calm > 0 || u.pain > 0);
}
