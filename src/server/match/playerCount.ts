/*
 * The game's player count, every server at once (MP-30; the owner, 2026-12-18). SERVER ONLY; pure -- the MemoryStore
 * map, the clocks and the Workspace attributes are ports (`startPlayerCount` plugs the real services in), so
 * tools/test-playercount.mjs runs it under Node against fakes.
 *
 *   publish  every live server (a public lobby, a room's town, a town of your own, a private server; never Studio)
 *            writes its headcount and the kind of place it is (shared/net/playerCount.ts `PlayerEntry`) to one
 *            MemoryStore sorted map, keyed by its JobId, with a TTL of ENTRY_TTL_S: a server that stops drops out on
 *            its own. Written when the count changed (at most every PUBLISH_MIN_GAP_S) and at least every
 *            PUBLISH_EVERY_S; removed when the server empties and at shutdown.
 *   read     a public lobby adds the entries up, every READ_EVERY_S while somebody is on it, READ_PAGE entries at
 *            a time up to READ_PAGES pages, writes the totals to Workspace attributes every client of it reads
 *            (client/ui/rooms.ts, client/ui/lobby.ts) and shares them under TOTALS_KEY. Its own count is the live one,
 *            not its entry. Every other live server (a room's town, a private one) reads that one key on the same
 *            beat and shows it, so the count beside the survivor's name is the whole game's on every server (the
 *            owner, 2026-12-21); with no lobby's totals to read (Studio, none fresh) it shows its own players.
 *
 * THE QUOTA (1000 + 120 × concurrent users request units a minute for the whole experience): a write is one unit, so a
 * server spends at most 60 / PUBLISH_MIN_GAP_S = 4 a minute; a read costs a unit per entry returned, so a lobby spends
 * one unit per live server each READ_EVERY_S (30 s) and one more to share its totals; any other server one unit to
 * read them. With S servers and L lobbies that is 4S + 2·L·(S + 1) + 2S a minute, against the 120 each player adds:
 * S servers hold at least S players, so it stays inside until L reaches ~57 lobbies (a lobby holds dozens).
 */
import {
	PLAYERS_LOBBY_ATTRIBUTE,
	PLAYERS_PRIVATE_ATTRIBUTE,
	PLAYERS_PUBLIC_ATTRIBUTE,
	PLAYERS_TOTAL_ATTRIBUTE,
	PlayerPlace,
	PlayerTotals,
	TOTALS_KEY,
	readSharedTotals,
	sumPlayers,
} from "shared/net/playerCount";

/** the sorted map every live server writes its headcount to */
export const PLAYER_COUNT_MAP = "ProjectZ_PlayerCount";
/** how often the wiring calls `tick` (s) */
export const TICK_S = 5;
export const PUBLISH_MIN_GAP_S = 15;
export const PUBLISH_EVERY_S = 30;
export const ENTRY_TTL_S = 90;
/** an entry written longer ago than this is left out of the totals (s) */
export const ENTRY_STALE_S = 90;
export const READ_EVERY_S = 30;
/** GetRangeAsync's own ceiling is 200 */
export const READ_PAGE = 200;
export const READ_PAGES = 5;

/** the map's three calls, as plain functions (roblox-ts: the wiring fills them with arrow functions) */
export interface CountStore {
	set: (key: string, value: unknown, ttl: number) => void;
	/** one key's value (undefined: none) */
	get: (key: string) => unknown;
	remove: (key: string) => void;
	/** one page of entries after `after` (undefined: from the start), in key order */
	page: (count: number, after: string | undefined) => ReadonlyArray<{ key: string; value: unknown }>;
}

export interface PlayerCountHost {
	jobId: string;
	/** undefined: no MemoryStore (Studio, a failed service) -- the lobby then counts only itself */
	store: CountStore | undefined;
	/** this server publishes and is counted (never Studio) */
	live: boolean;
	/** this server is a public lobby: it adds the entries up for its clients */
	lobby: () => boolean;
	/** the kind of place this server is now (a reserved server becomes a room's town once its room is read) */
	place: () => PlayerPlace;
	players: () => number;
	clock: () => number;
	now: () => number;
	/** the totals, onto the Workspace attributes */
	show: (totals: PlayerTotals) => void;
	warn: (what: string, detail: string) => void;
}

export class PlayerCount {
	private writtenAt = -math.huge;
	private written?: string;
	private readAt = -math.huge;
	private totals?: PlayerTotals;
	private withdrawn = false;

	constructor(private readonly host: PlayerCountHost) {}

	/** the last totals shown (undefined before the first read) */
	last(): PlayerTotals | undefined {
		return this.totals;
	}

	tick(): void {
		const h = this.host;
		if (this.withdrawn) return;
		this.publish();
		const clock = h.clock();
		const here = h.players();
		if (here <= 0 || clock - this.readAt < READ_EVERY_S) return;
		this.readAt = clock;
		if (h.lobby()) this.read(here);
		else this.readShared(here);
	}

	/** the shutdown: the entry goes, and nothing is written after it */
	withdraw(): void {
		this.withdrawn = true;
		const h = this.host;
		const store = h.store;
		if (!h.live || store === undefined || this.written === undefined) return;
		const [ok, err] = pcall(() => store.remove(h.jobId));
		if (!ok) h.warn("the player count could not withdraw", tostring(err));
		this.written = undefined;
	}

	private publish(): void {
		const h = this.host;
		const store = h.store;
		if (!h.live || store === undefined) return;
		const n = h.players();
		const clock = h.clock();
		if (n <= 0) {
			if (this.written === undefined) return;
			const [ok, err] = pcall(() => store.remove(h.jobId));
			if (!ok) h.warn("the player count could not remove this server", tostring(err));
			else this.written = undefined;
			return;
		}
		const p = h.place();
		const sig = `${n}|${p}`;
		const since = clock - this.writtenAt;
		if (sig === this.written ? since < PUBLISH_EVERY_S : since < PUBLISH_MIN_GAP_S) return;
		this.writtenAt = clock;
		const [ok, err] = pcall(() => store.set(h.jobId, { n, p, t: h.now() }, ENTRY_TTL_S));
		if (!ok) h.warn("the player count could not publish", tostring(err));
		else this.written = sig;
	}

	private read(here: number): void {
		const h = this.host;
		const entries = new Array<{ key: string; value: unknown }>();
		const store = h.store;
		if (store !== undefined) {
			let after: string | undefined;
			for (let page = 0; page < READ_PAGES; page++) {
				const [ok, got] = pcall(() => store.page(READ_PAGE, after));
				if (!ok) {
					h.warn("the player count could not be read", tostring(got));
					break;
				}
				const items = got as ReadonlyArray<{ key: string; value: unknown }>;
				for (const item of items) entries.push(item);
				if (items.size() < READ_PAGE) break;
				after = items[items.size() - 1].key;
			}
		}
		const totals = sumPlayers(entries, h.now(), ENTRY_STALE_S, h.jobId, { n: here, p: "lobby" });
		this.totals = totals;
		h.show(totals);
		// shared for every server that is not a lobby (one key, one unit to write)
		if (h.live && store !== undefined) {
			const [ok, err] = pcall(() => store.set(TOTALS_KEY, { ...totals, t: h.now() }, ENTRY_TTL_S));
			if (!ok) h.warn("the player count could not share the totals", tostring(err));
		}
	}

	/** a town or a private server: the lobbies' totals, or, with none fresh, its own players */
	private readShared(here: number): void {
		const h = this.host;
		const store = h.store;
		let shared: PlayerTotals | undefined;
		if (store !== undefined) {
			const [ok, got] = pcall(() => store.get(TOTALS_KEY));
			if (!ok) h.warn("the player count could not read the totals", tostring(got));
			else shared = readSharedTotals(got, h.now(), ENTRY_STALE_S);
		}
		const totals = shared ?? sumPlayers([], h.now(), ENTRY_STALE_S, h.jobId, { n: here, p: h.place() });
		this.totals = totals;
		h.show(totals);
	}
}

// ---------------------------------------------------------------- the Roblox side

interface RangeMap {
	SetAsync(key: string, value: unknown, ttl: number): unknown;
	RemoveAsync(key: string): void;
	GetAsync(key: string): unknown;
	GetRangeAsync(direction: Enum.SortDirection, count: number, exclusiveLowerBound?: unknown): unknown;
}

/** the count's ports onto the MemoryStore, the Workspace and the clocks; `place` and `lobby` are the wiring's */
export function startPlayerCount(
	opts: Pick<PlayerCountHost, "lobby" | "place" | "warn"> & { studio: boolean },
): PlayerCount {
	const Workspace = game.GetService("Workspace");
	const Players = game.GetService("Players");
	let store: CountStore | undefined;
	if (!opts.studio) {
		const [ok, map] = pcall(() => game.GetService("MemoryStoreService").GetSortedMap(PLAYER_COUNT_MAP));
		if (ok) {
			const m = map as unknown as RangeMap;
			store = {
				set: (key, value, ttl) => {
					m.SetAsync(key, value, ttl);
				},
				remove: key => m.RemoveAsync(key),
				get: key => m.GetAsync(key),
				page: (count, after) => {
					const got = m.GetRangeAsync(
						Enum.SortDirection.Ascending,
						count,
						after !== undefined ? { key: after } : undefined,
					);
					return typeIs(got, "table") ? (got as ReadonlyArray<{ key: string; value: unknown }>) : [];
				},
			};
		}
	}
	const count = new PlayerCount({
		jobId: game.JobId,
		store,
		live: !opts.studio && game.JobId !== "",
		lobby: opts.lobby,
		place: opts.place,
		players: () => Players.GetPlayers().size(),
		clock: () => os.clock(),
		now: () => os.time(),
		show: totals => {
			pcall(() => {
				Workspace.SetAttribute(PLAYERS_TOTAL_ATTRIBUTE, totals.total);
				Workspace.SetAttribute(PLAYERS_LOBBY_ATTRIBUTE, totals.lobby);
				Workspace.SetAttribute(PLAYERS_PUBLIC_ATTRIBUTE, totals.public);
				Workspace.SetAttribute(PLAYERS_PRIVATE_ATTRIBUTE, totals.private);
			});
		},
		warn: opts.warn,
	});
	let closing = false;
	game.BindToClose(() => {
		closing = true;
		count.withdraw();
	});
	task.spawn(() => {
		while (!closing) {
			const [ok, err] = pcall(() => count.tick());
			if (!ok) opts.warn("the player count tick failed", tostring(err));
			task.wait(TICK_S);
		}
	});
	return count;
}
