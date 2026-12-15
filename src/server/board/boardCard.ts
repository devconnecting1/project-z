/*
 * MON-08: a ranked survivor's PUBLIC card, the document behind the profile a leaderboard row opens
 * (ProjectZ_BoardCard, keyed by UserId; server/save/stores.ts). SERVER ONLY.
 *
 * Only what is public already: the three numbers the boards rank, the zombies put down (MON-05's server-owned count),
 * the title shown under the name and the outfit and pet everyone in a town sees (MON-04, MON-05). Never coins, a
 * purchase, an item, a name or anything a player typed -- the name is Roblox's, looked up when the profile is asked
 * for, so a renamed account is never shown by its old name. `t` is when the card was written: the profile's "Last
 * played" is read from it (written when something on the card changes, and once a session; no other presence record).
 *
 * Versioned (`v`): a card of an unknown version, or one that does not read as a card, is no card at all -- a profile
 * that is not shown, never one shown wrong.
 */
import { BOARD_VALUE_MAX } from "shared/net/boardNet";

export const CARD_VERSION = 1;

export interface BoardCard {
	v: number;
	bestDay: number;
	level: number;
	bosses: number;
	kills: number;
	/** TITLES id shown under the name, -1 = none */
	title: number;
	/** EQUIPS ids worn, -1 = none */
	outfit: number;
	pet: number;
	/** os.time() of the write */
	t: number;
}

/** the largest id a card carries (TITLES / EQUIPS ids are small indices) */
const ID_MAX = 100000;
/** os.time() with room for centuries (save.ts SAVE_LIMITS.EPOCH_MAX) */
const TIME_MAX = 99999999999;

function whole(v: unknown, min: number, max: number): number | undefined {
	return typeIs(v, "number") && v === v && v % 1 === 0 && v >= min && v <= max ? v : undefined;
}

/** a stored card, read strictly: undefined unless every field is there and in range, at CARD_VERSION */
export function readCard(raw: unknown): BoardCard | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const r = raw as Record<string, unknown>;
	if (r.v !== CARD_VERSION) return undefined;
	const bestDay = whole(r.bestDay, 0, BOARD_VALUE_MAX);
	const level = whole(r.level, 0, BOARD_VALUE_MAX);
	const bosses = whole(r.bosses, 0, BOARD_VALUE_MAX);
	const kills = whole(r.kills, 0, BOARD_VALUE_MAX);
	const title = whole(r.title, -1, ID_MAX);
	const outfit = whole(r.outfit, -1, ID_MAX);
	const pet = whole(r.pet, -1, ID_MAX);
	const t = whole(r.t, 0, TIME_MAX);
	if (
		bestDay === undefined ||
		level === undefined ||
		bosses === undefined ||
		kills === undefined ||
		title === undefined ||
		outfit === undefined ||
		pet === undefined ||
		t === undefined
	) {
		return undefined;
	}
	return { v: CARD_VERSION, bestDay, level, bosses, kills, title, outfit, pet, t };
}

/** what a card says, without its time: a card is rewritten only when this changes (or once a session) */
export function cardSignature(c: BoardCard): string {
	return `${c.bestDay}|${c.level}|${c.bosses}|${c.kills}|${c.title}|${c.outfit}|${c.pet}`;
}
