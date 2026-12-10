/*
 * The wipe of 2026-12-10 (the owner's order: "resetar todos os dados dos jogadores... todos pro começo"): the testers'
 * saves had levels, coins and items an admin gave them for fun. EVERY save that is older than this moment starts again
 * from a new player's, once, at its next load -- no tool to run, no DataStore key to delete by hand (the owner has no PC
 * and no Open Cloud key for it).
 *
 * How a save is "older": `titleEpoch` already says which history a save is (shared/game/save.ts: 0 for a save from
 * v4, else the os.time() it was started or last reset at). A save whose epoch is before WIPE_BEFORE_EPOCH belongs to
 * the history that ended here. The new save's epoch is at least WIPE_BEFORE_EPOCH, so it is never wiped twice, and the
 * title record of the old history is replaced by it (server/save/titleRecord.ts: an older epoch is never merged back).
 *
 * What is NOT wiped: what was paid for in Robux (the receipts and the costumes bought with them, `carryRobuxPurchases`:
 * real money is never taken back, docs/SHOP.md) and the player's settings. Everything earned in the game starts over:
 * level, skills, coins (a new player's starting coins), items, achievements, titles, records, the life.
 *
 * Raising the cutoff wipes everyone again: do it only on purpose. A future wipe is one new constant.
 */
import { ECONOMY } from "shared/data/shop";
import { carryRobuxPurchases, defaultSave, PlayerSaveData, SAVE_LIMITS } from "shared/game/save";

/** 2026-12-10 08:00 UTC: every save that began before this is wiped at its next load */
export const WIPE_BEFORE_EPOCH = 1796889600;

/** the cutoff in force: WIPE_BEFORE_EPOCH, but a test world has no history to wipe (setWipeCutoff) */
let cutoff = WIPE_BEFORE_EPOCH;

/** TESTS ONLY (tools/luau-shim.mjs sets it to 0 for every Node suite; test:save sets it back to test the wipe itself) */
export function setWipeCutoff(epoch: number): void {
	cutoff = epoch;
}

/** does this stored save belong to a history the wipe ended */
export function needsWipe(save: PlayerSaveData): boolean {
	return save.titleEpoch < cutoff;
}

/** the new player's save that replaces `old`: Robux purchases and settings carried, everything else a start */
export function wipedSave(old: PlayerSaveData, now: number): PlayerSaveData {
	const fresh = defaultSave();
	fresh.money = ECONOMY.STARTING_COINS;
	fresh.settings = old.settings;
	carryRobuxPurchases(old, fresh);
	fresh.titleEpoch = math.min(math.max(now, WIPE_BEFORE_EPOCH), SAVE_LIMITS.EPOCH_MAX);
	return fresh;
}
