#!/usr/bin/env node
/*
 * Rooms (docs/ROOMS.md, docs/MULTIPLAYER.md "Salas", DESIGN_RULES MP-27): server/rooms/* against a fake
 * MemoryStoreService (a hash map with UpdateAsync's conflict re-runs and TTLs, a sorted map), a fake MessagingService
 * that can lose messages, a fake TeleportService and fake Players -- several lobby servers side by side.
 *
 *   npm run test:rooms
 *   node tools/test-rooms.mjs --verbose        (with the servers' own lines)
 *   PZ_SRC=<another checkout>/src node tools/test-rooms.mjs   (measures that version: the mutation check)
 *
 *   1. THE WIRE AND THE RECORD   what a client may send (and the forged shapes dropped), the seats, the code, the record
 *                                read back field by field, the views (seats and names, never a UserId; the code only for
 *                                a friends-only / private room's members), the transforms and who decides at zero.
 *   2. THE LOBBIES               a room made on server A is listed and joined from B (the list is global), views follow
 *                                on every server; two joins racing for the last seat (UpdateAsync re-runs the loser: one
 *                                passes, never past max); full; kick, and the kicked never comes back; the host leaving
 *                                closes it; friends-only listed to friends only (IsFriendsWithAsync on the server); a
 *                                private room only by its code; the gates (loading, in the city, danger; a death is not
 *                                one); Studio; the create limit; a TTL that runs out cleans a dead room.
 *   3. THE START                 at zero with one member: "start solo?" for ROOM_SOLO_ASK_S, then Play solo; with
 *                                several: ONE reservation by the host's server, every server teleporting its own members
 *                                with the code from the record and the ticket, the save first; Start now; the decider
 *                                dying (the lowest JobId takes over) and the host's server dying (the room closes); a
 *                                teleport that fails and retries, TeleportInitFailed, Try again; a reservation that fails;
 *                                every message lost and the poll still starting the room; a member's way back.
 *   4. THE MATCH SERVER          it knows itself only from the room's record naming its PrivateServerId (a solo town, a
 *                                forged pointer, a store that cannot be read: solo); only members get in, a stranger is
 *                                kicked; each member's first load is a new life, once; THE GATHERING: every member's
 *                                first body enters beside ONE spawn point, no two overlapping, a return enters by the
 *                                usual rule; the town falls: the room ends and everybody goes home; THE START (MP-34):
 *                                nobody enters while the members are waited for (at most GATHER_WAIT_S) and the countdown
 *                                runs, a room of one only counts down.
 *   5. THE ROBLOX SIDE           server/rooms/roomsHost.ts with fake services: the remote in Net, the flood accounting
 *                                FIRST, malformed counted, the bucket, Studio, the plugs into the match and MP hosts.
 *   6. THE REAL SERVER           server/main.server.ts on a fake Roblox: a member of a room is not let into the city nor
 *                                sent on Play solo; a reserved server whose room names it becomes "room", opens on day 1,
 *                                gives the member's save its new life before the LoadAck, gathers the bodies, kicks a
 *                                stranger, and sends everybody home when the town falls.
 *   7. NOTHING LEAKS             the reservation's access code (and the reserved server's id) in no client message, no
 *                                log line, no bus message, no analytics field; a room's code only in its members' views.
 *
 * Pure Node (>= 18) plus the project's TypeScript through tools/luau-shim.mjs.
 */
import { join } from "node:path";
import { installShims, mulberry32 } from "./luau-shim.mjs";

const { SRC, require } = installShims({ seed: 7 });
const VERBOSE = process.argv.includes("--verbose");

// ---------------------------------------------------------------- reporting

let failures = 0;
let checks = 0;
function check(ok, what, detail) {
	checks += 1;
	const tail = detail === undefined ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${what}${tail}`);
	else {
		failures += 1;
		console.log(`  FAIL  ${what}${tail}`);
	}
	return ok;
}
function section(title, fn) {
	console.log(`\n${title}`);
	try {
		fn();
	} catch (e) {
		failures += 1;
		console.log(`  FAIL  the section threw: ${e?.stack?.split("\n").slice(0, 6).join(" | ") ?? e}`);
	}
}

// ---------------------------------------------------------------- Luau's string.find, as far as the code uses it

function luaPattern(p) {
	const cls = { d: "\\d", s: "\\s", a: "[A-Za-z]", w: "[A-Za-z0-9]", l: "[a-z]", u: "[A-Z]" };
	let out = "";
	for (let i = 0; i < p.length; i++) {
		const c = p[i];
		if (c === "%") out += cls[p[++i]] ?? "\\" + p[i];
		else if (c === "^" && i === 0) out += "^";
		else if (c === "$" && i === p.length - 1) out += "$";
		else if (c === "[") {
			let set = "[";
			for (i++; i < p.length && p[i] !== "]"; i++) {
				if (p[i] === "%") set += (cls[p[++i]] ?? "\\" + p[i]).replace(/^\[|\]$/g, "");
				else set += p[i];
			}
			out += set + "]";
		} else if ("()*+?.-".includes(c)) out += c === "-" ? "*?" : c === "." ? "[\\s\\S]" : c;
		else out += c.replace(/[\\/{}|^$[\]]/g, "\\$&");
	}
	return new RegExp(out);
}
Object.defineProperty(String.prototype, "find", {
	configurable: true,
	writable: true,
	value: function (pattern, init = 1, plain = false) {
		const s = String(this);
		const from = Math.max(0, (init ?? 1) - 1);
		if (plain) {
			const i = s.indexOf(pattern, from);
			return i < 0 ? [undefined] : [i + 1, i + pattern.length];
		}
		const m = luaPattern(pattern).exec(s.slice(from));
		return m === null ? [undefined] : [from + m.index + 1, from + m.index + m[0].length];
	},
});

// ---------------------------------------------------------------- the fake clock, scheduler and capture

class Yield extends Error {}
/** a server process dying in the middle of a call: nothing more runs on it */
class Death extends Error {}
let clockNow = 1000;
const T0 = 1_800_000_000;
globalThis.os = { clock: () => clockNow, time: () => Math.floor(T0 + clockNow) };
const timers = [];
/** every line any server printed or warned, and every audit line (section 7 scans them) */
const ALL_LINES = [];
globalThis.print = (...a) => {
	const line = a.join(" ");
	ALL_LINES.push(line);
	if (VERBOSE) console.log("        [print]", line);
};
globalThis.warn = (...a) => {
	const line = a.join(" ");
	ALL_LINES.push(line);
	if (VERBOSE) console.log("        [warn]", line);
};
globalThis.tostring = v => String(v);
// Luau's tonumber (the client and the tests read the match start with it, MP-34)
globalThis.tonumber = v => (Number.isFinite(Number(v)) ? Number(v) : undefined);
globalThis.pcall = (fn, ...args) => {
	try {
		return [true, fn(...args)];
	} catch (e) {
		if (e instanceof Yield || e instanceof Death) throw e;
		return [false, e instanceof Error ? e.message : e];
	}
};
const runThread = (fn, args = []) => {
	try {
		return fn(...args);
	} catch (e) {
		if (e instanceof Yield) return undefined;
		throw e;
	}
};
globalThis.task = {
	spawn: (fn, ...args) => runThread(fn, args),
	defer: (fn, ...args) => runThread(fn, args),
	delay: (s, fn, ...args) => timers.push({ at: clockNow + s, fn: () => runThread(fn, args) }),
	wait: () => {
		throw new Yield();
	},
};
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const rand = mulberry32(11);
let guidN = 0;
const guid = () => {
	guidN += 1;
	const hex = guidN.toString(16).padStart(8, "0");
	return `{${hex}-${Math.floor(rand() * 0xffff)
		.toString(16)
		.padStart(4, "0")}-4abc-9def-${Math.floor(rand() * 2 ** 40)
		.toString(16)
		.padStart(12, "0")}}`;
};

// ---------------------------------------------------------------- the fake MemoryStore

const MAX_EXPIRATION = 3_888_000;
/** MemoryStoreHashMap: TTLs, values ≤ 32 KB, keys ≤ 128; UpdateAsync re-runs the transform when another write won */
class FakeHashMap {
	constructor() {
		this.items = new Map();
		this.units = 0;
		this.calls = { get: 0, set: 0, update: 0, remove: 0, reruns: 0 };
		this.failNext = 0;
		/** a function run once INSIDE the next UpdateAsync, between the transform and the commit (another server) */
		this.racer = undefined;
		this.down = false;
	}
	maybeFail(what) {
		if (this.down) throw new Error(`${what}: MemoryStore is down`);
		if (this.failNext > 0) {
			this.failNext -= 1;
			throw new Error(`${what}: the request was throttled`);
		}
	}
	key(key) {
		if (typeof key !== "string" || key.length === 0 || key.length > 128) throw new Error("bad key");
	}
	live(key) {
		const it = this.items.get(key);
		if (it !== undefined && it.exp <= clockNow) {
			this.items.delete(key);
			return undefined;
		}
		return it;
	}
	GetAsync(key) {
		this.maybeFail("GetAsync");
		this.key(key);
		this.units += 1;
		this.calls.get += 1;
		return clone(this.live(key)?.value);
	}
	SetAsync(key, value, expiration) {
		this.maybeFail("SetAsync");
		this.key(key);
		if (!(expiration > 0 && expiration <= MAX_EXPIRATION)) throw new Error("bad expiration");
		if (JSON.stringify(value).length > 32 * 1024) throw new Error("value too large");
		this.units += 1;
		this.calls.set += 1;
		const had = this.live(key) !== undefined;
		const ver = (this.items.get(key)?.ver ?? 0) + 1;
		this.items.set(key, { value: clone(value), exp: clockNow + expiration, ver });
		return had;
	}
	UpdateAsync(key, transform, expiration) {
		this.maybeFail("UpdateAsync");
		this.key(key);
		if (!(expiration > 0 && expiration <= MAX_EXPIRATION)) throw new Error("bad expiration");
		this.calls.update += 1;
		for (let attempt = 0; attempt < 10; attempt++) {
			this.units += 1;
			const cur = this.live(key);
			const ver = cur?.ver ?? 0;
			const next = transform(clone(cur?.value));
			const racer = this.racer;
			if (racer !== undefined) {
				this.racer = undefined;
				racer();
			}
			if ((this.live(key)?.ver ?? 0) !== ver) {
				this.calls.reruns += 1;
				continue;
			}
			if (next === undefined) return undefined;
			if (JSON.stringify(next).length > 32 * 1024) throw new Error("value too large");
			this.items.set(key, { value: clone(next), exp: clockNow + expiration, ver: ver + 1 });
			return clone(next);
		}
		throw new Error("UpdateAsync: too much contention");
	}
	RemoveAsync(key) {
		this.maybeFail("RemoveAsync");
		this.units += 1;
		this.calls.remove += 1;
		this.items.delete(key);
	}
}

/** MemoryStoreSortedMap: TTLs, sort key then key, GetRangeAsync ≤ 200 billed one unit per item */
class FakeSortedMap {
	constructor() {
		this.items = new Map();
		this.units = 0;
	}
	purge() {
		for (const [k, it] of this.items) if (it.exp <= clockNow) this.items.delete(k);
	}
	SetAsync(key, value, expiration, sortKey) {
		if (!(expiration > 0 && expiration <= MAX_EXPIRATION)) throw new Error("bad expiration");
		this.units += 1;
		this.items.set(key, { value: clone(value), sortKey, exp: clockNow + expiration });
		return true;
	}
	GetRangeAsync(direction, count) {
		if (!Number.isInteger(count) || count < 1 || count > 200) throw new Error("bad count");
		this.purge();
		const all = [...this.items].map(([key, it]) => ({ key, value: clone(it.value), sortKey: it.sortKey }));
		all.sort((a, b) => (a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.key < b.key ? -1 : 1));
		const out = all.slice(0, count);
		this.units += Math.max(1, out.length);
		return out;
	}
	RemoveAsync(key) {
		this.units += 1;
		this.items.delete(key);
	}
}

// ---------------------------------------------------------------- the modules under test

const W = require(join(SRC, "shared/rooms/roomWire.ts"));
const L = require(join(SRC, "server/rooms/roomLogic.ts"));
const S = require(join(SRC, "server/rooms/roomStore.ts"));
const LB = require(join(SRC, "server/rooms/roomLobby.ts"));
const RM = require(join(SRC, "server/rooms/roomMatch.ts"));
const { TripAudit } = require(join(SRC, "server/match/rules.ts"));
const { SAVE_VERSION, defaultSave } = require(join(SRC, "shared/game/save.ts"));
const { MAX_PLAYERS } = require(join(SRC, "shared/net/mpConfig.ts"));

const PLACE = 4242;
/** every message any client was sent by any test server: section 7 scans them */
const ALL_NOTICES = [];
/** every analytics call a test server made */
const ALL_EVENTS = [];

function hashPort(map) {
	return {
		get: key => map.GetAsync(key),
		set: (key, value, ttl) => {
			map.SetAsync(key, value, ttl);
		},
		update: (key, fn, ttl) => map.UpdateAsync(key, fn, ttl),
		remove: key => map.RemoveAsync(key),
	};
}
function sortedPort(map) {
	return {
		set: (key, value, ttl, sortKey) => {
			map.SetAsync(key, value, ttl, sortKey);
		},
		range: count => map.GetRangeAsync({ Name: "Ascending" }, count),
		remove: key => map.RemoveAsync(key),
	};
}

let nextUser = 5000;
function makePlayer(name) {
	nextUser += 1;
	return { UserId: nextUser, Name: name, DisplayName: name, ClassName: "Player" };
}

/** the shared "cloud": one MemoryStore, one bus, one TeleportService, and the servers on them */
function makeWorld() {
	return {
		hash: new FakeHashMap(),
		sorted: new FakeSortedMap(),
		bus: { queue: [], sent: [], drop: false },
		tp: { reserves: 0, failReserve: 0, failTeleport: 0, calls: [], homes: [] },
		friends: new Set(),
		servers: [],
	};
}

/** one lobby server: its players, the game's gates, and a RoomLobby over the shared cloud */
function makeServer(world, jobId, opts = {}) {
	const s = {
		jobId,
		alive: true,
		players: new Set(),
		loading: new Set(),
		inCity: new Set(),
		dead: new Set(),
		danger: new Set(),
		solo: [],
		prepared: [],
		notices: [],
		events: [],
		warns: [],
		lines: [],
		friendCalls: 0,
		acc: 0,
	};
	s.store = new S.RoomStore(hashPort(world.hash), sortedPort(world.sorted), () => clockNow);
	s.audit = new TripAudit(line => {
		s.lines.push(line);
		ALL_LINES.push(line);
	}, "[PZ-ROOMS]");
	const alive = () => {
		if (!s.alive) throw new Death(`${jobId} is gone`);
	};
	s.lobby = new LB.RoomLobby({
		jobId,
		placeId: PLACE,
		saveVersion: SAVE_VERSION,
		studio: opts.studio ?? false,
		open: () => true,
		store: opts.noStore ? undefined : s.store,
		publish: msg => {
			alive();
			world.bus.sent.push(clone(msg));
			if (!world.bus.drop) world.bus.queue.push(clone(msg));
		},
		port: {
			reserve() {
				alive();
				world.tp.reserves += 1;
				if (opts.dieOnReserve) {
					s.alive = false;
					throw new Death(`${jobId} died while reserving`);
				}
				if (world.tp.failReserve > 0) {
					world.tp.failReserve -= 1;
					return { ok: false, err: "HTTP 500 (reservation service)" };
				}
				const n = world.tp.reserves;
				return { ok: true, access: `ACCESS-SECRET-${n}`, psid: `PSID-${n}` };
			},
			teleport(player, access, ticket) {
				alive();
				world.tp.calls.push({ job: jobId, userId: player.UserId, access, ticket: clone(ticket), t: clockNow });
				if (world.tp.failTeleport > 0) {
					world.tp.failTeleport -= 1;
					return { ok: false, err: "Teleport failed: HTTP 503" };
				}
				return { ok: true };
			},
			home(player) {
				world.tp.homes.push(player.UserId);
				return { ok: true };
			},
		},
		now: () => Math.floor(T0 + clockNow),
		clock: () => clockNow,
		delay: (sec, fn) =>
			timers.push({
				at: clockNow + sec,
				fn: () => {
					if (s.alive) fn();
				},
			}),
		guid,
		pick: n => 1 + Math.floor(rand() * n),
		nameOf: p => p.DisplayName,
		gates: p => {
			if (s.loading.has(p)) return "loading";
			if (s.inCity.has(p)) return "inWorld";
			if (s.dead.has(p)) return "dead";
			if (s.danger.has(p)) return "danger";
			return undefined;
		},
		prepare: p => s.prepared.push({ userId: p.UserId, t: clockNow, at: world.tp.calls.length }),
		connected: p => s.players.has(p),
		isFriend: (viewer, hostId) => {
			s.friendCalls += 1;
			return world.friends.has(`${viewer.UserId}|${hostId}`);
		},
		playSolo: p => s.solo.push(p.UserId),
		notify: (p, n) => {
			const copy = clone(n);
			s.notices.push({ to: p, n: copy });
			ALL_NOTICES.push({ to: p.UserId, n: copy });
		},
		events: {
			created: (p, rec) => s.events.push({ k: "created", userId: p.UserId, kind: rec.kind }),
			joined: (p, rec, byCode) => s.events.push({ k: "joined", userId: p.UserId, byCode }),
			started: (p, rec) => s.events.push({ k: "started", userId: p.UserId, n: rec.members.length }),
			tripFailed: (p, stage, why, attempts) => s.events.push({ k: "tripFailed", userId: p.UserId, stage, why }),
		},
		audit: s.audit,
		warn: (what, detail) => {
			s.warns.push(what);
			ALL_LINES.push(`${what}: ${detail}`);
		},
		ceiling: opts.ceiling,
	});
	s.join = name => {
		const p = makePlayer(name);
		s.players.add(p);
		s.lobby.playerAdded(p);
		return p;
	};
	/** a request as the client sends it: read by the wire's reader first, then handled */
	s.ask = (p, raw) => {
		const req = W.readRoomsRequest(raw);
		if (req === undefined) return "dropped";
		s.lobby.handle(p, req);
		return "handled";
	};
	s.mine = p => s.notices.filter(e => e.to === p).map(e => e.n);
	s.last = p => {
		const n = s.mine(p);
		return n[n.length - 1];
	};
	s.lastOf = (p, k) =>
		s
			.mine(p)
			.filter(n => n.k === k)
			.pop();
	/** the player's teleport worked: they leave this server */
	s.arrive = p => {
		s.players.delete(p);
		s.lobby.playerLeft(p);
	};
	s.quit = s.arrive;
	world.servers.push(s);
	return s;
}

/** advances the shared clock: timers, the bus (to every live server, the sender too), each server's tick */
function run(world, seconds, dt = 0.25) {
	const steps = Math.round(seconds / dt);
	for (let i = 0; i < steps; i++) {
		clockNow += dt;
		timers.sort((a, b) => a.at - b.at);
		while (timers.length > 0 && timers[0].at <= clockNow) {
			const t = timers.shift();
			guardDeath(world, () => t.fn());
		}
		const queue = world.bus.queue.splice(0);
		for (const msg of queue) {
			for (const s of world.servers) if (s.alive) guardDeath(world, () => s.lobby.message(clone(msg)));
		}
		for (const s of world.servers) {
			if (!s.alive) continue;
			s.acc += dt;
			if (s.acc >= LB.ROOM_TICK_S) {
				s.acc = 0;
				guardDeath(world, () => s.lobby.tick());
			}
		}
	}
}
function guardDeath(world, fn) {
	try {
		fn();
	} catch (e) {
		if (!(e instanceof Death)) throw e;
	}
}

const create = (s, p, kind = "public", max = 6, wait = 60) => s.ask(p, { k: "create", kind, max, wait });
const roomOf = (s, p) => s.lastOf(p, "room")?.room;

// ================================================================ 1: the wire and the record

section("1) the wire and the record: shapes, seats, codes, views, transforms, who decides", () => {
	const R = W.readRoomsRequest;
	check(R({ k: "list" })?.k === "list" && R({ k: "leave" })?.k === "leave", "list and leave read");
	const c = R({ k: "create", kind: "friends", max: 4, wait: 60, host: 1, startsAt: 0, access: "x", members: [1] });
	check(
		c !== undefined && JSON.stringify(Object.keys(c).sort()) === JSON.stringify(["k", "kind", "max", "wait"]),
		"a create keeps kind, max and wait only: a host, a clock, a code or members sent along never survive",
		JSON.stringify(c),
	);
	const forged = [
		{ k: "create", kind: "public", max: 3.5, wait: 60 },
		{ k: "create", kind: "everyone", max: 3, wait: 60 },
		{ k: "create", kind: "public", max: 0 / 0, wait: 60 },
		{ k: "join", id: "../../etc" },
		{ k: "join", id: "ab" },
		{ k: "join", id: 12345 },
		{ k: "joinCode", code: "K7MQ2" },
		{ k: "joinCode", code: "K7MQ2O" },
		{ k: "kick", slot: 0 },
		{ k: "kick", slot: W.ROOM_MAX + 1 },
		{ k: "kick", userId: 99 },
		{ k: "go", access: "x" },
		"list",
		7,
		undefined,
	];
	check(
		forged.every(f => R(f) === undefined),
		"every forged or malformed shape reads as nothing (dropped)",
	);
	check(R({ k: "joinCode", code: "k7mq2x" })?.code === "K7MQ2X", "a code typed in lower case is the same code");
	check(R({ k: "startNow", room: "x" })?.room === undefined, "Start now names nothing");

	check(
		L.ROOM_SEATS === Math.min(W.ROOM_MAX_SAFE, MAX_PLAYERS) && L.ROOM_SEATS <= W.ROOM_MAX,
		"a room opens with ROOM_SEATS: the contract's ceiling held to the bodies a town admits at once",
		`ROOM_MAX_SAFE ${W.ROOM_MAX_SAFE}, MAX_PLAYERS ${MAX_PLAYERS}, seats ${L.ROOM_SEATS}`,
	);
	check(L.LOBBY_MAX === 32, "a lobby server holds LOBBY_MAX = 32 players (the owner's decision)");
	check(
		W.clampRoomMax(99, L.ROOM_SEATS) === L.ROOM_SEATS && W.clampRoomMax(0, L.ROOM_SEATS) === W.ROOM_MIN,
		"a client's max is clamped, never obeyed",
	);

	let codesOk = true;
	const seen = new Set();
	for (let i = 0; i < 2000; i++) {
		const code = L.newRoomCode(n => 1 + Math.floor(rand() * n));
		if (code.length !== W.ROOM_CODE_LEN || W.cleanRoomCode(code) !== code) codesOk = false;
		for (const ch of code) if (!W.ROOM_CODE_ALPHABET.includes(ch) || "IO01".includes(ch)) codesOk = false;
		seen.add(code);
	}
	check(
		codesOk && seen.size() > 1990,
		"codes: 6 characters of the alphabet, no I/O/0/1, spread",
		`${seen.size()} distinct`,
	);
	const id = L.roomIdOf(guid());
	check(
		id.length === 20 && /^[0-9a-zA-Z]+$/.test(id) && R({ k: "join", id })?.id === id,
		"a room id: 20 letters and digits",
	);

	const host = { id: 1001, name: "Hana", job: "job-A" };
	const now = T0 + clockNow;
	const rec = L.newRoomRecord({
		id,
		kind: "friends",
		maxAsk: 99,
		waitAsk: 75,
		host,
		place: PLACE,
		sv: 8,
		now,
		invite: "K7MQ2X",
	});
	check(
		rec.max === L.ROOM_SEATS && rec.startsAt === Math.floor(now) + rec.wait,
		"a record: seats clamped, the clock absolute",
	);
	check(JSON.stringify(L.readRoomRecord(clone(rec))) === JSON.stringify(rec), "a record reads back as written");
	const bad = [
		{ ...rec, v: 2 },
		{ ...rec, state: "paused" },
		{ ...rec, max: W.ROOM_MAX + 1 },
		{ ...rec, members: [{ id: "1001", name: "x", job: "j", slot: 1, t: rec.createdAt }] },
		{ ...rec, members: [{ id: 1, name: "x", job: "j", slot: W.ROOM_MAX + 1, t: rec.createdAt }] },
		{ ...rec, kicked: ["x"] },
		{ ...rec, startsAt: "soon" },
	];
	check(
		bad.every(b => L.readRoomRecord(clone(b)) === undefined),
		"a record of the wrong shape is not a room (version, state, max, members, kicked, clock)",
	);
	const view = L.roomViewOf({ ...rec, access: "ACCESS-X", psid: "PSID-X" }, host.id, now);
	const memberKeys = Object.keys(view.members[0]).sort().join(",");
	check(
		memberKeys === "host,name,slot,you",
		"a member in a view: seat, name, host, you -- never a UserId",
		memberKeys,
	);
	check(
		!JSON.stringify(view).includes("ACCESS-X") &&
			!JSON.stringify(view).includes("PSID-X") &&
			!JSON.stringify(view).includes("1001"),
		"a view never carries the access code, the reserved server's id or a UserId",
	);
	check(
		view.code === "K7MQ2X" && L.roomViewOf({ ...rec, kind: "public", invite: "" }, host.id, now).code === "",
		"the code: in a friends-only room's view, never in a public one's",
	);
	const listing = L.roomListingOf(rec, now);
	check(
		Object.keys(listing).sort().join(",") === "hostName,id,kind,left,max,n" &&
			!JSON.stringify(listing).includes("K7MQ2X"),
		"a listing: id, host's name, kind, headcount, max, clock -- no UserId, no code",
	);

	// the transforms
	const who = n => ({ id: 2000 + n, name: `P${n}`, job: `job-${n}` });
	let r = L.newRoomRecord({ id, kind: "public", maxAsk: 2, waitAsk: 60, host, place: PLACE, sv: 8, now, invite: "" });
	const j1 = L.joinChange(r, who(1), now, true);
	check(
		j1.out.ok && j1.next.members.length === 2 && j1.next !== r && r.members.length === 1,
		"a join copies (the input is never edited)",
	);
	r = j1.next;
	check(L.joinChange(r, who(2), now, true).out.why === "full", "max reached: full");
	check(L.joinChange(r, who(1), now, true).out.again === true, "the same member again: no change");
	const k = L.kickChange(r, host.id, 2);
	check(k.out.ok && k.next.kicked.includes(who(1).id), "the host kicks seat 2");
	check(
		L.joinChange(k.next, who(1), now, true).out.why === "kicked",
		"the kicked one never comes back into that room",
	);
	check(
		L.kickChange(r, who(1).id, 1).out.why === "notHost" && L.kickChange(r, host.id, 1).out.why === "notInRoom",
		"only the host kicks, never themself",
	);
	check(
		L.leaveChange(r, host.id).next.state === "ended" && L.leaveChange(r, host.id).next.why === "hostLeft",
		"the host leaving ends the room",
	);
	const fr = L.newRoomRecord({
		id,
		kind: "friends",
		maxAsk: 6,
		waitAsk: 60,
		host,
		place: PLACE,
		sv: 8,
		now,
		invite: "K7MQ2X",
	});
	check(
		L.joinChange(fr, who(3), now, false).out.why === "friends" && L.joinChange(fr, who(3), now, true).out.ok,
		"friends-only: only a friend (or the code)",
	);

	check(L.zeroAction(r, now) === "wait" && L.zeroAction(r, r.startsAt) === "start", "zero with two members: start");
	const lone = L.newRoomRecord({
		id,
		kind: "public",
		maxAsk: 6,
		waitAsk: 30,
		host,
		place: PLACE,
		sv: 8,
		now,
		invite: "",
	});
	check(L.zeroAction(lone, lone.startsAt) === "ask", "zero with only the host: ask");
	const asked = L.askSoloChange(lone, lone.startsAt).next;
	check(
		L.zeroAction(asked, lone.startsAt + W.ROOM_SOLO_ASK_S - 1) === "wait" &&
			L.zeroAction(asked, lone.startsAt + W.ROOM_SOLO_ASK_S) === "solo",
		"the ask runs ROOM_SOLO_ASK_S, then solo",
	);
	check(
		L.joinChange(asked, who(4), lone.startsAt + 2, true).next.soloAt === undefined,
		"somebody joining during the ask makes it moot",
	);

	// who decides
	const tz = r.startsAt;
	const three = {
		...r,
		members: [
			{ ...r.members[0], job: "job-M", t: tz },
			{ id: 7, name: "a", job: "job-Z", slot: 2, t: tz },
			{ id: 8, name: "b", job: "job-B", slot: 3, t: tz },
		],
		max: 6,
	};
	check(L.keeperJob(three, now) === "job-M", "the keeper is the host's server while the host is there");
	const stale = clone(three);
	stale.members[0].t -= L.MEMBER_STALE_S + 1;
	check(L.keeperJob(stale, tz + 10) === "job-B", "the host's server gone: the LOWEST JobId among the others");
	check(L.keeperJob(three, now, "job-M") === "job-B", "...and never the one known to be gone");
	check(
		!L.beginStartChange(three, "job-Z", three.startsAt, "t", false).out &&
			L.beginStartChange(three, "job-M", three.startsAt, "t", false).out,
		"only the keeper marks the room starting",
	);
	const starting = L.beginStartChange(three, "job-M", three.startsAt, "t", false).next;
	check(
		!L.beginStartChange(starting, "job-B", three.startsAt + L.START_STALE_S - 1, "t2", true).out,
		"no take-over before START_STALE_S",
	);
	check(
		!L.beginStartChange(starting, "job-Z", three.startsAt + L.START_STALE_S, "t2", true).out &&
			L.beginStartChange(starting, "job-B", three.startsAt + L.START_STALE_S, "t2", true).out,
		"...then only the lowest JobId but the quiet decider's",
	);
	check(
		!L.reservedChange(starting, "job-B", "A", "P").out &&
			L.reservedChange(starting, "job-M", "A", "P").next.state === "started",
		"only the decider stores the reservation",
	);
});

// ================================================================ 2: the lobbies

section(
	"2) the lobbies: a global list, joins from other servers, the race, full, kick, host leaving, friends, private, gates",
	() => {
		const world = makeWorld();
		const A = makeServer(world, "job-A");
		const B = makeServer(world, "job-B");
		const C = makeServer(world, "job-C");
		const hana = A.join("Hana");
		create(A, hana, "public", 6, 60);
		const v0 = roomOf(A, hana);
		check(
			v0 !== undefined && v0.host && v0.members.length === 1 && v0.left === 60 && v0.code === "",
			"A: Hana's public room, her view (host, 1 member, 60 s, no code)",
			JSON.stringify(v0),
		);
		const ivo = B.join("Ivo");
		B.ask(ivo, { k: "list" });
		const listB = B.lastOf(ivo, "list")?.rooms ?? [];
		check(
			listB.length === 1 && listB[0].id === v0.id && listB[0].hostName === "Hana" && listB[0].n === 1,
			"B lists the room made on A: the list is global (no server's JobId filters it)",
			JSON.stringify(listB),
		);
		A.ask(hana, { k: "list" });
		check(
			(A.lastOf(hana, "list")?.rooms ?? []).some(r => r.id === v0.id),
			"...and A lists it too",
		);
		B.ask(ivo, { k: "join", id: v0.id });
		const vb = roomOf(B, ivo);
		check(vb?.members.length === 2 && vb.members[1].you && !vb.host, "Ivo (on B) joins: seat 2, his view");
		const rec = world.hash.items.get(`r_${v0.id}`).value;
		check(
			rec.members.find(m => m.id === ivo.UserId)?.job === "job-B",
			"the member row carries the JobId of the server that holds him",
		);
		run(world, 1);
		check(roomOf(A, hana)?.members.length === 2, "A heard it on the bus: Hana's view shows Ivo");
		check(
			B.ask(ivo, { k: "create", kind: "public", max: 6, wait: 60 }) && B.last(ivo).why === "inRoom",
			"one room per player: inRoom",
		);

		// the race for the last seat
		const race = makeWorld();
		const RA = makeServer(race, "job-A");
		const RB = makeServer(race, "job-B");
		const RC = makeServer(race, "job-C");
		const host = RA.join("Host");
		create(RA, host, "public", 2, 60);
		const rid = roomOf(RA, host).id;
		const x = RB.join("Xan");
		const y = RC.join("Yu");
		race.hash.racer = () => RC.ask(y, { k: "join", id: rid });
		RB.ask(x, { k: "join", id: rid });
		const recR = race.hash.items.get(`r_${rid}`).value;
		const inX = recR.members.some(m => m.id === x.UserId);
		const inY = recR.members.some(m => m.id === y.UserId);
		check(
			recR.members.length === 2 && inX !== inY,
			"two joins at once for the last seat: exactly one is in, never past max",
			`${recR.members.length} members`,
		);
		check(
			race.hash.calls.reruns >= 1 && RB.last(x)?.why === "full",
			"the loser's transform ran again on the store's conflict and saw the room full",
			`reruns ${race.hash.calls.reruns}`,
		);
		const z = RB.join("Zed");
		RB.ask(z, { k: "join", id: rid });
		check(RB.last(z)?.why === "full", "a full room: full");

		// kick, and the kicked never come back
		const lena = C.join("Lena");
		C.ask(lena, { k: "join", id: v0.id });
		run(world, 1);
		const lenaSeat = roomOf(A, hana).members.find(m => m.name === "Lena")?.slot;
		A.ask(hana, { k: "kick", slot: lenaSeat });
		run(world, 1);
		check(
			C.lastOf(lena, "left")?.why === "kicked" && !C.lobby.holds(lena),
			"Hana kicks Lena's seat: Lena's server (C) tells her and lets her go",
		);
		C.ask(lena, { k: "join", id: v0.id });
		check(C.last(lena)?.why === "kicked", "Lena cannot come back into that room");
		B.ask(ivo, { k: "kick", slot: 1 });
		check(B.last(ivo)?.why === "notHost", "only the host kicks");

		// the host leaving closes it
		A.ask(hana, { k: "leave" });
		run(world, 1);
		check(
			A.lastOf(hana, "left")?.why === "closed" && B.lastOf(ivo, "left")?.why === "hostLeft",
			"the host leaves: she is out, and Ivo (on B) hears hostLeft",
		);
		B.ask(ivo, { k: "join", id: v0.id });
		check(B.last(ivo)?.why === "closed", "the closed room takes nobody");
		clockNow += S.LIST_CACHE_S + 1;
		B.ask(ivo, { k: "list" });
		check(
			(B.lastOf(ivo, "list")?.rooms ?? []).every(r => r.id !== v0.id),
			"...and is off the list",
		);
		// the host leaving the SERVER closes it too
		create(A, hana, "public", 6, 60);
		const v1 = roomOf(A, hana);
		B.ask(ivo, { k: "join", id: v1.id });
		A.quit(hana);
		run(world, 1);
		check(B.lastOf(ivo, "left")?.why === "hostLeft", "the host quits the game: the room closes for the others");

		// friends-only
		const fw = makeWorld();
		const FA = makeServer(fw, "job-A");
		const FB = makeServer(fw, "job-B");
		const fh = FA.join("Fay");
		const pal = FB.join("Pal");
		const odd = FB.join("Odd");
		fw.friends.add(`${pal.UserId}|${fh.UserId}`);
		create(FA, fh, "friends", 4, 120);
		const fv = roomOf(FA, fh);
		check(
			fv.kind === "friends" && fv.code.length === W.ROOM_CODE_LEN,
			"Fay's friends-only room: its code is in HER view (to invite by)",
		);
		FB.ask(pal, { k: "list" });
		FB.ask(odd, { k: "list" });
		check(
			(FB.lastOf(pal, "list")?.rooms ?? []).some(r => r.id === fv.id),
			"her friend lists it",
		);
		check(
			(FB.lastOf(odd, "list")?.rooms ?? []).every(r => r.id !== fv.id),
			"a stranger does not",
		);
		check(
			FB.friendCalls >= 2,
			"the friendship is asked of the platform BY THE SERVER (IsFriendsWithAsync), never taken from the client",
			`${FB.friendCalls} calls`,
		);
		FB.ask(odd, { k: "join", id: fv.id });
		check(FB.last(odd)?.why === "friends", "a stranger joining by its id: friends");
		FB.ask(odd, { k: "joinCode", code: fv.code.toLowerCase() });
		check(roomOf(FB, odd)?.id === fv.id, "...but with the code Fay shared, he is in (the code is the invitation)");
		check(JSON.stringify(FB.lastOf(pal, "list")).includes(fv.code) === false, "no list ever carries a code");

		// private
		const pv = makeServer(fw, "job-P");
		const ph = pv.join("Pia");
		create(pv, ph, "private", 4, 60);
		const pvv = roomOf(pv, ph);
		clockNow += S.LIST_CACHE_S + 1;
		FB.ask(pal, { k: "list" });
		check(
			(FB.lastOf(pal, "list")?.rooms ?? []).every(r => r.id !== pvv.id),
			"a private room is never listed",
		);
		const q = FB.join("Quin");
		FB.ask(q, { k: "join", id: pvv.id });
		check(FB.last(q)?.why === "closed", "...nor joined by its id");
		FB.ask(q, { k: "joinCode", code: "ZZZZZZ" });
		check(FB.last(q)?.why === "code", "a code that names no room: code");
		FB.ask(q, { k: "joinCode", code: pvv.code });
		check(roomOf(FB, q)?.id === pvv.id, "the right code: in");

		// gates
		const gw = makeWorld();
		const G = makeServer(gw, "job-G");
		const g1 = G.join("Gil");
		G.loading.add(g1);
		create(G, g1);
		check(G.last(g1)?.why === "loading", "still loading: loading");
		G.loading.delete(g1);
		G.inCity.add(g1);
		create(G, g1);
		check(G.last(g1)?.why === "inWorld", "in the city: inWorld (only from the lobby)");
		G.inCity.delete(g1);
		G.danger.add(g1);
		create(G, g1);
		check(G.last(g1)?.why === "danger", "a kept body in a fight: danger (no escape from the horde)");
		G.danger.delete(g1);
		G.dead.add(g1);
		create(G, g1);
		check(G.last(g1)?.k === "room", "dead is not a gate: a room's match is a new life (docs/ROOMS.md §8.1)");
		const st = makeServer(gw, "job-S", { studio: true });
		const s1 = st.join("Sam");
		create(st, s1);
		check(st.last(s1)?.why === "studio", "Studio: studio");
		const ns = makeServer(gw, "job-N", { noStore: true });
		const n1 = ns.join("Nia");
		create(ns, n1);
		check(ns.last(n1)?.why === "unavailable", "no MemoryStore: unavailable");

		// the create limit
		const lw = makeWorld();
		const LS = makeServer(lw, "job-L");
		const lp = LS.join("Lu");
		for (let i = 0; i < L.CREATES_PER_WINDOW; i++) {
			create(LS, lp);
			LS.ask(lp, { k: "leave" });
		}
		create(LS, lp);
		check(
			LS.last(lp)?.why === "rate",
			`${L.CREATES_PER_WINDOW} rooms made in ${L.CREATE_WINDOW_S} s: the next is rate`,
		);
		clockNow += L.CREATE_WINDOW_S + 1;
		create(LS, lp);
		check(LS.last(lp)?.k === "room", "...and allowed again once the window passed");

		// a TTL that runs out cleans a dead room
		const tw = makeWorld();
		const TA = makeServer(tw, "job-A");
		const TB = makeServer(tw, "job-B");
		const TC = makeServer(tw, "job-C");
		const th = TA.join("Tia");
		create(TA, th, "public", 6, 120);
		const tid = roomOf(TA, th).id;
		const tb = TB.join("Tom");
		TB.ask(tb, { k: "join", id: tid });
		TA.alive = false;
		TB.alive = false;
		run(tw, S.OPEN_TTL_S + 1, 1);
		const tc = TC.join("Ted");
		TC.ask(tc, { k: "list" });
		check(
			(TC.lastOf(tc, "list")?.rooms ?? []).every(r => r.id !== tid),
			`every server holding it died: off the list within ${S.OPEN_TTL_S} s (its TTL)`,
		);
		run(tw, L.ROOM_TTL_S, 1);
		check(
			tw.hash.items.get(`r_${tid}`) === undefined || tw.hash.items.get(`r_${tid}`).exp <= clockNow,
			`...and its record gone within ${L.ROOM_TTL_S} s`,
		);
		TC.ask(tc, { k: "join", id: tid });
		check(TC.last(tc)?.why === "closed", "joining it then: closed");
	},
);

// ================================================================ 3: the start

section(
	"3) the start: solo ask, one reservation, every server teleports its own, the decider dying, failures, the poll",
	() => {
		// only the host at zero
		const w1 = makeWorld();
		const A1 = makeServer(w1, "job-A");
		const h1 = A1.join("Ana");
		create(A1, h1, "public", 6, 30);
		run(w1, 31);
		check(
			roomOf(A1, h1)?.askSolo === true && roomOf(A1, h1).left === 0,
			'only the host when the clock runs out: "start solo?" is asked',
		);
		check(A1.solo.length === 0, "...and nothing happens yet");
		run(w1, W.ROOM_SOLO_ASK_S + 1);
		check(
			A1.solo.includes(h1.UserId) && A1.lastOf(h1, "left")?.why === "started" && !A1.lobby.holds(h1),
			`no answer in ${W.ROOM_SOLO_ASK_S} s: Play solo's route, the room over`,
		);
		check(w1.tp.reserves === 0, "...no room reservation was made (Play solo reserves its own)");
		create(A1, h1, "public", 6, 60);
		A1.ask(h1, { k: "startNow" });
		check(
			A1.solo.filter(u => u === h1.UserId).length === 2,
			'Start now alone is the answer "yes": Play solo at once',
		);

		// several members on three servers
		const w = makeWorld();
		const A = makeServer(w, "job-A");
		const B = makeServer(w, "job-B");
		const C = makeServer(w, "job-C");
		const host = A.join("Host");
		const a2 = A.join("Ada");
		const b1 = B.join("Bea");
		const c1 = C.join("Cid");
		create(A, host, "public", 6, 60);
		const id = roomOf(A, host).id;
		A.ask(a2, { k: "join", id });
		B.ask(b1, { k: "join", id });
		C.ask(c1, { k: "join", id });
		run(w, 30);
		check(
			w.tp.reserves === 0 && A.lobby.holds(host) && B.lobby.holds(b1),
			"before zero: no reservation, everybody held in the lobby",
		);
		run(w, 32);
		const calls = w.tp.calls;
		check(w.tp.reserves === 1, "at zero: ONE reservation, whatever the servers", `${w.tp.reserves}`);
		const byUser = new Map(calls.map(c => [c.userId, c]));
		check(
			byUser.size() === 4 && calls.length === 4,
			"all four members teleported, once each",
			`${calls.length} calls`,
		);
		check(
			byUser.get(b1.UserId)?.job === "job-B" &&
				byUser.get(c1.UserId)?.job === "job-C" &&
				byUser.get(host.UserId)?.job === "job-A",
			"each by ITS OWN server (the Roblox teleports only the caller's players)",
		);
		check(
			calls.every(c => c.access === "ACCESS-SECRET-1"),
			"...with the access code read from the room's record",
		);
		const t = calls[0].ticket;
		check(
			t.pz === 1 &&
				t.route === "room" &&
				t.room === id &&
				/^[{}0-9a-f-]{8,64}$/i.test(t.trip) &&
				calls.every(c => c.ticket.trip === t.trip),
			"...and the RoomTicket {pz, route, room, trip}, the same trip for all",
			JSON.stringify(t),
		);
		check(
			A.prepared.length === 2 && B.prepared.length === 1 && A.prepared.every(p => p.at < calls.length),
			"the save is written (lock kept) BEFORE each teleport",
		);
		check(
			[A.lastOf(host, "go"), B.lastOf(b1, "go"), C.lastOf(c1, "go")].every(n => n?.s === "going"),
			'every member hears "going"',
		);
		const recS = w.hash.items.get(`r_${id}`).value;
		check(
			recS.state === "started" && recS.psid === "PSID-1" && w.hash.items.get("m_PSID-1")?.value === id,
			"the record is started, and m_<psid> names the room (how the match server will know itself)",
		);
		check(
			A.events.filter(e => e.k === "started").length === 1 && B.events.every(e => e.k !== "started"),
			"RoomStarted once, by the decider",
		);
		for (const [s, p] of [
			[A, host],
			[A, a2],
			[B, b1],
			[C, c1],
		])
			s.arrive(p);
		run(w, 5);
		check(w.tp.calls.length === 4 && w.tp.reserves === 1, "nothing more after they left");

		// Start now with members
		const w2 = makeWorld();
		const A2 = makeServer(w2, "job-A");
		const B2 = makeServer(w2, "job-B");
		const h2 = A2.join("Hal");
		const m2 = B2.join("Mo");
		create(A2, h2, "public", 6, 120);
		const id2 = roomOf(A2, h2).id;
		B2.ask(m2, { k: "join", id: id2 });
		B2.ask(m2, { k: "startNow" });
		check(B2.last(m2)?.why === "notHost", "Start now: the host's only");
		A2.ask(h2, { k: "startNow" });
		run(w2, 3);
		check(w2.tp.reserves === 1 && w2.tp.calls.length === 2, "the host's Start now: reserved and both sent at once");

		// the decider dying after "starting"
		const w3 = makeWorld();
		const D = makeServer(w3, "job-D", { dieOnReserve: true });
		const E = makeServer(w3, "job-E");
		const F = makeServer(w3, "job-F");
		const dh = D.join("Dee");
		const e1 = E.join("Eve");
		const f1 = F.join("Fox");
		create(D, dh, "public", 6, 60);
		const id3 = roomOf(D, dh).id;
		E.ask(e1, { k: "join", id: id3 });
		F.ask(f1, { k: "join", id: id3 });
		run(w3, 62);
		const r3 = w3.hash.items.get(`r_${id3}`).value;
		check(
			!D.alive && r3.state === "starting" && r3.decider === "job-D",
			"the host's server marks it starting and dies while reserving",
		);
		run(w3, L.START_STALE_S + 4);
		const r3b = w3.hash.items.get(`r_${id3}`).value;
		check(
			r3b.state === "started" && r3b.decider === "job-E",
			`${L.START_STALE_S} s later the LOWEST JobId of the rest (job-E) takes over and reserves`,
			`${r3b.state} by ${r3b.decider}`,
		);
		check(
			w3.tp.calls.some(c => c.userId === e1.UserId && c.job === "job-E") &&
				w3.tp.calls.some(c => c.userId === f1.UserId && c.job === "job-F"),
			"...and each remaining server sends its own",
		);

		// the host's server dying while the room is open
		const w4 = makeWorld();
		const H = makeServer(w4, "job-H");
		const I = makeServer(w4, "job-I");
		const J = makeServer(w4, "job-J");
		const hh = H.join("Hux");
		const i1 = I.join("Ian");
		const j1 = J.join("Jo");
		create(H, hh, "friends", 6, 300);
		const id4 = roomOf(H, hh).id;
		I.ask(i1, { k: "joinCode", code: roomOf(H, hh).code });
		J.ask(j1, { k: "joinCode", code: roomOf(H, hh).code });
		H.alive = false;
		run(w4, L.MEMBER_STALE_S + L.ROOM_RENEW_S + 5, 1);
		check(
			I.lastOf(i1, "left")?.why === "hostLeft" && J.lastOf(j1, "left")?.why === "hostLeft",
			"the host's server goes quiet: the next keeper closes the room (the host leaving closes it)",
		);
		check(w4.hash.items.get(`r_${id4}`).value.state === "ended", "...in the record too");

		// a teleport that fails, retries, TeleportInitFailed, Try again
		const w5 = makeWorld();
		const K = makeServer(w5, "job-K");
		const kh = K.join("Kit");
		const k2 = K.join("Kai");
		create(K, kh, "public", 6, 30);
		K.ask(k2, { k: "join", id: roomOf(K, kh).id });
		w5.tp.failTeleport = 2;
		run(w5, 31);
		run(w5, 3);
		const kitCalls = w5.tp.calls.filter(c => c.userId === kh.UserId || c.userId === k2.UserId);
		check(
			kitCalls.length === 4 && K.lastOf(kh, "go")?.s === "going",
			"TeleportAsync throwing twice: tried again a second apart, then sent",
			`${kitCalls.length} calls`,
		);
		K.lobby.initFailed(kh, "Enum.TeleportResult.Flooded", "slow down");
		check(K.lastOf(kh, "go")?.s === "retry", 'TeleportInitFailed Flooded: "retry"');
		const before = w5.tp.calls.length;
		run(w5, 14);
		check(w5.tp.calls.length === before, "...not before 15 s");
		run(w5, 2);
		check(w5.tp.calls.length === before + 1, "...then sent again");
		K.lobby.initFailed(kh, "Enum.TeleportResult.GameFull", "full");
		check(
			K.lastOf(kh, "go")?.s === "failed" && K.lastOf(kh, "go")?.why === "full" && K.lobby.holds(kh),
			"GameFull: failed (full), and Kit stays here, still in the room",
		);
		check(
			K.events.some(e => e.k === "tripFailed" && e.why === "full"),
			"RoomTripFailed counted",
		);
		K.ask(kh, { k: "startNow" });
		run(w5, 1);
		check(
			w5.tp.calls.length === before + 2 && K.lastOf(kh, "go")?.s === "going",
			"Try again (Start now from a member whose trip failed): sent again with the code from the record",
		);

		// a reservation that fails
		const w6 = makeWorld();
		const M = makeServer(w6, "job-M");
		const mh = M.join("Max");
		const mm = M.join("Mia");
		create(M, mh, "public", 6, 30);
		M.ask(mm, { k: "join", id: roomOf(M, mh).id });
		w6.tp.failReserve = 2;
		run(w6, 35);
		check(
			w6.tp.reserves === 3 && w6.tp.calls.length === 2,
			"ReserveServerAsync failing twice: tried again (1 s, 2 s), then the room goes",
		);
		const w7 = makeWorld();
		const N = makeServer(w7, "job-N");
		const nh = N.join("Ned");
		const n2 = N.join("Nell");
		create(N, nh, "public", 6, 30);
		N.ask(n2, { k: "join", id: roomOf(N, nh).id });
		w7.tp.failReserve = 9;
		run(w7, 40);
		check(
			N.lastOf(nh, "go")?.why === "reserve" && N.lastOf(n2, "left")?.why === "closed" && !N.lobby.holds(nh),
			'it failing every time: "failed (reserve)", the room closed, the players free',
		);

		// every message lost: the poll still does it
		const w8 = makeWorld();
		w8.bus.drop = true;
		const P = makeServer(w8, "job-P");
		const Q = makeServer(w8, "job-Q");
		const ph = P.join("Pam");
		const q1 = Q.join("Quo");
		create(P, ph, "public", 6, 60);
		const id8 = roomOf(P, ph).id;
		Q.ask(q1, { k: "join", id: id8 });
		run(w8, LB.ROOM_POLL_OPEN_S + 1);
		check(
			roomOf(P, ph)?.members.length === 2,
			`the bus lost the "changed": Pam's view caught up by the poll within ${LB.ROOM_POLL_OPEN_S} s`,
		);
		run(w8, 55);
		check(
			w8.tp.calls.some(c => c.userId === q1.UserId),
			`the bus lost the "go": Q's member still sent within ${LB.ROOM_POLL_START_S} s of the reservation`,
		);
		check(
			w8.bus.sent.length > 0 && w8.bus.queue.length === 0,
			"(the messages were published, and every one of them lost)",
		);

		// a member's way back to a running match
		const w9 = makeWorld();
		const R = makeServer(w9, "job-R");
		const T = makeServer(w9, "job-T");
		const rh = R.join("Rex");
		const rb = R.join("Rui");
		create(R, rh, "public", 6, 30);
		R.ask(rb, { k: "join", id: roomOf(R, rh).id });
		run(w9, 33);
		const id9 = roomOf(R, rh).id;
		R.arrive(rh);
		R.arrive(rb);
		// Rui dropped out of the match and lands on another lobby: told where he can go back to
		const back = { ...rb };
		T.players.add(back);
		T.lobby.playerAdded(back);
		check(
			T.lastOf(back, "room")?.room.id === id9 && T.lastOf(back, "room").room.state === "started",
			"a member who dropped lands on another lobby: told his room's match still runs",
		);
		T.ask(back, { k: "join", id: id9 });
		run(w9, 1);
		check(
			w9.tp.calls.filter(c => c.userId === rb.UserId).length === 2 && w9.tp.calls.at(-1).job === "job-T",
			"...and Join takes him back (his new server sends him, with the code from the record)",
		);
		const stranger = T.join("Sly");
		T.ask(stranger, { k: "join", id: id9 });
		check(T.last(stranger)?.why === "closed", "a started room takes nobody new (no late join)");
	},
);

// ================================================================ 4: the match server

function makeMatch(world, opts = {}) {
	const out = { kicks: [], notices: [], homes: [], prepared: [], ended: [], lines: [], players: [], waits: 0 };
	/** what the match published for the clients (MATCH_START_ATTRIBUTE), every change */
	out.published = [];
	const store = new S.RoomStore(hashPort(world.hash), sortedPort(world.sorted), () => clockNow);
	out.seed = 1234;
	out.match = new RM.RoomMatch({
		reserved: opts.reserved ?? true,
		psid: opts.psid,
		placeId: PLACE,
		store: opts.noStore ? undefined : store,
		clock: () => clockNow,
		delay: (s, fn) => timers.push({ at: clockNow + s, fn }),
		wait: s => {
			out.waits += 1;
			clockNow += s;
		},
		serverTime: () => clockNow,
		publish: value => out.published.push(value),
		players: () => out.players,
		kick: (p, message) => out.kicks.push({ userId: p.UserId, message }),
		joinData: p => p._join,
		townSeed: () => out.seed,
		worldDay: () => 3,
		world: () => opts.townWorld,
		zombies: () => opts.zombies ?? [],
		prepare: p => out.prepared.push(p.UserId),
		home: p => {
			out.homes.push(p.UserId);
			return { ok: true };
		},
		notify: (p, n) => {
			out.notices.push({ to: p.UserId, n: clone(n) });
			ALL_NOTICES.push({ to: p.UserId, n: clone(n) });
		},
		ended: (p, members, day) => out.ended.push({ userId: p.UserId, members, day }),
		audit: new TripAudit(line => {
			out.lines.push(line);
			ALL_LINES.push(line);
		}, "[PZ-ROOMS]"),
		warn: (what, detail) => ALL_LINES.push(`${what}: ${detail}`),
	});
	return out;
}

section("4) the match server: who it is, who gets in, the new life, THE GATHERING, the end", () => {
	const world = makeWorld();
	const A = makeServer(world, "job-A");
	const B = makeServer(world, "job-B");
	const host = A.join("Una");
	const b1 = B.join("Vic");
	create(A, host, "public", 6, 30);
	const id = roomOf(A, host).id;
	B.ask(b1, { k: "join", id });
	run(world, 33);
	const rec = world.hash.items.get(`r_${id}`).value;
	check(rec.state === "started" && rec.psid === "PSID-1", "(a room started, reserved PSID-1)");

	const { createWorld } = require(join(SRC, "shared/game/world.ts"));
	const town = createWorld(8000, 8000);
	const m = makeMatch(world, { psid: "PSID-1", townWorld: town });
	check(
		m.match.kind() === undefined,
		"a reserved server boots not knowing: undefined (nobody is let into the town meanwhile)",
	);
	m.match.resolve();
	check(
		m.match.kind() === "room" && m.match.isMember(host.UserId) && m.match.isMember(b1.UserId),
		"the room's record names THIS PrivateServerId: a room's match, its members read from the record",
	);
	const solo = makeMatch(world, { psid: "PSID-NOBODY" });
	solo.match.resolve();
	check(solo.match.kind() === "solo", "a reserved server no room names (Play solo's town): solo");
	world.hash.SetAsync("m_PSID-FORGED", id, 300);
	const forged = makeMatch(world, { psid: "PSID-FORGED" });
	forged.match.resolve();
	check(
		forged.match.kind() === "solo",
		"a pointer to a room whose record names ANOTHER server: solo (a ticket or an entry cannot make a room)",
	);
	world.hash.down = true;
	const blind = makeMatch(world, { psid: "PSID-1" });
	blind.match.resolve();
	world.hash.down = false;
	check(
		blind.match.kind() === "solo" && blind.waits === RM.RESOLVE_TRIES - 1,
		`the store unreadable after ${RM.RESOLVE_TRIES} tries: solo (the pre-rooms behaviour)`,
	);
	check(
		makeMatch(world, { reserved: false, psid: "" }).match.kind() === "solo",
		"a public server: never a room's match",
	);

	// who gets in
	const una = {
		UserId: host.UserId,
		Name: "Una",
		_join: { SourcePlaceId: PLACE, TeleportData: { pz: 1, route: "room", room: id, trip: rec.trip } },
	};
	const vic = {
		UserId: b1.UserId,
		Name: "Vic",
		_join: {
			SourcePlaceId: PLACE,
			TeleportData: { pz: 1, route: "room", room: "someOtherRoomId", trip: "x-y-z-w-1" },
		},
	};
	const sly = {
		UserId: 999,
		Name: "Sly",
		_join: { SourcePlaceId: PLACE, TeleportData: { pz: 1, route: "room", room: id, trip: rec.trip } },
	};
	m.players.push(una, vic, sly);
	m.match.playerAdded(una);
	m.match.playerAdded(vic);
	m.match.playerAdded(sly);
	check(
		m.kicks.length === 1 && m.kicks[0].userId === 999 && m.kicks[0].message === "This match is for a private group",
		'a stranger -- even with a ticket naming the room -- is kicked: "This match is for a private group"',
	);
	check(
		m.lines.some(l => l.includes(`${una.UserId} room arrived`)) &&
			m.lines.some(l => l.includes(`${vic.UserId} room ticket`)),
		"the members are let in; the ticket only logs the arrival (a wrong one is a line, nothing more)",
	);

	// the new life
	const save = defaultSave();
	save.day = 23;
	save.runRev = 5;
	save.money = 777;
	save.level = 12;
	check(
		m.match.arrivalLife(una, save) === true && save.day === 1 && save.runRev === 6,
		"a member's first load: a NEW LIFE (day 1, a new runRev)",
	);
	check(save.money === 777 && save.level === 12, "...level and coins stay (New game)");
	check(
		m.match.arrivalLife(una, save) === false && save.runRev === 6,
		"...once: a reconnect is not another new life",
	);
	check(m.match.arrivalLife(sly, defaultSave()) === false, "a stranger gets nothing");
	const solosave = defaultSave();
	solosave.day = 9;
	check(solo.match.arrivalLife(una, solosave) === false && solosave.day === 9, "a solo town touches no life");

	// THE GATHERING
	const g = makeMatch(world, { psid: "PSID-1", townWorld: town, zombies: [{ x: 10, y: 10 }] });
	g.match.resolve();
	const roster = [host.UserId, b1.UserId];
	const extra = rec.members.map(mm => mm.id);
	const spots = roster.map(u => g.match.spawnFor(u));
	const rally = g.match.rallyPoint();
	check(
		spots.every(p => p !== undefined) && rally !== undefined,
		"every member's first body has a spot (and there is ONE gathering point)",
	);
	const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
	check(
		spots.every(p => dist(p, rally) <= RM.RALLY_SPACING * 2 + 1),
		"...all beside the same point",
		spots.map(p => Math.round(dist(p, rally))).join(", "),
	);
	const PLAYER_RADIUS = require(join(SRC, "shared/game/physics.ts")).PLAYER_RADIUS;
	let apart = true;
	for (let i = 0; i < spots.length; i++)
		for (let j = i + 1; j < spots.length; j++) if (dist(spots[i], spots[j]) < PLAYER_RADIUS * 2) apart = false;
	check(apart, "...and no two bodies overlap");
	// a whole room of ROOM_MAX: still together, still apart
	const many = Array.from({ length: W.ROOM_MAX }, (_, i) => RM.RoomMatch.rallySpot(rally, i));
	let manyApart = true;
	for (let i = 0; i < many.length; i++)
		for (let j = i + 1; j < many.length; j++) if (dist(many[i], many[j]) < PLAYER_RADIUS * 2) manyApart = false;
	check(
		manyApart && many.every(p => dist(p, rally) <= RM.RALLY_SPACING * 2 + 1),
		`a room of ${W.ROOM_MAX}: every seat beside the point, none overlapping`,
	);
	check(dist(rally, { x: 10, y: 10 }) >= 900, "the point keeps ≥ 900 u from any zombie (MP-04)");
	check(
		g.match.spawnFor(host.UserId) === undefined,
		"a member's RETURN (a fresh body after a drop) enters by the usual rule: near a standing ally",
	);
	check(
		g.match.spawnFor(999) === undefined && solo.match.spawnFor(host.UserId) === undefined,
		"a stranger, or a solo town: the usual rule",
	);
	void extra;

	// THE START (MP-34): who has arrived, the wait, the countdown
	const MW = require(join(SRC, "shared/match/matchWire.ts"));
	const now = s => MW.readMatchStart(s.published.at(-1));
	const arriving = () => {
		const s = makeMatch(world, { psid: "PSID-1", townWorld: town });
		s.players.push({ ...una }, { ...vic });
		return s;
	};
	const s1 = arriving();
	check(
		s1.published.at(-1) === "check" && !s1.match.gathering(),
		'a reserved server says "check" until it knows whether a room started it',
	);
	s1.match.resolve();
	check(
		now(s1).phase === "wait" && now(s1).ready === 0 && now(s1).members === 2 && s1.match.gathering(),
		"a room's match: waiting for its 2 members, nobody may enter yet",
		s1.published.at(-1),
	);
	check(
		Math.abs(now(s1).at - clockNow - MW.GATHER_WAIT_S) < 1e-6,
		`...at most ${MW.GATHER_WAIT_S} s, on the server's clock`,
	);
	s1.match.ready(s1.players[0]);
	check(now(s1).phase === "wait" && now(s1).ready === 1, "one member loaded: 1 / 2");
	s1.players.push({ UserId: 999, Name: "Sly", _join: {} });
	s1.match.ready(s1.players[2]);
	check(now(s1).phase === "wait" && now(s1).ready === 1, 'a stranger\'s "ready" counts for nothing');
	s1.match.ready(s1.players[1]);
	check(
		now(s1).phase === "count" &&
			now(s1).ready === 2 &&
			Math.abs(now(s1).at - clockNow - MW.MATCH_COUNTDOWN_S) < 1e-6,
		`every member loaded: the countdown of ${MW.MATCH_COUNTDOWN_S} s starts at once`,
		s1.published.at(-1),
	);
	check(s1.match.gathering(), "...nobody enters during the countdown either");
	run(world, MW.MATCH_COUNTDOWN_S + 0.5);
	check(
		s1.published.at(-1) === "go" && !s1.match.gathering(),
		"at zero the match starts: everybody may enter, and it stays started",
	);
	s1.match.playerLeft(s1.players[0]);
	s1.match.ready(s1.players[0]);
	check(s1.published.at(-1) === "go", "a member who drops and comes back goes straight in (no second wait)");

	const s2 = arriving();
	s2.match.resolve();
	s2.match.ready(s2.players[0]);
	s2.match.playerLeft(s2.players[0]);
	check(now(s2).phase === "wait" && now(s2).ready === 0, "a member who drops while waited for is waited for again");
	s2.match.ready(s2.players[0]);
	run(world, MW.GATHER_WAIT_S - 1);
	check(now(s2).phase === "wait", "a member who has not arrived: still waited for just under the limit");
	run(world, 1.5);
	check(
		now(s2).phase === "count" && now(s2).ready === 1,
		`a member who never arrives: after ${MW.GATHER_WAIT_S} s the countdown starts without them`,
		s2.published.at(-1),
	);
	run(world, MW.MATCH_COUNTDOWN_S + 0.5);
	check(s2.published.at(-1) === "go" && !s2.match.gathering(), "...and the match starts");

	const oneId = "solo0123456789ABCDEF";
	const loneRec = { ...rec, id: oneId, psid: "PSID-LONE", members: [rec.members[0]] };
	world.hash.SetAsync(`r_${oneId}`, loneRec, 300);
	world.hash.SetAsync("m_PSID-LONE", oneId, 300);
	const s3 = makeMatch(world, { psid: "PSID-LONE", townWorld: town });
	s3.players.push({ ...una });
	s3.match.resolve();
	s3.match.ready(s3.players[0]);
	check(
		now(s3).phase === "count" && now(s3).members === 1,
		"a room of one: no waiting for anybody, only the countdown",
		s3.published.at(-1),
	);
	check(
		solo.published.at(-1) === "solo" && !solo.match.gathering(),
		'a town of one\'s own (where a room of one goes): "solo", and nobody is held',
	);
	const lobbyMatch = makeMatch(world, { reserved: false, psid: "" });
	check(
		lobbyMatch.published.length === 0 && !lobbyMatch.match.gathering(),
		"a public server: nothing published (the title screen, as always)",
	);
	check(
		MW.readMatchStart("wait:1") === undefined &&
			MW.readMatchStart("count:a:2:3") === undefined &&
			MW.readMatchStart(7) === undefined,
		"a shape the client does not know is read as nothing",
	);

	// the end
	m.seed = 5678;
	m.match.tick();
	check(
		m.notices.filter(n => n.n.k === "left" && n.n.why === "ended").length === 3 && m.ended.length === 3,
		"the town fell (a new seed): every player here is told the room ended; MatchEnded per player",
	);
	check(
		world.hash.items.get(`r_${id}`).value.state === "ended" && world.hash.items.get("m_PSID-1") === undefined,
		"the record ends, m_<psid> goes",
	);
	const pending = timers.filter(t => t.at > clockNow);
	clockNow += RM.RETURN_S + 0.1;
	for (const t of pending) if (t.at <= clockNow) t.fn();
	check(
		m.homes.length === 3 && m.prepared.length === 3,
		`${RM.RETURN_S} s later everybody goes home (the save written first)`,
	);
	// MP-22 (the owner, 2026-12-18): a solo or private town that falls sends everybody to the public lobby too, once
	const lone = makeMatch(world, { reserved: false, psid: "" });
	lone.match.resolve();
	lone.players.push({ UserId: 71, Name: "Ana" }, { UserId: 72, Name: "Bea" });
	lone.match.townFell();
	lone.match.townFell();
	const later = timers.filter(t => t.at > clockNow);
	clockNow += RM.RETURN_S + 0.1;
	for (const t of later) if (t.at <= clockNow) t.fn();
	check(
		lone.homes.length === 2 && lone.prepared.length === 2,
		`a solo or private town that fell: ${RM.RETURN_S} s later everybody goes to the public lobby, once (save first)`,
	);
	// ...and a room's match ignores it: its own end already sends its members home
	const before = m.homes.length;
	const queued = timers.length;
	m.match.townFell();
	check(timers.length === queued, "(a room's match queues no second trip home)");
	check(m.homes.length === before, "a room's match: townFell sends nobody twice (the room's end does)");
});

// ================================================================ 5: the Roblox side (roomsHost.ts)

class Signal {
	constructor() {
		this.handlers = [];
	}
	Connect(fn) {
		const h = { fn };
		this.handlers.push(h);
		return { Disconnect: () => (this.handlers = this.handlers.filter(x => x !== h)) };
	}
	Fire(...args) {
		for (const h of [...this.handlers]) runThread(h.fn, args);
	}
}
class Inst {
	constructor(className) {
		this.ClassName = className;
		this.Name = className;
		this._children = [];
		this._parent = undefined;
		this._attrs = new Map();
		this.ChildAdded = new Signal();
		if (className.endsWith("RemoteEvent")) {
			this.OnServerEvent = new Signal();
			this.OnClientEvent = new Signal();
			this.sent = [];
		}
	}
	WaitForChild(name) {
		return this.FindFirstChild(name);
	}
	GetChildren() {
		return [...this._children];
	}
	FireAllClients(...args) {
		this.sent.push({ to: undefined, args });
		if (this.sent.length > 4000) this.sent.splice(0, 2000);
	}
	get Parent() {
		return this._parent;
	}
	set Parent(p) {
		if (this._parent !== undefined) this._parent._children = this._parent._children.filter(c => c !== this);
		this._parent = p;
		if (p !== undefined) {
			p._children.push(this);
			p.ChildAdded.Fire(this);
		}
	}
	FindFirstChild(name) {
		return this._children.find(c => c.Name === name);
	}
	IsA(c) {
		return this.ClassName === c || c === "Instance";
	}
	Destroy() {
		this.Parent = undefined;
	}
	SetAttribute(k, v) {
		this._attrs.set(k, v);
	}
	GetAttribute(k) {
		return this._attrs.get(k);
	}
	SetTeleportData(d) {
		this._data = clone(d);
	}
	FireClient(player, ...args) {
		let copy;
		try {
			copy = clone(args);
		} catch {
			copy = args;
		}
		this.sent.push({ to: player, args: copy });
		if (this.sent.length > 4000) this.sent.splice(0, 2000);
		if (this.Name === "Rooms") ALL_NOTICES.push({ to: player.UserId, n: clone(args[0]) });
	}
}
globalThis.Instance = Inst;
globalThis.Enum = { SortDirection: { Ascending: { Name: "Ascending" } } };

section(
	"5) the Roblox side: the remote, the flood accounting first, malformed counted, the bucket, Studio, the plugs",
	() => {
		for (const k of Object.keys(require.cache)) if (k.startsWith(SRC)) delete require.cache[k];
		const H = require(join(SRC, "server/rooms/roomsHost.ts"));
		const boot = ({ kind = "public", psid = "", store = true } = {}) => {
			const hash = new FakeHashMap();
			const ReplicatedStorage = new Inst("ReplicatedStorage");
			const Players = {
				list: [],
				PlayerAdded: new Signal(),
				PlayerRemoving: new Signal(),
				GetPlayers: () => [...Players.list],
			};
			const services = {
				ReplicatedStorage,
				Players,
				RunService: { Heartbeat: new Signal() },
				HttpService: { GenerateGUID: () => guid() },
				Workspace: Object.assign(new Inst("Workspace"), { GetServerTimeNow: () => clockNow }),
				TeleportService: {
					TeleportInitFailed: new Signal(),
					ReserveServerAsync: () => ["ACCESS-SECRET-X", "PSID-X"],
					TeleportAsync: () => {},
				},
				MessagingService: { PublishAsync: () => {}, SubscribeAsync: () => ({ Disconnect() {} }) },
			};
			if (store)
				services.MemoryStoreService = { GetHashMap: () => hash, GetSortedMap: () => new FakeSortedMap() };
			const asked = [];
			globalThis.game = {
				GetService(name) {
					asked.push(name);
					const s = services[name];
					if (s === undefined) throw new Error(`no ${name}`);
					return s;
				},
				JobId: "job-glue",
				PlaceId: PLACE,
				PrivateServerId: psid,
			};
			const flood = [];
			const plugged = {};
			const matchHost = {
				kind,
				gates: () => undefined,
				prepare: () => {},
				useRooms: link => (plugged.link = link),
				travel: { request: () => undefined },
			};
			const mp = { lives: {}, seed: 1, simulation: { clock: { day: 1 } }, world: undefined };
			const rooms = H.startRooms({
				match: matchHost,
				host: () => mp,
				floodDrop: (player, malformed) => {
					flood.push({ userId: player.UserId, malformed });
					return player.UserId === 666;
				},
			});
			return { rooms, ReplicatedStorage, flood, plugged, mp, asked, Players };
		};
		const g = boot();
		const remote = g.ReplicatedStorage.FindFirstChild("Net")?.FindFirstChild("Rooms");
		check(remote?.ClassName === "RemoteEvent", "the Rooms RemoteEvent is in ReplicatedStorage/Net");
		check(
			typeof g.plugged.link?.holds === "function" && typeof g.plugged.link?.reservedKind === "function",
			"the match host is told what the rooms hold",
		);
		check(
			g.mp.arrivalLife === undefined && g.mp.lives.spawnFor === undefined,
			"on a lobby the MP host gets no new-life nor gathering hook",
		);
		const p = { UserId: 4242, Name: "Gus", DisplayName: "Gus", Parent: {} };
		remote.OnServerEvent.Fire(p, { k: "create", kind: "public", max: 2.5, wait: 60 });
		remote.OnServerEvent.Fire(p, "junk");
		check(
			g.flood.length === 2 && g.flood.every(f => f.malformed) && g.rooms.counters().malformed === 2,
			"a forged / malformed message: counted in the connection's flood line FIRST, as malformed, and dropped",
		);
		check(remote.sent.length === 0, "...and never answered");
		remote.OnServerEvent.Fire(p, { k: "list" });
		check(
			g.flood.at(-1).malformed === false && remote.sent.at(-1)?.args[0]?.k === "list",
			"a good one counts too (not as malformed) and is answered",
		);
		const kicked = { UserId: 666, Name: "Fld", DisplayName: "Fld", Parent: {} };
		remote.OnServerEvent.Fire(kicked, { k: "list" });
		check(!remote.sent.some(e => e.to === kicked), "the flood line says drop (being kicked): nothing is done");
		const before = remote.sent.length;
		for (let i = 0; i < 20; i++) remote.OnServerEvent.Fire(p, { k: "list" });
		const rates = remote.sent.slice(before).filter(e => e.args[0]?.why === "rate");
		check(
			g.rooms.counters().dropped > 0 && rates.length === 1,
			`past the bucket (${L.REQ_BURST} then ${L.REQ_PER_SECOND}/s): dropped, and "rate" said once a second, not per message`,
			`${g.rooms.counters().dropped} dropped`,
		);
		const st = boot({ kind: "studio" });
		const sr = st.ReplicatedStorage.FindFirstChild("Net").FindFirstChild("Rooms");
		sr.OnServerEvent.Fire(p, { k: "create", kind: "public", max: 2, wait: 60 });
		check(
			sr.sent.at(-1)?.args[0]?.why === "studio" &&
				!st.asked.includes("MemoryStoreService") &&
				!st.asked.includes("TeleportService"),
			'Studio: refused "studio", and neither MemoryStore nor TeleportService is even asked for',
		);
		const rs = boot({ kind: "solo", psid: "PSID-NONE" });
		check(
			typeof rs.mp.arrivalLife === "function" &&
				typeof rs.mp.lives.spawnFor === "function" &&
				rs.plugged.link.reservedKind() === "solo",
			"a reserved server: the MP host gets the new-life and gathering hooks; no room names it: solo",
		);
		const nostore = boot({ kind: "solo", psid: "PSID-Y", store: false });
		check(nostore.plugged.link.reservedKind() === "solo", "a reserved server without a MemoryStore: solo at once");
	},
);

// ================================================================ 6: the real server

section(
	"6) the real server: held in the lobby, the room's match on day 1, the new life, the gathering, the stranger, home",
	() => {
		for (const k of Object.keys(require.cache)) if (k.startsWith(SRC)) delete require.cache[k];
		const rows = [];
		const boot = ({ psid = "", hash = new FakeHashMap() } = {}) => {
			for (const k of Object.keys(require.cache)) if (k.startsWith(SRC)) delete require.cache[k];
			timers.length = 0;
			const ReplicatedStorage = new Inst("ReplicatedStorage");
			const Workspace = new Inst("Workspace");
			Workspace.GetServerTimeNow = () => clockNow;
			const Players = {
				list: [],
				PlayerAdded: new Signal(),
				PlayerRemoving: new Signal(),
				MaxPlayers: L.LOBBY_MAX,
				CharacterAutoLoads: true,
				GetPlayers() {
					return [...this.list];
				},
				GetPlayerByUserId(id) {
					return this.list.find(x => x.UserId === id);
				},
			};
			const RunService = {
				Heartbeat: new Signal(),
				IsStudio: () => false,
				IsServer: () => true,
				IsClient: () => false,
			};
			const stores = new Map();
			const fakeStore = name => {
				if (!stores.has(name)) {
					const data = new Map();
					stores.set(name, {
						data,
						UpdateAsync(key, fn) {
							const next = fn(clone(data.get(key)));
							if (next !== undefined) data.set(key, clone(next));
							return [next];
						},
						GetAsync: key => [clone(data.get(key))],
						SetAsync: (key, v) => data.set(key, clone(v)),
					});
				}
				return stores.get(name);
			};
			const tp = {
				calls: [],
				TeleportInitFailed: new Signal(),
				ReserveServerAsync: () => ["ACCESS-SECRET-R", "PSID-R"],
			};
			tp.TeleportAsync = (placeId, players, options) =>
				tp.calls.push({
					placeId,
					users: players.map(x => x.UserId),
					code: options?.ReservedServerAccessCode,
					options,
				});
			const services = {
				ReplicatedStorage,
				Workspace,
				Players,
				RunService,
				HttpService: {
					GenerateGUID: () => guid(),
					JSONEncode: v => JSON.stringify(v),
					JSONDecode: s => JSON.parse(s),
				},
				DataStoreService: { GetDataStore: name => fakeStore(name), GetRequestBudgetForRequestType: () => 100 },
				TextChatService: new Inst("TextChatService"),
				TextService: {},
				TeleportService: tp,
				MemoryStoreService: { GetHashMap: () => hash, GetSortedMap: () => new FakeSortedMap() },
				MessagingService: { PublishAsync: () => {}, SubscribeAsync: () => ({ Disconnect() {} }) },
				AnalyticsService: {
					LogOnboardingFunnelStepEvent: () => {},
					LogFunnelStepEvent: () => {},
					LogEconomyEvent: () => {},
					LogCustomEvent: (player, name, value, fields) => {
						rows.push({ userId: player?.UserId, name, value, fields: clone(fields) });
						ALL_EVENTS.push({ name, value, fields: clone(fields) });
					},
				},
			};
			globalThis.game = {
				GetService(name) {
					const s = services[name];
					if (s === undefined) throw new Error(`the fake Roblox has no ${name}`);
					return s;
				},
				JobId: `job-${guid()}`,
				PrivateServerId: psid,
				PrivateServerOwnerId: 0,
				PlaceId: PLACE,
				PlaceVersion: 1,
				BindToClose: () => {},
			};
			globalThis.$tuple = (...a) => a[0];
			globalThis.utf8 = { len: s => [Array.from(String(s)).length], offset: (s, n) => n };
			globalThis.string = {
				char: (...c) => String.fromCharCode(...c),
				match: () => [undefined],
				format: (fmt, ...args) => {
					let i = 0;
					return fmt.replace(/%([-0]*)(\d+)?(?:\.(\d+))?([dsfixq%])/g, (m, f, w, prec, conv) => {
						if (conv === "%") return "%";
						const v = args[i++];
						if (conv === "d" || conv === "i") return String(Math.trunc(Number(v)));
						if (conv === "f") return Number(v).toFixed(prec === undefined ? 6 : Number(prec));
						return String(v);
					});
				},
			};
			globalThis.Enum = new Proxy(
				{},
				{ get: (_, a) => new Proxy({}, { get: (__, b) => `${String(a)}.${String(b)}` }) },
			);
			require(join(SRC, "server/main.server.ts"));
			const host = require(join(SRC, "server/net/mpHost.ts")).activeMpHost();
			const rooms = require(join(SRC, "server/rooms/roomsHost.ts")).activeRooms();
			const P = require(join(SRC, "shared/net/protocol.ts"));
			const { SAVE_STORE } = require(join(SRC, "server/save/stores.ts"));
			const net = ReplicatedStorage.FindFirstChild("Net");
			const remote = name => net.FindFirstChild(name);
			const srv = {
				host,
				rooms,
				tp,
				Workspace,
				remote,
				storeSave(userId, data) {
					fakeStore(SAVE_STORE).data.set(String(userId), { data: JSON.stringify(data), lock: undefined });
				},
				join(userId, name) {
					const p = new Inst("Player");
					p.Name = name;
					p.DisplayName = name;
					p.UserId = userId;
					p.FollowUserId = 0;
					p.kicked = undefined;
					p.Kick = m => (p.kicked = m);
					p.GetNetworkPing = () => 0.05;
					p._join = {};
					p.GetJoinData = () => p._join;
					p._parent = Players;
					Players.list.push(p);
					Players.PlayerAdded.Fire(p);
					remote("LoadRequest").OnServerEvent.Fire(p);
					return p;
				},
				loadAck(p) {
					const acks = remote("LoadAck").sent.filter(e => e.to === p);
					return acks.at(-1)?.args[0];
				},
				enter(p) {
					remote("Intent").OnServerEvent.Fire(p, P.encodeIntent(P.IntentKind.EnterWorld));
					srv.run(0.6);
					return host.playerOf(p);
				},
				rooms_(p, req) {
					remote("Rooms").OnServerEvent.Fire(p, req);
				},
				roomNotices(p) {
					return remote("Rooms")
						.sent.filter(e => e.to === p)
						.map(e => e.args[0]);
				},
				beat(dt = 1 / 30) {
					clockNow += dt;
					timers.sort((a, b) => a.at - b.at);
					while (timers.length > 0 && timers[0].at <= clockNow) timers.shift().fn();
					RunService.Heartbeat.Fire(dt);
				},
				run(seconds, dt = 1 / 30) {
					for (let i = 0; i < Math.round(seconds / dt); i++) srv.beat(dt);
				},
			};
			return srv;
		};

		// a public lobby: a room holds its member out of the city and off Play solo
		const lobby = boot();
		check(
			lobby.Workspace.GetAttribute("pz_server_kind") === "public" &&
				lobby.remote("Rooms")?.ClassName === "RemoteEvent",
			"a public lobby with the Rooms remote",
		);
		const ann = lobby.join(71001, "Ann");
		lobby.run(1);
		lobby.rooms_(ann, { k: "create", kind: "public", max: 4, wait: 120 });
		check(lobby.roomNotices(ann).at(-1)?.k === "room", "Ann makes a room");
		lobby.remote("Match").OnServerEvent.Fire(ann, { k: "solo" });
		const matchSent = lobby
			.remote("Match")
			.sent.filter(e => e.to === ann)
			.map(e => e.args[0]);
		check(
			matchSent.at(-1)?.k === "refused" && matchSent.at(-1)?.why === "busy",
			"a member of a room is not sent on Play solo (busy: one trip at a time)",
		);
		check(
			lobby.enter(ann) === undefined,
			"...nor let into the city (EnterWorld waits): never a teleport out of a town",
		);
		lobby.rooms_(ann, { k: "leave" });
		lobby.run(1);
		check(lobby.host.playerOf(ann) !== undefined, "she leaves the room: the city takes her at once");
		check(
			rows.some(r => r.name === "RoomCreated" && r.fields.CustomField01 === "Kind - Public"),
			"RoomCreated logged with its closed fields",
		);

		// a reserved server a room started
		const hash = new FakeHashMap();
		const roomId = "abcdef0123456789ABCD";
		const now = Math.floor(T0 + clockNow);
		const record = {
			v: 1,
			id: roomId,
			kind: "public",
			host: 72001,
			hostName: "Bo",
			place: PLACE,
			sv: SAVE_VERSION,
			max: L.ROOM_SEATS,
			wait: 60,
			members: [
				{ id: 72001, name: "Bo", job: "job-1", slot: 1, t: now },
				{ id: 72002, name: "Cy", job: "job-2", slot: 2, t: now },
			],
			kicked: [],
			createdAt: now - 60,
			startsAt: now,
			state: "started",
			invite: "",
			decider: "job-1",
			startingAt: now,
			how: "clock",
			trip: "{00000001-feed-beef}",
			access: "ACCESS-SECRET-R",
			psid: "PSID-77",
		};
		hash.SetAsync(`r_${roomId}`, record, 300);
		hash.SetAsync("m_PSID-77", roomId, 300);
		const match = boot({ psid: "PSID-77", hash });
		match.run(1);
		check(
			match.Workspace.GetAttribute("pz_server_kind") === "room",
			"the reserved server finds its room: pz_server_kind = room",
		);
		const veteran = defaultSave();
		veteran.day = 23;
		veteran.bestDay = 30;
		veteran.runRev = 4;
		veteran.money = 555;
		match.storeSave(72001, veteran);
		const bo = match.join(72001, "Bo");
		match.run(1);
		const ack = match.loadAck(bo);
		check(
			ack?.save?.day === 1 && ack.save.runRev === 5 && ack.save.money === 555,
			"Bo's LoadAck already shows the NEW LIFE (day 1, runRev + 1, coins kept), though his save was on day 23",
			`day ${ack?.save?.day}, runRev ${ack?.save?.runRev}`,
		);
		const cy = match.join(72002, "Cy");
		match.run(1);
		// MP-34: the match starts for both at once, after both have loaded and the countdown
		const MW = require(join(SRC, "shared/match/matchWire.ts"));
		const start = () => String(match.Workspace.GetAttribute("pz_match_start"));
		check(start().startsWith("wait:0:2:"), "the arrivals read: waiting for 2 members", start());
		match.remote("Match").OnServerEvent.Fire(bo, { k: "ready" });
		match.run(0.5);
		check(start().startsWith("wait:1:2:"), "Bo's client has loaded: 1 / 2", start());
		check(match.enter(bo) === undefined, "nobody is let into the town before the match starts");
		match.remote("Match").OnServerEvent.Fire(cy, { k: "ready" });
		match.run(0.5);
		check(start().startsWith("count:2:2:"), "both loaded: the countdown", start());
		match.run(MW.MATCH_COUNTDOWN_S + 0.5);
		check(start() === "go", "the match starts", start());
		const sbo = match.enter(bo);
		const scy = match.enter(cy);
		check(match.host.simulation.clock.day === 1, "the town opens on DAY 1 (never a member's life day)");
		check(sbo !== undefined && scy !== undefined, "both members are in the town");
		const d = Math.hypot(sbo.state.x - scy.state.x, sbo.state.y - scy.state.y);
		const PLAYER_RADIUS = require(join(SRC, "shared/game/physics.ts")).PLAYER_RADIUS;
		check(
			d >= PLAYER_RADIUS * 2 && d <= RM.RALLY_SPACING * 2 + 1,
			"THE GATHERING: they enter side by side at one spawn point (not each at a safe spawn of their own)",
			`${Math.round(d)} u apart`,
		);
		const sly = match.join(72099, "Sly");
		match.run(1.2);
		check(sly.kicked === "This match is for a private group", "a stranger is kicked with the message");
		match.host.seed = match.host.seed + 1;
		match.run(1.2);
		check(
			match.roomNotices(bo).some(n => n.k === "left" && n.why === "ended"),
			'the town falls: "left: ended"',
		);
		match.run(RM.RETURN_S + 1);
		const homes = match.tp.calls.filter(c => c.code === undefined);
		check(
			homes.some(c => c.users.includes(72001)) &&
				homes.some(c => c.users.includes(72002)) &&
				homes.every(c => c.placeId === PLACE),
			"...and every member is sent home to the public game (no reserved code)",
		);
		check(
			rows.some(r => r.name === "MatchEnded" && /^Members - /.test(r.fields.CustomField01)),
			"MatchEnded logged with its closed fields",
		);
	},
);

// ================================================================ 7: nothing leaks

section(
	"7) nothing leaks: the access code and the reserved server's id in no client message, log, bus message or analytics field",
	() => {
		const notices = JSON.stringify(ALL_NOTICES);
		const lines = ALL_LINES.join("\n");
		const events = JSON.stringify(ALL_EVENTS);
		check(
			!notices.includes("ACCESS-SECRET") && !notices.includes("PSID-"),
			`no message to any client (${ALL_NOTICES.length}) carries an access code or a reserved server's id`,
		);
		check(!lines.includes("ACCESS-SECRET"), `no log or audit line (${ALL_LINES.length}) carries an access code`);
		check(
			!events.includes("ACCESS-SECRET") && !events.includes("PSID-"),
			`no analytics field (${ALL_EVENTS.length} events) carries one`,
		);
		const room = ALL_NOTICES.filter(e => e.n?.k === "room");
		const codes = new Set(room.map(e => e.n.room.code).filter(c => c !== ""));
		let codeLeak = 0;
		for (const e of ALL_NOTICES) {
			if (e.n?.k === "room") continue;
			const s = JSON.stringify(e.n);
			for (const c of codes) if (s.includes(c)) codeLeak += 1;
		}
		for (const c of codes) if (lines.includes(c) || events.includes(c)) codeLeak += 1;
		check(
			codes.size() > 0 && codeLeak === 0,
			`a room's code (${codes.size()} seen) only ever in its members' room views: never in a list, a log line or analytics`,
		);
		check(
			room.every(e => e.n.room.kind !== "public" || e.n.room.code === ""),
			"a public room's view never has a code",
		);
		const ROOM_EVENTS = ["RoomCreated", "RoomJoined", "RoomStarted", "RoomTripFailed", "MatchEnded"];
		const roomEvents = ALL_EVENTS.filter(e => ROOM_EVENTS.includes(e.name));
		const strayField = roomEvents
			.flatMap(e => Object.values(e.fields ?? {}))
			.filter(
				v =>
					!/^(Kind - (Public|Friends|Private)|Wait - (30 s|60 s|90 s|120 s|Longer)|By - (List|Code)|Members - (1|2-3|4-6|7\+)|Start - (Clock|Start now)|Stage - (Reserve|Teleport|Init)|Result - \w+|World day - (1|2-3|4-7|8-14|15-29|30\+))$/.test(
						v,
					),
			);
		check(
			roomEvents.length >= 2 && strayField.length === 0,
			`every rooms analytics field (${roomEvents.length} events) is one of its closed strings`,
			strayField.join(" | "),
		);
	},
);

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures === 0 ? 0 : 1);
