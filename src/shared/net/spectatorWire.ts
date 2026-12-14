/*
 * Server-authoritative spectator requests (docs/ROADMAP.md, MP-21).
 * The client may ask to follow a slot, but the server checks that the requester is dead
 * and that the target is a living survivor in the same simulation.
 */
import { MAX_PLAYERS } from "./mpConfig";

export const SPECTATE_NONE = -1;

/** A target slot (0..MAX_PLAYERS-1), or -1 to stop following; malformed values are rejected. */
export function readSpectatorRequest(raw: unknown): number | undefined {
	if (!typeIs(raw, "number") || raw !== math.floor(raw)) return undefined;
	if (raw < SPECTATE_NONE || raw >= MAX_PLAYERS) return undefined;
	return raw;
}
