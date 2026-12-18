/*
 * Rooms, the pure part (docs/ROOMS.md, docs/MULTIPLAYER.md "Salas", DESIGN_RULES MP-27): the room's record as the
 * MemoryStore keeps it, every change to it as a PURE transform (old record -> new record and what happened), the views
 * the wire carries (shared/rooms/roomWire.ts), who decides at zero, the per-player gates and the room code. No
 * Instance, no service, no clock of its own: server/rooms/roomLobby.ts and roomMatch.ts feed it, tools/test-rooms.mjs
 * drives it directly.
 *
 *   open ──(the clock reaches zero with 2+ members, or Start now)──> starting ──(reserved: the access code stored)──> started
 *     │                                                                                                         │
 *     ├─(only the host at zero: "start solo?" for ROOM_SOLO_ASK_S, then Play solo)──> ended                      │
 *     └─(the host leaves / their server is gone)──> ended                               (the match's town falls)──> ended
 *
 * THE RECORD is the truth (one MemoryStoreHashMap item, server/rooms/roomStore.ts): members by UserId with the JobId of
 * the server that holds them, the kicked, the clock as an ABSOLUTE server time (os.time: every server and every client
 * shows the same zero), and -- server only -- the reservation's access code and the reserved server's PrivateServerId.
 * Every change is an UpdateAsync whose transform is one of the functions below: pure (it may run again on a conflict),
 * copying, and cancelling (no `next`) when the change does not apply -- so two joins racing for the last seat can never
 * both pass `max`.
 *
 * NOTHING HERE TRUSTS THE CLIENT: the host, the members, the time, the max and the kind come from the server that wrote
 * them; a record read back is checked field by field (`readRoomRecord`) and anything else is not a room.
 */
import {
	ROOM_CODE_ALPHABET,
	ROOM_CODE_LEN,
	ROOM_KINDS,
	ROOM_MAX,
	ROOM_MAX_SAFE,
	ROOM_SOLO_ASK_S,
	RoomKind,
	RoomLeft,
	RoomListing,
	RoomMember,
	RoomRefusal,
	RoomState,
	RoomTicket,
	RoomView,
	clampRoomMax,
	clampRoomWait,
} from "shared/rooms/roomWire";
import type { TripFailure } from "shared/match/matchWire";
import { MAX_PLAYERS } from "shared/net/mpConfig";

// ---------------------------------------------------------------- the numbers

/**
 * The players a public LOBBY server holds (the owner's decision, 2026-12-10: the place's MaxPlayers in the Creator
 * Hub, Game Settings -> Places, is 32). The lobby is where rooms are made and joined; its town still admits only
 * MAX_PLAYERS bodies at once (shared/net/mpConfig.ts) -- the others wait in the lobby, or make a room.
 */
export const LOBBY_MAX = 32;
/**
 * The seats a room opens with: the contract's ceiling (ROOM_MAX_SAFE, 4 since the owner's order of 2026-12-18) held to what a match
 * server's town can admit at once (MAX_PLAYERS bodies, shared/net/mpConfig.ts): a seat whose member could never enter
 * the town is not a seat. When MAX_PLAYERS is raised (a protocol and simulation change, measured: docs/ROOMS.md §6),
 * this follows by itself; lowering ROOM_MAX_SAFE is the way back.
 */
export const ROOM_SEATS = math.min(ROOM_MAX_SAFE, MAX_PLAYERS);

/** the record's shape version: a server reads only its own */
export const ROOM_RECORD_V = 1;
/** a room record lives this long unless renewed (s): a room whose every server died is gone on its own */
export const ROOM_TTL_S = 300;
/** each server holding members of a room renews them (and the record's TTL) this often (s) */
export const ROOM_RENEW_S = 30;
/** a member whose server has not renewed them this long is gone (their server died); the host too (s) */
export const MEMBER_STALE_S = 75;
/** a room left "starting" with no reservation this long: the server that was reserving is gone, another takes over (s) */
export const START_STALE_S = 30;

/** the S→C messages of the Rooms remote (shared/rooms/roomWire.ts header; the client reads them) */
export type RoomGo = "going" | "retry" | "failed";
export type RoomsNotice =
	| { k: "list"; rooms: Array<RoomListing> }
	| { k: "room"; room: RoomView }
	| { k: "left"; why: RoomLeft }
	| { k: "go"; s: RoomGo; why?: TripFailure }
	| { k: "refused"; why: RoomRefusal };

// ---------------------------------------------------------------- the record

export interface RoomMemberRecord {
	/** UserId (server only: never on the wire) */
	id: number;
	/** the display name the room shows */
	name: string;
	/** the JobId of the server that holds them */
	job: string;
	/** the seat, 1..ROOM_MAX, kept while they stay (the host's Kick names it); the host is 1 */
	slot: number;
	/** unix seconds their server last renewed them */
	t: number;
}

export interface RoomRecord {
	v: number;
	id: string;
	kind: RoomKind;
	/** the host's UserId and display name */
	host: number;
	hostName: string;
	/** the place and the save build of the server that made it (a room of another place or build is never joined) */
	place: number;
	sv: number;
	max: number;
	/** the clock the host chose (s) */
	wait: number;
	members: Array<RoomMemberRecord>;
	/** UserIds the host removed: they never come back into THIS room */
	kicked: Array<number>;
	/** unix seconds */
	createdAt: number;
	startsAt: number;
	state: RoomState;
	/** the room's code (ROOM_CODE_LEN characters) for a friends-only or private room; "" for a public one */
	invite: string;
	/** why it ended */
	why?: RoomLeft;
	/** when "start solo?" began to be asked (only the host at zero) */
	soloAt?: number;
	/** the JobId reserving the match server, and since when */
	decider?: string;
	startingAt?: number;
	/** how it started: the clock, or the host's Start now */
	how?: "clock" | "startNow";
	/** this start's id (the RoomTicket's `trip`): a GUID drawn by the decider */
	trip?: string;
	/** SERVER ONLY -- the reservation's access code: never in a view, a message, a log line or an analytics field */
	access?: string;
	/** SERVER ONLY -- the reserved server's PrivateServerId (ReserveServerAsync's second value): how it knows itself */
	psid?: string;
}

function wholeIn(v: unknown, min: number, max: number): v is number {
	return typeIs(v, "number") && v === v && v % 1 === 0 && v >= min && v <= max;
}

function shortText(v: unknown, max: number): v is string {
	return typeIs(v, "string") && v.size() <= max;
}

function oneOf<T extends string>(v: unknown, set: ReadonlyArray<T>): T | undefined {
	if (!typeIs(v, "string")) return undefined;
	for (const s of set) {
		if (s === v) return s;
	}
	return undefined;
}

const STATES: ReadonlyArray<RoomState> = ["open", "starting", "started", "ended"];
const LEFTS: ReadonlyArray<RoomLeft> = ["closed", "kicked", "started", "ended", "hostLeft", "timeout"];
/** unix seconds in a sane range (2020..2100) */
const T_MIN = 1577836800;
const T_MAX = 4102444800;

function readMember(v: unknown): RoomMemberRecord | undefined {
	if (!typeIs(v, "table")) return undefined;
	const m = v as Record<string, unknown>;
	if (!wholeIn(m.id, 1, 1e15) || !shortText(m.name, 64) || !shortText(m.job, 64)) return undefined;
	if (!wholeIn(m.slot, 1, ROOM_MAX) || !wholeIn(m.t, T_MIN, T_MAX)) return undefined;
	return { id: m.id, name: m.name, job: m.job, slot: m.slot, t: m.t };
}

/** a record read back from the store: checked field by field, or undefined (it is not a room this code wrote) */
export function readRoomRecord(v: unknown): RoomRecord | undefined {
	if (!typeIs(v, "table")) return undefined;
	const r = v as Record<string, unknown>;
	if (r.v !== ROOM_RECORD_V || !shortText(r.id, 32)) return undefined;
	const kind = oneOf(r.kind, ROOM_KINDS);
	const state = oneOf(r.state, STATES);
	if (kind === undefined || state === undefined) return undefined;
	if (!wholeIn(r.host, 1, 1e15) || !shortText(r.hostName, 64)) return undefined;
	if (!wholeIn(r.place, 0, 1e15) || !wholeIn(r.sv, 0, 1e6)) return undefined;
	if (!wholeIn(r.max, 1, ROOM_MAX) || !wholeIn(r.wait, 0, 3600)) return undefined;
	if (!wholeIn(r.createdAt, T_MIN, T_MAX) || !wholeIn(r.startsAt, T_MIN, T_MAX)) return undefined;
	if (!shortText(r.invite, ROOM_CODE_LEN)) return undefined;
	if (!typeIs(r.members, "table") || !typeIs(r.kicked, "table")) return undefined;
	const members = new Array<RoomMemberRecord>();
	for (const raw of r.members as Array<unknown>) {
		const m = readMember(raw);
		if (m === undefined) return undefined;
		members.push(m);
	}
	if (members.size() > ROOM_MAX) return undefined;
	const kicked = new Array<number>();
	for (const raw of r.kicked as Array<unknown>) {
		if (!wholeIn(raw, 1, 1e15)) return undefined;
		kicked.push(raw);
	}
	if (kicked.size() > 64) return undefined;
	const rec: RoomRecord = {
		v: ROOM_RECORD_V,
		id: r.id,
		kind,
		host: r.host,
		hostName: r.hostName,
		place: r.place,
		sv: r.sv,
		max: r.max,
		wait: r.wait,
		members,
		kicked,
		createdAt: r.createdAt,
		startsAt: r.startsAt,
		state,
		invite: r.invite,
	};
	const why = oneOf(r.why, LEFTS);
	if (why !== undefined) rec.why = why;
	if (wholeIn(r.soloAt, T_MIN, T_MAX)) rec.soloAt = r.soloAt;
	if (shortText(r.decider, 64)) rec.decider = r.decider;
	if (wholeIn(r.startingAt, T_MIN, T_MAX)) rec.startingAt = r.startingAt;
	if (r.how === "clock" || r.how === "startNow") rec.how = r.how;
	if (shortText(r.trip, 64)) rec.trip = r.trip;
	if (shortText(r.access, 256) && r.access !== "") rec.access = r.access;
	if (shortText(r.psid, 128) && r.psid !== "") rec.psid = r.psid;
	return rec;
}

/** a deep copy (a transform never edits the value the store handed it) */
export function copyRoom(rec: RoomRecord): RoomRecord {
	const out: RoomRecord = {
		...rec,
		members: rec.members.map(m => ({ ...m })),
		kicked: [...rec.kicked],
	};
	return out;
}

export function memberOf(rec: RoomRecord, userId: number): RoomMemberRecord | undefined {
	return rec.members.find(m => m.id === userId);
}

/** the lowest seat nobody holds (1..max) */
function freeSlot(rec: RoomRecord): number | undefined {
	for (let s = 1; s <= ROOM_MAX; s++) {
		if (rec.members.find(m => m.slot === s) === undefined) return s;
	}
	return undefined;
}

/** members whose server renewed them recently */
export function freshMembers(rec: RoomRecord, now: number): Array<RoomMemberRecord> {
	return rec.members.filter(m => now - m.t <= MEMBER_STALE_S);
}

export function hostFresh(rec: RoomRecord, now: number): boolean {
	const h = memberOf(rec, rec.host);
	return h !== undefined && now - h.t <= MEMBER_STALE_S;
}

/**
 * The server that acts for the room (renews what nobody else does, decides at zero): the host's while the host is
 * there, else the LOWEST JobId among the fresh members' servers -- every server reads the same record and comes to the
 * same answer, and the transforms check it again inside UpdateAsync, so only one ever acts. `except`: a JobId that is
 * known to be gone (a decider that went quiet).
 */
export function keeperJob(rec: RoomRecord, now: number, except?: string): string | undefined {
	if (hostFresh(rec, now)) {
		const h = memberOf(rec, rec.host)!;
		if (h.job !== except) return h.job;
	}
	let best: string | undefined;
	for (const m of freshMembers(rec, now)) {
		if (m.job === except) continue;
		if (best === undefined || m.job < best) best = m.job;
	}
	return best;
}

// ---------------------------------------------------------------- what happens at zero

export type ZeroAction = "wait" | "start" | "ask" | "solo" | "close";

/**
 * An OPEN room whose clock may have run out: "wait" (not yet), "start" (two or more members whose servers are alive),
 * "ask" (only the host: "start solo?" is asked now), "solo" (the ask ran ROOM_SOLO_ASK_S unanswered: Play solo),
 * "close" (the host is gone and nobody else is there to go).
 */
export function zeroAction(rec: RoomRecord, now: number): ZeroAction {
	if (rec.state !== "open" || now < rec.startsAt) return "wait";
	const fresh = freshMembers(rec, now);
	if (fresh.size() >= 2) return "start";
	if (fresh.size() === 1 && fresh[0].id === rec.host) {
		if (rec.soloAt === undefined) return "ask";
		return now - rec.soloAt >= ROOM_SOLO_ASK_S ? "solo" : "wait";
	}
	return "close";
}

// ---------------------------------------------------------------- the transforms (old -> new, pure)

/** what an UpdateAsync transform answers: `next` undefined cancels the write; `out` says what happened */
export interface Change<T> {
	next?: RoomRecord;
	out: T;
}

export interface Newcomer {
	id: number;
	name: string;
	job: string;
}

/** the record of a room just made (the host is its first member, seat 1) */
export function newRoomRecord(input: {
	id: string;
	kind: RoomKind;
	maxAsk: number;
	waitAsk: number;
	host: Newcomer;
	place: number;
	sv: number;
	now: number;
	invite: string;
	ceiling?: number;
}): RoomRecord {
	const max = clampRoomMax(input.maxAsk, input.ceiling ?? ROOM_SEATS);
	const wait = clampRoomWait(input.waitAsk, input.kind);
	const now = math.floor(input.now);
	return {
		v: ROOM_RECORD_V,
		id: input.id,
		kind: input.kind,
		host: input.host.id,
		hostName: input.host.name,
		place: input.place,
		sv: input.sv,
		max,
		wait,
		members: [{ id: input.host.id, name: input.host.name, job: input.host.job, slot: 1, t: now }],
		kicked: [],
		createdAt: now,
		startsAt: now + wait,
		state: "open",
		invite: input.kind === "public" ? "" : input.invite,
	};
}

export type JoinOut = { ok: true; slot: number; n: number; again: boolean } | { ok: false; why: RoomRefusal };

/**
 * A join. `friendOk`: the server checked (Player:IsFriendsWithAsync) that the newcomer is the host's friend, or they
 * came by the room's code -- a friends-only room takes nobody else.
 */
export function joinChange(
	old: RoomRecord | undefined,
	who: Newcomer,
	now: number,
	friendOk: boolean,
): Change<JoinOut> {
	if (old === undefined || old.state !== "open") return { out: { ok: false, why: "closed" } };
	if (old.kicked.includes(who.id)) return { out: { ok: false, why: "kicked" } };
	const mine = memberOf(old, who.id);
	if (mine !== undefined && mine.job === who.job) {
		return { out: { ok: true, slot: mine.slot, n: old.members.size(), again: true } };
	}
	if (old.kind === "friends" && !friendOk) return { out: { ok: false, why: "friends" } };
	const upd = copyRoom(old);
	// the same account again from another server (a rejoin): its old seat goes, the new server holds it now
	if (mine !== undefined) upd.members = upd.members.filter(m => m.id !== who.id);
	if (upd.members.size() >= upd.max) return { out: { ok: false, why: "full" } };
	const slot = freeSlot(upd);
	if (slot === undefined) return { out: { ok: false, why: "full" } };
	upd.members.push({ id: who.id, name: who.name, job: who.job, slot, t: math.floor(now) });
	// somebody came in while "start solo?" was being asked: it is a room of two now, and the question is moot
	upd.soloAt = undefined;
	return { next: upd, out: { ok: true, slot, n: upd.members.size(), again: false } };
}

export type LeaveOut = "left" | "closed" | "none";

/** a member leaves an OPEN room; the HOST leaving closes it for everybody (`why` hostLeft) */
export function leaveChange(old: RoomRecord | undefined, userId: number): Change<LeaveOut> {
	if (old === undefined || old.state !== "open" || memberOf(old, userId) === undefined) return { out: "none" };
	const upd = copyRoom(old);
	if (userId === old.host) {
		upd.state = "ended";
		upd.why = "hostLeft";
		return { next: upd, out: "closed" };
	}
	upd.members = upd.members.filter(m => m.id !== userId);
	return { next: upd, out: "left" };
}

export type KickOut = { ok: true; userId: number } | { ok: false; why: RoomRefusal };

/** the host removes the member in `slot` (never themself); they never come back into this room */
export function kickChange(old: RoomRecord | undefined, by: number, slot: number): Change<KickOut> {
	if (old === undefined || old.state !== "open") return { out: { ok: false, why: "closed" } };
	if (old.host !== by) return { out: { ok: false, why: "notHost" } };
	const target = old.members.find(m => m.slot === slot);
	if (target === undefined || target.id === by) return { out: { ok: false, why: "notInRoom" } };
	const upd = copyRoom(old);
	upd.members = upd.members.filter(m => m.id !== target.id);
	if (!upd.kicked.includes(target.id)) upd.kicked.push(target.id);
	while (upd.kicked.size() > 64) upd.kicked.remove(0);
	return { next: upd, out: { ok: true, userId: target.id } };
}

export type StartNowOut = { ok: true; solo: boolean } | { ok: false; why: RoomRefusal };

/**
 * The host's Start now: the clock goes to zero NOW (the next look at the room starts it). Alone in the room it is the
 * answer to "start solo?" -- yes: the room ends and the host takes Play solo's route.
 */
export function startNowChange(old: RoomRecord | undefined, by: number, now: number): Change<StartNowOut> {
	if (old === undefined || old.state !== "open") return { out: { ok: false, why: "closed" } };
	if (old.host !== by) return { out: { ok: false, why: "notHost" } };
	const upd = copyRoom(old);
	if (freshMembers(old, now).size() <= 1) {
		upd.state = "ended";
		upd.why = "started";
		return { next: upd, out: { ok: true, solo: true } };
	}
	upd.startsAt = math.min(old.startsAt, math.floor(now));
	upd.how = "startNow";
	return { next: upd, out: { ok: true, solo: false } };
}

/**
 * A server renews the members it holds (`here`), and with them the record's TTL. The keeper (`keeperJob`, judged
 * after this server's own members are renewed) also lets go of members whose server went quiet, and ends an open room
 * whose host's server did (the host leaving closes the room).
 */
export function renewChange(
	old: RoomRecord | undefined,
	job: string,
	here: ReadonlyArray<number>,
	now: number,
): Change<"renewed" | "closed" | "gone"> {
	if (old === undefined) return { out: "gone" };
	if (old.state === "ended") return { out: "closed" };
	const upd = copyRoom(old);
	const t = math.floor(now);
	for (const m of upd.members) {
		if (m.job === job && here.includes(m.id)) m.t = t;
	}
	if (old.state === "open" && keeperJob(upd, now) === job) {
		if (!hostFresh(upd, now)) {
			upd.state = "ended";
			upd.why = "hostLeft";
			return { next: upd, out: "closed" };
		}
		upd.members = upd.members.filter(m => now - m.t <= MEMBER_STALE_S);
	}
	return { next: upd, out: "renewed" };
}

/** the clock ran out with only the host in: "start solo?" is asked from now */
export function askSoloChange(old: RoomRecord | undefined, now: number): Change<boolean> {
	if (old === undefined || zeroAction(old, now) !== "ask") return { out: false };
	const upd = copyRoom(old);
	upd.soloAt = math.floor(now);
	return { next: upd, out: true };
}

/** the room is over for good (`why`): no further change applies to it */
export function endChange(old: RoomRecord | undefined, why: RoomLeft): Change<boolean> {
	if (old === undefined || old.state === "ended") return { out: false };
	const upd = copyRoom(old);
	upd.state = "ended";
	upd.why = why;
	return { next: upd, out: true };
}

/**
 * The deciding server marks the room "starting" -- at zero (`zeroAction` "start"), only if it IS the keeper; or, taking
 * over (`takeover`), a room left "starting" START_STALE_S with no reservation by a decider that went quiet.
 */
export function beginStartChange(
	old: RoomRecord | undefined,
	job: string,
	now: number,
	trip: string,
	takeover: boolean,
): Change<boolean> {
	if (old === undefined) return { out: false };
	if (takeover) {
		if (old.state !== "starting" || old.access !== undefined) return { out: false };
		if (old.startingAt === undefined || now - old.startingAt < START_STALE_S) return { out: false };
		if (keeperJob(old, now, old.decider) !== job) return { out: false };
	} else {
		if (zeroAction(old, now) !== "start" || keeperJob(old, now) !== job) return { out: false };
	}
	const upd = copyRoom(old);
	upd.state = "starting";
	upd.decider = job;
	upd.startingAt = math.floor(now);
	upd.how = old.how ?? "clock";
	upd.trip = trip;
	// only the members whose servers are there go: a quiet server's members could not be teleported anyway
	upd.members = upd.members.filter(m => now - m.t <= MEMBER_STALE_S);
	upd.soloAt = undefined;
	return { next: upd, out: true };
}

/** the decider reserved the match server: its access code and its PrivateServerId go into the record ("started") */
export function reservedChange(
	old: RoomRecord | undefined,
	job: string,
	access: string,
	psid: string,
): Change<boolean> {
	if (old === undefined || old.state !== "starting" || old.decider !== job || old.access !== undefined) {
		return { out: false };
	}
	const upd = copyRoom(old);
	upd.state = "started";
	upd.access = access;
	upd.psid = psid;
	return { next: upd, out: true };
}

// ---------------------------------------------------------------- the views (exactly roomWire.ts's)

/** seconds the clock still has at `now` (0 once it is not open) */
export function secondsLeft(rec: RoomRecord, now: number): number {
	if (rec.state !== "open") return 0;
	return math.max(0, math.ceil(rec.startsAt - now));
}

/** a room in the list: the host's display name, a headcount, the clock -- no UserId, no code */
export function roomListingOf(rec: RoomRecord, now: number): RoomListing {
	return {
		id: rec.id,
		hostName: rec.hostName,
		kind: rec.kind,
		n: rec.members.size(),
		max: rec.max,
		left: secondsLeft(rec, now),
	};
}

/** the room as `userId` sees it from inside: seats and names, never a UserId; the code only for its invitations */
export function roomViewOf(rec: RoomRecord, userId: number, now: number): RoomView {
	const members = new Array<RoomMember>();
	const sorted = [...rec.members];
	sorted.sort((a, b) => a.slot < b.slot);
	for (const m of sorted) {
		members.push({ slot: m.slot, name: m.name, host: m.id === rec.host, you: m.id === userId });
	}
	return {
		id: rec.id,
		code: rec.kind === "public" ? "" : rec.invite,
		kind: rec.kind,
		state: rec.state,
		max: rec.max,
		members,
		left: secondsLeft(rec, now),
		askSolo: rec.state === "open" && rec.soloAt !== undefined,
		host: rec.host === userId,
	};
}

/** a view's identity apart from its clock (a server pushes a view when THIS changes; the client counts down itself) */
export function viewSignature(view: RoomView): string {
	let s = `${view.state}|${view.max}|${view.askSolo}|${view.host}|${view.code}|${view.left > 0 ? "t" : "0"}`;
	for (const m of view.members) s += `|${m.slot}:${m.name}:${m.host}:${m.you}`;
	return s;
}

/** the teleport's ticket (TeleportData): which room to look up, and nothing that decides anything (§7.4) */
export function roomTicketOf(rec: RoomRecord): RoomTicket {
	return { pz: 1, route: "room", room: rec.id, trip: rec.trip ?? "" };
}

/** a RoomTicket read from Player:GetJoinData() (only to log an arrival: it passes through the client) */
export function readRoomTicket(joinData: unknown, placeId: number): RoomTicket | undefined {
	if (!typeIs(joinData, "table")) return undefined;
	const join = joinData as Record<string, unknown>;
	if (join.SourcePlaceId !== placeId || !typeIs(join.TeleportData, "table")) return undefined;
	const t = join.TeleportData as Record<string, unknown>;
	if (t.pz !== 1 || t.route !== "room" || !shortText(t.room, 32) || !shortText(t.trip, 64)) return undefined;
	return { pz: 1, route: "room", room: t.room, trip: t.trip };
}

// ---------------------------------------------------------------- ids and codes

/** a room id from a GUID: its letters and digits, the first 20 (80 random bits: never guessed, never the code) */
export function roomIdOf(guid: string): string {
	let out = "";
	for (let i = 1; i <= guid.size() && out.size() < 20; i++) {
		const c = guid.sub(i, i);
		if ((c >= "0" && c <= "9") || (c >= "a" && c <= "z") || (c >= "A" && c <= "Z")) out += c;
	}
	return out;
}

/** a room code: ROOM_CODE_LEN characters of ROOM_CODE_ALPHABET; `pick(n)` answers 1..n (math.random, or a test's) */
export function newRoomCode(pick: (n: number) => number): string {
	const n = ROOM_CODE_ALPHABET.size();
	let out = "";
	for (let i = 0; i < ROOM_CODE_LEN; i++) {
		const k = math.clamp(math.floor(pick(n)), 1, n);
		out += ROOM_CODE_ALPHABET.sub(k, k);
	}
	return out;
}

// ---------------------------------------------------------------- the gates (per player, by UserId)

/** rooms one player may create in CREATE_WINDOW_S (rejoining the server does not reset it) */
export const CREATES_PER_WINDOW = 3;
export const CREATE_WINDOW_S = 600;

export class CreateGate {
	private readonly times = new Map<number, Array<number>>();

	/** true (and counted) when `userId` may create a room at `now` */
	take(userId: number, now: number): boolean {
		const kept = (this.times.get(userId) ?? []).filter(t => now - t < CREATE_WINDOW_S && t <= now);
		if (kept.size() >= CREATES_PER_WINDOW) {
			this.times.set(userId, kept);
			return false;
		}
		kept.push(now);
		this.times.set(userId, kept);
		return true;
	}

	/** a create the store refused gives its turn back */
	release(userId: number, at: number): void {
		const list = this.times.get(userId);
		if (list === undefined) return;
		const i = list.indexOf(at);
		if (i >= 0) list.remove(i);
	}
}

/** requests per player on the Rooms remote: a burst, then this many a second (after the connection's flood limits) */
export const REQ_BURST = 6;
export const REQ_PER_SECOND = 1;

export class RequestBucket {
	private readonly buckets = new Map<number, { tokens: number; at: number }>();
	/** requests dropped by the bucket, since boot */
	dropped = 0;

	take(userId: number, now: number): boolean {
		const b = this.buckets.get(userId) ?? { tokens: REQ_BURST, at: now };
		b.tokens = math.min(REQ_BURST, b.tokens + math.max(0, now - b.at) * REQ_PER_SECOND);
		b.at = now;
		this.buckets.set(userId, b);
		if (b.tokens < 1) {
			this.dropped += 1;
			return false;
		}
		b.tokens -= 1;
		return true;
	}

	forget(userId: number): void {
		this.buckets.delete(userId);
	}
}
