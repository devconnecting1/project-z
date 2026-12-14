/*
 * Distributed room coordinator for Last Town (docs/ROOMS.md).
 * MemoryStore is authoritative. MessagingService is intentionally not required: every source server polls the
 * room record and teleports only its own members, so a dropped cross-server notification cannot strand a party.
 */
import {
	ROOM_CODE_ALPHABET,
	ROOM_CODE_LEN,
	ROOM_WAIT_LONG_S,
	RoomKind,
	RoomListing,
	RoomMember,
	RoomNotice,
	RoomRefusal,
	RoomTicket,
	clampRoomMax,
	clampRoomWait,
	readRoomsRequest,
	REMOTE_ROOMS,
} from "shared/rooms/roomWire";
import { NET_FOLDER } from "shared/net/net";

const Players = game.GetService("Players");
const ReplicatedStorage = game.GetService("ReplicatedStorage");
const RunService = game.GetService("RunService");
const [studioOk, studioValue] = pcall(() => RunService.IsStudio());
const RunServiceStudio = studioOk ? studioValue : true;

const TTL = 300;
const POLL_S = 1;
const REFRESH_S = 30;
const REQUEST_GAP_S = 0.25;
const CREATE_WINDOW_S = 600;
const CREATE_LIMIT = 3;
const TELEPORT_RETRY_S = 4;

interface HashMapPort {
	GetAsync(key: string): LuaTuple<[unknown]>;
	SetAsync(key: string, value: unknown, expiration: number): void;
	UpdateAsync(key: string, transform: (value: unknown) => unknown, expiration: number): LuaTuple<[unknown]>;
	RemoveAsync(key: string): void;
}
interface SortedMapPort {
	SetAsync(key: string, value: unknown, expiration: number, sortKey: number): void;
	RemoveAsync(key: string): void;
	GetRangeAsync(
		direction: Enum.SortDirection,
		count: number,
	): Array<{ key: string; value: unknown; sortKey: number }>;
}
interface StoredMember {
	userId: number;
	name: string;
	jobId: string;
	joinedAt: number;
	arrived?: boolean;
}
interface StoredRoom {
	v: 1;
	id: string;
	kind: RoomKind;
	hostId: number;
	hostName: string;
	max: number;
	wait: number;
	startsAt: number;
	createdAt: number;
	state: "open" | "starting" | "started" | "ended";
	members: Array<StoredMember>;
	kicked: Array<number>;
	code: string;
	reservedId: string;
	trip: string;
	soloAskUntil: number;
}
export interface RoomsHostOptions {
	loaded: (player: Player) => boolean;
	inWorld: (player: Player) => boolean;
	inDanger: (player: Player) => boolean;
	prepare: (player: Player) => void;
	freshLife: (player: Player) => boolean;
	noteRemote: (player: Player, malformed: boolean) => boolean;
	log?: (line: string) => void;
}
export interface RoomsHost {
	admits(player: Player): boolean;
	isRoomServer(): boolean;
	end(): void;
	stop(): void;
}

function roomId(): string {
	const id = game.GetService("HttpService").GenerateGUID(false);
	return id.sub(1, 8) + id.sub(10, 17) + id.sub(19, 22);
}
function newCode(): string {
	let code = "";
	for (let i = 0; i < ROOM_CODE_LEN; i++) {
		const n = math.random(1, ROOM_CODE_ALPHABET.size());
		code += ROOM_CODE_ALPHABET.sub(n, n);
	}
	return code;
}
function memberIndex(room: StoredRoom, userId: number): number {
	for (let i = 0; i < room.members.size(); i++) if (room.members[i].userId === userId) return i;
	return -1;
}
function cloneRoom(room: StoredRoom): StoredRoom {
	return {
		v: 1,
		id: room.id,
		kind: room.kind,
		hostId: room.hostId,
		hostName: room.hostName,
		max: room.max,
		wait: room.wait,
		startsAt: room.startsAt,
		createdAt: room.createdAt,
		state: room.state,
		members: room.members.map(m => ({ ...m })),
		kicked: [...room.kicked],
		code: room.code,
		reservedId: room.reservedId,
		trip: room.trip,
		soloAskUntil: room.soloAskUntil,
	};
}
function readTicket(player: Player): RoomTicket | undefined {
	const [ok, join] = pcall(() => player.GetJoinData());
	if (!ok || join === undefined || !typeIs(join.TeleportData, "table")) return undefined;
	const d = join.TeleportData as unknown as Record<string, unknown>;
	if (d.pz !== 1 || d.route !== "room" || !typeIs(d.room, "string") || !typeIs(d.trip, "string")) return undefined;
	if (d.room.size() < 12 || d.room.size() > 24 || d.trip.size() < 8 || d.trip.size() > 64) return undefined;
	return { pz: 1, route: "room", room: d.room, trip: d.trip };
}

export function startRoomsHost(options: RoomsHostOptions): RoomsHost {
	const [folderOk, folderValue] = pcall(() => ReplicatedStorage.WaitForChild(NET_FOLDER, 15));
	if (!folderOk || folderValue === undefined) error("[PZ-ROOMS] Net folder unavailable");
	const folder = folderValue as Folder;
	let found = folder.FindFirstChild(REMOTE_ROOMS);
	if (found !== undefined && !found.IsA("RemoteEvent")) {
		found.Destroy();
		found = undefined;
	}
	let remote: RemoteEvent;
	if (found === undefined) {
		remote = new Instance("RemoteEvent");
		remote.Name = REMOTE_ROOMS;
		remote.Parent = folder;
	} else {
		remote = found as RemoteEvent;
	}

	const storeNames = [
		"ProjectZ_Rooms",
		"ProjectZ_RoomsOpen",
		"ProjectZ_RoomCodes",
		"ProjectZ_UserRooms",
		"ProjectZ_RoomCreates",
		"ProjectZ_RoomServers",
	];
	const [storeOk, stores] = pcall(() => {
		const MemoryStoreService = game.GetService("MemoryStoreService");
		const hash = (name: string) => MemoryStoreService.GetHashMap(name) as unknown as HashMapPort;
		return {
			rooms: hash(storeNames[0]),
			open: MemoryStoreService.GetSortedMap(storeNames[1]) as unknown as SortedMapPort,
			codes: hash(storeNames[2]),
			users: hash(storeNames[3]),
			creates: hash(storeNames[4]),
			servers: hash(storeNames[5]),
		};
	});
	const available = storeOk && stores !== undefined && !RunServiceStudio;
	const roomStore = available && stores !== undefined ? stores.rooms : undefined;
	const openStore = available && stores !== undefined ? stores.open : undefined;
	const codeStore = available && stores !== undefined ? stores.codes : undefined;
	const userStore = available && stores !== undefined ? stores.users : undefined;
	const createStore = available && stores !== undefined ? stores.creates : undefined;
	const serverStore = available && stores !== undefined ? stores.servers : undefined;
	const localRoomIds = new Set<string>();
	const sentRooms = new Map<string, number>();
	const requestAt = new Map<number, number>();
	const verification = new Map<Player, { id: string; valid: boolean; ready: boolean }>();
	const freshApplied = new Set<number>();
	const connections = new Array<RBXScriptConnection>();
	let roomServer = false;
	if (game.PrivateServerId !== "" && serverStore !== undefined) {
		const [roomMapOk, roomMapId] = pcall(() => serverStore.GetAsync(game.PrivateServerId));
		if (roomMapOk && typeIs(roomMapId, "string")) {
			roomServer = true;
			localRoomIds.add(roomMapId);
		}
	}
	let stopped = false;
	let elapsed = 0;
	let lastRefresh = new Map<string, number>();

	const tell = (player: Player, notice: RoomNotice): void => {
		if (player.Parent === undefined) return;
		pcall(() => remote.FireClient(player, notice));
	};
	const refuse = (player: Player, why: RoomRefusal): void => {
		tell(player, { k: "refused", why });
	};
	const getRoom = (id: string): StoredRoom | undefined => {
		if (roomStore === undefined) return undefined;
		const [ok, value] = pcall(() => roomStore.GetAsync(id));
		if (!ok || !typeIs(value, "table")) return undefined;
		const room = value as StoredRoom;
		if (room.v !== 1 || room.id !== id || !typeIs(room.members, "table")) return undefined;
		return room;
	};
	const updateRoom = (
		id: string,
		mutate: (current: StoredRoom) => StoredRoom | undefined,
	): StoredRoom | undefined => {
		if (roomStore === undefined) return undefined;
		const [ok, value] = pcall(() =>
			roomStore.UpdateAsync(
				id,
				raw => {
					if (!typeIs(raw, "table")) return undefined;
					return mutate(raw as StoredRoom);
				},
				TTL,
			),
		);
		if (!ok || !typeIs(value, "table")) return undefined;
		return value as StoredRoom;
	};
	const setUser = (userId: number, id: string): boolean => {
		if (userStore === undefined) return false;
		const [ok, value] = pcall(() =>
			userStore.UpdateAsync(tostring(userId), old => (old === undefined ? id : old), TTL),
		);
		return ok && value === id;
	};
	const userRoom = (userId: number): string | undefined => {
		if (userStore === undefined) return undefined;
		const [ok, value] = pcall(() => userStore.GetAsync(tostring(userId)));
		return ok && typeIs(value, "string") ? value : undefined;
	};
	const clearUser = (userId: number, id: string): void => {
		if (userStore === undefined) return;
		pcall(() => userStore.UpdateAsync(tostring(userId), old => (old === id ? undefined : old), TTL));
	};
	const publishIndex = (room: StoredRoom): void => {
		if (openStore === undefined) return;
		if (room.state !== "open" || room.kind === "private") {
			pcall(() => openStore.RemoveAsync(room.id));
			return;
		}
		pcall(() => openStore.SetAsync(room.id, room.id, TTL, room.startsAt));
	};
	const tellLocal = (id: string, notice: RoomNotice): void => {
		const room = getRoom(id);
		if (room === undefined) return;
		for (const player of Players.GetPlayers()) {
			const item = verification.get(player);
			const active = item?.id ?? userRoom(player.UserId);
			if (active === id && memberIndex(room, player.UserId) >= 0) tell(player, notice);
		}
	};
	const viewOf = (room: StoredRoom, player: Player): RoomNotice => {
		const members: Array<RoomMember> = [];
		for (const member of room.members) {
			members.push({
				slot: members.size() + 1,
				name: member.name,
				host: member.userId === room.hostId,
				you: member.userId === player.UserId,
			});
		}
		return {
			k: "room",
			room: {
				id: room.id,
				code: room.kind === "public" ? "" : room.code,
				kind: room.kind,
				state: room.state,
				max: room.max,
				members,
				left: math.max(0, room.startsAt - os.time()),
				askSolo: room.soloAskUntil > os.time(),
				host: player.UserId === room.hostId,
			},
		};
	};
	const refreshLocal = (room: StoredRoom): void => {
		for (const player of Players.GetPlayers()) {
			const id = verification.get(player)?.id ?? userRoom(player.UserId);
			if (id !== room.id) continue;
			if (memberIndex(room, player.UserId) < 0 || room.state === "ended") {
				const why = room.kicked.includes(player.UserId)
					? "kicked"
					: room.state === "ended"
						? "ended"
						: "closed";
				verification.delete(player);
				clearUser(player.UserId, room.id);
				tell(player, { k: "left", why });
				continue;
			}
			tell(player, viewOf(room, player));
		}
	};
	const reserveCreation = (userId: number): boolean => {
		if (createStore === undefined) return false;
		const now = os.time();
		const [ok, value] = pcall(() =>
			createStore.UpdateAsync(
				tostring(userId),
				raw => {
					const old = typeIs(raw, "table") ? (raw as Array<number>) : [];
					const recent = old.filter(t => now - t < CREATE_WINDOW_S);
					if (recent.size() >= CREATE_LIMIT) return undefined;
					recent.push(now);
					return recent;
				},
				CREATE_WINDOW_S,
			),
		);
		return (
			ok &&
			typeIs(value, "table") &&
			(value as Array<number>).size() > 0 &&
			(value as Array<number>)[(value as Array<number>).size() - 1] === now
		);
	};
	const createRoom = (player: Player, kind: RoomKind, askMax: number, askWait: number): void => {
		if (roomStore === undefined || userStore === undefined || codeStore === undefined)
			return refuse(player, "unavailable");
		if (options.loaded(player) !== true) return refuse(player, "loading");
		if (options.inWorld(player)) return refuse(player, "inWorld");
		if (options.inDanger(player)) return refuse(player, "danger");
		if (userRoom(player.UserId) !== undefined) return refuse(player, "inRoom");
		if (!reserveCreation(player.UserId)) return refuse(player, "rate");
		const id = roomId();
		if (!setUser(player.UserId, id)) return refuse(player, "inRoom");
		let code = "";
		if (kind !== "public") {
			for (let i = 0; i < 8; i++) {
				const candidate = newCode();
				const [ok, value] = pcall(() =>
					codeStore.UpdateAsync(candidate, old => (old === undefined ? id : old), TTL),
				);
				if (ok && value === id) {
					code = candidate;
					break;
				}
			}
			if (code === "") {
				clearUser(player.UserId, id);
				return refuse(player, "unavailable");
			}
		}
		const wait =
			kind === "public" ? clampRoomWait(askWait, kind) : math.max(30, math.min(ROOM_WAIT_LONG_S, askWait));
		const room: StoredRoom = {
			v: 1,
			id,
			kind,
			hostId: player.UserId,
			hostName: player.DisplayName,
			max: clampRoomMax(askMax),
			wait,
			startsAt: os.time() + wait,
			createdAt: os.time(),
			state: "open",
			members: [{ userId: player.UserId, name: player.DisplayName, jobId: game.JobId, joinedAt: os.time() }],
			kicked: [],
			code,
			reservedId: "",
			trip: "",
			soloAskUntil: 0,
		};
		const [ok] = pcall(() => roomStore.SetAsync(id, room, TTL));
		if (!ok) {
			clearUser(player.UserId, id);
			if (code !== "") pcall(() => codeStore.RemoveAsync(code));
			return refuse(player, "unavailable");
		}
		localRoomIds.add(id);
		verification.set(player, { id, valid: true, ready: true });
		publishIndex(room);
		tell(player, viewOf(room, player));
	};
	const joinRoom = (player: Player, requested: string, viaCode: boolean): void => {
		if (roomStore === undefined || userStore === undefined || codeStore === undefined)
			return refuse(player, "unavailable");
		if (options.loaded(player) !== true) return refuse(player, "loading");
		if (options.inWorld(player)) return refuse(player, "inWorld");
		if (options.inDanger(player)) return refuse(player, "danger");
		if (userRoom(player.UserId) !== undefined) return refuse(player, "inRoom");
		let id = requested;
		if (viaCode) {
			const [ok, found] = pcall(() => codeStore.GetAsync(requested));
			if (!ok || !typeIs(found, "string")) return refuse(player, "code");
			id = found;
		}
		let room = getRoom(id);
		if (room === undefined || room.state !== "open") return refuse(player, "closed");
		if (room.kicked.includes(player.UserId)) return refuse(player, "kicked");
		if (room.kind === "private" && !viaCode) return refuse(player, "code");
		if (room.kind === "friends" && player.UserId !== room.hostId) {
			const hostUserId = room.hostId;
			const friendApi = player as unknown as { IsFriendsWithAsync(userId: number): boolean };
			const [ok, friend] = pcall(() => friendApi.IsFriendsWithAsync(hostUserId));
			if (!ok || friend !== true) return refuse(player, "friends");
		}
		if (!setUser(player.UserId, id)) return refuse(player, "inRoom");
		room = updateRoom(id, current => {
			if (
				current.state !== "open" ||
				current.members.size() >= current.max ||
				memberIndex(current, player.UserId) >= 0
			)
				return undefined;
			const updatedRoom = cloneRoom(current);
			updatedRoom.members.push({
				userId: player.UserId,
				name: player.DisplayName,
				jobId: game.JobId,
				joinedAt: os.time(),
			});
			return updatedRoom;
		});
		if (room === undefined || memberIndex(room, player.UserId) < 0) {
			clearUser(player.UserId, id);
			return refuse(player, room === undefined ? "closed" : "full");
		}
		localRoomIds.add(id);
		verification.set(player, { id, valid: true, ready: true });
		publishIndex(room);
		refreshLocal(room);
		tell(player, viewOf(room, player));
	};
	const closeRoom = (room: StoredRoom, why: "closed" | "hostLeft" | "timeout"): void => {
		updateRoom(room.id, current => {
			const updatedRoom = cloneRoom(current);
			updatedRoom.state = "ended";
			return updatedRoom;
		});
		publishIndex({ ...room, state: "ended" });
		if (codeStore !== undefined && room.code !== "") pcall(() => codeStore.RemoveAsync(room.code));
		for (const member of room.members) {
			clearUser(member.userId, room.id);
			for (const player of Players.GetPlayers()) {
				if (player.UserId !== member.userId) continue;
				verification.delete(player);
				tell(player, { k: "left", why });
			}
		}
		localRoomIds.delete(room.id);
		sentRooms.delete(room.id);
	};
	const startRoom = (room: StoredRoom, forced: boolean): StoredRoom | undefined => {
		const http = game.GetService("HttpService");
		const reserved = http.GenerateGUID(false);
		const trip = http.GenerateGUID(false);
		const updatedRoom = updateRoom(room.id, current => {
			if (current.state !== "open" || current.hostId !== room.hostId) return undefined;
			if (!forced && current.startsAt > os.time()) return undefined;
			const out = cloneRoom(current);
			out.state = "starting";
			out.reservedId = reserved;
			out.trip = trip;
			out.soloAskUntil = 0;
			return out;
		});
		if (updatedRoom !== undefined && updatedRoom.state === "starting") {
			publishIndex(updatedRoom);
			if (serverStore !== undefined)
				pcall(() => serverStore.SetAsync(updatedRoom.reservedId, updatedRoom.id, TTL));
			refreshLocal(updatedRoom);
			tellLocal(updatedRoom.id, { k: "go", s: "going" });
		}
		return updatedRoom;
	};
	const handle = (player: Player, raw: unknown): void => {
		const req = readRoomsRequest(raw);
		if (options.noteRemote(player, req === undefined)) return;
		const now = os.clock();
		const last = requestAt.get(player.UserId) ?? 0;
		if (now - last < REQUEST_GAP_S) return refuse(player, "rate");
		requestAt.set(player.UserId, now);
		if (!available) return refuse(player, RunServiceStudio ? "studio" : "unavailable");
		if (req === undefined) return;
		if (req.k === "list") {
			const ownId = verification.get(player)?.id ?? userRoom(player.UserId);
			if (ownId !== undefined) {
				const ownRoom = getRoom(ownId);
				if (ownRoom !== undefined && ownRoom.state !== "ended" && memberIndex(ownRoom, player.UserId) >= 0) {
					verification.set(player, { id: ownId, valid: true, ready: true });
					localRoomIds.add(ownId);
					tell(player, viewOf(ownRoom, player));
				} else {
					const why = ownRoom?.kicked.includes(player.UserId)
						? "kicked"
						: ownRoom?.state === "ended"
							? "ended"
							: "closed";
					verification.delete(player);
					clearUser(player.UserId, ownId);
					tell(player, { k: "left", why });
				}
			}
			if (openStore === undefined) return refuse(player, "unavailable");
			const [ok, rows] = pcall(() => openStore.GetRangeAsync(Enum.SortDirection.Ascending, 40));
			if (!ok) return refuse(player, "unavailable");
			const list: Array<RoomListing> = [];
			for (const row of rows) {
				const room = getRoom(row.key);
				if (
					room === undefined ||
					room.state !== "open" ||
					room.kind === "private" ||
					room.members.size() >= room.max
				)
					continue;
				if (room.kind === "friends" && player.UserId !== room.hostId) {
					const hostUserId = room.hostId;
					const friendApi = player as unknown as { IsFriendsWithAsync(userId: number): boolean };
					const [friendOk, friend] = pcall(() => friendApi.IsFriendsWithAsync(hostUserId));
					if (!friendOk || friend !== true) continue;
				}
				list.push({
					id: room.id,
					hostName: room.hostName,
					kind: room.kind,
					n: room.members.size(),
					max: room.max,
					left: math.max(0, room.startsAt - os.time()),
				});
			}
			tell(player, { k: "list", rooms: list });
			return;
		}
		if (req.k === "create") return createRoom(player, req.kind, req.max, req.wait);
		if (req.k === "join") return joinRoom(player, req.id, false);
		if (req.k === "joinCode") return joinRoom(player, req.code, true);
		const id = userRoom(player.UserId);
		if (id === undefined) return refuse(player, "notInRoom");
		const room = getRoom(id);
		if (room === undefined) {
			clearUser(player.UserId, id);
			return tell(player, { k: "left", why: "closed" });
		}
		if (req.k === "leave") {
			if (room.hostId === player.UserId) {
				if (room.state !== "open") return refuse(player, "busy");
				closeRoom(room, "hostLeft");
			} else {
				if (room.state !== "open") return refuse(player, "busy");
				updateRoom(id, current => {
					const updatedRoom = cloneRoom(current);
					const at = memberIndex(updatedRoom, player.UserId);
					if (at >= 0) updatedRoom.members.remove(at);
					return updatedRoom;
				});
				clearUser(player.UserId, id);
				verification.delete(player);
				tell(player, { k: "left", why: "closed" });
				const latest = getRoom(id);
				if (latest !== undefined) refreshLocal(latest);
			}
			return;
		}
		if (room.state !== "open") return refuse(player, "busy");
		if (room.hostId !== player.UserId) return refuse(player, "notHost");
		if (req.k === "startNow") {
			const updatedRoom = startRoom(room, true);
			if (updatedRoom === undefined) return refuse(player, "closed");
			return;
		}
		if (req.k === "kick") {
			let kicked: number | undefined;
			const updatedRoom = updateRoom(id, current => {
				if (current.hostId !== player.UserId || current.state !== "open") return undefined;
				const target = current.members[req.slot - 1];
				if (target === undefined || target.userId === current.hostId) return undefined;
				kicked = target.userId;
				const out = cloneRoom(current);
				out.kicked.push(target.userId);
				out.members.remove(req.slot - 1);
				return out;
			});
			if (kicked === undefined || updatedRoom === undefined) return refuse(player, "closed");
			clearUser(kicked, id);
			for (const target of Players.GetPlayers())
				if (target.UserId === kicked) tell(target, { k: "left", why: "kicked" });
			refreshLocal(updatedRoom);
		}
	};
	connections.push(remote.OnServerEvent.Connect((player, raw) => handle(player, raw)));

	const verifyPlayer = (player: Player): void => {
		const ticket = readTicket(player);
		// The admission hook runs before this async MemoryStore lookup finishes.
		verification.set(player, { id: ticket?.room ?? "", valid: false, ready: false });
		task.spawn(() => {
			const privateId = game.PrivateServerId;
			let id = ticket?.room;
			if (privateId !== "" && serverStore !== undefined) {
				const [mapOk, mapped] = pcall(() => serverStore.GetAsync(privateId));
				if (mapOk && typeIs(mapped, "string")) id = id ?? mapped;
			}
			// A reconnect can land in a different public lobby with no TeleportData. The private user index is the
			// durable membership pointer; the player still has to be a member in the authoritative room record.
			if (id === undefined && privateId === "") id = userRoom(player.UserId);
			if (id === undefined) {
				if (ticket !== undefined) pcall(() => player.Kick("This ticket is not valid for this server."));
				verification.delete(player);
				return;
			}
			let room = getRoom(id);
			if (privateId !== "") {
				const allowed =
					room !== undefined &&
					room.reservedId === privateId &&
					(ticket === undefined || ticket.trip === room.trip) &&
					(room.state === "starting" || room.state === "started") &&
					!room.kicked.includes(player.UserId) &&
					memberIndex(room, player.UserId) >= 0;
				if (!allowed) {
					if (ticket !== undefined || roomServer) pcall(() => player.Kick("Room authorization failed."));
					verification.delete(player);
					return;
				}
				roomServer = true;
			} else {
				const allowed =
					room !== undefined &&
					(room.state === "open" || room.state === "starting" || room.state === "started") &&
					!room.kicked.includes(player.UserId) &&
					memberIndex(room, player.UserId) >= 0;
				if (!allowed) {
					if (ticket !== undefined) pcall(() => player.Kick("Room membership could not be verified."));
					else clearUser(player.UserId, id);
					verification.delete(player);
					return;
				}
				// Rebind this member to the lobby they rejoined from. If the room already started, teleportLocal
				// sends only this player back to the same reserved server; it does not reopen late admission.
				room = updateRoom(id, current => {
					const at = memberIndex(current, player.UserId);
					if (
						at < 0 ||
						current.kicked.includes(player.UserId) ||
						(current.state !== "open" && current.state !== "starting" && current.state !== "started")
					)
						return undefined;
					const updatedRoom = cloneRoom(current);
					updatedRoom.members[at].jobId = game.JobId;
					updatedRoom.members[at].name = player.DisplayName;
					return updatedRoom;
				});
				if (room === undefined) {
					clearUser(player.UserId, id);
					verification.delete(player);
					return;
				}
			}
			verification.set(player, { id, valid: true, ready: true });
			localRoomIds.add(id);
			if (room !== undefined) refreshLocal(room);
		});
	};
	connections.push(Players.PlayerAdded.Connect(verifyPlayer));
	connections.push(
		Players.PlayerRemoving.Connect(player => {
			const previousRoomId = userRoom(player.UserId);
			if (previousRoomId !== undefined) sentRooms.delete(previousRoomId);
			verification.delete(player);
			requestAt.delete(player.UserId);
			freshApplied.delete(player.UserId);
		}),
	);
	for (const player of Players.GetPlayers()) verifyPlayer(player);

	const markArrived = (id: string, userId: number): boolean => {
		const room = updateRoom(id, current => {
			if (current.state !== "starting" && current.state !== "started") return undefined;
			const at = memberIndex(current, userId);
			if (at < 0 || current.kicked.includes(userId)) return undefined;
			const updatedRoom = cloneRoom(current);
			updatedRoom.members[at].arrived = true;
			if (updatedRoom.members.every(member => member.arrived === true)) updatedRoom.state = "started";
			return updatedRoom;
		});
		if (room !== undefined) refreshLocal(room);
		return room !== undefined && memberIndex(room, userId) >= 0;
	};
	const admits = (player: Player): boolean => {
		const auth = verification.get(player);
		if (auth !== undefined && (!auth.ready || !auth.valid)) return false;
		// A verified room member in a public lobby must wait there for the room coordinator's teleport.
		if (!roomServer) return auth === undefined || auth.id === "";
		if (auth === undefined || !auth.ready || !auth.valid) return false;
		const room = getRoom(auth.id);
		if (room === undefined || room.reservedId !== game.PrivateServerId || room.kicked.includes(player.UserId))
			return false;
		const at = memberIndex(room, player.UserId);
		if (at < 0 || (room.state !== "starting" && room.state !== "started")) return false;
		if (room.members[at].arrived === true) return true;
		if (!freshApplied.has(player.UserId)) {
			if (!options.loaded(player) || !options.freshLife(player)) return false;
			freshApplied.add(player.UserId);
		}
		return markArrived(auth.id, player.UserId);
	};

	const teleportLocal = (room: StoredRoom): void => {
		if (roomServer || room.reservedId === "") return;
		const now = os.clock();
		if (now - (sentRooms.get(room.id) ?? -math.huge) < TELEPORT_RETRY_S) return;
		const group = new Array<Player>();
		for (const player of Players.GetPlayers()) {
			const id = userRoom(player.UserId) ?? verification.get(player)?.id;
			if (id !== room.id) continue;
			const member = room.members[memberIndex(room, player.UserId)];
			if (member !== undefined && member.jobId === game.JobId) group.push(player);
		}
		if (group.size() === 0) return;
		sentRooms.set(room.id, math.huge);
		for (const player of group) {
			if (!options.loaded(player) || options.inWorld(player) || options.inDanger(player)) {
				tell(player, { k: "go", s: "failed", why: "Player is not ready to travel." });
				sentRooms.delete(room.id);
				return;
			}
			options.prepare(player);
		}
		const ticket: RoomTicket = { pz: 1, route: "room", room: room.id, trip: room.trip };
		const opts = new Instance("TeleportOptions");
		(opts as unknown as { ReservedServerId: string }).ReservedServerId = room.reservedId;
		opts.SetTeleportData(ticket);
		const [ok, err] = pcall(() => game.GetService("TeleportService").TeleportAsync(game.PlaceId, group, opts));
		if (!ok) {
			sentRooms.delete(room.id);
			for (const player of group) tell(player, { k: "go", s: "retry", why: tostring(err).sub(1, 100) });
		}
	};
	pcall(() => {
		connections.push(
			game.GetService("TeleportService").TeleportInitFailed.Connect((player, _result, message) => {
				const id = userRoom(player.UserId);
				if (id === undefined) return;
				sentRooms.delete(id);
				tell(player, { k: "go", s: "retry", why: tostring(message).sub(1, 100) });
			}),
		);
	});

	connections.push(
		RunService.Heartbeat.Connect(dt => {
			if (stopped) return;
			elapsed += dt;
			if (elapsed < POLL_S) return;
			elapsed = 0;
			for (const id of localRoomIds) {
				let room = getRoom(id);
				if (room === undefined || room.state === "ended") {
					localRoomIds.delete(id);
					continue;
				}
				const now = os.time();
				if (now - (lastRefresh.get(id) ?? 0) >= REFRESH_S) {
					lastRefresh.set(id, now);
					const renewed = updateRoom(id, current => cloneRoom(current));
					if (renewed !== undefined) room = renewed;
					const activeRoom = room;
					const activeRoomId = activeRoom.id;
					const activeReservedId = activeRoom.reservedId;
					const activeCode = activeRoom.code;
					for (const member of activeRoom.members) {
						if (userStore !== undefined) {
							const userId = member.userId;
							pcall(() =>
								userStore.UpdateAsync(
									tostring(userId),
									old => (old === activeRoomId ? activeRoomId : old),
									TTL,
								),
							);
						}
					}
					if (activeReservedId !== "" && serverStore !== undefined) {
						pcall(() => serverStore.SetAsync(activeReservedId, activeRoomId, TTL));
					}
					if (activeCode !== "" && codeStore !== undefined)
						pcall(() => codeStore.SetAsync(activeCode, activeRoomId, TTL));
					publishIndex(activeRoom);
				}
				if (room.state === "open" && now >= room.startsAt) {
					if (room.members.size() === 1) {
						if (room.soloAskUntil === 0) {
							room =
								updateRoom(id, current => {
									if (
										current.state !== "open" ||
										current.members.size() !== 1 ||
										current.soloAskUntil !== 0
									)
										return undefined;
									const updatedRoom = cloneRoom(current);
									updatedRoom.soloAskUntil = now + 15;
									return updatedRoom;
								}) ?? room;
							refreshLocal(room);
						} else if (now >= room.soloAskUntil) {
							closeRoom(room, "timeout");
							continue;
						}
					} else {
						room = startRoom(room, false) ?? room;
					}
				}
				if (room.state === "starting" || room.state === "started") teleportLocal(room);
				if (!roomServer) {
					let hasLocalMember = false;
					for (const player of Players.GetPlayers())
						if (userRoom(player.UserId) === id) hasLocalMember = true;
					if (!hasLocalMember) {
						localRoomIds.delete(id);
						lastRefresh.delete(id);
						continue;
					}
				}
				refreshLocal(room);
			}
		}),
	);

	return {
		admits(player: Player) {
			return admits(player);
		},
		isRoomServer() {
			return roomServer;
		},
		end() {
			if (!roomServer) return;
			let id = "";
			for (const player of Players.GetPlayers()) {
				const auth = verification.get(player);
				if (auth !== undefined && auth.id !== "") {
					id = auth.id;
					break;
				}
			}
			if (id === "") return;
			const room = getRoom(id);
			if (room !== undefined) {
				updateRoom(id, current => {
					const updatedRoom = cloneRoom(current);
					updatedRoom.state = "ended";
					return updatedRoom;
				});
				for (const member of room.members) clearUser(member.userId, id);
				if (serverStore !== undefined && room.reservedId !== "")
					pcall(() => serverStore.RemoveAsync(room.reservedId));
				if (codeStore !== undefined && room.code !== "") pcall(() => codeStore.RemoveAsync(room.code));
				if (openStore !== undefined) pcall(() => openStore.RemoveAsync(id));
				for (const player of Players.GetPlayers()) tell(player, { k: "left", why: "ended" });
			}
			const group = Players.GetPlayers();
			if (group.size() > 0) pcall(() => game.GetService("TeleportService").TeleportAsync(game.PlaceId, group));
		},
		stop() {
			if (stopped) return;
			stopped = true;
			for (const connection of connections) connection.Disconnect();
			connections.clear();
		},
	};
}
