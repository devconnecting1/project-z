/*
 * Rooms on the Roblox side (docs/ROOMS.md, docs/MULTIPLAYER.md "Salas", DESIGN_RULES MP-27). SERVER ONLY: the one file
 * of server/rooms/ that touches Roblox -- MemoryStoreService (the records and the list), MessagingService (the bus
 * between servers), TeleportService, the Rooms remote, Player:IsFriendsWithAsync, Player:GetJoinData -- and hands every
 * decision to the pure modules beside it (roomLogic, roomStore, roomStart, roomLobby, roomMatch).
 *
 * server/main.server.ts starts it once, right after server/match/matchHost.ts (`startRooms`, one call), and lends it the
 * match host (its gates, its save-before-teleport, Play solo) and the MP host (a member's new life, the town's seed).
 * It plugs itself into both: the match host learns which players a room holds (nobody in a room enters the city or
 * takes another trip) and whether a reserved server is a room's match; the MP host asks it for a member's new life.
 *
 * Every Rooms message, in this order: read (`readRoomsRequest`: the only shapes there are), the connection's flood
 * accounting with it (§8.2: a malformed one counts as such), the player's bucket (REQ_BURST, REQ_PER_SECOND), then the
 * request in its own thread (it yields on the MemoryStore), one at a time per player. Every step is a `[PZ-ROOMS]` line
 * of the server log and a row of a ring of 100 (ids and fixed words; never a name, never a code).
 *
 * APIs (the engine reference via Context7 `/websites/create_roblox`, the typings of @rbxts/types):
 *   - MemoryStoreService:GetHashMap(name) -> MemoryStoreHashMap: GetAsync, SetAsync(key, value, expiration),
 *     UpdateAsync(key, transform, expiration) (the transform may run again on a conflict; nil cancels), RemoveAsync;
 *     GetSortedMap for the list (memory-stores/hash-map, sorted-map).
 *   - MessagingService:PublishAsync(topic, message) / SubscribeAsync(topic, callback({Data, Sent})): best effort, a
 *     message can be lost -- the rooms also poll (cross-server-messaging).
 *   - TeleportService:ReserveServerAsync(placeId) -> (accessCode, privateServerId); TeleportAsync with
 *     TeleportOptions.ReservedServerAccessCode; TeleportInitFailed; none of it runs in a Studio playtest.
 *   - Player:IsFriendsWithAsync(userId) (yields; IsFriendsWith is deprecated).
 *   - DataModel.PrivateServerId: on a reserved server, the same id ReserveServerAsync returned to the origin.
 */
import { GAME_NAME } from "shared/module";
import { langGet } from "shared/data/lang";
import { langTypeOfLocale } from "shared/data/rules";
import { MATCH_START_ATTRIBUTE } from "shared/match/matchWire";
import { NET_FOLDER } from "shared/net/net";
import { SAVE_VERSION } from "shared/game/save";
import { REMOTE_ROOMS, RoomTicket, readRoomsRequest } from "shared/rooms/roomWire";
import * as Analytics from "../analytics/events";
import type { MatchHost } from "../match/matchHost";
import { TripAudit, TripAuditRow } from "../match/rules";
import type { MpHost } from "../net/mpHost";
import { RequestBucket, RoomsNotice } from "./roomLogic";
import { RoomBusMessage, RoomLobby, ROOM_TICK_S } from "./roomLobby";
import { RoomMatch } from "./roomMatch";
import { HashPort, ROOMS_MAP, ROOMS_OPEN_MAP, RoomStore, SortedPort } from "./roomStore";
import type { RoomTeleportPort } from "./roomStart";

/** the MessagingService topic of the rooms (one subscription per server) */
export const ROOMS_TOPIC = "PZRooms";

export interface RoomsHostOptions {
	/** server/match/matchHost.ts: the gates, the save before a teleport, Play solo -- and where the rooms plug in */
	match: MatchHost;
	/** server/net/mpHost.ts (undefined with MP_PHASE 0): a member's new life, the town's seed and day */
	host: () => MpHost | undefined;
	/** §8.2: the connection's flood limits (server/main.server.ts `floodDrop`); true = drop the message */
	floodDrop: (player: Player, malformed: boolean) => boolean;
}

export interface RoomsHost {
	lobby: RoomLobby;
	match: RoomMatch;
	audit(): ReadonlyArray<TripAuditRow>;
	counters(): { malformed: number; dropped: number; published: number; publishFailed: number };
	stop(): void;
}

let active: RoomsHost | undefined;

/** the running rooms (the tests, the admin panel) */
export function activeRooms(): RoomsHost | undefined {
	return active;
}

/** ReserveServerAsync returns (accessCode, privateServerId); @rbxts/types says `unknown` */
interface ReserveCall {
	ReserveServerAsync(this: ReserveCall, placeId: number): LuaTuple<[string, string]>;
}

/** Player:IsFriendsWithAsync takes the other player's UserId (the engine reference); @rbxts/types now types it `User` */
interface FriendsCall {
	IsFriendsWithAsync(this: FriendsCall, userId: number): unknown;
}

function roomsRemote(): RemoteEvent {
	const ReplicatedStorage = game.GetService("ReplicatedStorage");
	let folder = ReplicatedStorage.FindFirstChild(NET_FOLDER);
	if (folder === undefined || !folder.IsA("Folder")) {
		if (folder !== undefined) folder.Destroy();
		const created = new Instance("Folder");
		created.Name = NET_FOLDER;
		created.Parent = ReplicatedStorage;
		folder = created;
	}
	const existing = folder.FindFirstChild(REMOTE_ROOMS);
	if (existing !== undefined && existing.IsA("RemoteEvent")) return existing;
	if (existing !== undefined) existing.Destroy();
	const remote = new Instance("RemoteEvent");
	remote.Name = REMOTE_ROOMS;
	remote.Parent = folder;
	return remote;
}

/** the two MemoryStore structures, or undefined when they cannot be had (each call is guarded by the store) */
function memoryStore(clock: () => number): RoomStore | undefined {
	const [ok, svc] = pcall(() => game.GetService("MemoryStoreService"));
	if (!ok || svc === undefined) return undefined;
	const [hashOk, hashMap] = pcall(() => svc.GetHashMap(ROOMS_MAP));
	if (!hashOk || hashMap === undefined) return undefined;
	const map = hashMap as MemoryStoreHashMap;
	const hash: HashPort = {
		get: key => map.GetAsync(key),
		set: (key, value, ttl) => {
			map.SetAsync(key, value, ttl);
		},
		update: (key, fn, ttl) => map.UpdateAsync(key, fn, ttl),
		remove: key => map.RemoveAsync(key),
	};
	let open: SortedPort | undefined;
	const [sortedOk, sortedMap] = pcall(() => svc.GetSortedMap(ROOMS_OPEN_MAP));
	if (sortedOk && sortedMap !== undefined) {
		const sorted = sortedMap as MemoryStoreSortedMap;
		open = {
			set: (key, value, ttl, sortKey) => {
				sorted.SetAsync(key, value, ttl, sortKey);
			},
			range: count => sorted.GetRangeAsync(Enum.SortDirection.Ascending, count),
			remove: key => sorted.RemoveAsync(key),
		};
	}
	return new RoomStore(hash, open, clock);
}

/** TeleportService behind the port a room's trips use */
function teleportPort(): { port: RoomTeleportPort; service: TeleportService } | undefined {
	const [ok, svc] = pcall(() => game.GetService("TeleportService"));
	if (!ok || svc === undefined) return undefined;
	const service = svc as TeleportService;
	const port: RoomTeleportPort = {
		reserve() {
			const [done, result] = pcall(() => {
				const [accessCode, serverId] = (service as unknown as ReserveCall).ReserveServerAsync(game.PlaceId);
				return { accessCode, serverId };
			});
			if (!done) return { ok: false, err: tostring(result) };
			const access = result.accessCode;
			const psid = result.serverId;
			if (!typeIs(access, "string") || access === "") return { ok: false, err: "no access code" };
			if (!typeIs(psid, "string") || psid === "") return { ok: false, err: "no private server id" };
			return { ok: true, access, psid };
		},
		teleport(player: Player, access: string, ticket: RoomTicket) {
			// BEM-04: a leave after this is the trip's, not a break taken (the BreakNudge's `Left - Unknown`)
			Analytics.teleporting(player);
			const [done, err] = pcall(() => {
				const options = new Instance("TeleportOptions");
				options.ReservedServerAccessCode = access;
				options.SetTeleportData(ticket);
				service.TeleportAsync(game.PlaceId, [player], options);
			});
			return done ? { ok: true } : { ok: false, err: tostring(err) };
		},
		home(player: Player) {
			Analytics.teleporting(player);
			const [done, err] = pcall(() => {
				service.TeleportAsync(game.PlaceId, [player]);
			});
			return done ? { ok: true } : { ok: false, err: tostring(err) };
		},
	};
	return { port, service };
}

export function startRooms(options: RoomsHostOptions): RoomsHost {
	const Players = game.GetService("Players");
	const RunService = game.GetService("RunService");
	const HttpService = game.GetService("HttpService");
	const Workspace = game.GetService("Workspace");
	const match = options.match;
	const studio = match.kind === "studio";
	const reserved = match.kind === "solo";
	const remote = roomsRemote();
	const audit = new TripAudit(line => print(line), "[PZ-ROOMS]");
	const bucket = new RequestBucket();
	const clock = () => os.clock();
	// Studio asks for no service at all: TeleportService does not run in a playtest, and its MemoryStore is not the
	// live game's (the refusal "studio" explains it)
	const store = studio ? undefined : memoryStore(clock);
	const tp = studio ? undefined : teleportPort();
	const [msgOk, msgSvc] = pcall(() => game.GetService("MessagingService"));
	const messaging = !studio && msgOk && msgSvc !== undefined ? (msgSvc as MessagingService) : undefined;
	let malformed = 0;
	const lastRate = new Map<Player, number>();

	const warnFixed = (what: string, detail: string): void => {
		// a fixed sentence for the Error Report, the detail in the log line after it (docs/ANALYTICS.md §10)
		warn(`[${GAME_NAME}] ${what}`);
		print(`[${GAME_NAME}] ${what}: ${detail}`);
	};
	const notify = (player: Player, notice: RoomsNotice): void => {
		if (player.Parent === undefined) return;
		pcall(() => remote.FireClient(player, notice));
	};

	const roomMatch = new RoomMatch({
		reserved,
		psid: game.PrivateServerId,
		placeId: game.PlaceId,
		store,
		clock,
		delay: (seconds, fn) => {
			task.delay(seconds, fn);
		},
		wait: seconds => {
			task.wait(seconds);
		},
		serverTime: () => Workspace.GetServerTimeNow(),
		publish: value => {
			pcall(() => Workspace.SetAttribute(MATCH_START_ATTRIBUTE, value));
		},
		players: () => Players.GetPlayers(),
		// the stranger's message in their account's language (lang.ts), like every kick of this game
		kick: (player, message) => {
			pcall(() => player.Kick(langGet(message, langTypeOfLocale(player.LocaleId))));
		},
		joinData: player => {
			const [ok, data] = pcall(() => player.GetJoinData());
			return ok ? data : undefined;
		},
		townSeed: () => options.host()?.seed,
		worldDay: () => options.host()?.simulation.clock.day,
		world: () => options.host()?.world,
		zombies: () => options.host()?.simulation.horde?.zombies ?? [],
		prepare: player => match.prepare(player),
		home: player => (tp !== undefined ? tp.port.home(player) : { ok: false, err: "no TeleportService" }),
		notify,
		ended: (player, members, day) => Analytics.matchEnded(player, members, day),
		audit,
		warn: warnFixed,
	});

	const lobby = new RoomLobby({
		jobId: game.JobId,
		placeId: game.PlaceId,
		saveVersion: SAVE_VERSION,
		studio,
		// rooms are made from a public or private server's lobby, or a solo town's -- never from a room's own match
		open: () =>
			match.kind === "public" ||
			match.kind === "private" ||
			(match.kind === "solo" && roomMatch.kind() === "solo"),
		store,
		publish:
			messaging !== undefined
				? (msg: RoomBusMessage) => {
						messaging.PublishAsync(ROOMS_TOPIC, msg);
					}
				: undefined,
		port: tp?.port,
		now: () => os.time(),
		clock,
		delay: (seconds, fn) => {
			task.delay(seconds, fn);
		},
		guid: () => HttpService.GenerateGUID(false),
		pick: n => math.random(n),
		nameOf: player => player.DisplayName,
		gates: player => match.gates(player),
		prepare: player => match.prepare(player),
		connected: player => player.Parent !== undefined,
		isFriend: (viewer, hostId) => (viewer as unknown as FriendsCall).IsFriendsWithAsync(hostId) === true,
		playSolo: player => {
			match.travel.request(player, "solo");
		},
		notify,
		events: {
			created(player, rec) {
				Analytics.roomCreated(player, rec.kind, rec.wait, rec.max);
			},
			joined(player, rec, byCode) {
				Analytics.roomJoined(player, rec.kind, byCode, rec.members.size());
			},
			started(player, rec) {
				Analytics.roomStarted(player, rec.kind, rec.members.size(), rec.how === "startNow");
			},
			tripFailed(player, stage, why, attempts) {
				Analytics.roomTripFailed(player, stage, why, attempts);
			},
		},
		audit,
		warn: warnFixed,
	});

	// the match host learns what the rooms hold (no city, no other trip) and what a reserved server is
	match.useRooms({
		reservedKind() {
			return roomMatch.kind();
		},
		holds(player) {
			return lobby.holds(player);
		},
		travelling(player) {
			return lobby.travelling(player);
		},
		gathering() {
			return roomMatch.gathering();
		},
		ready(player) {
			roomMatch.ready(player);
		},
	});
	// ...and the MP host asks for a member's new life on a room's match (server/net/mpHost.ts `adopt`)
	const mp = options.host();
	// ...and, on a room's match, where each member's first body enters: together, beside one spawn point (the gathering)
	if (reserved && mp !== undefined) {
		mp.arrivalLife = (player, save) => roomMatch.arrivalLife(player, save);
		mp.lives.spawnFor = userId => roomMatch.spawnFor(userId);
	}
	if (roomMatch.kind() === undefined) task.spawn(() => roomMatch.resolve());

	const conns = new Array<RBXScriptConnection>();
	conns.push(
		remote.OnServerEvent.Connect((player, raw) => {
			const req = readRoomsRequest(raw);
			// FIRST, before anything is acted on: the connection's flood limits, shared with every remote (§8.2)
			if (options.floodDrop(player, req === undefined)) return;
			if (req === undefined) {
				malformed += 1;
				audit.add({
					t: os.clock(),
					userId: player.UserId,
					route: "room",
					what: "refused",
					detail: "malformed",
				});
				return;
			}
			if (!bucket.take(player.UserId, os.clock())) {
				// one "rate" a second at most: a flood is not answered message by message
				const last = lastRate.get(player);
				if (last === undefined || os.clock() - last >= 1) {
					lastRate.set(player, os.clock());
					notify(player, { k: "refused", why: "rate" });
				}
				return;
			}
			task.spawn(() => lobby.handle(player, req));
		}),
	);
	if (tp !== undefined) {
		conns.push(
			tp.service.TeleportInitFailed.Connect((player, result, message) => {
				lobby.initFailed(player, result, message);
			}),
		);
	}
	if (messaging !== undefined) {
		task.spawn(() => {
			const [ok, conn] = pcall(() =>
				messaging.SubscribeAsync(ROOMS_TOPIC, message => {
					task.spawn(() => lobby.message(message.Data));
				}),
			);
			if (ok && conn !== undefined) conns.push(conn);
			else warnFixed("the rooms could not subscribe to their topic", tostring(conn));
		});
	}
	conns.push(
		Players.PlayerAdded.Connect(player => {
			roomMatch.playerAdded(player);
			task.spawn(() => lobby.playerAdded(player));
		}),
	);
	conns.push(
		Players.PlayerRemoving.Connect(player => {
			bucket.forget(player.UserId);
			lastRate.delete(player);
			roomMatch.playerLeft(player);
			task.spawn(() => lobby.playerLeft(player));
		}),
	);
	let acc = 0;
	let ticking = false;
	conns.push(
		RunService.Heartbeat.Connect(dt => {
			acc += dt;
			if (acc < ROOM_TICK_S || ticking) return;
			acc = 0;
			ticking = true;
			task.spawn(() => {
				const [ok, err] = pcall(() => {
					lobby.tick();
					roomMatch.tick();
				});
				ticking = false;
				if (!ok) warnFixed("the rooms tick failed", tostring(err));
			});
		}),
	);

	print(
		`[${GAME_NAME}] rooms: ${studio ? "Studio (refused)" : reserved ? "a reserved server (checking for a room)" : "lobby"}` +
			`${store === undefined && !studio ? " (no MemoryStore)" : ""}${messaging === undefined && !studio ? " (no MessagingService)" : ""}`,
	);

	const handle: RoomsHost = {
		lobby,
		match: roomMatch,
		audit() {
			return audit.rows;
		},
		counters() {
			return {
				malformed,
				dropped: bucket.dropped,
				published: lobby.published,
				publishFailed: lobby.publishFailed,
			};
		},
		stop() {
			for (const c of conns) c.Disconnect();
			conns.clear();
		},
	};
	active = handle;
	return handle;
}
