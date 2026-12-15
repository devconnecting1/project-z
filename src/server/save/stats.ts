/*
 * The statistics, counted by the SERVER (docs/DESIGN_RULES.md UI-23, MP-00). The only code that writes `stats` into a live
 * save (shared/data/stats.ts says what each number is); the Statistics window (client/ui/statistics.ts) only reads them.
 *
 *   creditStat     `amount` more of a COUNT (whole numbers; a part of one is kept for the updated call), within the
 *                  ceiling the stat has PER MINUTE of play (`STATS[i].perMinute`): the server's events are its own, but
 *                  a bug or a flood of one kind must not write a number a person could not have played, so what a
 *                  minute may add is bounded, as the day, level and boss credits are (server/main.server.ts)
 *   raiseStat      a BEST: only ever the larger value (the biggest night)
 *   stampVisit     the LAST VISIT: the time a session was closed, only forward
 *   stepStats      one tick of the minute's allowance: every count's budget refills by its share of the time that passed
 *   creditWalked   world units walked, as metres
 *   startLife      the new life a New game, a world's end or a room gives: `resetRun` and one more life counted
 *
 * Callers are the server's own events (server/sim/*: the tick, the combat, the backpack; server/main.server.ts for the
 * visit), and each has already asked whether the run pays where it matters (§9.3: an admin's help in a run counts for
 * nothing a reward could ride on). Nothing a client sends reaches this file: `sanitizeClientReport` copies `stats` from
 * the trusted save, and a client's own copy only grows by the wallet (`applyWallet`).
 *
 * The allowance lives in a WeakMap keyed by the live save (one table per session, §6.3): it is not part of the save
 * (never written to the DataStore), it starts full when the session first counts something, and it goes with the save.
 *
 * Pure: no Instances, no services, no os.clock -- time is the simulation's `dt`, so tools/test-stats.mjs drives it
 * directly and through the real ServerSimulation.
 */
import { PlayStat, STATS, STAT_COUNT, UNITS_PER_METRE, statMax } from "shared/data/stats";
import { PlayerSaveData, resetRun } from "shared/game/save";
import { isFiniteNumber } from "shared/net/codec";

interface Meter {
	/** what each count may still add before the minute's ceiling (refilled by `stepStats`) */
	left: Array<number>;
	/** the part of a whole number not yet added (a tick's seconds, a step's world units, a hit point's fraction) */
	frac: Array<number>;
}

const meters = new WeakMap<PlayerSaveData, Meter>();

function meterOf(save: PlayerSaveData): Meter {
	let m = meters.get(save);
	if (m === undefined) {
		m = { left: [], frac: [] };
		for (const def of STATS) {
			m.left.push(def.perMinute);
			m.frac.push(0);
		}
		meters.set(save, m);
	}
	return m;
}

/** the save's number for `stat`, zero for a save that predates the array (a v8 table in a test) */
function valueOf(save: PlayerSaveData, stat: number): number {
	return save.stats[stat] ?? 0;
}

/**
 * `dt` seconds of the minute's allowance: every count's budget refills by its ceiling's share of the time, never past
 * the ceiling. Called once per survivor per tick by the simulation, before the tick's events are credited.
 */
export function stepStats(save: PlayerSaveData, dt: number): void {
	if (!isFiniteNumber(dt) || dt <= 0) return;
	const m = meterOf(save);
	for (const def of STATS) {
		if (def.perMinute <= 0) continue;
		m.left[def.id] = math.min(def.perMinute, m.left[def.id] + (def.perMinute * dt) / 60);
	}
}

/**
 * `amount` more of the count `stat`: the whole numbers of it, within what this minute still allows, never past the
 * stat's ceiling. Answers what was added (0 for junk, a stat that is not a count, or an exhausted minute). The part of a
 * number that is not whole yet is kept for the updated call, so a hit point or a tick's seconds are not lost to rounding.
 * Shots hit never pass shots fired (an accuracy above 100% is not a thing).
 */
export function creditStat(save: PlayerSaveData, stat: number, amount: number): number {
	const def = STATS[stat];
	if (def === undefined || def.kind !== "count") return 0;
	if (!isFiniteNumber(amount) || amount <= 0) return 0;
	const m = meterOf(save);
	const total = m.frac[stat] + amount;
	let whole = math.floor(total);
	m.frac[stat] = total - whole;
	if (whole <= 0) return 0;
	const room = math.floor(m.left[stat]);
	if (whole > room) whole = math.max(0, room);
	if (whole <= 0) return 0;
	let updated = math.min(statMax(stat), valueOf(save, stat) + whole);
	if (stat === PlayStat.ShotsHit) updated = math.min(updated, valueOf(save, PlayStat.ShotsFired));
	const added = updated - valueOf(save, stat);
	if (added <= 0) return 0;
	save.stats[stat] = updated;
	m.left[stat] -= added;
	return added;
}

/** a BEST: `value` when it is larger than what the save holds (whole numbers, within the stat's ceiling) */
export function raiseStat(save: PlayerSaveData, stat: number, value: number): boolean {
	const def = STATS[stat];
	if (def === undefined || def.kind !== "best") return false;
	if (!isFiniteNumber(value) || value <= 0) return false;
	const updated = math.min(statMax(stat), math.floor(value));
	if (updated <= valueOf(save, stat)) return false;
	save.stats[stat] = updated;
	return true;
}

/**
 * The server closed this survivor's session at `now` (os.time, seconds): the updated visit reads it as the last one. Only
 * forward, and never past the stamp's ceiling; a clock that went back changes nothing.
 */
export function stampVisit(save: PlayerSaveData, now: number): boolean {
	const def = STATS[PlayStat.LastSeen];
	if (def === undefined || !isFiniteNumber(now) || now <= 0) return false;
	const updated = math.min(statMax(PlayStat.LastSeen), math.floor(now));
	if (updated <= valueOf(save, PlayStat.LastSeen)) return false;
	save.stats[PlayStat.LastSeen] = updated;
	return true;
}

/** `units` world units walked on foot, as metres (the part of a metre is kept for the updated step) */
export function creditWalked(save: PlayerSaveData, units: number): number {
	return creditStat(save, PlayStat.Distance, units / UNITS_PER_METRE);
}

/** the numbers of a save, one per PlayStat, as a fresh list (tests and the admin's reading) */
export function statsOf(save: PlayerSaveData): Array<number> {
	const out: Array<number> = [];
	for (let i = 0; i < STAT_COUNT; i++) out.push(valueOf(save, i));
	return out;
}

/**
 * A new life begins (a New game, the end of a world, a room's start): the run starts over (`resetRun`: day 1, the starter
 * kit) and the statistics count one more life. The statistics themselves are lifetime: a new life never takes one back.
 */
export function startLife(save: PlayerSaveData, count = true): void {
	resetRun(save);
	// `count` false: the caller counts the life itself once it stands (a New game whose new life failed is asked again)
	if (count) creditStat(save, PlayStat.NewLives, 1);
}
