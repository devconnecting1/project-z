/*
 * The lobby on the Roblox side (DESIGN_RULES HUB-04). SERVER ONLY, and only on a public server (the meeting point,
 * docs/ROOMS.md §8 decision 3): it keeps who is in the square (shared/hub/hubServer.ts), takes their moves, and tells
 * everybody there where everybody is and what gathers on each pad. It gives and takes nothing: a pad is a face of a
 * room, and the rooms (server/rooms/) decide everything about it.
 *
 * server/main.server.ts starts it once, after the rooms (`startHub`, one call).
 */
import { NET_FOLDER } from "shared/net/net";
import { HubLooks, HubPresence } from "shared/hub/hubServer";
import {
	HUB_SEND_HZ,
	HubMessage,
	REMOTE_HUB,
	REMOTE_HUB_MOVE,
	readHubRequest,
	readMove,
	writeSnapshot,
} from "shared/hub/hubNet";
import { secondsLeft } from "../rooms/roomLogic";
import { activeRooms } from "../rooms/roomsHost";

/** moves a second a body may send before the extra ones are ignored (the client sends HUB_SEND_HZ) */
const MOVE_RATE = HUB_SEND_HZ * 2;
/** enter / leave a second */
const REQUEST_GAP = 0.25;
/** a still square is told again this often (a lost packet), and looks (a new outfit) are read again this often */
const KEEPALIVE_S = 1;
const LOOKS_S = 3;
const PADS_S = 0.5;
const PADS_RESYNC_S = 5;

export interface HubHostOptions {
	/** what `player` shows of themselves, from their save; undefined while it loads */
	looksOf: (player: Player) => HubLooks | undefined;
	/** §8.2: the connection's flood limits (server/main.server.ts `floodDrop`); true = drop the message */
	floodDrop: (player: Player, malformed: boolean) => boolean;
}

function ensure<C extends "RemoteEvent" | "UnreliableRemoteEvent">(name: string, className: C): Instances[C] {
	const storage = game.GetService("ReplicatedStorage");
	let folder = storage.FindFirstChild(NET_FOLDER);
	if (folder === undefined || !folder.IsA("Folder")) {
		if (folder !== undefined) folder.Destroy();
		const created = new Instance("Folder");
		created.Name = NET_FOLDER;
		created.Parent = storage;
		folder = created;
	}
	const existing = folder.FindFirstChild(name);
	if (existing !== undefined && existing.IsA(className)) return existing as Instances[C];
	if (existing !== undefined) existing.Destroy();
	const remote = new Instance(className);
	remote.Name = name;
	remote.Parent = folder;
	return remote as unknown as Instances[C];
}

export function startHub(options: HubHostOptions): void {
	const Players = game.GetService("Players");
	const RunService = game.GetService("RunService");
	const events = ensure(REMOTE_HUB, "RemoteEvent");
	const moves = ensure(REMOTE_HUB_MOVE, "UnreliableRemoteEvent");
	const presence = new HubPresence<Player>();
	const lastRequest = new Map<Player, number>();
	const tokens = new Map<Player, number>();
	let lastSnapshot = 0;
	let lastLooks = 0;
	let lastPads = 0;
	let lastPadsSent = 0;
	let padsSignature = "";
	let tickAt = 0;

	const send = (player: Player, message: HubMessage): void => {
		if (player.Parent !== undefined) pcall(() => events.FireClient(player, message));
	};
	const everyone = (message: HubMessage): void => {
		for (const player of Players.GetPlayers()) if (presence.has(player)) send(player, message);
	};
	const tellRoster = (): void => {
		const list = presence.roster();
		for (const player of Players.GetPlayers()) {
			const body = presence.get(player);
			if (body !== undefined) send(player, { k: "roster", you: body.slot, list });
		}
	};
	const readPads = () => {
		const lobby = activeRooms()?.lobby;
		return presence.pads(
			player => lobby?.roomIdOf(player),
			room => {
				const rec = lobby?.lastRecord(room);
				if (rec === undefined || rec.state !== "open") return undefined;
				return { count: rec.members.size(), max: rec.max, left: secondsLeft(rec, os.time()) };
			},
		);
	};

	events.OnServerEvent.Connect((player, raw) => {
		const request = readHubRequest(raw);
		if (options.floodDrop(player, request === undefined) || request === undefined) return;
		const now = os.clock();
		if (request === "enter") {
			if (now - (lastRequest.get(player) ?? 0) < REQUEST_GAP) return;
			lastRequest.set(player, now);
			const looks = options.looksOf(player) ?? { name: player.DisplayName, outfit: 0, pet: 0, level: 1 };
			if (presence.enter(player, looks, now) === undefined) return;
			tellRoster();
			send(player, { k: "pads", pads: readPads() });
		} else if (presence.leave(player)) tellRoster();
	});

	moves.OnServerEvent.Connect((player, raw) => {
		// its own bucket, never the connection's strikes: a burst after a hitch is not an attack
		const left = tokens.get(player) ?? MOVE_RATE;
		if (left < 1 || !presence.has(player)) return;
		const move = readMove(raw);
		if (move === undefined) return;
		tokens.set(player, left - 1);
		presence.move(player, move.x, move.y, move.angle, move.moving, os.clock());
	});

	Players.PlayerRemoving.Connect(player => {
		lastRequest.delete(player);
		tokens.delete(player);
		if (presence.leave(player)) tellRoster();
	});

	RunService.Heartbeat.Connect(dt => {
		tickAt += dt;
		if (tickAt < 1 / HUB_SEND_HZ) return;
		const step = tickAt;
		tickAt = 0;
		for (const [player, n] of tokens) tokens.set(player, math.min(MOVE_RATE, n + step * MOVE_RATE));
		if (presence.size() === 0) return;
		const now = os.clock();
		if (presence.dirty || now - lastSnapshot >= KEEPALIVE_S) {
			presence.dirty = false;
			lastSnapshot = now;
			const packet = writeSnapshot(presence.bodies());
			if (packet !== undefined) {
				for (const player of Players.GetPlayers()) {
					if (presence.has(player)) pcall(() => moves.FireClient(player, packet));
				}
			}
		}
		if (now - lastLooks >= LOOKS_S) {
			lastLooks = now;
			let changed = false;
			for (const player of Players.GetPlayers()) {
				const body = presence.get(player);
				const looks = body !== undefined ? options.looksOf(player) : undefined;
				if (body === undefined || looks === undefined) continue;
				if (looks.outfit !== body.outfit || looks.pet !== body.pet || looks.level !== body.level) {
					presence.enter(player, looks, now);
					changed = true;
				}
			}
			if (changed) tellRoster();
		}
		if (now - lastPads >= PADS_S) {
			lastPads = now;
			const pads = readPads();
			let signature = "";
			for (const p of pads) signature += `${p.id}:${p.room}:${p.count}/${p.max};`;
			if (signature !== padsSignature || now - lastPadsSent >= PADS_RESYNC_S) {
				padsSignature = signature;
				lastPadsSent = now;
				everyone({ k: "pads", pads });
			}
		}
	});
}
