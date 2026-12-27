/*
 * What the lobby says over the network (DESIGN_RULES HUB-04). Pure: no Roblox service, so the same bytes are read by
 * the server and the client and tested in Node.
 *
 *   Hub      C->S / S->C  RemoteEvent            "enter" / "leave"  |  roster and pads (tables, on change)
 *   HubMove  C->S         UnreliableRemoteEvent  one body, 6 B      (HUB_SEND_HZ while moving, once a second still)
 *   HubMove  S->C         UnreliableRemoteEvent  u8 count + 7 B per body (HUB_SEND_HZ, HUB_MAX bodies: 449 B)
 *
 * The lobby is presence only: who stands where, what they wear. Nothing in it can hurt, give or take anything, so the
 * server does not simulate it; it keeps each body inside the square and no faster than a survivor runs.
 */
import { NetReader, NetWriter } from "shared/net/codec";

export const REMOTE_HUB = "Hub";
export const REMOTE_HUB_MOVE = "HubMove";
export const HUB_SEND_HZ = 10;
/** a public server's cap is 50 (docs/ROOMS.md); the room here is for more */
export const HUB_MAX = 64;
const MOVE_BYTES = 6;
const BODY_BYTES = 7;

export interface HubBodyWire {
	slot: number;
	x: number;
	y: number;
	angle: number;
	moving: boolean;
}

export interface HubRosterEntry {
	slot: number;
	name: string;
	outfit: number;
	pet: number;
	level: number;
}

export interface HubPadState {
	/** 1..4 */
	id: number;
	/** the room gathering on this pad, "" for none */
	room: string;
	count: number;
	max: number;
	/** seconds on its clock at the moment of the message */
	left: number;
}

export type HubMessage =
	{ k: "roster"; you: number; list: Array<HubRosterEntry> } | { k: "pads"; pads: Array<HubPadState> };

export type HubRequest = "enter" | "leave";

export function readHubRequest(raw: unknown): HubRequest | undefined {
	return raw === "enter" || raw === "leave" ? raw : undefined;
}

export function writeMove(x: number, y: number, angle: number, moving: boolean): buffer | undefined {
	const w = new NetWriter(MOVE_BYTES, MOVE_BYTES);
	w.pos(x);
	w.pos(y);
	w.angle8(angle);
	w.bool(moving);
	return w.finish();
}

export function readMove(raw: unknown): { x: number; y: number; angle: number; moving: boolean } | undefined {
	if (!typeIs(raw, "buffer")) return undefined;
	if (buffer.len(raw) !== MOVE_BYTES) return undefined;
	const r = new NetReader(raw);
	const x = r.pos();
	const y = r.pos();
	const angle = r.angle8();
	const moving = r.bool();
	return r.ok() ? { x, y, angle, moving } : undefined;
}

export function writeSnapshot(bodies: ReadonlyArray<HubBodyWire>): buffer | undefined {
	const n = math.min(bodies.size(), HUB_MAX);
	const size = 1 + n * BODY_BYTES;
	const w = new NetWriter(size, size);
	w.u8(n);
	for (let i = 0; i < n; i++) {
		const b = bodies[i];
		w.u8(b.slot);
		w.pos(b.x);
		w.pos(b.y);
		w.angle8(b.angle);
		w.bool(b.moving);
	}
	return w.finish();
}

export function readSnapshot(raw: unknown): Array<HubBodyWire> | undefined {
	if (!typeIs(raw, "buffer")) return undefined;
	if (buffer.len(raw) < 1) return undefined;
	const r = new NetReader(raw);
	const n = r.u8();
	if (n > HUB_MAX || buffer.len(raw) !== 1 + n * BODY_BYTES) return undefined;
	const out: Array<HubBodyWire> = [];
	for (let i = 0; i < n; i++) {
		const slot = r.u8();
		const x = r.pos();
		const y = r.pos();
		const angle = r.angle8();
		const moving = r.bool();
		out.push({ slot, x, y, angle, moving });
	}
	return r.ok() ? out : undefined;
}
