/*
 * Rooms: a group gathers in a lobby, a countdown runs, and at zero everyone travels together to a new server where the
 * town is generated, with only the people in the room (docs/ROOMS.md; the owner's request of 2026-12-10). The wire between
 * client/net/roomsClient.ts and server/rooms/*; pure, shared, and the CONTRACT both sides are written against.
 *
 *   Rooms  RemoteEvent in ReplicatedStorage/Net
 *     C→S  { k: "list" }                                  the open rooms I may see (public, and my friends')
 *          { k: "create", kind, max, wait }               a room of my own (I am its host)
 *          { k: "join", id }                              a room from the list
 *          { k: "joinCode", code }                        a private room, by its code
 *          { k: "leave" }                                 out of my room (the host leaving closes it)
 *          { k: "startNow" }                              host only: go before the clock
 *          { k: "kick", slot }                            host only: out of the room (by the slot the list shows)
 *     S→C  { k: "list", rooms }                           the answer to "list"
 *          { k: "room", room }                            the room I am in changed (or I just entered it): the whole view
 *          { k: "left", why }                             I am not in a room any more (and why)
 *          { k: "go", s, why? }                           the trip: "going" | "retry" | "failed" (why), like Match's trip
 *          { k: "refused", why }                          why a request did nothing
 *
 * What the client may say is small and names nobody and nothing by a secret: it never names a place, a server, an access
 * code of a reservation, a UserId, a time or a headcount of the room -- the server owns the host, the friends, the
 * members, the clock and the reservation (MP-00). A message that is not exactly one of these shapes is dropped and
 * counted (server/rooms/roomsHost.ts), the same as Match.
 */

/** the remote, inside the Net folder of shared/net/net.ts */
export const REMOTE_ROOMS = "Rooms";

// ---------------------------------------------------------------- limits (the owner's answers, 2026-12-10)

/** the most a room holds, host included (the Roblox place's MaxPlayers is set to this: Creator Hub, Game Settings) */
export const ROOM_MAX = 8;
/**
 * Safe launch ceiling. The core simulation and its published budget are validated for six survivors today
 * (mpConfig.MAX_PLAYERS, docs/MULTIPLAYER.md §3.2). ROOM_MAX remains the product ceiling of eight, but the server
 * must not admit seven or eight until server-sim, AI and replication runs with eight demonstrate the same p95 budget.
 */
export const ROOM_MAX_SAFE = 6;
export const ROOM_MIN = 1;

/** the clock a room starts with (host's choice in ROOM_WAITS), in seconds */
export const ROOM_WAIT_S = 90;
export const ROOM_WAITS: ReadonlyArray<number> = [30, 60, 90, 120];
/** a friends-only or private room may wait longer: the host invites from outside the game */
export const ROOM_WAIT_LONG_S = 300;

/** how long the host is asked "start solo?" when the clock runs out with only them in the room */
export const ROOM_SOLO_ASK_S = 15;

/** a room code: this long, drawn from letters and digits without I, O, 0 and 1 */
export const ROOM_CODE_LEN = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type RoomKind = "public" | "friends" | "private";
export const ROOM_KINDS: ReadonlyArray<RoomKind> = ["public", "friends", "private"];

/** open: gathering; starting: the clock reached zero and the server is reserving; started: everyone left for the match; ended */
export type RoomState = "open" | "starting" | "started" | "ended";

// ---------------------------------------------------------------- views

/** a room in the list: enough to choose one, and nothing that identifies a person beyond the host's display name */
export interface RoomListing {
	/** the id Join answers to (random, not guessable; NOT the private code) */
	id: string;
	hostName: string;
	kind: RoomKind;
	n: number;
	max: number;
	/** seconds the clock still has (server time, at the moment of the answer) */
	left: number;
}

/** a member as the room shows them: a name, and a slot the host's Kick names (never a UserId) */
export interface RoomMember {
	slot: number;
	name: string;
	host: boolean;
	you: boolean;
}

/** the room I am in */
export interface RoomView {
	id: string;
	/** the private code, only for a member of a friends-only or private room (to invite by); "" for a public one */
	code: string;
	kind: RoomKind;
	state: RoomState;
	max: number;
	members: Array<RoomMember>;
	/** seconds on the clock (server time, at the moment of the message); the client counts down from it */
	left: number;
	/** true when the clock ran out with only the host in: "start solo?" is being asked */
	askSolo: boolean;
	/** am I the host (the buttons Start now and Kick are mine) */
	host: boolean;
}

export type RoomRefusal =
	| "rate" // too many requests
	| "busy" // a request of mine is still being answered / a trip is going
	| "inRoom" // I am in a room already
	| "notInRoom"
	| "notHost"
	| "full"
	| "closed" // the room started, ended or never existed
	| "code" // no private room has this code
	| "kicked" // the host removed me from that room
	| "friends" // a friends-only room and I am not the host's friend
	| "loading" // my save is not loaded yet
	| "studio" // TeleportService does not run in Studio
	| "unavailable" // no MemoryStore / TeleportService
	| "danger" // my body is in a fight on this server (MP-25's rule)
	| "inWorld"; // only from the lobby, not from inside a town
export const ROOM_REFUSALS: ReadonlyArray<RoomRefusal> = [
	"rate",
	"busy",
	"inRoom",
	"notInRoom",
	"notHost",
	"full",
	"closed",
	"code",
	"kicked",
	"friends",
	"loading",
	"studio",
	"unavailable",
	"danger",
	"inWorld",
];

/** why I am out of a room without asking */
export type RoomLeft = "closed" | "kicked" | "started" | "ended" | "hostLeft" | "timeout";
export const ROOM_LEFTS: ReadonlyArray<RoomLeft> = ["closed", "kicked", "started", "ended", "hostLeft", "timeout"];

// ---------------------------------------------------------------- C→S

export type RoomsRequest =
	| { k: "list" }
	| { k: "create"; kind: RoomKind; max: number; wait: number }
	| { k: "join"; id: string }
	| { k: "joinCode"; code: string }
	| { k: "leave" }
	| { k: "startNow" }
	| { k: "kick"; slot: number };

function isKind(v: unknown): v is RoomKind {
	for (const k of ROOM_KINDS) if (k === v) return true;
	return false;
}

function isWholeNumber(v: unknown): v is number {
	return typeIs(v, "number") && v === math.floor(v) && v === v;
}

/** an id: short, printable, no spaces (the server makes them; this only bounds what it reads back) */
function isId(v: unknown): v is string {
	return typeIs(v, "string") && v.size() >= 4 && v.size() <= 24 && v.find("^[%w]+$")[0] !== undefined;
}

/** the alphabet's letters in lower case, in the same order (a code typed in lower case is the same code; UI-03 forbids changing a text's case) */
const ROOM_CODE_LOWER = "abcdefghjklmnpqrstuvwxyz23456789";

/** a code as typed: the alphabet's characters in either case, exactly ROOM_CODE_LEN long, in upper case; else undefined */
export function cleanRoomCode(raw: unknown): string | undefined {
	if (!typeIs(raw, "string") || raw.size() !== ROOM_CODE_LEN) {
		return undefined;
	}
	let out = "";
	for (let i = 1; i <= raw.size(); i++) {
		const c = raw.sub(i, i);
		const up = ROOM_CODE_ALPHABET.find(c, 1, true)[0];
		const lo = ROOM_CODE_LOWER.find(c, 1, true)[0];
		const at = up ?? lo;
		if (at === undefined) {
			return undefined;
		}
		out += ROOM_CODE_ALPHABET.sub(at, at);
	}
	return out;
}

/**
 * The only shapes the server reads; anything else is undefined (dropped and counted). `max` and `wait` are CHECKED here
 * to be whole numbers; the server then clamps them to what it allows today (ROOM_MAX_SAFE, ROOM_WAITS): it never takes
 * the client's number as an order.
 */
function hasOnlyKeys(t: Record<string, unknown>, allowed: ReadonlyArray<string>): boolean {
	let count = 0;
	for (const key in t) {
		count += 1;
		if (!allowed.includes(key as string)) return false;
	}
	return count === allowed.size();
}

export function readRoomsRequest(raw: unknown): RoomsRequest | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	if (t.k === "list" && hasOnlyKeys(t, ["k"])) return { k: "list" };
	if (t.k === "leave" && hasOnlyKeys(t, ["k"])) return { k: "leave" };
	if (t.k === "startNow" && hasOnlyKeys(t, ["k"])) return { k: "startNow" };
	if (
		t.k === "create" &&
		hasOnlyKeys(t, ["k", "kind", "max", "wait"]) &&
		isKind(t.kind) &&
		isWholeNumber(t.max) &&
		isWholeNumber(t.wait)
	) {
		return { k: "create", kind: t.kind, max: t.max, wait: t.wait };
	}
	if (t.k === "join" && hasOnlyKeys(t, ["k", "id"]) && isId(t.id)) return { k: "join", id: t.id };
	if (t.k === "joinCode" && hasOnlyKeys(t, ["k", "code"])) {
		const code = cleanRoomCode(t.code);
		if (code !== undefined) return { k: "joinCode", code };
	}
	if (t.k === "kick" && hasOnlyKeys(t, ["k", "slot"]) && isWholeNumber(t.slot) && t.slot >= 1 && t.slot <= ROOM_MAX) {
		return { k: "kick", slot: t.slot };
	}
	return undefined;
}

// ---------------------------------------------------------------- the server's side of the numbers

/** the max a room is made with: the client's ask, kept inside [ROOM_MIN, the safe ceiling] */
export function clampRoomMax(ask: number, ceiling: number = ROOM_MAX_SAFE): number {
	return math.max(ROOM_MIN, math.min(math.min(ceiling, ROOM_MAX), ask));
}

/** the clock a room is made with: the nearest of ROOM_WAITS, or up to ROOM_WAIT_LONG_S for friends and private rooms */
export function clampRoomWait(ask: number, kind: RoomKind): number {
	if (kind !== "public" && ask > ROOM_WAITS[ROOM_WAITS.size() - 1]) return math.min(ask, ROOM_WAIT_LONG_S);
	let best = ROOM_WAIT_S;
	let bestD = math.huge;
	for (const w of ROOM_WAITS) {
		const d = math.abs(w - ask);
		if (d < bestD) {
			bestD = d;
			best = w;
		}
	}
	return best;
}

// ---------------------------------------------------------------- the match server's ticket (TeleportData)

/**
 * The ticket a member travels with: it only tells the match server WHICH room to look up. It decides nothing -- who may
 * enter comes from the room's own record in the MemoryStore, never from this (docs/MULTIPLAYER.md §7.4: TeleportData
 * passes through the client).
 */
export interface RoomTicket {
	pz: 1;
	route: "room";
	room: string;
	trip: string;
}

/** Server-to-client notices. No internal user IDs, job IDs, reserved IDs or access codes cross this boundary. */
export type RoomNotice =
	| { k: "list"; rooms: Array<RoomListing> }
	| { k: "room"; room: RoomView }
	| { k: "left"; why: RoomLeft }
	| { k: "go"; s: "going" | "retry" | "failed"; why?: string }
	| { k: "refused"; why: RoomRefusal };

function isRoomState(v: unknown): v is RoomState {
	return v === "open" || v === "starting" || v === "started" || v === "ended";
}
function isRoomLeft(v: unknown): v is RoomLeft {
	for (const x of ROOM_LEFTS) if (x === v) return true;
	return false;
}
function isRoomRefusal(v: unknown): v is RoomRefusal {
	for (const x of ROOM_REFUSALS) if (x === v) return true;
	return false;
}
function readListing(v: unknown): RoomListing | undefined {
	if (!typeIs(v, "table")) return undefined;
	const x = v as Record<string, unknown>;
	if (!isId(x.id) || !typeIs(x.hostName, "string") || !isKind(x.kind)) return undefined;
	if (!isWholeNumber(x.n) || !isWholeNumber(x.max) || !isWholeNumber(x.left)) return undefined;
	if (x.n < 1 || x.max < 1 || x.max > ROOM_MAX_SAFE || x.n > x.max || x.left < 0) return undefined;
	return { id: x.id, hostName: x.hostName, kind: x.kind, n: x.n, max: x.max, left: x.left };
}
function readRoomMember(v: unknown): RoomMember | undefined {
	if (!typeIs(v, "table")) return undefined;
	const x = v as Record<string, unknown>;
	if (!isWholeNumber(x.slot) || x.slot < 1 || x.slot > ROOM_MAX_SAFE) return undefined;
	if (!typeIs(x.name, "string") || !typeIs(x.host, "boolean") || !typeIs(x.you, "boolean")) return undefined;
	return { slot: x.slot, name: x.name, host: x.host, you: x.you };
}
function readRoomView(v: unknown): RoomView | undefined {
	if (!typeIs(v, "table")) return undefined;
	const x = v as Record<string, unknown>;
	if (!isId(x.id) || !typeIs(x.code, "string") || !isKind(x.kind) || !isRoomState(x.state)) return undefined;
	if (!isWholeNumber(x.max) || x.max < 1 || x.max > ROOM_MAX_SAFE || !isWholeNumber(x.left) || x.left < 0)
		return undefined;
	if (!typeIs(x.members, "table") || !typeIs(x.askSolo, "boolean") || !typeIs(x.host, "boolean")) return undefined;
	const members: Array<RoomMember> = [];
	for (const raw of x.members as Array<unknown>) {
		const member = readRoomMember(raw);
		if (member === undefined || members.size() >= ROOM_MAX_SAFE) return undefined;
		members.push(member);
	}
	if (members.size() === 0 || members.size() > x.max) return undefined;
	if (x.kind === "public" && x.code !== "") return undefined;
	if (x.kind !== "public" && x.code !== "" && cleanRoomCode(x.code) === undefined) return undefined;
	return {
		id: x.id,
		code: x.code,
		kind: x.kind,
		state: x.state,
		max: x.max,
		members,
		left: x.left,
		askSolo: x.askSolo,
		host: x.host,
	};
}

/** Strictly decode a notice before the UI sees it; malformed server messages are ignored. */
export function readRoomsNotice(raw: unknown): RoomNotice | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const x = raw as Record<string, unknown>;
	if (x.k === "list" && typeIs(x.rooms, "table")) {
		const rooms: Array<RoomListing> = [];
		for (const item of x.rooms as Array<unknown>) {
			const room = readListing(item);
			if (room === undefined || rooms.size() >= 40) return undefined;
			rooms.push(room);
		}
		return { k: "list", rooms };
	}
	if (x.k === "room") {
		const room = readRoomView(x.room);
		return room !== undefined ? { k: "room", room } : undefined;
	}
	if (x.k === "left" && isRoomLeft(x.why)) return { k: "left", why: x.why };
	if (x.k === "go" && (x.s === "going" || x.s === "retry" || x.s === "failed")) {
		if (x.why !== undefined && (!typeIs(x.why, "string") || x.why.size() > 120)) return undefined;
		return { k: "go", s: x.s, why: x.why as string | undefined };
	}
	if (x.k === "refused" && isRoomRefusal(x.why)) return { k: "refused", why: x.why };
	return undefined;
}
