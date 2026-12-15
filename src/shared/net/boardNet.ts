/*
 * The leaderboards' remote (ReplicatedStorage/PZBoardNet), docs/DESIGN_RULES.md MON-08: the global boards of every
 * server -- best day, level, bosses defeated -- and a survivor's public profile.
 *
 *   BoardRequest  C→S  RemoteFunction  (BoardRequest) → BoardResponse
 *                      top      the top BOARD_TOP of one board, as this server last read it (cached BOARD_CACHE_S)
 *                      profile  one survivor's public card: their place on each board and what they show
 *
 * The client only ASKS. Nothing it sends is a value: no score, no name, no card -- the server writes the boards from
 * its own save of the survivor (server/board/leaderboard.ts), and only when a value goes up. Every request is re-read
 * here (`readBoardRequest`), rate-limited per player and answered from the server's caches; the answer is re-read by
 * the client too (`readBoardResponse`): a remote is a boundary both ways.
 */

export const BOARD_NET_FOLDER = "PZBoardNet";
export const REMOTE_BOARD_REQUEST = "BoardRequest";

/** the three boards, in the order of the window's tabs */
export type BoardId = "bestDay" | "level" | "bosses";
export const BOARD_IDS: ReadonlyArray<BoardId> = ["bestDay", "level", "bosses"];

/** rows a board shows: the top 100 of every server (owner, 2026-12-10), one GetSortedAsync page */
export const BOARD_TOP = 100;
/** how long one read of a board serves the whole server (s): one GetSortedAsync per board per minute at most */
export const BOARD_CACHE_S = 60;
/** the window's Refresh waits this long after the last answer (s); the server's cache decides what is new anyway */
export const BOARD_REFRESH_S = 10;
/** a name's length on the wire, in bytes (Roblox names are 3-20 characters; a display name's UTF-8 can be longer) */
export const BOARD_NAME_MAX = 80;
/** the highest value a board takes (a day, a level, a count): SAVE_LIMITS' ceilings are far under it */
export const BOARD_VALUE_MAX = 100000000;

export type BoardRequest = { kind: "top"; board: BoardId } | { kind: "profile"; userId: number };

/**
 * Why a request got no data (the client words each one, shared/data/lang.ts):
 *   rate         too many requests: try again in a moment
 *   invalid      not a request this remote takes
 *   unavailable  the boards could not be read (the DataStore is down, Studio without API access)
 *   gone         that survivor's profile is not available (erased, a developer, or not someone this player can look up)
 */
export type BoardRefusal = "rate" | "invalid" | "unavailable" | "gone";
const REFUSALS: ReadonlyArray<BoardRefusal> = ["rate", "invalid", "unavailable", "gone"];

/**
 * Where the asking player stands on the boards (every survivor is on them -- owner, 2026-12-10: there is no opt-out;
 * a player's data is erased with the right-to-erasure tooling, tools/rtbf.mjs):
 *   listed  the server keeps them on the boards (their value may still be under the top 100, or under a board's floor)
 *   staff   a developer (the admin list): never ranked
 */
export type BoardStanding = "listed" | "staff";
const STANDINGS: ReadonlyArray<BoardStanding> = ["listed", "staff"];

/** one row of a board: `rank` is a competition rank (a tie shares it: 1, 2, 2, 4) */
export interface BoardRow {
	rank: number;
	userId: number;
	/** the survivor's display name, as Roblox has it ("" = the server could not learn it) */
	name: string;
	value: number;
}

/**
 * A survivor's public card (MON-08): only what the boards already rank and what everyone sees on them in a town --
 * never coins, purchases, items or anything typed. Read from the server's card store (ProjectZ_BoardCard).
 */
export interface BoardProfile {
	userId: number;
	/** display name, and the account's username (the "@name"); "" when unknown */
	name: string;
	user: string;
	/** place on each board, in BOARD_IDS order: 1..BOARD_TOP, 0 = not in the top, -1 = that board could not be read */
	ranks: Array<number>;
	bestDay: number;
	level: number;
	bosses: number;
	/** zombies put down (MON-05's server-owned counter) */
	kills: number;
	/** TITLES id shown under the name (-1 = none) */
	title: number;
	/** EQUIPS ids of the outfit and the pet worn (-1 = none) */
	outfit: number;
	pet: number;
	/** seconds since the card was last written (about when they last played and moved a number on it); -1 = unknown */
	seen: number;
}

export interface BoardResponse {
	ok: boolean;
	reason?: BoardRefusal;
	/** `top` */
	board?: BoardId;
	rows?: Array<BoardRow>;
	/** `top`: seconds since the server read this board */
	age?: number;
	/** `top`: the asking player's own value on this board as the server keeps it (0 = none yet) */
	mine?: number;
	standing?: BoardStanding;
	/** `profile` */
	profile?: BoardProfile;
}

function wholeIn(v: unknown, min: number, max: number): v is number {
	return typeIs(v, "number") && v === v && v % 1 === 0 && v >= min && v <= max;
}

/** a Roblox UserId as the boards take it: a positive whole number (Studio's negative test players are nobody's) */
export function isBoardUserId(v: unknown): v is number {
	return wholeIn(v, 1, 9007199254740991);
}

export function isBoardId(v: unknown): v is BoardId {
	return BOARD_IDS.find(b => b === v) !== undefined;
}

/** the index of a board in BOARD_IDS */
export function boardIndex(board: BoardId): number {
	for (let i = 0; i < BOARD_IDS.size(); i++) if (BOARD_IDS[i] === board) return i;
	return 0;
}

/** a request as the server takes it, or undefined (anything else is "invalid"); extra fields are never read */
export function readBoardRequest(raw: unknown): BoardRequest | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const r = raw as Record<string, unknown>;
	if (r.kind === "top" && isBoardId(r.board)) return { kind: "top", board: r.board };
	if (r.kind === "profile" && isBoardUserId(r.userId)) return { kind: "profile", userId: r.userId };
	return undefined;
}

/** a name off the wire: a string, at most BOARD_NAME_MAX bytes, else "" */
function readName(v: unknown): string {
	return typeIs(v, "string") && v.size() <= BOARD_NAME_MAX ? v : "";
}

/** the rows of an answer, as the client takes them: anything malformed is dropped, at most BOARD_TOP */
export function readBoardRows(raw: unknown): Array<BoardRow> {
	const out = new Array<BoardRow>();
	if (!typeIs(raw, "table")) return out;
	for (const item of raw as Array<unknown>) {
		if (out.size() >= BOARD_TOP) break;
		if (!typeIs(item, "table")) continue;
		const r = item as Record<string, unknown>;
		if (!wholeIn(r.rank, 1, BOARD_TOP) || !isBoardUserId(r.userId) || !wholeIn(r.value, 0, BOARD_VALUE_MAX)) {
			continue;
		}
		out.push({ rank: r.rank, userId: r.userId, name: readName(r.name), value: r.value });
	}
	return out;
}

function readProfile(raw: unknown): BoardProfile | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const p = raw as Record<string, unknown>;
	if (!isBoardUserId(p.userId)) return undefined;
	const ranks = new Array<number>();
	const rawRanks = typeIs(p.ranks, "table") ? (p.ranks as Array<unknown>) : [];
	for (let i = 0; i < BOARD_IDS.size(); i++) {
		const v = rawRanks[i];
		ranks.push(wholeIn(v, -1, BOARD_TOP) ? v : -1);
	}
	const count = (v: unknown): number => (wholeIn(v, 0, BOARD_VALUE_MAX) ? v : 0);
	const id = (v: unknown): number => (wholeIn(v, -1, 100000) ? v : -1);
	return {
		userId: p.userId,
		name: readName(p.name),
		user: readName(p.user),
		ranks,
		bestDay: count(p.bestDay),
		level: count(p.level),
		bosses: count(p.bosses),
		kills: count(p.kills),
		title: id(p.title),
		outfit: id(p.outfit),
		pet: id(p.pet),
		seen: wholeIn(p.seen, -1, BOARD_VALUE_MAX * 10) ? p.seen : -1,
	};
}

/** a server answer as the client takes it */
export function readBoardResponse(raw: unknown): BoardResponse {
	if (!typeIs(raw, "table")) return { ok: false, reason: "unavailable" };
	const r = raw as Record<string, unknown>;
	const out: BoardResponse = { ok: r.ok === true, reason: REFUSALS.find(x => x === r.reason) };
	if (isBoardId(r.board)) out.board = r.board;
	if (r.rows !== undefined) out.rows = readBoardRows(r.rows);
	if (wholeIn(r.age, 0, 86400 * 365)) out.age = r.age;
	if (wholeIn(r.mine, 0, BOARD_VALUE_MAX)) out.mine = r.mine;
	out.standing = STANDINGS.find(s => s === r.standing);
	if (r.profile !== undefined) out.profile = readProfile(r.profile);
	if (out.ok && r.profile !== undefined && out.profile === undefined) {
		out.ok = false;
		out.reason = "unavailable";
	}
	if (!out.ok && out.reason === undefined) out.reason = "unavailable";
	return out;
}

export interface BoardRemotes {
	request: RemoteFunction;
}

/** SERVER ONLY: creates (or reuses) the board remote */
export function createBoardRemotes(): BoardRemotes {
	const storage = game.GetService("ReplicatedStorage");
	let folder = storage.FindFirstChild(BOARD_NET_FOLDER);
	if (folder === undefined || !folder.IsA("Folder")) {
		folder?.Destroy();
		const created = new Instance("Folder");
		created.Name = BOARD_NET_FOLDER;
		created.Parent = storage;
		folder = created;
	}
	const f = folder as Folder;
	const existing = f.FindFirstChild(REMOTE_BOARD_REQUEST);
	if (existing !== undefined && existing.IsA("RemoteFunction")) return { request: existing };
	existing?.Destroy();
	const request = new Instance("RemoteFunction");
	request.Name = REMOTE_BOARD_REQUEST;
	request.Parent = f;
	return { request };
}

/** CLIENT: waits for the board remote (undefined when it does not show up within `timeout` s). Yields. */
export function waitBoardRemotes(timeout: number): BoardRemotes | undefined {
	const storage = game.GetService("ReplicatedStorage");
	const folder = storage.WaitForChild(BOARD_NET_FOLDER, timeout);
	if (folder === undefined) return undefined;
	const request = folder.WaitForChild(REMOTE_BOARD_REQUEST, timeout);
	if (request === undefined || !request.IsA("RemoteFunction")) return undefined;
	return { request };
}
