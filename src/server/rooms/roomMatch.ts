/*
 * A room's MATCH server (docs/ROOMS.md §5): the reserved server the room's decider reserved at zero. SERVER ONLY; pure
 * -- the store, the clocks, the kick and the teleport home are ports (server/rooms/roomsHost.ts plugs them in).
 *
 * HOW IT KNOWS ITSELF. A reserved server boots as `solo` (server/match/matchHost.ts: PrivateServerId set, owner 0) and
 * becomes `room` only on the room's own word, read from the MemoryStore -- never on the ticket (TeleportData passes
 * through the client, §7.4): at reserve time the decider stored, BEFORE anybody could be sent here, `m_<psid>` = the
 * room's id, where psid is ReserveServerAsync's second value, the reserved server's PrivateServerId; the record itself
 * carries the same psid. This server reads `m_<game.PrivateServerId>`, then the record, and is a room's match only if the
 * record is "starting"/"started" AND names THIS PrivateServerId. A Play solo town has no such entry; a ticket forged to
 * name a room changes nothing. (The access code is not what links them: the destination cannot read it. Its
 * PrivateServerId it can, and ReserveServerAsync hands it to the origin.) If the store cannot be read after
 * RESOLVE_TRIES, the server stays `solo` -- the pre-rooms behaviour: only teleported members are here anyway (the access
 * code never left the servers), but the day is the first loader's life day and nobody gets the room's new life.
 *
 * WHO IS IN. Only the room's members (the record's list, read once here): anybody else is kicked with "This match is for
 * a private group". Capacity = the members; a member who dropped may come back (the lobby finds the way through
 * `u_<userId>`); nobody else, ever -- no late join (§8.2).
 *
 * THE START (MP-34). The match does not begin member by member: from the moment the room is known, the server waits
 * for every member's client to say it has loaded (`ready`, the Match remote), at most GATHER_WAIT_S -- a member who
 * never arrives does not hold the others --, then counts MATCH_COUNTDOWN_S down. Until then nobody enters the town
 * (`gathering`, server/match/matchHost.ts `admits`). The state goes out as one Workspace attribute
 * (shared/match/matchWire.ts MATCH_START_ATTRIBUTE) with server times, so every client shows the same clock. Once
 * started, it stays started: a late or returning member goes straight in. A room of ONE never gets here: it takes the
 * Play solo route to a town of its own (server/rooms/roomLobby.ts `solo`), where there is nobody to wait for and nothing
 * to hold -- the server only says "solo", and the client counts down by itself.
 *
 * THE TOWN. New, DAY 1 (server/match/matchHost.ts settles it on day 1 for a room), and each member's first load here is
 * a NEW LIFE (New game: level, skills, coins and packs stay; §8.1) -- `arrivalLife`, asked by server/net/mpHost.ts
 * `adopt` before the LoadAck shows the save.
 *
 * THE END. When the town falls (MP-22: everybody dead, the host builds a new town) the room is over: every member is
 * told ("left", "ended"), the record ends, and RETURN_S later each is sent back to the public game (TeleportAsync to
 * this place, no reservation) after the save is written with its lock kept. One new room needs a new Create. A solo
 * or private server's town that falls sends everybody home the same way (`townFell`, the owner's order of 2026-12-18:
 * the public lobby, where the rooms are made, never a new town to restart in).
 */
import { PlayerSaveData, SAVE_LIMITS } from "shared/game/save";
import { GATHER_WAIT_S, HOME_TRIP_S, MATCH_COUNTDOWN_S, MatchStart, writeMatchStart } from "shared/match/matchWire";
import { PLAYER_RADIUS } from "shared/game/physics";
import type { WorldData } from "shared/game/world";
import { TripAudit } from "../match/rules";
import { SPAWN_RELAXED_ZOMBIE, findSpawnPoint, spawnPointOk } from "../sim/players";
import { startLife } from "../save/stats";
import { RoomRecord, RoomsNotice, endChange, readRoomTicket } from "./roomLogic";
import type { RoomStore } from "./roomStore";

/** reads of the room's record at boot, and the waits between them (s) */
export const RESOLVE_TRIES = 3;
export const RESOLVE_WAITS = [1, 2];
/** a member's first load waits at most this long for the room check (it takes a MemoryStore read or two) (s) */
export const ARRIVAL_WAIT_S = 10;
/** the record (and the members' way back) is renewed this often while the match runs (s) */
export const MATCH_RENEW_S = 60;
export const USER_RENEW_S = 300;
/**
 * The town fell: everybody is sent home this long after (the end of the world is told first) (s). 3 since the owner's
 * order of 2026-12-18 ("direcionar os jogadores diretamente pro servidor publico de lobby automaticamente"): the
 * fallen are not left standing in a town they are about to leave (MP-22)
 */
export const RETURN_S = HOME_TRIP_S;
/** a trip home that throws is tried this many times, a second apart */
export const HOME_TRIES = 3;
/** what a stranger is told (shown by the Roblox kick screen; game texts are English) */
export const STRANGER_MESSAGE = "This match is for a private group";
/**
 * THE GATHERING: a room arrives TOGETHER (the owner's order, 2026-12-10). The first member's fresh body takes ONE safe
 * spawn point for the whole roster (`findSpawnPoint` with no ally: a street near the centre, ≥ 900 u from any zombie,
 * MP-04), and every other member's first body goes beside it, on rings RALLY_SPACING apart (six to a ring: no two
 * bodies overlap) -- instead of each one's own safe spawn. Only within RALLY_WINDOW_S of the first entry: a member
 * whose first entry comes later, or who comes back after a drop, enters by the usual rule (§7.1: near a standing ally).
 */
export const RALLY_SPACING = PLAYER_RADIUS * 2 + 12;
export const RALLY_PER_RING = 6;
export const RALLY_WINDOW_S = 180;

export interface RoomMatchHost {
	/** this server is a reserved one (DataModel: PrivateServerId set, owner 0, not Studio) */
	reserved: boolean;
	/** game.PrivateServerId */
	psid: string;
	placeId: number;
	/** undefined: no MemoryStore */
	store: RoomStore | undefined;
	clock: () => number;
	delay: (seconds: number, fn: () => void) => void;
	/** task.wait (it yields in the game; a test's advances its clock) */
	wait: (seconds: number) => void;
	/** Workspace:GetServerTimeNow(), the clock the clients share */
	serverTime: () => number;
	/** the match start's state for the clients (MATCH_START_ATTRIBUTE); undefined takes it away */
	publish: (value: string | undefined) => void;
	players: () => Array<Player>;
	kick: (player: Player, message: string) => void;
	/** Player:GetJoinData() (only to log an arrival) */
	joinData: (player: Player) => unknown;
	/** the seed of the town the server runs now (server/net/mpHost.ts `seed`): a new one means the town fell */
	townSeed: () => number | undefined;
	/** the world's day now */
	worldDay: () => number | undefined;
	/** the town the server runs now (server/net/mpHost.ts `world`), for the gathering's spawn point */
	world: () => WorldData | undefined;
	/** the live zombies (the spawn keeps clear of them, MP-04) */
	zombies: () => ReadonlyArray<{ x: number; y: number }>;
	/** banks the body and writes the save, keeping the lock (before the trip home) */
	prepare: (player: Player) => void;
	/** TeleportAsync(game.PlaceId, {player}) with no reservation: the public game */
	home: (player: Player) => { ok: true } | { ok: false; err: string };
	notify: (player: Player, notice: RoomsNotice) => void;
	/** analytics' MatchEnded, once per member here when the town falls */
	ended: (player: Player, members: number, day: number) => void;
	audit: TripAudit;
	warn: (what: string, detail: string) => void;
}

export class RoomMatch {
	private readonly host: RoomMatchHost;
	private answer: "room" | "solo" | undefined;
	private room?: RoomRecord;
	private readonly members = new Set<number>();
	private readonly granted = new Set<number>();
	/** members whose first body already entered (a later fresh body is a return: near an ally, §7.1) */
	private readonly entered = new Set<number>();
	/** the gathering's one spawn point, when it was taken, and how many spots beside it are taken */
	private rally?: { x: number; y: number };
	private rallyAt = 0;
	private rallyNext = 0;
	private readonly looked = new Set<Player>();
	private seed: number | undefined;
	private renewAt = -math.huge;
	private userAt = -math.huge;
	private over = false;
	/** MP-34: where the start stands; undefined until this server is known to be a room's match */
	private phase?: "wait" | "count" | "go";
	/** members whose client has loaded and is on this server */
	private readonly loaded = new Set<number>();
	/** GetServerTimeNow() when the wait gives up, then when the countdown ends */
	private startAt = 0;
	/** a solo or private server's town fell and everybody is on the way home (`townFell`) */
	private homeBound = false;
	/** strangers kicked, since boot */
	strangers = 0;

	constructor(host: RoomMatchHost) {
		this.host = host;
		// not a reserved server, or no store to ask: a solo town (or not a town of anybody's) at once
		if (!host.reserved) {
			this.answer = "solo";
		} else if (host.store === undefined || host.psid === "") {
			this.answer = "solo";
			this.publishPhase("solo");
		} else {
			// a reserved server still to be told: a survivor arriving waits for the answer, not on the title screen
			this.publishPhase("check");
		}
	}

	/** "room", "solo", or undefined while the record is being read */
	/** a room's match: its room's kind (public, friends or private), for the game's player count (MP-30) */
	roomKind(): RoomRecord["kind"] | undefined {
		return this.answer === "room" ? this.room?.kind : undefined;
	}

	kind(): "room" | "solo" | undefined {
		return this.answer;
	}

	/** the room this server runs (undefined: not a room's match) */
	record(): RoomRecord | undefined {
		return this.room;
	}

	isMember(userId: number): boolean {
		return this.members.has(userId);
	}

	/** reads who this server is (it yields): once, at boot, in its own thread */
	resolve(): void {
		const h = this.host;
		if (this.answer !== undefined) return;
		const store = h.store!;
		for (let attempt = 1; attempt <= RESOLVE_TRIES; attempt++) {
			const found = store.matchOf(h.psid);
			if (found.ok) {
				if (found.value === undefined) {
					this.settle("solo", "no room names this server");
					return;
				}
				const read = store.read(found.value);
				if (read.ok) {
					const rec = read.value;
					if (
						rec !== undefined &&
						(rec.state === "starting" || rec.state === "started") &&
						rec.psid === h.psid
					) {
						this.room = rec;
						for (const m of rec.members) this.members.add(m.id);
						this.seed = h.townSeed();
						this.settle("room", `${rec.id} ${rec.members.size()} members`);
						return;
					}
					this.settle("solo", rec === undefined ? "the room is gone" : "the room does not name this server");
					return;
				}
			}
			if (attempt < RESOLVE_TRIES) h.wait(RESOLVE_WAITS[attempt - 1] ?? 2);
		}
		h.warn("a reserved server could not read whether a room started it", "stays a solo town");
		this.settle("solo", "the store could not be read");
	}

	private settle(answer: "room" | "solo", detail: string): void {
		this.answer = answer;
		this.host.audit.add({ t: this.host.clock(), userId: 0, route: "room", what: `match ${answer}`, detail });
		if (answer === "room") {
			this.strangerSweep();
			this.gather();
		} else {
			this.publishPhase("solo");
		}
	}

	/** is the room's match still waiting or counting down? (nobody enters the town meanwhile) */
	gathering(): boolean {
		return this.answer === "room" && this.phase !== "go";
	}

	/** `player`'s client has loaded and waits for the start (the Match remote's "ready"; before the room is known too) */
	ready(player: Player): void {
		this.loaded.add(player.UserId);
		this.evaluate();
	}

	/** the room is known: wait for its members, at most GATHER_WAIT_S */
	private gather(): void {
		this.phase = "wait";
		this.startAt = this.host.serverTime() + GATHER_WAIT_S;
		this.host.delay(GATHER_WAIT_S, () => this.countDown("the wait ran out"));
		this.evaluate();
	}

	/** members here with a loaded client */
	private readyHere(): number {
		let n = 0;
		for (const p of this.host.players()) {
			if (this.members.has(p.UserId) && this.loaded.has(p.UserId)) n += 1;
		}
		return n;
	}

	/** while waiting: everybody here starts the countdown, else the clients hear how many are */
	private evaluate(): void {
		if (this.phase !== "wait") return;
		if (this.readyHere() >= this.members.size()) this.countDown("every member is here");
		else this.publishStart();
	}

	private countDown(why: string): void {
		if (this.phase !== "wait" || this.over) return;
		const h = this.host;
		this.phase = "count";
		this.startAt = h.serverTime() + MATCH_COUNTDOWN_S;
		h.audit.add({
			t: h.clock(),
			userId: 0,
			route: "room",
			what: "countdown",
			detail: `${this.room!.id} ${this.readyHere()}/${this.members.size()} (${why})`,
		});
		this.publishStart();
		h.delay(MATCH_COUNTDOWN_S, () => {
			this.phase = "go";
			h.audit.add({ t: h.clock(), userId: 0, route: "room", what: "match go", detail: this.room!.id });
			this.publishStart();
		});
	}

	/** a state with nothing to count */
	private publishPhase(phase: "check" | "solo"): void {
		this.host.publish(writeMatchStart({ phase, ready: 0, members: 0, at: 0 }));
	}

	private publishStart(): void {
		if (this.phase === undefined) return;
		const s: MatchStart = {
			phase: this.phase,
			ready: this.readyHere(),
			members: this.members.size(),
			at: this.startAt,
		};
		this.host.publish(writeMatchStart(s));
	}

	/**
	 * server/net/mpHost.ts `adopt`, before the LoadAck: a member's FIRST load here is a new life (New game; §8.1). It
	 * waits (bounded) for the room check, so the first save the client sees is already the right one. True when it
	 * changed the save.
	 */
	arrivalLife(player: Player, save: PlayerSaveData): boolean {
		const h = this.host;
		const t0 = h.clock();
		while (this.answer === undefined && h.clock() - t0 < ARRIVAL_WAIT_S) h.wait(0.25);
		if (this.answer !== "room" || !this.members.has(player.UserId) || this.granted.has(player.UserId)) return false;
		this.granted.add(player.UserId);
		startLife(save);
		save.runRev = math.min(save.runRev + 1, SAVE_LIMITS.COUNTER_MAX);
		h.audit.add({ t: h.clock(), userId: player.UserId, route: "room", what: "new life", detail: this.room!.id });
		return true;
	}

	/** a player arrived: a stranger is sent away (once the room is known; until then `tick` looks again) */
	playerAdded(player: Player): void {
		if (this.answer === "room") this.look(player);
	}

	private strangerSweep(): void {
		for (const p of this.host.players()) this.look(p);
	}

	private look(player: Player): void {
		if (this.looked.has(player)) return;
		this.looked.add(player);
		const h = this.host;
		const room = this.room!;
		if (!this.members.has(player.UserId)) {
			this.strangers += 1;
			h.audit.add({ t: h.clock(), userId: player.UserId, route: "room", what: "stranger", detail: room.id });
			h.kick(player, STRANGER_MESSAGE);
			return;
		}
		const ticket = readRoomTicket(h.joinData(player), h.placeId);
		const ok = ticket !== undefined && ticket.room === room.id;
		h.audit.add({
			t: h.clock(),
			userId: player.UserId,
			route: "room",
			what: ok ? "arrived" : "ticket",
			detail: ok ? room.id : `${room.id} ${ticket === undefined ? "none" : "another room"}`,
		});
	}

	/** the spot `k` of the gathering: 0 is the point itself, then rings of RALLY_PER_RING, RALLY_SPACING apart */
	static rallySpot(rally: { x: number; y: number }, k: number): { x: number; y: number } {
		if (k <= 0) return { x: rally.x, y: rally.y };
		const ring = 1 + math.floor((k - 1) / RALLY_PER_RING);
		const angle =
			(((k - 1) % RALLY_PER_RING) / RALLY_PER_RING) * 2 * math.pi + (ring - 1) * (math.pi / RALLY_PER_RING);
		const r = RALLY_SPACING * ring;
		return { x: rally.x + math.cos(angle) * r, y: rally.y + math.sin(angle) * r };
	}

	/**
	 * server/sim/life.ts `spawnFor`: where a member's FRESH body enters -- beside the gathering's one spawn point, for
	 * the first body of each member within RALLY_WINDOW_S; undefined (the usual safe spawn, near a standing ally) for
	 * anybody else, a member's return, or a gathering with no free spot left beside it.
	 */
	spawnFor(userId: number): { x: number; y: number } | undefined {
		const h = this.host;
		if (this.answer !== "room" || !this.members.has(userId) || this.entered.has(userId)) return undefined;
		this.entered.add(userId);
		const world = h.world();
		if (world === undefined) return undefined;
		const zombies = h.zombies();
		if (this.rally === undefined) {
			const p = findSpawnPoint(world, { zombies });
			this.rally = { x: p.x, y: p.y };
			this.rallyAt = h.clock();
			h.audit.add({
				t: h.clock(),
				userId,
				route: "room",
				what: "gathering",
				detail: `${this.room!.id} at ${math.floor(p.x)},${math.floor(p.y)}`,
			});
		} else if (h.clock() - this.rallyAt > RALLY_WINDOW_S) {
			return undefined;
		}
		const rally = this.rally;
		// the first free spot beside the point that is free ground away from the horde (relaxed: allies stand there)
		for (let tries = 0; tries < RALLY_PER_RING * 4; tries++) {
			const k = this.rallyNext;
			this.rallyNext += 1;
			const spot = RoomMatch.rallySpot(rally, k);
			if (spawnPointOk(world, spot.x, spot.y, zombies, SPAWN_RELAXED_ZOMBIE)) return spot;
		}
		return undefined;
	}

	/** the gathering's point (tests): undefined until the first member's body entered */
	rallyPoint(): { x: number; y: number } | undefined {
		return this.rally;
	}

	playerLeft(player: Player): void {
		this.looked.delete(player);
		// a member who drops while the others wait is waited for again (their new client says "ready" itself)
		if (this.loaded.delete(player.UserId) && this.phase === "wait") this.publishStart();
	}

	/** every second: strangers, the record kept alive, and the town's fall */
	tick(): void {
		if (this.answer !== "room" || this.over) return;
		const h = this.host;
		const store = h.store!;
		const room = this.room!;
		this.strangerSweep();
		const clock = h.clock();
		if (clock - this.renewAt >= MATCH_RENEW_S) {
			this.renewAt = clock;
			// an UpdateAsync that keeps the record as it is renews its TTL: the lobbies still read the access code from it
			// for a member's Try again or way back
			store.change(room.id, old =>
				old !== undefined && old.state !== "ended" ? { next: old, out: true } : { out: false },
			);
			if (room.psid !== undefined) store.setMatch(room.psid, room.id);
		}
		if (clock - this.userAt >= USER_RENEW_S) {
			this.userAt = clock;
			for (const id of this.members) store.setUser(id, room.id);
		}
		const seed = h.townSeed();
		if (this.seed !== undefined && seed !== undefined && seed !== this.seed) this.end();
	}

	/** the town fell (MP-22): the room is over, and every member goes back to the public game */
	private end(): void {
		const h = this.host;
		const store = h.store!;
		const room = this.room!;
		this.over = true;
		const day = math.max(1, math.floor(h.worldDay() ?? 1));
		store.change(room.id, old => endChange(old, "ended"));
		if (room.psid !== undefined) store.freeMatch(room.psid);
		for (const id of this.members) store.freeUser(id);
		const here = h.players();
		h.audit.add({ t: h.clock(), userId: 0, route: "room", what: "ended", detail: `${room.id} day ${day}` });
		for (const p of here) {
			h.ended(p, this.members.size(), day);
			h.notify(p, { k: "left", why: "ended" });
		}
		h.delay(RETURN_S, () => {
			for (const p of h.players()) this.sendHome(p, 1);
		});
	}

	/**
	 * A solo or private server's town fell (MP-22; server/main.server.ts `onWorldWiped`, never a keeper's restart): no
	 * new town to play on -- everybody goes back to the public lobby, as a room's members do (`end`). Once per server.
	 */
	townFell(): void {
		if (this.answer === "room" || this.homeBound) return;
		this.homeBound = true;
		const h = this.host;
		h.audit.add({ t: h.clock(), userId: 0, route: "room", what: "ended", detail: "the town fell: everybody home" });
		h.delay(RETURN_S, () => {
			for (const p of h.players()) this.sendHome(p, 1);
		});
	}

	private sendHome(player: Player, attempt: number): void {
		const h = this.host;
		if (attempt === 1) {
			const [ok, err] = pcall(() => h.prepare(player));
			if (!ok) h.warn("a save before a room's trip home failed", tostring(err));
		}
		const res = h.home(player);
		if (res.ok) {
			h.audit.add({
				t: h.clock(),
				userId: player.UserId,
				route: "room",
				what: "home",
				detail: `attempt ${attempt}`,
			});
			h.notify(player, { k: "go", s: "going" });
			return;
		}
		if (attempt < HOME_TRIES) {
			h.delay(1, () => this.sendHome(player, attempt + 1));
			return;
		}
		// they stay here, in the town that rose, and may play on or leave: nobody is stranded without a world
		h.warn("a room's trip home failed", res.err);
		h.notify(player, { k: "go", s: "failed", why: "teleport" });
	}
}
