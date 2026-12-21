#!/usr/bin/env node
/*
 * MP-30 (the owner, 2026-12-18): the game's player count, every server at once -- server/match/playerCount.ts and
 * shared/net/playerCount.ts under Node, against a fake MemoryStore sorted map and fake clocks: who publishes and when,
 * the entry going when a server empties or shuts down, the lobby adding the entries up (stale and broken ones left
 * out, its own count live), the paging, and the quota.
 */
import { join } from "node:path";
import { installShims } from "./luau-shim.mjs";

const { SRC, require } = installShims({ seed: 1 });
// Luau globals the shim leaves out, as tools/test-serverlist.mjs gives them
globalThis.tostring = v => String(v);
globalThis.pcall = (fn, ...args) => {
	try {
		const r = fn(...args);
		return [true, r];
	} catch (e) {
		return [false, e];
	}
};
const PC = require(join(SRC, "server/match/playerCount.ts"));
const SH = require(join(SRC, "shared/net/playerCount.ts"));

let failures = 0;
let checks = 0;
function check(what, ok, detail) {
	checks += 1;
	const tail = detail === undefined ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${what}${tail}`);
	else {
		failures += 1;
		console.log(`  FAIL  ${what}${tail}`);
	}
	return ok;
}

/** a fake sorted map: entries by key with a TTL, pages in key order, every request counted */
function fakeMap(now) {
	const items = new Map();
	const map = {
		units: 0,
		items,
		sets: new Map(),
		set(key, value, ttl) {
			map.units += 1;
			map.sets.set(key, (map.sets.get(key) ?? 0) + 1);
			items.set(key, { value: JSON.parse(JSON.stringify(value)), until: now() + ttl });
		},
		remove(key) {
			map.units += 1;
			items.delete(key);
		},
		get(key) {
			map.units += 1;
			const it = items.get(key);
			return it !== undefined && it.until > now() ? JSON.parse(JSON.stringify(it.value)) : undefined;
		},
		page(count, after) {
			const keys = [...items.keys()].filter(k => items.get(k).until > now()).sort();
			const from = after === undefined ? 0 : keys.findIndex(k => k > after);
			const slice = from < 0 ? [] : keys.slice(from, from + count);
			map.units += slice.length;
			return slice.map(key => ({ key, value: items.get(key).value }));
		},
	};
	return map;
}

function makeServer(map, clock, opts) {
	const out = { shown: [], warns: [], players: opts.players ?? 1 };
	out.count = new PC.PlayerCount({
		jobId: opts.jobId,
		store: map,
		live: opts.live ?? true,
		lobby: () => opts.lobby === true,
		place: () => opts.place ?? "lobby",
		players: () => out.players,
		clock: () => clock.t,
		now: () => clock.t,
		show: t => out.shown.push({ ...t }),
		warn: (what, detail) => out.warns.push(`${what}: ${detail}`),
	});
	return out;
}

console.log("\n[player count] MP-30: every live server publishes; a public lobby adds them up\n");
{
	const clock = { t: 1000 };
	const map = fakeMap(() => clock.t);
	const lobby = makeServer(map, clock, { jobId: "job-lobby", lobby: true, place: "lobby", players: 12 });
	const room = makeServer(map, clock, { jobId: "job-room", place: "public", players: 4 });
	const vip = makeServer(map, clock, { jobId: "job-vip", place: "private", players: 3 });
	const solo = makeServer(map, clock, { jobId: "job-solo", place: "private", players: 1 });
	const studio = makeServer(map, clock, { jobId: "", live: false, place: "lobby", players: 2 });
	for (const s of [room, vip, solo, studio]) s.count.tick();
	lobby.count.tick();
	const t = lobby.count.last();
	check(
		"the lobby's totals: 20 playing -- 12 in lobbies (its own, live), 4 in public rooms, 4 private; Studio not counted",
		t !== undefined && t.total === 20 && t.lobby === 12 && t.public === 4 && t.private === 4,
		JSON.stringify(t),
	);
	check("...shown on the attributes (the `show` port) once", lobby.shown.length === 1);
	check(
		"a room's town and a private server, before any lobby shared its totals, show their own players",
		room.shown[0]?.total === 4 &&
			room.shown[0]?.public === 4 &&
			vip.shown[0]?.total === 3 &&
			vip.shown[0]?.private === 3,
		JSON.stringify([room.shown[0], vip.shown[0]]),
	);
	check("...and the lobby shares its totals under one key", map.items.get(SH.TOTALS_KEY)?.value?.total === 20);
	clock.t += PC.READ_EVERY_S;
	const units00 = map.units;
	room.count.tick();
	check(
		`on the next beat (${PC.READ_EVERY_S} s) the room's town shows the whole game's 20, for one read`,
		room.shown[room.shown.length - 1]?.total === 20 && room.shown[room.shown.length - 1]?.lobby === 12,
		JSON.stringify(room.shown[room.shown.length - 1]),
	);
	check(
		"...a lobby's sum never counts the shared totals as a server",
		SH.readPlayerEntry({ total: 20, t: 1 }) === undefined,
	);
	check("Studio writes nothing", !map.items.has(""));

	// the count changes: written at most every PUBLISH_MIN_GAP_S, and at least every PUBLISH_EVERY_S
	const writes = () => map.sets.get("job-room") ?? 0;
	clock.t += PC.PUBLISH_EVERY_S;
	room.count.tick();
	const units0 = writes();
	room.players = 3;
	clock.t += 5;
	room.count.tick();
	const early = writes() === units0;
	clock.t += PC.PUBLISH_MIN_GAP_S;
	room.count.tick();
	const changed = map.items.get("job-room").value.n === 3;
	const units1 = writes();
	clock.t += PC.PUBLISH_EVERY_S - 1;
	room.count.tick();
	const quiet = writes() === units1;
	clock.t += 2;
	room.count.tick();
	check(
		`a change waits ${PC.PUBLISH_MIN_GAP_S} s; an unchanged entry is written again every ${PC.PUBLISH_EVERY_S} s (its TTL renewed)`,
		early && changed && quiet && writes() === units1 + 1,
		JSON.stringify({ early, changed, quiet }),
	);

	// the lobby reads once a beat, not every tick
	clock.t += PC.READ_EVERY_S;
	lobby.count.tick();
	const reads0 = lobby.shown.length;
	clock.t += 5;
	lobby.count.tick();
	const once = lobby.shown.length === reads0;
	clock.t += PC.READ_EVERY_S;
	lobby.count.tick();
	check(`the lobby adds up once every ${PC.READ_EVERY_S} s`, once && lobby.shown.length === reads0 + 1);

	// a server that empties takes its entry away; the shutdown too
	vip.players = 0;
	vip.count.tick();
	solo.count.withdraw();
	solo.count.tick();
	check(
		"a server with nobody on it removes its entry, and so does the shutdown (nothing written after it)",
		!map.items.has("job-vip") && !map.items.has("job-solo"),
	);

	// stale and broken entries are left out
	map.items.set("job-old", {
		value: { n: 50, p: "private", t: clock.t - PC.ENTRY_STALE_S - 1 },
		until: clock.t + 90,
	});
	map.items.set("job-bad", { value: { n: -3, p: "lobby", t: clock.t }, until: clock.t + 90 });
	map.items.set("job-odd", { value: { n: 5, p: "moon", t: clock.t }, until: clock.t + 90 });
	map.items.set("job-big", { value: { n: 99999, p: "lobby", t: clock.t }, until: clock.t + 90 });
	clock.t += PC.READ_EVERY_S;
	room.count.tick(); // a live room keeps writing; only the old entry goes stale
	lobby.count.tick();
	const t2 = lobby.count.last();
	check(
		"a stale entry and broken ones (negative, an unknown place, past any server's size) are left out",
		t2.total === 12 + 3 && t2.private === 0 && t2.public === 3,
		JSON.stringify(t2),
	);
	// an empty lobby does not read at all
	const units2 = map.units;
	lobby.players = 0;
	clock.t += PC.READ_EVERY_S;
	lobby.count.tick();
	check(
		"an empty lobby reads nothing (and its entry goes)",
		lobby.shown.length === reads0 + 2 && !map.items.has("job-lobby") && map.units === units2 + 1,
		JSON.stringify({ shown: lobby.shown.length - reads0, units: map.units - units2 }),
	);
}

console.log("\n[player count] the pages, and a store that fails\n");
{
	const clock = { t: 5000 };
	const map = fakeMap(() => clock.t);
	for (let i = 0; i < 450; i++) {
		map.items.set(`job-${String(i).padStart(4, "0")}`, {
			value: { n: 2, p: "public", t: clock.t },
			until: clock.t + 90,
		});
	}
	const lobby = makeServer(map, clock, { jobId: "job-zzzz", lobby: true, players: 1 });
	lobby.count.tick();
	const t = lobby.count.last();
	check(
		"450 servers: read in three pages of 200 and added up (901 playing)",
		t.total === 901 && t.public === 900,
		JSON.stringify(t),
	);
	const broken = makeServer(
		{
			set() {
				throw "down";
			},
			remove() {
				throw "down";
			},
			page() {
				throw "down";
			},
		},
		clock,
		{ jobId: "job-x", lobby: true, players: 7 },
	);
	broken.count.tick();
	check(
		"a store that fails: warned, and the lobby still shows its own count",
		broken.warns.length >= 2 && broken.count.last().total === 7 && broken.count.last().lobby === 7,
		broken.warns.join(" | "),
	);
	check(
		"sumPlayers takes this server's live count in place of its entry",
		SH.sumPlayers([{ key: "me", value: { n: 40, p: "lobby", t: 0 } }], 0, 90, "me", { n: 3, p: "lobby" }).total ===
			3,
	);
}

console.log("\n[player count] the quota\n");
{
	// S servers at the worst rate (a write every PUBLISH_MIN_GAP_S), L lobbies reading every READ_EVERY_S
	const S = 300;
	const L = 20;
	// each lobby: a page per live server and the shared totals written, each beat; every other server: the one key read
	const beats = 60 / PC.READ_EVERY_S;
	const perMinute = S * (60 / PC.PUBLISH_MIN_GAP_S) + L * (S + 1) * beats + (S - L) * beats;
	const budget = 1000 + 120 * S;
	check(
		`${S} servers (at least ${S} players) and ${L} lobbies: ${perMinute} units a minute, inside the ${budget} they bring`,
		perMinute <= budget,
	);
}

console.log(`\n[test-playercount] ${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
