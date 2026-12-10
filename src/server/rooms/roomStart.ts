/*
 * The distributed start of a room (docs/ROOMS.md §4): the Roblox teleports only the players of the server that calls
 * TeleportAsync, so at zero ONE server reserves the match (ReserveServerAsync: the decider, server/rooms/roomLogic.ts
 * `keeperJob`) and EVERY server holding members teleports its own, with the access code it reads from the room's record.
 * This file is the trip of one member, which every server runs for the members it holds. Pure: TeleportService is the
 * `RoomTeleportPort` server/rooms/roomsHost.ts plugs in, and every wait is a `delay`.
 *
 *   send ── (next frame) still in the lobby? ── the body banked, the save written with its lock KEPT (Play solo's
 *     │      `prepare`, server/main.server.ts) ── TeleportAsync(game.PlaceId, {player}, ReservedServerAccessCode + the
 *     │      RoomTicket), in pcall, up to TELEPORT_TRIES a second apart (the docs' SafeTeleport)
 *     ▼
 *   sent ── TeleportInitFailed answered as Play solo answers it (server/match/rules.ts `initAnswer`): Flooded waits 15 s,
 *            Failure 1 s, Full / Unauthorized fail; a match server that ENDED is not reserved again (the group is on that
 *            one): it fails -- at most INIT_ROUNDS rounds; no word in ARRIVE_TIMEOUT_S fails it too. Leaving is success.
 *
 * NEVER MID-RUN: a room member is held in the lobby (server/match/matchHost.ts `admits`: nobody in a room enters the
 * city), and every attempt asks again whether they are still there. A member whose trip fails stays in the lobby with
 * the reason, and may try again while the match runs (the access code stays in the record).
 */
import type { TripFailure } from "shared/match/matchWire";
import type { RoomTicket } from "shared/rooms/roomWire";
import { TripAudit, initAnswer, resultName } from "../match/rules";
import {
	ARRIVE_TIMEOUT_S,
	INIT_ROUNDS,
	RESERVE_TRIES,
	RESERVE_WAITS,
	TELEPORT_TRIES,
	TELEPORT_WAIT_S,
} from "../match/travel";
import type { RoomsNotice } from "./roomLogic";

export { RESERVE_TRIES, RESERVE_WAITS };

/** TeleportService, as far as a room needs it (each call is in pcall at the wiring) */
export interface RoomTeleportPort {
	/** ReserveServerAsync(game.PlaceId): the access code and the reserved server's PrivateServerId, or why not */
	reserve(): { ok: true; access: string; psid: string } | { ok: false; err: string };
	/** TeleportAsync(game.PlaceId, {player}, TeleportOptions{ReservedServerAccessCode = access}, the ticket) */
	teleport(player: Player, access: string, ticket: RoomTicket): { ok: true } | { ok: false; err: string };
	/** back to the public game when the match is over: TeleportAsync(game.PlaceId, {player}), no reservation */
	home(player: Player): { ok: true } | { ok: false; err: string };
}

export interface RoomTripHost {
	port: RoomTeleportPort | undefined;
	clock: () => number;
	/** task.delay */
	delay: (seconds: number, fn: () => void) => void;
	/** still connected, in the lobby, and nothing else in the way (server/match/matchHost.ts `gates`) */
	stillHere: (player: Player) => boolean;
	connected: (player: Player) => boolean;
	/** banks the body and writes the save, KEEPING the lock (it yields) */
	prepare: (player: Player) => void;
	notify: (player: Player, notice: RoomsNotice) => void;
	audit: TripAudit;
	/** analytics' RoomTripFailed (never for a trip the player called off) */
	failed: (player: Player, stage: "Teleport" | "Init", why: TripFailure, attempts: number) => void;
	/** a fixed sentence for the Error Report, the detail in the log line after it */
	warn: (what: string, detail: string) => void;
}

type TripState = "preparing" | "teleporting" | "sent" | "waiting";

interface RoomTrip {
	player: Player;
	userId: number;
	room: string;
	/** the reservation's access code: never sent anywhere but TeleportAsync */
	access: string;
	ticket: RoomTicket;
	state: TripState;
	tries: number;
	rounds: number;
	attempts: number;
	serial: number;
	everSent: boolean;
	earlyInit?: { result: string; message: unknown };
}

function takeEarlyInit(trip: RoomTrip): { result: string; message: unknown } | undefined {
	const early = trip.earlyInit;
	trip.earlyInit = undefined;
	return early;
}

export class RoomTrips {
	private readonly host: RoomTripHost;
	private readonly trips = new Map<Player, RoomTrip>();
	/** how the last trip of a player ended without them leaving (cleared by the next one) */
	private readonly failures = new Map<Player, TripFailure>();

	constructor(host: RoomTripHost) {
		this.host = host;
	}

	inFlight(player: Player): boolean {
		return this.trips.has(player);
	}

	/** the last trip of this player failed (why), and none is in flight: "Try again" may send another */
	failure(player: Player): TripFailure | undefined {
		return this.trips.has(player) ? undefined : this.failures.get(player);
	}

	/** starts the trip of `player` to the room's match (false: one is already in flight) */
	send(player: Player, room: string, access: string, ticket: RoomTicket): boolean {
		if (this.trips.has(player)) return false;
		this.failures.delete(player);
		const trip: RoomTrip = {
			player,
			userId: player.UserId,
			room,
			access,
			ticket,
			state: "preparing",
			tries: 0,
			rounds: 0,
			attempts: 0,
			serial: 0,
			everSent: false,
		};
		this.trips.set(player, trip);
		this.row(trip, "go", "");
		const serial = trip.serial;
		this.host.delay(0, () => this.begin(trip, serial));
		return true;
	}

	private row(trip: RoomTrip, what: string, detail: string): void {
		this.host.audit.add({
			t: this.host.clock(),
			userId: trip.userId,
			route: "room",
			what,
			detail: detail !== "" ? `${trip.room} ${detail}` : trip.room,
		});
	}

	private current(trip: RoomTrip, serial: number): boolean {
		return this.trips.get(trip.player) === trip && trip.serial === serial;
	}

	private begin(trip: RoomTrip, serial: number): void {
		if (!this.current(trip, serial)) return;
		if (!this.host.stillHere(trip.player)) {
			this.fail(trip, "Teleport", "cancelled", "left the lobby");
			return;
		}
		const [ok, err] = pcall(() => this.host.prepare(trip.player));
		if (!ok) this.host.warn("a save before a room's teleport failed", tostring(err));
		if (!this.current(trip, serial)) return;
		this.teleport(trip);
	}

	private teleport(trip: RoomTrip): void {
		const host = this.host;
		const port = host.port;
		if (port === undefined) {
			this.fail(trip, "Teleport", "teleport", "no TeleportService");
			return;
		}
		if (!host.stillHere(trip.player)) {
			this.fail(trip, "Teleport", "cancelled", "left the lobby");
			return;
		}
		trip.state = "teleporting";
		trip.serial += 1;
		trip.tries += 1;
		trip.attempts += 1;
		trip.earlyInit = undefined;
		const res = port.teleport(trip.player, trip.access, trip.ticket);
		if (!res.ok) {
			this.row(trip, "teleport failed", `attempt ${trip.tries}`);
			if (trip.tries < TELEPORT_TRIES) {
				const serial = trip.serial;
				host.delay(TELEPORT_WAIT_S, () => {
					if (this.current(trip, serial)) this.teleport(trip);
				});
				return;
			}
			this.fail(trip, "Teleport", "teleport", res.err);
			return;
		}
		trip.state = "sent";
		trip.serial += 1;
		trip.everSent = true;
		this.row(trip, "sent", `attempt ${trip.attempts}`);
		host.notify(trip.player, { k: "go", s: "going" });
		const serial = trip.serial;
		const early = takeEarlyInit(trip);
		if (early !== undefined) {
			this.initFailed(trip.player, early.result, early.message);
			return;
		}
		host.delay(ARRIVE_TIMEOUT_S, () => {
			if (this.current(trip, serial) && this.host.connected(trip.player)) {
				this.fail(trip, "Init", "timeout", "no arrival and no TeleportInitFailed");
			}
		});
	}

	/** TeleportService.TeleportInitFailed for `player`: true when it answered a room's trip */
	initFailed(player: Player, result: unknown, message: unknown): boolean {
		const trip = this.trips.get(player);
		if (trip === undefined) return false;
		const name = resultName(result);
		if (trip.state === "teleporting") {
			trip.earlyInit = { result: name, message };
			return true;
		}
		if (trip.state !== "sent") return true;
		const answer = initAnswer(name);
		this.row(trip, "init failed", name);
		if (answer.kind === "ignore") return true;
		trip.rounds += 1;
		if (answer.kind === "fail") {
			this.fail(trip, "Init", answer.why, `${name}: ${tostring(message)}`);
			return true;
		}
		// the group's match server is the only one there is: one that ended is never replaced by another reservation
		if (answer.reserve) {
			this.fail(trip, "Init", "teleport", `${name}: the match server is gone`);
			return true;
		}
		if (trip.rounds > INIT_ROUNDS) {
			this.fail(trip, "Init", name === "Flooded" ? "flooded" : "teleport", `${name} after ${INIT_ROUNDS} rounds`);
			return true;
		}
		trip.state = "waiting";
		trip.serial += 1;
		const serial = trip.serial;
		this.row(trip, "retry", name);
		this.host.notify(player, { k: "go", s: "retry" });
		this.host.delay(answer.wait, () => {
			if (!this.current(trip, serial)) return;
			trip.tries = 0;
			this.teleport(trip);
		});
		return true;
	}

	/** the player left this server: a trip that was sent arrived (as far as this server can tell) */
	playerLeft(player: Player): void {
		this.failures.delete(player);
		const trip = this.trips.get(player);
		if (trip === undefined) return;
		this.trips.delete(player);
		this.row(trip, trip.everSent ? "left" : "left before the teleport", "");
	}

	/** the member gave up (Leave): a trip still in flight is called off, quietly */
	cancel(player: Player): void {
		this.failures.delete(player);
		const trip = this.trips.get(player);
		if (trip === undefined) return;
		this.trips.delete(player);
		trip.serial += 1;
		this.row(trip, "failed", "cancelled");
	}

	private fail(trip: RoomTrip, stage: "Teleport" | "Init", why: TripFailure, detail: string): void {
		if (this.trips.get(trip.player) !== trip) return;
		this.trips.delete(trip.player);
		trip.serial += 1;
		this.failures.set(trip.player, why);
		this.row(trip, "failed", why);
		if (why !== "cancelled") {
			this.host.warn("a room's trip to its match failed", `${why} at ${stage}: ${detail}`);
			this.host.failed(trip.player, stage, why, trip.attempts);
		}
		if (this.host.connected(trip.player)) this.host.notify(trip.player, { k: "go", s: "failed", why });
	}
}
