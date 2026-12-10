/**
 * The town's character (DESIGN_RULES EDI-25): what a town has -- how many schools, hospitals, gas stations, parks and
 * fire stations, how many of each shop, how big each shop stands -- is dealt from its seed, not fixed. A small North
 * American town is not the same town twice: one has a third school and no pawn shop, another a gas station at every
 * exit and two bakeries, and no two bakeries are the same size.
 *
 * Everything here is a pure function of the seed (and of the block it is asked about), drawn from its OWN generator and
 * never from the town's: the roads, the lots and the houses of a seed come out exactly as they did before, the server
 * and every client deal the same town (docs/MULTIPLAYER.md §4.5, `npm run test:seed`), and no module here reads the
 * clock, a Map's order or the platform's libm.
 *
 * world.ts exports the top of each range (SCHOOLS, HOSPITALS, GAS_STATIONS, FIRE_STATIONS, SHOP_QUOTA's `cap`) as the
 * town's MAXIMUM: tools/validate-world.mjs checks no town goes past it, and the weekly sweep proves it.
 */

/** [fewest, most] a town may have of each civic kind */
export const TOWN_RANGE = {
	schools: [3, 5],
	hospitals: [3, 5],
	gas: [4, 6],
	parks: [9, 15],
	fire: [2, 3],
} as const;

/** how much a shop's footprint may differ from its type's plan: its width, and its depth (quarter-steps of 8 u) */
export const SIZE_SPREAD = { wLo: 0.96, wHi: 1.18, hLo: 0.96, hHi: 1.12 } as const;

export interface TownProfile {
	schools: number;
	hospitals: number;
	gas: number;
	parks: number;
	fire: number;
	/** how many cards of each shop kind the town's stock holds (a kind with 0 has no shop in this town) */
	shops: Array<{ type: number; cap: number }>;
}

/** MINSTD (Park–Miller), the town generator's own: every product stays below 2^53, so it is exact in Luau doubles */
function stream(seed: number): () => number {
	let s = math.floor(math.abs(seed)) % 2147483647;
	if (s === 0) s = 1;
	const draw = (): number => {
		s = (s * 48271) % 2147483647;
		return (s - 1) / 2147483646;
	};
	// the first draws of two near seeds are close: mix a few away
	draw();
	draw();
	draw();
	return draw;
}

function between(draw: () => number, lo: number, hi: number): number {
	return math.min(hi, lo + math.floor(draw() * (hi - lo + 1)));
}

/**
 * `quota`: SHOP_QUOTA, whose `cap` is the MOST of a kind a town may have; `essential`: what every town has at least of
 * a kind (world.ts SHOP_ESSENTIAL). A kind has between one fewer and one more than its everyday count (`cap` - 1), and
 * never fewer than the essential ones.
 */
export function townProfile(
	seed: number,
	quota: ReadonlyArray<{ type: number; cap: number }>,
	essential: Record<number, number>,
): TownProfile {
	const draw = stream(seed + 7919);
	const p: TownProfile = {
		schools: between(draw, TOWN_RANGE.schools[0], TOWN_RANGE.schools[1]),
		hospitals: between(draw, TOWN_RANGE.hospitals[0], TOWN_RANGE.hospitals[1]),
		gas: between(draw, TOWN_RANGE.gas[0], TOWN_RANGE.gas[1]),
		parks: between(draw, TOWN_RANGE.parks[0], TOWN_RANGE.parks[1]),
		fire: between(draw, TOWN_RANGE.fire[0], TOWN_RANGE.fire[1]),
		shops: [],
	};
	for (const q of quota) {
		const must = essential[q.type] ?? 0;
		p.shops.push({ type: q.type, cap: math.max(must, between(draw, q.cap - 2, q.cap)) });
	}
	return p;
}

/** how many of `type` the town stocks */
export function shopCap(p: TownProfile, kind: number): number {
	for (const s of p.shops) {
		if (s.type === kind) return s.cap;
	}
	return 0;
}

/**
 * The footprint of one shop of `type` on the lot at (c, r): its plan's width and depth times a factor drawn from the
 * town, the kind and the block -- the same everywhere, drawing nothing from the town's generator. Snapped to 8 u (the
 * grid the buildings stand on).
 */
export function sizedShop(
	seed: number,
	kind: number,
	c: number,
	r: number,
	w: number,
	h: number,
): { w: number; h: number } {
	const draw = stream(seed * 3 + kind * 7919 + c * 104729 + r * 1299709);
	const fw = SIZE_SPREAD.wLo + draw() * (SIZE_SPREAD.wHi - SIZE_SPREAD.wLo);
	const fh = SIZE_SPREAD.hLo + draw() * (SIZE_SPREAD.hHi - SIZE_SPREAD.hLo);
	return { w: math.floor((w * fw) / 8 + 0.5) * 8, h: math.floor((h * fh) / 8 + 0.5) * 8 };
}
