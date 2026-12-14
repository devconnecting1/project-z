/*
 * Where a room lives (docs/ROOMS.md §3): the MemoryStore. A room's creator and its members are on DIFFERENT public
 * servers, so the room cannot live in one server's memory. Ephemeral data, no player progress: nothing here outlives
 * its TTL, so nothing here needs RTBF (docs/CREATOR_HUB.md "Nomes de armazenamento"). SERVER ONLY; pure -- the two
 * maps are ports (server/rooms/roomsHost.ts plugs the real ones in), so tools/test-rooms.mjs runs it against fakes.
 *
 *   ProjectZ_Rooms      MemoryStoreHashMap, one item per key, TTL ROOM_TTL_S (renewed by the servers that hold members):
 *                         r_<id>       the room's record (server/rooms/roomLogic.ts RoomRecord), changed ONLY by UpdateAsync
 *                         c_<code>     a friends-only / private room's code -> its id (the code is how a private room is found)
 *                         m_<psid>     a reserved server's PrivateServerId -> the room that reserved it (how the match
 *                                      server knows itself: server/rooms/roomMatch.ts)
 *                         u_<userId>   a member of a STARTED room -> its id, while its match runs (a member who dropped
 *                                      finds the way back from any lobby)
 *   ProjectZ_RoomsOpen  MemoryStoreSortedMap: the OPEN public and friends-only rooms, for the Rooms list (TTL OPEN_TTL_S,
 *                       sorted by the moment they start: the soonest first). A private room is never in it.
 *
 * THE QUOTA (memory-stores index.md: 1000 + 120 × CCU request units a minute for the experience; a GetRangeAsync costs
 * one per item it returns). Per server, for each room it holds members of: a GetAsync every ROOM_POLL_OPEN_S (12 a
 * minute), an UpdateAsync every ROOM_RENEW_S (2), the list entry every ROOM_RENEW_S (2); the list's read is lazy (only
 * with the Rooms tab open) and shared by the whole server for LIST_CACHE_S: at most LIST_READ × 60 / LIST_CACHE_S = 90
 * units a minute. A room of 8 spread over 8 servers costs ~130 a minute against the 960 its 8 players add.
 */
import { ROOM_KINDS, RoomKind } from "shared/rooms/roomWire";
import { Change, ROOM_TTL_S, RoomRecord, readRoomRecord } from "./roomLogic";

/** the hash map of the records and their small indexes */
export const ROOMS_MAP = "ProjectZ_Rooms";
/** the sorted map of the rooms open to the list */
export const ROOMS_OPEN_MAP = "ProjectZ_RoomsOpen";
/** a list entry's TTL (s): a room whose servers all died leaves the list on its own */
export const OPEN_TTL_S = 90;
/** a member's way back to a started room's match lives this long, renewed by the match server (s) */
export const USER_TTL_S = 900;
/** list entries one read asks for, and how long one read serves the whole server (s) */
export const LIST_READ = 30;
export const LIST_CACHE_S = 20;

/** MemoryStoreHashMap, as far as the rooms need it; every call may throw (the store catches) */
export interface HashPort {
	readonly get: (key: string) => unknown;
	readonly set: (key: string, value: unknown, ttl: number) => void;
	/** UpdateAsync: `fn` gets the old value (undefined: none) and returns the new one, or undefined to cancel */
	readonly update: (key: string, fn: (old: unknown) => unknown, ttl: number) => unknown;
	readonly remove: (key: string) => void;
}

/** MemoryStoreSortedMap, as far as the list needs it */
export interface SortedPort {
	readonly set: (key: string, value: unknown, ttl: number, sortKey: number) => void;
	readonly range: (count: number) => Array<{ key: unknown; value: unknown }>;
	readonly remove: (key: string) => void;
}

/** a room as the list keeps it: the host's UserId stays on the server (the friends check), never goes to a client */
export interface OpenEntry {
	id: string;
	kind: RoomKind;
	host: number;
	hostName: string;
	n: number;
	max: number;
	startsAt: number;
	place: number;
	sv: number;
}

function wholeIn(v: unknown, min: number, max: number): v is number {
	return typeIs(v, "number") && v === v && v % 1 === 0 && v >= min && v <= max;
}

function readOpenEntry(key: unknown, v: unknown): OpenEntry | undefined {
	if (!typeIs(key, "string") || key.size() < 4 || key.size() > 32 || !typeIs(v, "table")) return undefined;
	const r = v as Record<string, unknown>;
	let kind: RoomKind | undefined;
	for (const k of ROOM_KINDS) {
		if (k === r.kind) kind = k;
	}
	if (kind === undefined || kind === "private" || r.v !== 1) return undefined;
	if (!wholeIn(r.host, 1, 1e15) || !typeIs(r.hostName, "string") || r.hostName.size() > 64) return undefined;
	if (!wholeIn(r.max, 1, 64) || !wholeIn(r.n, 0, r.max) || !wholeIn(r.startsAt, 0, 1e12)) return undefined;
	if (!wholeIn(r.place, 0, 1e15) || !wholeIn(r.sv, 0, 1e6)) return undefined;
	return {
		id: key,
		kind,
		host: r.host,
		hostName: r.hostName,
		n: r.n,
		max: r.max,
		startsAt: r.startsAt,
		place: r.place,
		sv: r.sv,
	};
}

/** the requests this server made, by kind (the suite's quota arithmetic reads them) */
export interface StoreStats {
	gets: number;
	sets: number;
	updates: number;
	removes: number;
	ranges: number;
	/** units the ranges cost: one per item returned, one for an empty answer */
	rangeUnits: number;
	failures: number;
}

export type Read<T> = { ok: true; value: T } | { ok: false; err: string };

export class RoomStore {
	readonly stats: StoreStats = { gets: 0, sets: 0, updates: 0, removes: 0, ranges: 0, rangeUnits: 0, failures: 0 };
	private readonly hash: HashPort;
	private readonly open: SortedPort | undefined;
	private readonly clock: () => number;
	private cache?: Array<OpenEntry>;
	private cacheAt = -math.huge;
	private cacheOk = false;

	constructor(hash: HashPort, open: SortedPort | undefined, clock: () => number) {
		this.hash = hash;
		this.open = open;
		this.clock = clock;
	}

	private fail<T>(err: unknown): Read<T> {
		this.stats.failures += 1;
		return { ok: false, err: tostring(err) };
	}

	/** the record of room `id` (value undefined: there is none, or it is not one this code wrote) */
	read(id: string): Read<RoomRecord | undefined> {
		this.stats.gets += 1;
		const [ok, v] = pcall(() => this.hash.get(`r_${id}`));
		if (!ok) return this.fail(v);
		return { ok: true, value: readRoomRecord(v) };
	}

	/**
	 * One atomic change of room `id` (UpdateAsync): `fn` is a roomLogic transform -- it may run more than once (the store
	 * re-runs it on a conflict), and the LAST run is what happened. `rec` is the record as it stands after the call.
	 */
	change<T>(
		id: string,
		fn: (old: RoomRecord | undefined) => Change<T>,
	): Read<{ out: T; rec: RoomRecord | undefined }> {
		this.stats.updates += 1;
		// (a box: TypeScript cannot see the transform write a local)
		const box: { last?: Change<T>; seen?: RoomRecord } = {};
		const [ok, err] = pcall(() =>
			this.hash.update(
				`r_${id}`,
				(old: unknown) => {
					const seen = readRoomRecord(old);
					const last = fn(seen);
					box.seen = seen;
					box.last = last;
					return last.next;
				},
				ROOM_TTL_S,
			),
		);
		if (!ok) return this.fail(err);
		const done = box.last;
		if (done === undefined) return this.fail("the transform never ran");
		return { ok: true, value: { out: done.out, rec: done.next ?? box.seen } };
	}

	/** a new room's record, only if the id is free (it always is: 80 random bits) */
	create(rec: RoomRecord): Read<boolean> {
		const res = this.change(rec.id, old => (old === undefined ? { next: rec, out: true } : { out: false }));
		return res.ok ? { ok: true, value: res.value.out } : res;
	}

	/** claims a code for room `id` (false: another room holds it -- draw another) */
	claimCode(code: string, id: string): Read<boolean> {
		this.stats.updates += 1;
		const box = { mine: false };
		const [ok, err] = pcall(() =>
			this.hash.update(
				`c_${code}`,
				(old: unknown) => {
					box.mine = old === undefined || old === id;
					return box.mine ? id : undefined;
				},
				ROOM_TTL_S,
			),
		);
		if (!ok) return this.fail(err);
		return { ok: true, value: box.mine };
	}

	/** keeps a code alive with its room (the keeper's renew) */
	touchCode(code: string, id: string): void {
		this.stats.sets += 1;
		const [ok] = pcall(() => this.hash.set(`c_${code}`, id, ROOM_TTL_S));
		if (!ok) this.stats.failures += 1;
	}

	/** the room a code names (undefined: none) */
	codeRoom(code: string): Read<string | undefined> {
		this.stats.gets += 1;
		const [ok, v] = pcall(() => this.hash.get(`c_${code}`));
		if (!ok) return this.fail(v);
		return { ok: true, value: typeIs(v, "string") && v.size() <= 32 ? v : undefined };
	}

	/** a room that started or ended frees its code (best effort: the TTL takes it anyway) */
	freeCode(code: string): void {
		if (code === "") return;
		this.stats.removes += 1;
		const [ok] = pcall(() => this.hash.remove(`c_${code}`));
		if (!ok) this.stats.failures += 1;
	}

	/** the reserved server `psid` belongs to room `id` (written BEFORE anybody can teleport there) */
	setMatch(psid: string, id: string): Read<boolean> {
		this.stats.sets += 1;
		const [ok, err] = pcall(() => this.hash.set(`m_${psid}`, id, ROOM_TTL_S));
		if (!ok) return this.fail(err);
		return { ok: true, value: true };
	}

	matchOf(psid: string): Read<string | undefined> {
		this.stats.gets += 1;
		const [ok, v] = pcall(() => this.hash.get(`m_${psid}`));
		if (!ok) return this.fail(v);
		return { ok: true, value: typeIs(v, "string") && v.size() <= 32 ? v : undefined };
	}

	freeMatch(psid: string): void {
		this.stats.removes += 1;
		const [ok] = pcall(() => this.hash.remove(`m_${psid}`));
		if (!ok) this.stats.failures += 1;
	}

	/** a member of a started room: the way back to its match */
	setUser(userId: number, id: string): void {
		this.stats.sets += 1;
		const [ok] = pcall(() => this.hash.set(`u_${userId}`, id, USER_TTL_S));
		if (!ok) this.stats.failures += 1;
	}

	userRoom(userId: number): Read<string | undefined> {
		this.stats.gets += 1;
		const [ok, v] = pcall(() => this.hash.get(`u_${userId}`));
		if (!ok) return this.fail(v);
		return { ok: true, value: typeIs(v, "string") && v.size() <= 32 ? v : undefined };
	}

	freeUser(userId: number): void {
		this.stats.removes += 1;
		const [ok] = pcall(() => this.hash.remove(`u_${userId}`));
		if (!ok) this.stats.failures += 1;
	}

	/** whether this server can keep a list at all */
	listed(): boolean {
		return this.open !== undefined;
	}

	/** an open public / friends-only room's entry in the list (sorted by when it starts) */
	publishOpen(rec: RoomRecord): void {
		const open = this.open;
		if (open === undefined || rec.kind === "private" || rec.state !== "open") return;
		this.stats.sets += 1;
		const value = {
			v: 1,
			kind: rec.kind,
			host: rec.host,
			hostName: rec.hostName,
			n: rec.members.size(),
			max: rec.max,
			startsAt: rec.startsAt,
			place: rec.place,
			sv: rec.sv,
		};
		const [ok] = pcall(() => open.set(rec.id, value, OPEN_TTL_S, rec.startsAt));
		if (!ok) this.stats.failures += 1;
	}

	withdrawOpen(id: string): void {
		const open = this.open;
		if (open === undefined) return;
		this.stats.removes += 1;
		const [ok] = pcall(() => open.remove(id));
		if (!ok) this.stats.failures += 1;
	}

	/** the list's entries, read again when older than LIST_CACHE_S (a failed read is cached too: no hammering) */
	listOpen(): Read<Array<OpenEntry>> {
		const open = this.open;
		if (open === undefined) return { ok: false, err: "no sorted map" };
		if (this.clock() - this.cacheAt < LIST_CACHE_S) {
			return this.cacheOk && this.cache !== undefined
				? { ok: true, value: this.cache }
				: this.fail("cached failure");
		}
		this.cacheAt = this.clock();
		this.stats.ranges += 1;
		const [ok, items] = pcall(() => open.range(LIST_READ));
		if (!ok || !typeIs(items, "table")) {
			this.cacheOk = false;
			this.stats.rangeUnits += 1;
			return this.fail(items);
		}
		const list = items as Array<{ key: unknown; value: unknown }>;
		this.stats.rangeUnits += math.max(1, list.size());
		const out = new Array<OpenEntry>();
		for (const item of list) {
			if (!typeIs(item, "table")) continue;
			const e = readOpenEntry(item.key, item.value);
			if (e !== undefined) out.push(e);
		}
		this.cache = out;
		this.cacheOk = true;
		return { ok: true, value: out };
	}

	/** a change this server made to the list is seen by its own next read (the cache would hide it for a while) */
	forgetList(): void {
		this.cacheAt = -math.huge;
	}
}
