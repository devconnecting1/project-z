/*
 * The game's player count, every server at once (the owner, 2026-12-18: "No lobby de servidores públicos deveria
 * mostrar os jogadores globais jogando o jogo (jogadores no lobby, nos rooms públicos e privados)"; DESIGN_RULES
 * MP-30). Shared: what a server publishes, how a lobby adds the entries up, and the Workspace attributes the clients
 * read. server/match/playerCount.ts publishes and reads; client/ui/rooms.ts shows it.
 *
 * Nothing here is a player's data: an entry is a server's headcount and the kind of place it is, never a name or a
 * UserId.
 */

/** where a server's players are: a public lobby, a public room's town, or a private place (a friends or private room, a town of your own, a private server) */
export type PlayerPlace = "lobby" | "public" | "private";

export const PLAYER_PLACES: ReadonlyArray<PlayerPlace> = ["lobby", "public", "private"];

/** one server's entry in the shared map */
export interface PlayerEntry {
	/** players on that server now */
	n: number;
	/** what kind of place it is */
	p: PlayerPlace;
	/** when it was written (os.time()) */
	t: number;
}

/** the totals a lobby shows */
export interface PlayerTotals {
	total: number;
	lobby: number;
	public: number;
	private: number;
}

/** the Workspace attributes a lobby server writes its totals to (they replicate to every client on their own) */
export const PLAYERS_TOTAL_ATTRIBUTE = "pz_players_total";
export const PLAYERS_LOBBY_ATTRIBUTE = "pz_players_lobby";
export const PLAYERS_PUBLIC_ATTRIBUTE = "pz_players_public";
export const PLAYERS_PRIVATE_ATTRIBUTE = "pz_players_private";

/** a server's own headcount is never more than this (a Roblox server's ceiling, with room to spare) */
export const ENTRY_N_MAX = 200;

/** an entry read back from the map, or undefined when it is not one (another build's, a broken write) */
export function readPlayerEntry(v: unknown): PlayerEntry | undefined {
	if (!typeIs(v, "table")) return undefined;
	const e = v as { n?: unknown; p?: unknown; t?: unknown };
	if (!typeIs(e.n, "number") || !typeIs(e.t, "number") || !typeIs(e.p, "string")) return undefined;
	if (e.n !== e.n || e.n < 0 || e.n > ENTRY_N_MAX || e.n % 1 !== 0) return undefined;
	const p = e.p as PlayerPlace;
	if (!PLAYER_PLACES.includes(p)) return undefined;
	return { n: e.n, p, t: e.t };
}

/**
 * The totals of the entries read (any shape: each is checked), leaving out the ones older than `staleS` against
 * `now`. `here` is this server's own count, taken live in place of its entry (written up to a publish ago) under the
 * key `selfKey`.
 */
export function sumPlayers(
	entries: ReadonlyArray<{ key: string; value: unknown }>,
	now: number,
	staleS: number,
	selfKey: string,
	here: { n: number; p: PlayerPlace },
): PlayerTotals {
	const out: PlayerTotals = { total: 0, lobby: 0, public: 0, private: 0 };
	const add = (n: number, p: PlayerPlace): void => {
		out.total += n;
		out[p] += n;
	};
	for (const item of entries) {
		if (item.key === selfKey) continue;
		const e = readPlayerEntry(item.value);
		if (e === undefined || now - e.t > staleS) continue;
		add(e.n, e.p);
	}
	add(math.clamp(math.floor(here.n), 0, ENTRY_N_MAX), here.p);
	return out;
}

/**
 * (MP-30, the owner 2026-12-21: the count beside the survivor's name, on every server) The key a public lobby writes
 * its totals under, next to the servers' entries: '~' sorts after every JobId, and its value is not a `PlayerEntry`,
 * so the lobbies' own sums skip it. A room's town or a private server reads this one key instead of every entry.
 */
export const TOTALS_KEY = "~totals";

/** totals read back from the shared key, or undefined when they are not (another build's, a broken write, stale) */
export function readSharedTotals(v: unknown, now: number, staleS: number): PlayerTotals | undefined {
	if (!typeIs(v, "table")) return undefined;
	const e = v as { total?: unknown; lobby?: unknown; public?: unknown; private?: unknown; t?: unknown };
	const n = (x: unknown): number | undefined =>
		typeIs(x, "number") && x === x && x >= 0 && x % 1 === 0 && x < 1e7 ? x : undefined;
	const total = n(e.total);
	const lobby = n(e.lobby);
	const pub = n(e.public);
	const priv = n(e.private);
	if (!typeIs(e.t, "number") || now - e.t > staleS) return undefined;
	if (total === undefined || lobby === undefined || pub === undefined || priv === undefined) return undefined;
	if (lobby + pub + priv !== total) return undefined;
	return { total, lobby, public: pub, private: priv };
}
