/*
 * Rooms, the client's side of the wire (docs/ROOMS.md, shared/rooms/roomWire.ts, docs/DESIGN_RULES.md UI-18): the
 * Rooms remote behind an injectable port, what the server last said, and the clock of the room I am in.
 *
 * The client ASKS and SHOWS; the SERVER owns everything (MP-00): who the host is, who is a friend, the members, the
 * clock and the reservation. So this file
 *   - sends only the shapes of `RoomsRequest`, with `max` and `wait` already clamped the way the server clamps them (a
 *     malformed code never leaves: `joinCode` answers false and sends nothing);
 *   - reads every server message defensively (`readRoomsNotice`): a message that is not exactly one of the shapes is
 *     dropped, a list entry that is wrong is skipped, and nothing is ever invented -- no id, no UserId, no code: the
 *     private code is the one the server put in the view, and "" when it sent none;
 *   - counts the room's clock down LOCALLY from `os.clock()`: the server sends `left` seconds at the moment of the message,
 *     and every `room` message re-syncs it, so the number on screen needs no message per second;
 *   - keeps one request in flight (`busy`): a double click is one request, and while a trip is under way nothing else is sent.
 *
 * The port is what a test fakes (tools/test-rooms-ui.mjs): `send` a request, `listen` for the server's messages. At boot
 * `startRoomsClient` waits for the server's remote without holding anything up, like client/net/matchClient.ts; with no
 * remote (an older server) a request answers the refusal "unavailable" locally.
 */
import { NET_FOLDER } from "shared/net/net";
import { TRIP_FAILURES, TripFailure } from "shared/match/matchWire";
import {
	REMOTE_ROOMS,
	ROOM_KINDS,
	ROOM_LEFTS,
	ROOM_MAX,
	ROOM_REFUSALS,
	ROOM_SOLO_ASK_S,
	RoomKind,
	RoomLeft,
	RoomListing,
	RoomMember,
	RoomRefusal,
	RoomState,
	RoomView,
	RoomsRequest,
	clampRoomMax,
	clampRoomWait,
	cleanRoomCode,
} from "shared/rooms/roomWire";

/** how long the client waits for the server's Rooms remote before it decides there is none (s) */
const REMOTE_WAIT_S = 30;
/** a request not answered within this long stops blocking the next one (s): the server's own give-up is near it */
export const PENDING_S = 8;
/** the longest list the client keeps: the server sends open rooms, a screenful, never a flood */
const LIST_MAX = 100;
/** the longest name of a host or a member the client shows (bytes) */
const NAME_MAX = 80;
const ROOM_STATES: ReadonlyArray<RoomState> = ["open", "starting", "started", "ended"];
const TRIP_STAGES: ReadonlyArray<RoomsTrip> = ["going", "retry", "failed"];

/** where the trip of the whole room stands (the wire's `go`): like Match's trip */
export type RoomsTrip = "going" | "retry" | "failed";

/** what the server says (S→C of roomWire.ts), as this client reads it */
export type RoomsNotice =
	| { k: "list"; rooms: Array<RoomListing> }
	| { k: "room"; room: RoomView }
	| { k: "left"; why: RoomLeft }
	| { k: "go"; s: RoomsTrip; why?: TripFailure }
	| { k: "refused"; why: RoomRefusal };

/** what a listener hears: a server message, or "local" (a request sent, a message dismissed: the state changed) */
export type RoomsChange = RoomsNotice | { k: "local" };

/** the way out to the server: a request the client sends, and the messages it hears */
export interface RoomsPort {
	send: (req: RoomsRequest) => void;
	listen: (fn: (raw: unknown) => void) => () => void;
}

// ---------------------------------------------------------------- reading what the server says

function readNumber(v: unknown): number | undefined {
	return typeIs(v, "number") && v === v && v > -math.huge && v < math.huge ? v : undefined;
}

function readWhole(v: unknown, min: number, max: number): number | undefined {
	const n = readNumber(v);
	return n !== undefined && n === math.floor(n) && n >= min && n <= max ? n : undefined;
}

/** a name to show: a string, not empty, not absurd */
function readName(v: unknown): string | undefined {
	return typeIs(v, "string") && v.size() >= 1 && v.size() <= NAME_MAX ? v : undefined;
}

/** an id as the wire bounds it: 4..24 letters and digits */
function readId(v: unknown): string | undefined {
	return typeIs(v, "string") && v.size() >= 4 && v.size() <= 24 && v.find("^[%w]+$")[0] !== undefined ? v : undefined;
}

function readOf<T extends string>(v: unknown, list: ReadonlyArray<T>): T | undefined {
	for (const item of list) {
		if (item === v) return item;
	}
	return undefined;
}

function readListing(raw: unknown): RoomListing | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	const id = readId(t.id);
	const hostName = readName(t.hostName);
	const kind = readOf(t.kind, ROOM_KINDS);
	const max = readWhole(t.max, 1, ROOM_MAX);
	const left = readNumber(t.left);
	if (id === undefined || hostName === undefined || kind === undefined || max === undefined || left === undefined) {
		return undefined;
	}
	const n = readWhole(t.n, 0, ROOM_MAX);
	if (n === undefined) return undefined;
	return { id, hostName, kind, n, max, left: math.max(0, left) };
}

function readMember(raw: unknown): RoomMember | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	const slot = readWhole(t.slot, 1, ROOM_MAX);
	const name = readName(t.name);
	if (slot === undefined || name === undefined || !typeIs(t.host, "boolean") || !typeIs(t.you, "boolean")) {
		return undefined;
	}
	return { slot, name, host: t.host, you: t.you };
}

function readView(raw: unknown): RoomView | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	const id = readId(t.id);
	const kind = readOf(t.kind, ROOM_KINDS);
	const state = readOf(t.state, ROOM_STATES);
	const max = readWhole(t.max, 1, ROOM_MAX);
	const left = readNumber(t.left);
	if (id === undefined || kind === undefined || state === undefined || max === undefined || left === undefined) {
		return undefined;
	}
	if (!typeIs(t.askSolo, "boolean") || !typeIs(t.host, "boolean") || !typeIs(t.members, "table")) return undefined;
	// the code is shown only when the server sent one and it is a code: anything else is "" (no code to show)
	const code = typeIs(t.code, "string") ? (cleanRoomCode(t.code) ?? "") : "";
	const members: Array<RoomMember> = [];
	for (const entry of t.members as Array<unknown>) {
		if (members.size() >= ROOM_MAX) return undefined;
		const m = readMember(entry);
		if (m === undefined) return undefined;
		members.push(m);
	}
	return { id, code, kind, state, max, members, left: math.max(0, left), askSolo: t.askSolo, host: t.host };
}

/** the server's message as a notice, or undefined when it is not exactly one of the shapes (dropped) */
export function readRoomsNotice(raw: unknown): RoomsNotice | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	if (t.k === "list") {
		if (!typeIs(t.rooms, "table")) return undefined;
		const rooms: Array<RoomListing> = [];
		for (const entry of t.rooms as Array<unknown>) {
			if (rooms.size() >= LIST_MAX) break;
			const listing = readListing(entry);
			if (listing !== undefined) rooms.push(listing);
		}
		return { k: "list", rooms };
	}
	if (t.k === "room") {
		const room = readView(t.room);
		return room !== undefined ? { k: "room", room } : undefined;
	}
	if (t.k === "left") {
		const why = readOf(t.why, ROOM_LEFTS);
		return why !== undefined ? { k: "left", why } : undefined;
	}
	if (t.k === "go") {
		const s = readOf(t.s, TRIP_STAGES);
		if (s === undefined) return undefined;
		const why = t.why === undefined ? undefined : readOf(t.why, TRIP_FAILURES);
		if (t.why !== undefined && why === undefined) return undefined;
		return why !== undefined ? { k: "go", s, why } : { k: "go", s };
	}
	if (t.k === "refused") {
		const why = readOf(t.why, ROOM_REFUSALS);
		return why !== undefined ? { k: "refused", why } : undefined;
	}
	return undefined;
}

// ---------------------------------------------------------------- the client

/** a message the server sent, and when it came (os.clock) */
export interface RoomsHeard<T> {
	value: T;
	at: number;
}

export class RoomsClient {
	private port: RoomsPort | undefined;
	private unlisten: (() => void) | undefined;
	private readonly clock: () => number;
	private readonly listeners = new Set<(change: RoomsChange) => void>();
	private rooms: Array<RoomListing> | undefined;
	private roomsAt = 0;
	private room: RoomView | undefined;
	private roomAt = 0;
	/** when the "start solo?" question was first seen for this room (the fallback when the server's `left` is 0) */
	private askAt: number | undefined;
	private tripNow: RoomsHeard<{ s: RoomsTrip; why?: TripFailure }> | undefined;
	private refusal: RoomsHeard<RoomRefusal> | undefined;
	private leftNow: RoomsHeard<RoomLeft> | undefined;
	private pending: string | undefined;
	private pendingAt = 0;

	constructor(clock: () => number) {
		this.clock = clock;
	}

	/** connects (or replaces, or with undefined removes) the port; what was heard before is forgotten */
	attach(port: RoomsPort | undefined): void {
		this.unlisten?.();
		this.unlisten = undefined;
		this.port = port;
		this.rooms = undefined;
		this.room = undefined;
		this.askAt = undefined;
		this.tripNow = undefined;
		this.refusal = undefined;
		this.leftNow = undefined;
		this.pending = undefined;
		if (port !== undefined) this.unlisten = port.listen((raw: unknown) => this.onMessage(raw));
		this.emit({ k: "local" });
	}

	/** is there a server to talk to */
	connected(): boolean {
		return this.port !== undefined;
	}

	/** `fn` hears every change; returns what stops it */
	subscribe(fn: (change: RoomsChange) => void): () => void {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}

	private emit(change: RoomsChange): void {
		const snapshot: Array<(change: RoomsChange) => void> = [];
		for (const fn of this.listeners) snapshot.push(fn);
		for (const fn of snapshot) fn(change);
	}

	// ---- what the server said

	/** the last list (the rooms as they were when it came), or undefined before the first answer */
	list(): ReadonlyArray<RoomListing> | undefined {
		return this.rooms;
	}

	/** the room's clock in the list, counted down from when the list came */
	listedLeft(l: RoomListing): number {
		return math.max(0, l.left - (this.clock() - this.roomsAt));
	}

	/** the room I am in, or undefined */
	view(): RoomView | undefined {
		return this.room;
	}

	/** am I in a room (a room that has not ended on the server's side) */
	inRoom(): boolean {
		return this.room !== undefined;
	}

	/**
	 * Seconds on the clock the screen shows: the room's, counted down from the last `room` message; with the "start solo?"
	 * question open, the question's own (the server's `left` when it sent one, else ROOM_SOLO_ASK_S from the moment it
	 * was first seen). Whole seconds are the screen's business (it rounds up: 0:01 is the last second).
	 */
	countdown(): number {
		const v = this.room;
		if (v === undefined) return 0;
		const gone = this.clock() - this.roomAt;
		if (!v.askSolo) return math.max(0, v.left - gone);
		if (v.left > 0) return math.max(0, math.min(v.left, ROOM_SOLO_ASK_S) - gone);
		return math.max(0, ROOM_SOLO_ASK_S - (this.clock() - (this.askAt ?? this.roomAt)));
	}

	trip(): RoomsHeard<{ s: RoomsTrip; why?: TripFailure }> | undefined {
		return this.tripNow;
	}

	/** is the whole room on its way (going or retrying): nothing else is sent meanwhile */
	tripActive(): boolean {
		const t = this.tripNow;
		return t !== undefined && t.value.s !== "failed";
	}

	lastRefusal(): RoomsHeard<RoomRefusal> | undefined {
		return this.refusal;
	}

	lastLeft(): RoomsHeard<RoomLeft> | undefined {
		return this.leftNow;
	}

	/** forgets the refusal, the "left" and a failed trip (the screen showed them) */
	dismiss(): void {
		this.refusal = undefined;
		this.leftNow = undefined;
		if (this.tripNow !== undefined && this.tripNow.value.s === "failed") this.tripNow = undefined;
		this.emit({ k: "local" });
	}

	/** a request is waiting for its answer, or a trip is under way */
	busy(): boolean {
		if (this.tripActive()) return true;
		return this.pending !== undefined && this.clock() - this.pendingAt < PENDING_S;
	}

	// ---- what the server says: the messages

	private onMessage(raw: unknown): void {
		const notice = readRoomsNotice(raw);
		if (notice === undefined) return;
		this.pending = undefined;
		const now = this.clock();
		if (notice.k === "list") {
			this.rooms = notice.rooms;
			this.roomsAt = now;
		} else if (notice.k === "room") {
			const prev = this.room;
			if (notice.room.askSolo) {
				if (prev === undefined || !prev.askSolo || prev.id !== notice.room.id) this.askAt = now;
			} else {
				this.askAt = undefined;
			}
			if (prev === undefined || prev.id !== notice.room.id) {
				this.leftNow = undefined;
				this.refusal = undefined;
			}
			// the room is open again: a trip that failed is over
			if (notice.room.state === "open" && this.tripNow !== undefined && this.tripNow.value.s === "failed") {
				this.tripNow = undefined;
			}
			this.room = notice.room;
			this.roomAt = now;
		} else if (notice.k === "left") {
			this.room = undefined;
			this.askAt = undefined;
			this.leftNow = { value: notice.why, at: now };
		} else if (notice.k === "go") {
			this.tripNow = {
				value: notice.why !== undefined ? { s: notice.s, why: notice.why } : { s: notice.s },
				at: now,
			};
		} else {
			this.refusal = { value: notice.why, at: now };
			// "you are not in a room" is the server's word: whatever this screen believed, it is not in one
			if (notice.why === "notInRoom") {
				this.room = undefined;
				this.askAt = undefined;
			}
		}
		this.emit(notice);
	}

	// ---- what the client says

	private refuse(why: RoomRefusal): void {
		this.refusal = { value: why, at: this.clock() };
		this.emit({ k: "refused", why });
	}

	private dispatch(req: RoomsRequest): boolean {
		const port = this.port;
		if (port === undefined) {
			this.refuse("unavailable");
			return false;
		}
		if (this.busy()) return false;
		this.pending = req.k;
		this.pendingAt = this.clock();
		port.send(req);
		this.emit({ k: "local" });
		return true;
	}

	/** asks for the open rooms */
	requestList(): boolean {
		return this.dispatch({ k: "list" });
	}

	/** makes a room: the size and the clock are clamped as the server clamps them, so what is sent is what will be made */
	create(kind: RoomKind, max: number, wait: number): boolean {
		return this.dispatch({ k: "create", kind, max: clampRoomMax(max), wait: clampRoomWait(wait, kind) });
	}

	join(id: string): boolean {
		if (readId(id) === undefined) return false;
		return this.dispatch({ k: "join", id });
	}

	/** a typed code: a malformed one is refused here and never sent */
	joinCode(typed: string): boolean {
		const code = cleanRoomCode(typed);
		if (code === undefined) return false;
		return this.dispatch({ k: "joinCode", code });
	}

	leave(): boolean {
		if (this.room === undefined) return false;
		return this.dispatch({ k: "leave" });
	}

	/** host only (the server checks again) */
	startNow(): boolean {
		const v = this.room;
		if (v === undefined || !v.host || v.state !== "open") return false;
		return this.dispatch({ k: "startNow" });
	}

	/** host only, a member other than the host and me */
	kick(slot: number): boolean {
		const v = this.room;
		if (v === undefined || !v.host || v.state !== "open") return false;
		for (const m of v.members) {
			if (m.slot === slot && !m.host && !m.you) return this.dispatch({ k: "kick", slot });
		}
		return false;
	}
}

// ---------------------------------------------------------------- the one client of this player

/** one table (main.client.luau counts its locals; this module keeps its own few together) */
const hub: { client: RoomsClient; started: boolean } = {
	client: new RoomsClient(() => os.clock()),
	started: false,
};

/** the player's rooms client */
export function roomsClient(): RoomsClient {
	return hub.client;
}

/** a RemoteEvent as the port the client talks through */
export function remotePort(remote: RemoteEvent): RoomsPort {
	return {
		send: (req: RoomsRequest): void => {
			remote.FireServer(req);
		},
		listen: (fn: (raw: unknown) => void): (() => void) => {
			const c = remote.OnClientEvent.Connect(fn);
			return () => {
				c.Disconnect();
			};
		},
	};
}

/** the port to talk through (a test hands in its fake server; the game, `startRoomsClient`) */
export function useRoomsPort(port: RoomsPort | undefined): void {
	hub.client.attach(port);
}

/** once, from the lobby: finds the server's Rooms remote without holding anything up; idempotent */
export function startRoomsClient(): void {
	if (hub.started) return;
	hub.started = true;
	task.spawn(() => {
		const folder = game.GetService("ReplicatedStorage").WaitForChild(NET_FOLDER, REMOTE_WAIT_S);
		const remote = folder?.WaitForChild(REMOTE_ROOMS, REMOTE_WAIT_S);
		if (remote !== undefined && remote.IsA("RemoteEvent")) hub.client.attach(remotePort(remote));
	});
}
