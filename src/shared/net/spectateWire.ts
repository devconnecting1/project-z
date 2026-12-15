/*
 * `Spectate` (RemoteEvent, both ways, reliable and ordered): the dead survivor's camera on a living ally (DESIGN_RULES
 * MP-28, docs/MULTIPLAYER.md §4.3 "o aliado espectado", protocol.ts note 27). Re-exported by nobody: both sides import
 * it from here, like intentWire.ts, because protocol.ts has no registers left (tools/check-registers.mjs).
 *
 * Two packets, one header byte: PacketKind.Spectate (7) in the high nibble, the wire's VERSION in the low one -- a
 * packet of another version is malformed, so a change to either layout is a new version and never a misread:
 *
 *   ask     C→S  2 B   header, op          Stop / Next / Previous: the client never names a slot
 *   state   S→C  3 B   header, slot, why   who this client's interest is centred on now (SLOT_NONE: its own body)
 *
 * What the client may say is only "start or move on, this way" or "stop". The SERVER picks the target -- the next
 * living survivor in slot order, never the asker, never a body nobody is at the controls of -- and only for an asker
 * it holds dead (server/net/mpHost.ts, server/net/replication.ts). A slot on the wire C→S would be a slot to probe.
 *
 * Every decoder takes `unknown`, never throws, and returns undefined for anything that is not exactly one packet of
 * this version (not a buffer, another length, another header, an op or a reason out of range, a state that names a
 * target with a reason that has none or the other way round). Pure module: no Instances, no services.
 */
import { NetReader, NetWriter } from "./codec";
import { MAX_PLAYERS, SLOT_NONE } from "./mpConfig";

/** the remote, in ReplicatedStorage/Net (shared/net/protocol.ts MP_REMOTES names it too: test:net checks the two agree) */
export const REMOTE_SPECTATE = "Spectate";
/** PacketKind.Spectate (shared/net/protocol.ts) */
export const SPECTATE_KIND = 7;
/** the layouts below; any other value in the header's low nibble is another protocol */
export const SPECTATE_WIRE_VERSION = 1;
export const SPECTATE_HEADER = SPECTATE_KIND * 16 + SPECTATE_WIRE_VERSION;
/** "nobody": the viewer's own body (shared/net/mpConfig.ts SLOT_NONE, re-exported for a client short of registers) */
export const SPECTATE_NONE = SLOT_NONE;
export const SPECTATE_ASK_BYTES = 2;
export const SPECTATE_STATE_BYTES = 3;

/**
 * §8.2 for this remote, on top of the connection's flood line: a token bucket per player. Arrows held or tapped as
 * fast as a thumb goes are a few a second; past the bucket an ask is dropped without an answer (the last answer stands).
 */
export const SPECTATE_RATE = 4;
export const SPECTATE_BURST = 6;

/** what a client may ask */
export const SpectateOp = {
	/** back to my own body (the card) */
	Stop: 0,
	/** start, or the next survivor in slot order */
	Next: 1,
	/** the previous survivor in slot order (following nobody: the one before my own slot) */
	Previous: 2,
} as const;
export type SpectateOp = (typeof SpectateOp)[keyof typeof SpectateOp];
const SPECTATE_OP_MAX = 2;

/** why the server says what it says (S→C) */
export const SpectateWhy = {
	/** the ask was taken: this is the target now */
	Following: 0,
	/** the target fell, left the world or stood idle (a body left behind): the next one, unasked */
	Moved: 1,
	/** the client asked to stop */
	Stopped: 2,
	/** this survivor is not dead (daybreak, a Rebirth, a new town): nobody to watch, play */
	Alive: 3,
	/** nobody else is standing: there is nobody to follow (MP-22's window is open) */
	Nobody: 4,
} as const;
export type SpectateWhy = (typeof SpectateWhy)[keyof typeof SpectateWhy];
const SPECTATE_WHY_MAX = 4;

/** a reason that comes with a target (the others come with SLOT_NONE) */
export function whyHasTarget(why: number): boolean {
	return why === SpectateWhy.Following || why === SpectateWhy.Moved;
}

export interface SpectateState {
	/** the slot this client's interest is centred on, or SLOT_NONE: its own body */
	target: number;
	why: SpectateWhy;
}

export function encodeSpectateAsk(op: SpectateOp): buffer | undefined {
	if (!typeIs(op, "number") || op % 1 !== 0 || op < 0 || op > SPECTATE_OP_MAX) return undefined;
	const w = new NetWriter(SPECTATE_ASK_BYTES, SPECTATE_ASK_BYTES);
	w.u8(SPECTATE_HEADER);
	w.u8(op);
	return w.finish();
}

/** undefined for anything that is not exactly one ask of this version (§8.1: never trust the client) */
export function decodeSpectateAsk(payload: unknown): SpectateOp | undefined {
	if (!typeIs(payload, "buffer")) return undefined;
	if (buffer.len(payload) !== SPECTATE_ASK_BYTES) return undefined;
	const r = new NetReader(payload);
	if (r.u8() !== SPECTATE_HEADER) return undefined;
	const op = r.u8();
	if (!r.done() || op > SPECTATE_OP_MAX) return undefined;
	return op as SpectateOp;
}

/** a target 0..MAX_PLAYERS-1 with Following/Moved, SLOT_NONE with the others; anything else is refused here too */
export function encodeSpectateState(s: SpectateState): buffer | undefined {
	const why = s.why;
	if (!typeIs(why, "number") || why % 1 !== 0 || why < 0 || why > SPECTATE_WHY_MAX) return undefined;
	const target = s.target;
	if (!typeIs(target, "number") || target % 1 !== 0) return undefined;
	if (whyHasTarget(why) ? target < 0 || target >= MAX_PLAYERS : target !== SLOT_NONE) return undefined;
	const w = new NetWriter(SPECTATE_STATE_BYTES, SPECTATE_STATE_BYTES);
	w.u8(SPECTATE_HEADER);
	w.u8(target);
	w.u8(why);
	return w.finish();
}

export function decodeSpectateState(payload: unknown): SpectateState | undefined {
	if (!typeIs(payload, "buffer")) return undefined;
	if (buffer.len(payload) !== SPECTATE_STATE_BYTES) return undefined;
	const r = new NetReader(payload);
	if (r.u8() !== SPECTATE_HEADER) return undefined;
	const target = r.u8();
	const why = r.u8();
	if (!r.done() || why > SPECTATE_WHY_MAX) return undefined;
	if (whyHasTarget(why) ? target >= MAX_PLAYERS : target !== SLOT_NONE) return undefined;
	return { target, why: why as SpectateWhy };
}

/**
 * The next survivor to watch, in slot order (MP-28: the cycle is stable -- the same order on every press and every
 * screen): from `from` (or, following nobody, from the viewer's own slot) one step `dir` (+1 or -1) at a time round the
 * slots, the first `eligible` one that is not the viewer. SLOT_NONE when there is none. Allocates nothing.
 */
export function nextSpectateTarget(
	viewer: number,
	from: number,
	dir: number,
	eligible: (slot: number) => boolean,
): number {
	const step = dir < 0 ? MAX_PLAYERS - 1 : 1;
	const start = from >= 0 && from < MAX_PLAYERS ? from : viewer >= 0 && viewer < MAX_PLAYERS ? viewer : 0;
	let slot = start;
	for (let i = 0; i < MAX_PLAYERS; i++) {
		slot = (slot + step) % MAX_PLAYERS;
		if (slot !== viewer && eligible(slot)) return slot;
	}
	return SLOT_NONE;
}
