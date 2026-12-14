/*
 * Rooms on a LOBBY server (docs/ROOMS.md §3-§4, §7): the requests of the Rooms remote, and the loop that follows every
 * room this server holds members of -- their views, the clock, the decider's reservation at zero, and each member's
 * trip. Pure: the store, the bus, TeleportService, the clocks and the game's gates are ports (server/rooms/roomsHost.ts
 * plugs the real ones in), so tools/test-rooms.mjs runs several of these "servers" side by side against one fake
 * MemoryStore and one fake MessagingService.
 *
 * WHO KNOWS WHAT. The room's record in the MemoryStore is the truth; this server keeps only which of ITS players are in
 * which room and what it last read. A change anywhere is published on the bus ("changed" / "go", the room's id and
 * nothing else), and every server holding members reads the record again; a message missed is caught by the poll
 * (every ROOM_POLL_OPEN_S, every ROOM_POLL_START_S once the clock ran out).
 *
 * THE START (§4). At zero, the room's keeper (the host's server, or -- the host's server gone -- the lowest JobId among
 * the members': `keeperJob`) marks it "starting" (an UpdateAsync that checks it is still the keeper: one server only),
 * reserves the match server (ReserveServerAsync, RESERVE_TRIES), writes `m_<psid>` (how the match server will know
 * itself) and THEN the access code into the record ("started"), and publishes "go". Every server holding members --
 * the decider too -- reads the code from the record and teleports its own (server/rooms/roomStart.ts). A decider that
 * dies after "starting" is replaced START_STALE_S later by the next keeper.
 *
 * SECURITY. The client names a room by its id (from the list) or its code, a seat (Kick) and nothing else; everything
 * else is the server's: the host, the friends (Player:IsFriendsWithAsync, here), the clock, the members, the max. The
 * reservation's access code never leaves the servers (§7).
 */
import type { TripFailure, TripRefusal } from "shared/match/matchWire";
import { RoomKind, RoomLeft, RoomListing, RoomRefusal, RoomsRequest, cleanRoomCode } from "shared/rooms/roomWire";
import { TripAudit } from "../match/rules";
import {
	CreateGate,
	RoomRecord,
	RoomsNotice,
	START_STALE_S,
	ROOM_RENEW_S,
	ROOM_SEATS,
	askSoloChange,
	beginStartChange,
	endChange,
	joinChange,
	keeperJob,
	kickChange,
	leaveChange,
	memberOf,
	newRoomCode,
	newRoomRecord,
	reservedChange,
	renewChange,
	roomIdOf,
	roomTicketOf,
	roomViewOf,
	secondsLeft,
	startNowChange,
	viewSignature,
	zeroAction,
} from "./roomLogic";
import { OpenEntry, RoomStore } from "./roomStore";
import { RESERVE_TRIES, RESERVE_WAITS, RoomTeleportPort, RoomTrips } from "./roomStart";

/** how often the wiring calls `tick` (s) */
export const ROOM_TICK_S = 1;
/** an open room's record is read again this often by each server holding members (s): a missed message's ceiling */
export const ROOM_POLL_OPEN_S = 5;
/** ...and this often once its clock ran out (starting: waiting for the access code) */
export const ROOM_POLL_START_S = 2;
/** rows a Rooms list holds at most */
export const ROOM_LIST_ROWS = 20;
/** a friendship read (IsFriendsWithAsync, a web call) serves this long (s) */
export const FRIEND_CACHE_S = 120;
/** codes drawn before a create gives up (each is ~1 in 10^9 to collide) */
export const CODE_TRIES = 5;

/** what travels on the bus between servers: a room's id and what to do about it (never a code, never a UserId) */
export interface RoomBusMessage {
	k: "changed" | "go";
	id: string;
}

export function readBusMessage(v: unknown): RoomBusMessage | undefined {
	if (!typeIs(v, "table")) return undefined;
	const t = v as Record<string, unknown>;
	if ((t.k !== "changed" && t.k !== "go") || !typeIs(t.id, "string") || t.id.size() < 4 || t.id.size() > 32) {
		return undefined;
	}
	return { k: t.k, id: t.id };
}

/** analytics (server/analytics/events.ts): the room's events, never a code nor a UserId in a field */
export interface RoomEvents {
	created(player: Player, rec: RoomRecord): void;
	joined(player: Player, rec: RoomRecord, byCode: boolean): void;
	started(player: Player, rec: RoomRecord): void;
	tripFailed(player: Player, stage: "Reserve" | "Teleport" | "Init", why: TripFailure, attempts: number): void;
}

export interface RoomLobbyHost {
	/** this server */
	jobId: string;
	placeId: number;
	saveVersion: number;
	/** a Studio playtest (no TeleportService, a MemoryStore apart from the live game): every request says so */
	studio: boolean;
	/** false: this server takes no room requests at all (a room's own match: the group is already together) */
	open: () => boolean;
	/** undefined: no MemoryStore */
	store: RoomStore | undefined;
	/** MessagingService:PublishAsync (throws on failure); undefined: no bus, the poll does it all */
	publish: ((msg: RoomBusMessage) => void) | undefined;
	/** undefined: no TeleportService */
	port: RoomTeleportPort | undefined;
	/** unix seconds (os.time): the room's clock, the same on every server */
	now: () => number;
	/** monotonic seconds (os.clock): this server's cadences */
	clock: () => number;
	delay: (seconds: number, fn: () => void) => void;
	/** a GUID (HttpService:GenerateGUID) */
	guid: () => string;
	/** 1..n (math.random) */
	pick: (n: number) => number;
	/** the name a room shows (Player.DisplayName) */
	nameOf: (player: Player) => string;
	/** the gates every trip shares (server/match/matchHost.ts `gates`): loading, in the city, dead, danger, another trip */
	gates: (player: Player) => TripRefusal | undefined;
	prepare: (player: Player) => void;
	connected: (player: Player) => boolean;
	/** Player:IsFriendsWithAsync(hostId) -- on the SERVER (it yields; false when it cannot be read) */
	isFriend: (viewer: Player, hostId: number) => boolean;
	/** the room ended with only its host: Play solo's route (server/match/travel.ts) */
	playSolo: (player: Player) => void;
	notify: (player: Player, notice: RoomsNotice) => void;
	events: RoomEvents;
	audit: TripAudit;
	warn: (what: string, detail: string) => void;
	/** the seats a room opens with (roomLogic.ts ROOM_SEATS; a test may pass another) */
	ceiling?: number;
}

interface LocalRoom {
	id: string;
	players: Array<Player>;
	rec?: RoomRecord;
	readAt: number;
	renewAt: number;
	indexAt: number;
	indexSig: string;
	due: boolean;
	busy: boolean;
	reserving: boolean;
	views: Map<Player, string>;
}

/**
 * Why a player who asks to create or join a room may not, by the trip gates. A death does NOT stop them: a room's match
 * is a new life for everybody (docs/ROOMS.md §8.1), the same answer to a death that New game is.
 */
export function roomGateOf(gate: TripRefusal | undefined): RoomRefusal | undefined {
	if (gate === undefined || gate === "dead") return undefined;
	if (gate === "loading") return "loading";
	if (gate === "inWorld") return "inWorld";
	if (gate === "danger") return "danger";
	if (gate === "studio") return "studio";
	if (gate === "unavailable") return "unavailable";
	if (gate === "rate") return "rate";
	return "busy";
}

export class RoomLobby {
	private readonly host: RoomLobbyHost;
	readonly trips: RoomTrips;
	private readonly rooms = new Map<string, LocalRoom>();
	private readonly roomOf = new Map<Player, string>();
	private readonly pending = new Set<Player>();
	private readonly creates = new CreateGate();
	private readonly friends = new Map<string, { ok: boolean; at: number }>();
	/** a member of a started room whose match still runs: the room they may go back to (`join` with its id) */
	private readonly rejoin = new Map<Player, string>();
	/** messages published and failed, since boot */
	published = 0;
	publishFailed = 0;

	constructor(host: RoomLobbyHost) {
		this.host = host;
		this.trips = new RoomTrips({
			port: host.port,
			clock: host.clock,
			delay: host.delay,
			stillHere: player => host.connected(player) && roomGateOf(host.gates(player)) === undefined,
			connected: host.connected,
			prepare: host.prepare,
			notify: host.notify,
			audit: host.audit,
			failed: (player, stage, why, attempts) => host.events.tripFailed(player, stage, why, attempts),
			warn: host.warn,
		});
	}

	// ------------------------------------------------------------ what the game asks

	/** this player is in a room on this server (no Play solo, no city, until they leave it or go) */
	holds(player: Player): boolean {
		return this.roomOf.has(player);
	}

	/** a room's trip of this player is under way */
	travelling(player: Player): boolean {
		return this.trips.inFlight(player);
	}

	/** the room this player is in here (tests, the admin) */
	roomIdOf(player: Player): string | undefined {
		return this.roomOf.get(player);
	}

	/** the record this server last read of room `id` */
	lastRecord(id: string): RoomRecord | undefined {
		return this.rooms.get(id)?.rec;
	}

	// ------------------------------------------------------------ small helpers

	private row(userId: number, what: string, detail: string): void {
		this.host.audit.add({ t: this.host.clock(), userId, route: "room", what, detail });
	}

	private refuse(player: Player, why: RoomRefusal): void {
		this.host.audit.add({
			t: this.host.clock(),
			userId: player.UserId,
			route: "room",
			what: "refused",
			detail: why,
		});
		this.host.notify(player, { k: "refused", why });
	}

	private publish(k: "changed" | "go", id: string): void {
		const send = this.host.publish;
		if (send === undefined) return;
		const [ok, err] = pcall(() => send({ k, id }));
		if (ok) {
			this.published += 1;
		} else {
			// the poll catches what the bus lost (ROOM_POLL_OPEN_S): one sentence for the Error Report, nothing more
			this.publishFailed += 1;
			this.host.warn("a room message could not be published", tostring(err));
		}
	}

	private track(player: Player, rec: RoomRecord): LocalRoom {
		let lr = this.rooms.get(rec.id);
		if (lr === undefined) {
			lr = {
				id: rec.id,
				players: [],
				readAt: this.host.clock(),
				renewAt: this.host.clock(),
				indexAt: -math.huge,
				indexSig: "",
				due: false,
				busy: false,
				reserving: false,
				views: new Map(),
			};
			this.rooms.set(rec.id, lr);
		}
		if (!lr.players.includes(player)) lr.players.push(player);
		lr.rec = rec;
		this.roomOf.set(player, rec.id);
		return lr;
	}

	private untrack(player: Player, why?: RoomLeft): void {
		const id = this.roomOf.get(player);
		this.roomOf.delete(player);
		if (id === undefined) return;
		const lr = this.rooms.get(id);
		if (lr !== undefined) {
			lr.players = lr.players.filter(p => p !== player);
			lr.views.delete(player);
			if (lr.players.size() === 0) this.rooms.delete(id);
		}
		if (why !== undefined && this.host.connected(player)) this.host.notify(player, { k: "left", why });
	}

	private pushView(lr: LocalRoom, rec: RoomRecord, force: boolean): void {
		const now = this.host.now();
		for (const player of lr.players) {
			const view = roomViewOf(rec, player.UserId, now);
			const sig = viewSignature(view);
			if (!force && lr.views.get(player) === sig) continue;
			lr.views.set(player, sig);
			this.host.notify(player, { k: "room", room: view });
		}
	}

	/** the room's list entry, written by its keeper when it changed or every ROOM_RENEW_S (its TTL is OPEN_TTL_S) */
	private index(lr: LocalRoom, rec: RoomRecord): void {
		const store = this.host.store;
		if (store === undefined || rec.kind === "private" || rec.state !== "open") return;
		const sig = `${rec.members.size()}|${rec.max}|${rec.startsAt}`;
		if (sig === lr.indexSig && this.host.clock() - lr.indexAt < ROOM_RENEW_S) return;
		lr.indexSig = sig;
		lr.indexAt = this.host.clock();
		store.publishOpen(rec);
	}

	private isFriend(viewer: Player, hostId: number): boolean {
		if (viewer.UserId === hostId) return true;
		const key = `${viewer.UserId}|${hostId}`;
		const hit = this.friends.get(key);
		if (hit !== undefined && this.host.clock() - hit.at < FRIEND_CACHE_S) return hit.ok;
		const [ok, value] = pcall(() => this.host.isFriend(viewer, hostId));
		const yes = ok && value === true;
		this.friends.set(key, { ok: yes, at: this.host.clock() });
		return yes;
	}

	// ------------------------------------------------------------ the remote's requests

	/**
	 * One request already read (roomWire.ts `readRoomsRequest`), flood-counted and through the player's bucket
	 * (server/rooms/roomsHost.ts). It may yield (the MemoryStore): one request of a player at a time ("busy").
	 */
	handle(player: Player, req: RoomsRequest): void {
		const h = this.host;
		if (h.studio) {
			this.refuse(player, "studio");
			return;
		}
		if (h.store === undefined || !h.open()) {
			this.refuse(player, "unavailable");
			return;
		}
		if (this.pending.has(player)) {
			this.refuse(player, "busy");
			return;
		}
		this.pending.add(player);
		const [ok, err] = pcall(() => this.dispatch(player, req));
		this.pending.delete(player);
		if (!ok) {
			h.warn("a room request failed", tostring(err));
			this.refuse(player, "unavailable");
		}
	}

	private dispatch(player: Player, req: RoomsRequest): void {
		if (req.k === "list") this.list(player);
		else if (req.k === "create") this.create(player, req.kind, req.max, req.wait);
		else if (req.k === "join") this.join(player, req.id, false);
		else if (req.k === "joinCode") this.joinCode(player, req.code);
		else if (req.k === "leave") this.leave(player);
		else if (req.k === "startNow") this.startNow(player);
		else if (req.k === "kick") this.kick(player, req.slot);
	}

	private list(player: Player): void {
		const h = this.host;
		const read = h.store!.listOpen();
		if (!read.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		const now = h.now();
		const rows = new Array<RoomListing>();
		const seen = new Set<string>();
		const entries: Array<OpenEntry> = [...read.value];
		// not full first, then the soonest to start
		entries.sort((a, b) => {
			const fa = a.n >= a.max;
			const fb = b.n >= b.max;
			if (fa !== fb) return !fa;
			if (a.startsAt !== b.startsAt) return a.startsAt < b.startsAt;
			return a.id < b.id;
		});
		for (const e of entries) {
			if (rows.size() >= ROOM_LIST_ROWS) break;
			if (seen.has(e.id) || e.place !== h.placeId || e.sv !== h.saveVersion || e.startsAt + 30 < now) continue;
			if (e.kind === "friends" && !this.isFriend(player, e.host)) continue;
			seen.add(e.id);
			rows.push({
				id: e.id,
				hostName: e.hostName,
				kind: e.kind,
				n: e.n,
				max: e.max,
				left: math.max(0, math.ceil(e.startsAt - now)),
			});
		}
		h.notify(player, { k: "list", rooms: rows });
		// a member of a started room whose match still runs is told where they can go back to
		const back = this.rejoin.get(player);
		if (back !== undefined) this.offerRejoin(player, back);
	}

	private create(player: Player, kind: RoomKind, maxAsk: number, waitAsk: number): void {
		const h = this.host;
		const store = h.store!;
		if (this.roomOf.has(player)) {
			this.refuse(player, "inRoom");
			return;
		}
		const gate = roomGateOf(h.gates(player));
		if (gate !== undefined) {
			this.refuse(player, gate);
			return;
		}
		const at = h.clock();
		if (!this.creates.take(player.UserId, at)) {
			this.refuse(player, "rate");
			return;
		}
		const id = roomIdOf(h.guid());
		let invite = "";
		if (kind !== "public") {
			for (let i = 0; i < CODE_TRIES && invite === ""; i++) {
				const code = newRoomCode(h.pick);
				const claim = store.claimCode(code, id);
				if (!claim.ok) break;
				if (claim.value) invite = code;
			}
			if (invite === "") {
				this.creates.release(player.UserId, at);
				this.refuse(player, "unavailable");
				return;
			}
		}
		const rec = newRoomRecord({
			id,
			kind,
			maxAsk,
			waitAsk,
			host: { id: player.UserId, name: h.nameOf(player), job: h.jobId },
			place: h.placeId,
			sv: h.saveVersion,
			now: h.now(),
			invite,
			ceiling: h.ceiling ?? ROOM_SEATS,
		});
		const made = store.create(rec);
		if (!made.ok || !made.value) {
			store.freeCode(invite);
			this.creates.release(player.UserId, at);
			this.refuse(player, "unavailable");
			return;
		}
		const lr = this.track(player, rec);
		this.index(lr, rec);
		store.forgetList();
		this.row(player.UserId, "created", `${rec.id} ${rec.kind} max ${rec.max} wait ${rec.wait}`);
		h.events.created(player, rec);
		this.pushView(lr, rec, true);
	}

	private joinCode(player: Player, code: string): void {
		const clean = cleanRoomCode(code);
		if (clean === undefined) {
			this.refuse(player, "code");
			return;
		}
		const found = this.host.store!.codeRoom(clean);
		if (!found.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		if (found.value === undefined) {
			this.refuse(player, "code");
			return;
		}
		this.join(player, found.value, true);
	}

	private join(player: Player, id: string, byCode: boolean): void {
		const h = this.host;
		const store = h.store!;
		const mine = this.roomOf.get(player);
		if (mine === id) {
			const lr = this.rooms.get(id);
			if (lr?.rec !== undefined) this.pushView(lr, lr.rec, true);
			return;
		}
		if (mine !== undefined) {
			this.refuse(player, "inRoom");
			return;
		}
		const read = store.read(id);
		if (!read.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		const seen = read.value;
		// a member of a STARTED room going back into its match (they dropped, or their trip failed on another server)
		if (seen !== undefined && seen.state === "started" && memberOf(seen, player.UserId) !== undefined) {
			this.goBack(player, seen);
			return;
		}
		if (seen === undefined || seen.place !== h.placeId || seen.sv !== h.saveVersion) {
			this.refuse(player, "closed");
			return;
		}
		// a private room is found by its code, never by an id
		if (seen.kind === "private" && !byCode) {
			this.refuse(player, "closed");
			return;
		}
		const gate = roomGateOf(h.gates(player));
		if (gate !== undefined) {
			this.refuse(player, gate);
			return;
		}
		// friends-only: the server asks the platform (never the client) -- or the host shared the code
		const friendOk = byCode || seen.kind !== "friends" || this.isFriend(player, seen.host);
		const who = { id: player.UserId, name: h.nameOf(player), job: h.jobId };
		const res = store.change(id, old => joinChange(old, who, h.now(), friendOk));
		if (!res.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		const out = res.value.out;
		const rec = res.value.rec;
		if (!out.ok || rec === undefined) {
			this.refuse(player, out.ok ? "closed" : out.why);
			return;
		}
		const lr = this.track(player, rec);
		this.row(player.UserId, "joined", `${rec.id} seat ${out.slot}${byCode ? " by code" : ""}`);
		if (!out.again) h.events.joined(player, rec, byCode);
		this.pushView(lr, rec, true);
		this.publish("changed", rec.id);
		lr.indexSig = "";
		if (keeperJob(rec, h.now()) === h.jobId) this.index(lr, rec);
	}

	/** a member of a started room asks to go (back) to its match: the access code is read from the record, here */
	private goBack(player: Player, rec: RoomRecord): void {
		const h = this.host;
		if (rec.access === undefined) {
			this.refuse(player, "closed");
			return;
		}
		if (this.trips.inFlight(player)) {
			this.refuse(player, "busy");
			return;
		}
		const gate = roomGateOf(h.gates(player));
		if (gate !== undefined) {
			this.refuse(player, gate);
			return;
		}
		this.rejoin.delete(player);
		this.row(player.UserId, "back", rec.id);
		this.trips.send(player, rec.id, rec.access, roomTicketOf(rec));
	}

	private leave(player: Player): void {
		const h = this.host;
		const id = this.roomOf.get(player);
		if (id === undefined) {
			this.refuse(player, "notInRoom");
			return;
		}
		this.trips.cancel(player);
		const res = h.store!.change(id, old => leaveChange(old, player.UserId));
		this.untrack(player, "closed");
		this.row(player.UserId, "left", id);
		if (!res.ok) return;
		if (res.value.out === "closed" && res.value.rec !== undefined) this.closed(res.value.rec);
		if (res.value.out !== "none") this.publish("changed", id);
	}

	/** an open room ended (the host left, or nobody can go): out of the list, its code freed, its members told */
	private closed(rec: RoomRecord): void {
		const store = this.host.store!;
		store.withdrawOpen(rec.id);
		store.forgetList();
		store.freeCode(rec.invite);
		const lr = this.rooms.get(rec.id);
		if (lr === undefined) return;
		for (const p of [...lr.players]) this.untrack(p, rec.why ?? "closed");
	}

	private startNow(player: Player): void {
		const h = this.host;
		const id = this.roomOf.get(player);
		if (id === undefined) {
			this.refuse(player, "notInRoom");
			return;
		}
		const lr = this.rooms.get(id);
		const known = lr?.rec;
		// Try again: a member of a started room whose trip failed, while its match runs
		if (known !== undefined && known.state === "started") {
			const read = h.store!.read(id);
			if (!read.ok) {
				this.refuse(player, "unavailable");
				return;
			}
			const rec = read.value;
			if (rec === undefined || rec.state !== "started" || memberOf(rec, player.UserId) === undefined) {
				this.untrack(player, "closed");
				return;
			}
			this.goBack(player, rec);
			return;
		}
		const res = h.store!.change(id, old => startNowChange(old, player.UserId, h.now()));
		if (!res.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		const out = res.value.out;
		const rec = res.value.rec;
		if (!out.ok) {
			this.refuse(player, out.why);
			return;
		}
		this.row(player.UserId, "startNow", id);
		if (out.solo && rec !== undefined) {
			this.solo(player, rec);
			return;
		}
		if (lr !== undefined && rec !== undefined) {
			lr.rec = rec;
			lr.due = true;
		}
		this.publish("changed", id);
		if (lr !== undefined) this.visit(lr);
	}

	/** the room ended with only its host: they take Play solo's route (their life, their day: MP-13) */
	private solo(host: Player, rec: RoomRecord): void {
		this.closed(rec);
		this.untrack(host, "started");
		this.row(host.UserId, "solo", rec.id);
		this.publish("changed", rec.id);
		this.host.playSolo(host);
	}

	private kick(player: Player, slot: number): void {
		const h = this.host;
		const id = this.roomOf.get(player);
		if (id === undefined) {
			this.refuse(player, "notInRoom");
			return;
		}
		const res = h.store!.change(id, old => kickChange(old, player.UserId, slot));
		if (!res.ok) {
			this.refuse(player, "unavailable");
			return;
		}
		const out = res.value.out;
		if (!out.ok) {
			this.refuse(player, out.why);
			return;
		}
		this.row(player.UserId, "kicked", `${id} ${out.userId}`);
		const lr = this.rooms.get(id);
		if (lr !== undefined && res.value.rec !== undefined) {
			lr.rec = res.value.rec;
			// the kicked one, if this server holds them, hears it now; their own server otherwise, on its next read
			for (const p of [...lr.players]) {
				if (p.UserId === out.userId) this.untrack(p, "kicked");
			}
			this.pushView(lr, res.value.rec, false);
			lr.indexSig = "";
			this.index(lr, res.value.rec);
		}
		this.publish("changed", id);
	}

	// ------------------------------------------------------------ the bus, the loop, the comings and goings

	/** a message from another server (MessagingService): the room is read again now */
	message(raw: unknown): void {
		const msg = readBusMessage(raw);
		if (msg === undefined) return;
		const lr = this.rooms.get(msg.id);
		if (lr === undefined) return;
		lr.due = true;
		this.visit(lr);
	}

	/** every ROOM_TICK_S: each room this server holds members of is looked at when it is due */
	tick(): void {
		const now = this.host.now();
		const clock = this.host.clock();
		for (const [, lr] of this.rooms) {
			const rec = lr.rec;
			const waiting = rec === undefined || (rec.state === "open" && now < rec.startsAt);
			const every = waiting ? ROOM_POLL_OPEN_S : ROOM_POLL_START_S;
			const atZero = rec !== undefined && rec.state === "open" && now >= rec.startsAt;
			if (lr.due || atZero || clock - lr.readAt >= every || clock - lr.renewAt >= ROOM_RENEW_S) {
				this.visit(lr);
			}
		}
	}

	/** reads (or renews) one room and does what its record says -- one at a time per room */
	private visit(lr: LocalRoom): void {
		if (lr.busy) return;
		lr.busy = true;
		const [ok, err] = pcall(() => this.look(lr));
		lr.busy = false;
		if (!ok) this.host.warn("a room could not be followed", tostring(err));
	}

	private look(lr: LocalRoom): void {
		const h = this.host;
		const store = h.store;
		if (store === undefined) return;
		lr.due = false;
		const clock = h.clock();
		lr.readAt = clock;
		let rec: RoomRecord | undefined;
		if (clock - lr.renewAt >= ROOM_RENEW_S) {
			lr.renewAt = clock;
			const here = lr.players.map(p => p.UserId);
			const res = store.change(lr.id, old => renewChange(old, h.jobId, here, h.now()));
			if (!res.ok) return;
			rec = res.value.rec;
			if (res.value.out === "closed" && rec !== undefined && rec.state === "ended") {
				this.publish("changed", lr.id);
			}
			if (rec !== undefined && rec.invite !== "" && rec.state === "open" && keeperJob(rec, h.now()) === h.jobId) {
				store.touchCode(rec.invite, rec.id);
			}
		} else {
			const read = store.read(lr.id);
			if (!read.ok) return;
			rec = read.value;
		}
		this.follow(lr, rec);
	}

	/** what this server does about a room's record as it stands */
	private follow(lr: LocalRoom, rec: RoomRecord | undefined): void {
		const h = this.host;
		const now = h.now();
		if (rec === undefined) {
			// gone: its TTL ran out (every server holding it died) or it was never there
			for (const p of [...lr.players]) this.untrack(p, "timeout");
			return;
		}
		lr.rec = rec;
		if (rec.state === "ended") {
			this.closed(rec);
			return;
		}
		// the members this server holds who are not in the room any more: kicked, or dropped by its keeper
		for (const p of [...lr.players]) {
			if (memberOf(rec, p.UserId) !== undefined) continue;
			this.untrack(p, rec.kicked.includes(p.UserId) ? "kicked" : "closed");
		}
		if (lr.players.size() === 0) return;
		this.pushView(lr, rec, false);
		const keeper = keeperJob(rec, now) === h.jobId;
		if (rec.state === "open") {
			if (keeper) this.index(lr, rec);
			const action = zeroAction(rec, now);
			if (action === "start" && keeper) {
				this.begin(lr, false);
			} else if (action === "ask" && memberOf(rec, rec.host)?.job === h.jobId) {
				const res = h.store!.change(rec.id, old => askSoloChange(old, now));
				if (res.ok && res.value.out && res.value.rec !== undefined) {
					lr.rec = res.value.rec;
					this.row(rec.host, "askSolo", rec.id);
					this.pushView(lr, res.value.rec, false);
				}
			} else if (action === "solo") {
				const host = lr.players.find(p => p.UserId === rec.host);
				if (host !== undefined) {
					const res = h.store!.change(rec.id, old => endChange(old, "started"));
					if (res.ok && res.value.out && res.value.rec !== undefined) this.solo(host, res.value.rec);
				}
			} else if (action === "close" && keeper) {
				const res = h.store!.change(rec.id, old => endChange(old, "hostLeft"));
				if (res.ok && res.value.rec !== undefined) {
					this.publish("changed", rec.id);
					this.closed(res.value.rec);
				}
			}
			return;
		}
		if (rec.state === "starting") {
			// the decider went quiet: the next keeper (never the quiet one) takes the reservation over
			const stale = rec.startingAt !== undefined && now - rec.startingAt >= START_STALE_S;
			if (stale && rec.decider !== h.jobId && keeperJob(rec, now, rec.decider) === h.jobId) this.begin(lr, true);
			return;
		}
		// started: every member this server holds goes, with the code read from the record
		this.sendTrips(lr, rec);
	}

	private sendTrips(lr: LocalRoom, rec: RoomRecord): void {
		const access = rec.access;
		if (access === undefined) return;
		for (const p of lr.players) {
			if (this.trips.inFlight(p) || this.trips.failure(p) !== undefined) continue;
			this.trips.send(p, rec.id, access, roomTicketOf(rec));
		}
	}

	/**
	 * The decider's part (§4): "starting" (only if this server is still the keeper), the reservation, `m_<psid>`, the
	 * access code into the record ("started"), "go" on the bus -- and its own members' trips.
	 */
	private begin(lr: LocalRoom, takeover: boolean): void {
		const h = this.host;
		const store = h.store!;
		if (lr.reserving) return;
		const trip = h.guid();
		const res = store.change(lr.id, old => beginStartChange(old, h.jobId, h.now(), trip, takeover));
		if (!res.ok || !res.value.out || res.value.rec === undefined) return;
		const rec = res.value.rec;
		lr.rec = rec;
		lr.reserving = true;
		this.row(rec.host, "starting", `${rec.id} ${rec.members.size()} members${takeover ? ", taken over" : ""}`);
		store.withdrawOpen(rec.id);
		store.forgetList();
		this.publish("changed", rec.id);
		this.pushView(lr, rec, false);
		this.reserve(lr, rec, 1);
	}

	private reserve(lr: LocalRoom, rec: RoomRecord, attempt: number): void {
		const h = this.host;
		const store = h.store!;
		const port = h.port;
		const res =
			port !== undefined
				? port.reserve()
				: ({ ok: false, err: "no TeleportService" } as { ok: false; err: string });
		if (!res.ok) {
			this.row(rec.host, "reserve failed", `${rec.id} attempt ${attempt}`);
			if (attempt < RESERVE_TRIES && port !== undefined) {
				h.delay(RESERVE_WAITS[attempt - 1] ?? 2, () => this.reserve(lr, rec, attempt + 1));
				return;
			}
			this.abort(lr, rec, "reserve", res.err);
			return;
		}
		const access = res.access;
		const psid = res.psid;
		// the match server learns who it is from this, before anybody can be sent there (server/rooms/roomMatch.ts)
		const named = store.setMatch(psid, rec.id);
		if (!named.ok) {
			this.abort(lr, rec, "reserve", named.err);
			return;
		}
		const done = store.change(rec.id, old => reservedChange(old, h.jobId, access, psid));
		lr.reserving = false;
		if (!done.ok || !done.value.out || done.value.rec === undefined) {
			// another server took the start over meanwhile: this reservation is simply not used
			store.freeMatch(psid);
			return;
		}
		const started = done.value.rec;
		lr.rec = started;
		store.freeCode(started.invite);
		for (const m of started.members) store.setUser(m.id, started.id);
		this.row(started.host, "reserved", started.id);
		const who = lr.players.find(p => p.UserId === started.host) ?? lr.players[0];
		if (who !== undefined) h.events.started(who, started);
		this.publish("go", started.id);
		this.pushView(lr, started, false);
		this.sendTrips(lr, started);
	}

	/** the reservation could not be made: the room is over, and its members here are told why */
	private abort(lr: LocalRoom, rec: RoomRecord, why: TripFailure, detail: string): void {
		const h = this.host;
		lr.reserving = false;
		h.warn("a room's match server could not be reserved", detail);
		const res = h.store!.change(rec.id, old => endChange(old, "closed"));
		for (const p of lr.players) {
			h.events.tripFailed(p, "Reserve", why, 0);
			h.notify(p, { k: "go", s: "failed", why });
		}
		this.publish("changed", rec.id);
		if (res.ok && res.value.rec !== undefined) this.closed(res.value.rec);
	}

	/** TeleportInitFailed for `player` (true when it was a room's trip) */
	initFailed(player: Player, result: unknown, message: unknown): boolean {
		return this.trips.initFailed(player, result, message);
	}

	/**
	 * A player arrived on this server: are they a member of a started room whose match still runs (they dropped out of
	 * it)? Then they are told, and `join` with its id takes them back.
	 */
	playerAdded(player: Player): void {
		const store = this.host.store;
		if (store === undefined || this.host.studio || !this.host.open()) return;
		const found = store.userRoom(player.UserId);
		if (!found.ok || found.value === undefined) return;
		const read = store.read(found.value);
		if (!read.ok || read.value === undefined) return;
		const rec = read.value;
		if (rec.state !== "started" || rec.access === undefined || memberOf(rec, player.UserId) === undefined) return;
		this.rejoin.set(player, rec.id);
		this.offerRejoin(player, rec.id);
	}

	private offerRejoin(player: Player, id: string): void {
		const read = this.host.store?.read(id);
		if (read === undefined || !read.ok || read.value === undefined || read.value.state !== "started") {
			this.rejoin.delete(player);
			return;
		}
		this.host.notify(player, { k: "room", room: roomViewOf(read.value, player.UserId, this.host.now()) });
	}

	/** the player left this server: a member of an open room leaves it (the host's leaving closes it) */
	playerLeft(player: Player): void {
		this.trips.playerLeft(player);
		this.pending.delete(player);
		this.rejoin.delete(player);
		const id = this.roomOf.get(player);
		if (id === undefined) return;
		const lr = this.rooms.get(id);
		const known = lr?.rec;
		this.untrack(player);
		const store = this.host.store;
		// a member who went to the match (or is on the way) stays a member: the match's whitelist reads them
		if (store === undefined || (known !== undefined && known.state !== "open")) return;
		const res = store.change(id, old => leaveChange(old, player.UserId));
		this.row(player.UserId, "left", `${id} (left the server)`);
		if (!res.ok) return;
		if (res.value.out === "closed" && res.value.rec !== undefined) this.closed(res.value.rec);
		if (res.value.out !== "none") this.publish("changed", id);
	}

	/** seconds left on the clock of this player's room (the tests) */
	leftOf(player: Player): number | undefined {
		const id = this.roomOf.get(player);
		const rec = id !== undefined ? this.rooms.get(id)?.rec : undefined;
		return rec !== undefined ? secondsLeft(rec, this.host.now()) : undefined;
	}
}
