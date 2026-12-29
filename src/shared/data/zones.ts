/*
 * Danger zones (DESIGN_RULES IA-10; the owner, 27 Dec 2026: "que a cada distância, mais fortes são os inimigos").
 * The town's centre, where survivors arrive (they spawn within 1400 u of it), is zone 1; every ZONE_STEP farther from
 * it the dead the horde spawns there are tougher, hit harder and are worth more XP. The town stops at zone 5; past it
 * the city goes on without end (MP-33) and so do the zones, one more every ZONE_STEP. Speed does not change: a
 * survivor can always run back towards the centre. Pure: the server's horde reads it at spawn, the client to say
 * which zone.
 */

/** world units from the centre per zone */
export const ZONE_STEP = 3500;
/** the last zone of the town itself: its edges and corners, where the bosses' plazas are */
export const ZONE_MAX = 5;

/**
 * The zone of the point (x, y) for a town of width × height: 1..ZONE_MAX inside its rect, and as far as the distance
 * goes outside it (the city round it)
 */
export function zoneAt(x: number, y: number, width: number, height: number): number {
	const dx = x - width / 2;
	const dy = y - height / 2;
	const zone = 1 + math.floor(math.sqrt(dx * dx + dy * dy) / ZONE_STEP);
	if (x >= 0 && y >= 0 && x <= width && y <= height) return math.min(ZONE_MAX, zone);
	return zone;
}

/** what a zone multiplies a spawned zombie's health by */
export function zoneHp(zone: number): number {
	return 1 + 0.35 * (zone - 1);
}

/** ...its damage */
export function zoneDamage(zone: number): number {
	return 1 + 0.2 * (zone - 1);
}

// ---------------------------------------------------------------- the level of a body (IA-11)

/*
 * One number says how tough a zombie is and what it pays: the zone it was born in (above) plus LEVEL_DAY_STEP for
 * each step of the day's difficulty (every 15 days, `difficultyOfDay`: double, then triple the health), plus one for
 * the big walker (half as much health again). It is shown under the body (client/view/zombieTags.ts) and its XP grows
 * with it (the owner, 29 Dec 2026: "quanto maior nível, maior recompensa de XP").
 */
/** levels one step of the day's difficulty is worth */
export const LEVEL_DAY_STEP = 3;
/** what each level above 1 adds to the XP, as a share of the body's own */
export const LEVEL_EXP_STEP = 0.5;

export function zombieLevel(zone: number, difficulty: number, big: boolean): number {
	return zone + LEVEL_DAY_STEP * difficulty + (big ? 1 : 0);
}

/** the XP a body of `base` XP (its type's, shared/data/zombies.ts) is worth at `level` */
export function levelExp(base: number, level: number): number {
	return math.floor(base * (1 + LEVEL_EXP_STEP * (level - 1)));
}

/** what the feed says on crossing into a zone (each its own lang.ts entry) */
export const ZONE_NOTICES: ReadonlyArray<string> = [
	"Zone 1: the centre of town",
	"Zone 2: the dead are stronger here",
	"Zone 3: the dead are much stronger here",
	"Zone 4: dangerous dead ahead",
	"Zone 5: the deadliest part of town",
];

/** past the town's last zone the number is not called, only the way it went (each its own lang.ts entry) */
export const CITY_FARTHER = "Farther out into the city: the dead grow stronger";
export const CITY_BACK = "Back towards the town centre: the dead grow weaker";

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
		const was = this.zone;
		this.zone = now;
		this.held = 0;
		if (now <= ZONE_MAX) return ZONE_NOTICES[now - 1];
		return now > was ? CITY_FARTHER : CITY_BACK;
	}
}
