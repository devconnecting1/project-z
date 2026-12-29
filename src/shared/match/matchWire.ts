/*
 * Where a survivor plays (docs/MULTIPLAYER.md §7.4, docs/DESIGN_RULES.md MP-25): the server kind, and the one remote
 * that moves a survivor to a town of their own. Shared by server/match/* and client/net/matchClient.ts; pure.
 *
 *   Match  RemoteEvent in ReplicatedStorage/Net
 *     C→S  { k: "solo" }                     Play solo (the Survivor screen): a town of my own
 *          { k: "offer", yes: boolean }       the answer to the server's fresh-town offer (P0-1)
 *     S→C  { k: "offer", worldDay, bestDay }  "This town is on Day N": the lobby card
 *          { k: "trip", s, why? }             where the trip stands: start, going, retry, failed
 *          { k: "refused", why }              why the request was not even started
 *
 * What the client may say is THREE things, two of them a yes/no: it never names a place, a server, an access code, a
 * day or a seed -- the server picks the place (its own), reserves the server itself and keeps the access code to itself (MP-00).
 * A message that is not exactly one of those shapes is dropped and counted (server/match/matchHost.ts).
 */

/** the remote, inside the Net folder of shared/net/net.ts */
export const REMOTE_MATCH = "Match";

/**
 * The kind of server this is, read ONCE at boot from DataModel.PrivateServerId / PrivateServerOwnerId (the engine
 * reference, "Detecting Server Type"): the kind of a server never changes while it exists (MP-20).
 *   public   matchmaking fills it (PrivateServerId "")
 *   solo     a reserved server: only a teleport with its access code gets in -- Play solo, the fresh-town offer
 *   private  a private (VIP) server: PrivateServerOwnerId is the owner's UserId
 *   studio   a Studio playtest (PrivateServerId "" like a public one, and no TeleportService there)
 *   room     a reserved server a ROOM started (docs/ROOMS.md, server/rooms/roomMatch.ts): never read from DataModel --
 *            a reserved server boots as `solo` and becomes `room` only once the room's own record in the MemoryStore
 *            names THIS server (its PrivateServerId), before anybody is let into the town
 */
export type ServerKind = "public" | "solo" | "private" | "studio" | "room";
export const SERVER_KINDS: ReadonlyArray<ServerKind> = ["public", "solo", "private", "studio", "room"];

/** the Workspace attribute the server publishes its kind under, for the lobby (it replicates on its own) */
export const SERVER_KIND_ATTRIBUTE = "pz_server_kind";

export function serverKindOf(privateServerId: string, privateServerOwnerId: number, studio: boolean): ServerKind {
	if (studio) return "studio";
	if (privateServerId === "") return "public";
	return privateServerOwnerId !== 0 ? "private" : "solo";
}

/** the attribute's value as a kind (anything else -- an older server, no attribute -- is undefined) */
export function readServerKind(v: unknown): ServerKind | undefined {
	if (!typeIs(v, "string")) return undefined;
	for (const k of SERVER_KINDS) if (k === v) return k;
	return undefined;
}

/**
 * Play solo is offered from every server but a solo town itself (you are already alone there) and a room's match (the
 * group's town: it ends with the room, docs/ROOMS.md §5). In Studio the button
 * is there too: pressing it explains that Studio cannot teleport (the engine: TeleportService does not run in a
 * playtest), instead of the button silently missing.
 */
export function playSoloFrom(kind: ServerKind | undefined): boolean {
	return kind === "public" || kind === "private" || kind === "studio";
}

/**
 * A city is entered on this server (docs/ROOMS.md §8 decision 3, the owner's rule of 16 Dec 2026): everywhere but the
 * public server, which is only a meeting point where groups form. Unknown (offline, an older server): yes.
 */
export function cityFrom(kind: ServerKind | undefined): boolean {
	return kind !== "public";
}

/**
 * Rooms are offered on this server's Survivor screen: the meeting point, a private server and Studio (where the window
 * explains what a playtest cannot do) -- never a solo town nor a room's match, which are a town already.
 */
export function roomsFrom(kind: ServerKind | undefined): boolean {
	return kind === "public" || kind === "private" || kind === "studio";
}

/**
 * MP-22 (the owner's order of 2026-12-18): when this server's town falls, everybody goes back to the public lobby to
 * make a room -- a room's match, a solo town, a private server's -- instead of a new town to restart in. Studio and
 * the public meeting point (which has no town) keep the new town.
 */
export function fallSendsHome(kind: ServerKind | undefined): boolean {
	return kind === "room" || kind === "solo" || kind === "private";
}

/**
 * MP-22 (the owner, 2026-12-19: "Diminui pra voltar ao Lobby pra 10 segundos"): where the fall sends everybody home,
 * the last survivor's fall is LOBBY_RETURN_S from the trip -- the falling card's "Back to the lobby in" counts it. It is
 * the server's decision window (server/sim/life.ts `HOME_WIPE_DECISION_S`, for a Rebirth) and then HOME_TRIP_S for
 * the save before the teleport (server/rooms/roomMatch.ts RETURN_S).
 */
export const LOBBY_RETURN_S = 10;
/** the seconds between the town's end and the teleport home (the save is written in between) */
export const HOME_TRIP_S = 3;

// ---------------------------------------------------------------- a room's match: who has arrived, then the start

/**
 * MP-34 (the owner, 2026-12-28: "é pra aparecer aguardando jogadores (se todos estao no servidor) e começar a
 * contagem regressiva ... se o jogador estiver Solo, irá aparecer apenas contagem regressiva"): the Workspace attribute
 * a reserved server publishes while a room's match gathers. A survivor arriving reads it instead of the title screen.
 *   "check"                            the server does not know yet whether a room started it
 *   "wait:<ready>:<members>:<at>"      waiting for the members; at `at` (GetServerTimeNow) it stops waiting
 *   "count:<ready>:<members>:<at>"     the countdown; the match starts at `at`
 *   "go"                               the match started: straight into the town (a late or returning member too)
 *   "solo"                             a town of one's own, where a room of one goes (the Play solo route): nobody to
 *                                      wait for, the client counts MATCH_COUNTDOWN_S down by itself and enters
 * No attribute: a server nobody arrives to from a room (public, private, Studio): the title screen, as always.
 */
export const MATCH_START_ATTRIBUTE = "pz_match_start";

/**
 * How long a room's match waits for a member who has not arrived, from the moment the server knows its room (s): the
 * same as the trip's own give-up (server/match/travel.ts ARRIVE_TIMEOUT_S). Then it starts with who is there.
 */
export const GATHER_WAIT_S = 45;
/** the countdown before a room's match starts (s) */
export const MATCH_COUNTDOWN_S = 5;

export type MatchStartPhase = "check" | "wait" | "count" | "go" | "solo";

export interface MatchStart {
	phase: MatchStartPhase;
	/** members whose client is loaded and here */
	ready: number;
	/** members of the room */
	members: number;
	/** GetServerTimeNow() when the wait gives up ("wait") or the match starts ("count"); 0 otherwise */
	at: number;
}

export function writeMatchStart(s: MatchStart): string {
	if (s.phase === "check" || s.phase === "go" || s.phase === "solo") return s.phase;
	return `${s.phase}:${s.ready}:${s.members}:${s.at}`;
}

/** the attribute as the client reads it; anything else (no attribute, a shape it does not know) is undefined */
export function readMatchStart(v: unknown): MatchStart | undefined {
	if (!typeIs(v, "string")) return undefined;
	if (v === "check" || v === "go" || v === "solo") return { phase: v, ready: 0, members: 0, at: 0 };
	const parts = v.split(":");
	if (parts.size() !== 4) return undefined;
	const phase = parts[0];
	if (phase !== "wait" && phase !== "count") return undefined;
	const ready = tonumber(parts[1]);
	const members = tonumber(parts[2]);
	const at = tonumber(parts[3]);
	if (ready === undefined || members === undefined || at === undefined) return undefined;
	return { phase, ready, members, at };
}

// ---------------------------------------------------------------- C→S

export type MatchRequest = { k: "solo" } | { k: "offer"; yes: boolean } | { k: "ready" };

/** the only three shapes the server reads; anything else is undefined (dropped and counted) */
export function readMatchRequest(raw: unknown): MatchRequest | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	if (t.k === "solo") return { k: "solo" };
	if (t.k === "ready") return { k: "ready" };
	if (t.k === "offer" && typeIs(t.yes, "boolean")) return { k: "offer", yes: t.yes };
	return undefined;
}

// ---------------------------------------------------------------- S→C

/** why a trip ended without the player leaving (the lobby's words: client/net/matchClient.ts) */
export type TripFailure = "reserve" | "teleport" | "full" | "flooded" | "denied" | "timeout" | "cancelled";
export const TRIP_FAILURES: ReadonlyArray<TripFailure> = [
	"reserve",
	"teleport",
	"full",
	"flooded",
	"denied",
	"timeout",
	"cancelled",
];

/**
 * Why a request was not started at all. `danger`: this server keeps the survivor's LIVING body where they left the
 * city, and that spot is not safe -- a zombie within the safe-spawn radius, or a hit taken moments before leaving
 * (server/net/mpHost.ts `keptInDanger`). A trip then would be a free, instant escape from a fight (review H1).
 */
export type TripRefusal =
	| "studio"
	| "unavailable"
	| "rate"
	| "busy"
	| "dead"
	| "danger"
	| "inWorld"
	| "solo"
	| "loading"
	| "noOffer"
	| "joining";
export const TRIP_REFUSALS: ReadonlyArray<TripRefusal> = [
	"studio",
	"unavailable",
	"rate",
	"busy",
	"dead",
	"danger",
	"inWorld",
	"solo",
	"loading",
	"noOffer",
	// a join from the lobby's Servers list is in flight (MP-26, server/match/serverList.ts): one teleport at a time
	"joining",
];

export type TripStage = "start" | "going" | "retry" | "failed";
const TRIP_STAGES: ReadonlyArray<TripStage> = ["start", "going", "retry", "failed"];

export type MatchNotice =
	| { k: "offer"; worldDay: number; bestDay: number }
	| { k: "trip"; s: TripStage; why?: TripFailure }
	| { k: "refused"; why: TripRefusal };

function oneOf<T extends string>(v: unknown, set: ReadonlyArray<T>): T | undefined {
	if (!typeIs(v, "string")) return undefined;
	for (const s of set) if (s === v) return s;
	return undefined;
}

function wholeDay(v: unknown): number | undefined {
	return typeIs(v, "number") && v === v && v % 1 === 0 && v >= 1 && v <= 65535 ? v : undefined;
}

/** the client's reading of a server notice (the server is trusted, but a shape it does not know is ignored) */
export function readMatchNotice(raw: unknown): MatchNotice | undefined {
	if (!typeIs(raw, "table")) return undefined;
	const t = raw as Record<string, unknown>;
	if (t.k === "offer") {
		const worldDay = wholeDay(t.worldDay);
		const bestDay = wholeDay(t.bestDay);
		return worldDay !== undefined && bestDay !== undefined ? { k: "offer", worldDay, bestDay } : undefined;
	}
	if (t.k === "trip") {
		const s = oneOf(t.s, TRIP_STAGES);
		if (s === undefined) return undefined;
		const why = oneOf(t.why, TRIP_FAILURES);
		return why !== undefined ? { k: "trip", s, why } : { k: "trip", s };
	}
	if (t.k === "refused") {
		const why = oneOf(t.why, TRIP_REFUSALS);
		return why !== undefined ? { k: "refused", why } : undefined;
	}
	return undefined;
}
