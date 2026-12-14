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

/** The minimum state needed to decide whether a spectator target is eligible. */
export interface SpectatorTargetStatus {
	dead: boolean;
	idle: boolean;
}

/** A dead viewer may follow only a different, present, living and active survivor. */
export function canSpectate(
	viewerSlot: number,
	viewerDead: boolean,
	targetSlot: number,
	target: SpectatorTargetStatus | undefined,
): boolean {
	return viewerDead && viewerSlot !== targetSlot && target !== undefined && !target.dead && !target.idle;
}

/** Viewer slots that must stop following when `slot` leaves or becomes unavailable. Does not mutate the map. */
export function spectatorsAffectedBySlot(targets: ReadonlyMap<number, number>, slot: number): Array<number> {
	const affected = new Array<number>();
	affected.push(slot);
	for (const [viewer, target] of targets) {
		if (viewer !== slot && target === slot) affected.push(viewer);
	}
	return affected;
}
