/*
 * Danger zones (DESIGN_RULES WAV-ZONE; the owner, 27 Dec 2026: "que a cada distância, mais fortes são os inimigos").
 * The town's centre, where survivors arrive (they spawn within 1400 u of it), is zone 1; every ZONE_STEP farther from
 * it the dead the horde spawns there are tougher, hit harder and are worth more XP. Speed does not change: a survivor
 * can always run back towards the centre. Pure: the server's horde reads it at spawn, the client to say which zone.
 */

/** world units from the centre per zone */
export const ZONE_STEP = 3500;
/** the last zone: the town's edges and corners, where the bosses' plazas are */
export const ZONE_MAX = 5;

/** 1..ZONE_MAX for the point (x, y) of a world of width × height */
export function zoneAt(x: number, y: number, width: number, height: number): number {
	const dx = x - width / 2;
	const dy = y - height / 2;
	return math.min(ZONE_MAX, 1 + math.floor(math.sqrt(dx * dx + dy * dy) / ZONE_STEP));
}

/** what a zone multiplies a spawned zombie's health by */
export function zoneHp(zone: number): number {
	return 1 + 0.35 * (zone - 1);
}

/** ...its damage */
export function zoneDamage(zone: number): number {
	return 1 + 0.2 * (zone - 1);
}

/** ...and the XP it is worth */
export function zoneExp(zone: number): number {
	return 1 + 0.5 * (zone - 1);
}

/** what the feed says on crossing into a zone (each its own lang.ts entry) */
export const ZONE_NOTICES: ReadonlyArray<string> = [
	"Zone 1: the centre of town",
	"Zone 2: the dead are stronger here",
	"Zone 3: the dead are much stronger here",
	"Zone 4: dangerous dead ahead",
	"Zone 5: the deadliest part of town",
];

/** how long a survivor must stay across a boundary before it is called (s): walking along it must not spam the feed */
export const ZONE_SETTLE_S = 1.5;

/** which zone the survivor is in, and what to say when it changes */
export class ZoneWatch {
	private zone = 1;
	private held = 0;

	/** a new town: the survivor starts in its centre */
	reset(): void {
		this.zone = 1;
		this.held = 0;
	}

	step(x: number, y: number, width: number, height: number, dt: number): string | undefined {
		const now = zoneAt(x, y, width, height);
		if (now === this.zone) {
			this.held = 0;
			return undefined;
		}
		this.held += dt;
		if (this.held < ZONE_SETTLE_S) return undefined;
		this.zone = now;
		this.held = 0;
		return ZONE_NOTICES[now - 1];
	}
}
