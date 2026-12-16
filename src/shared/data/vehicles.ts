/*
 * The town's street vehicles (docs/DESIGN_RULES.md VEI-04, VEI-06): which bodies park where, how big each one is and
 * what paint it wears -- as DATA, read by the town generator (shared/game/world.ts `parkCars`: the body, its rect and
 * its paint), by the art generator (tools/gen-world-art.mjs: car0..car6 and their trim, damage, wreck and snow) and
 * by the drawing (client/view/worldView.ts `drawCarArt`).
 *
 * The owner asked (2026-12-16) for "a variedade de veículos novos (uma van, um caminhão de carga, ônibus, etc)",
 * normal and snowed on in the Christmas theme, the old cars too. So beside the four cars (sedan, hatchback, pickup,
 * SUV, picked by a hash of the spot as before) the curb now holds:
 *  - a panel van, on any street (more of them where the shops are: deliveries);
 *  - a box truck and a city bus, on the avenues only: they are wider than a car, and a two-lane street with a car
 *    on each curb keeps exactly one lane free (VEI-03), which a 120 u body would close;
 * and every car wears a real car colour (white, silver, grey, black-ish, blue, red...) instead of Dead Town's 26 even
 * hues, which put pink and lime cars in every street. No green-grey (the zombies' skin) and no true black (it is lost
 * in the night).
 *
 * The body is part of the solid (its rect), so it is chosen with an exact hash (world.ts `treeHash`), the same on the
 * server and every client (MP-26); the paint only colours, so it may ride on `hash01`.
 *
 * This module imports nothing (the art generator reads it with a bare TypeScript transpile).
 */

/** the four car bodies of the art (sedan, hatchback, pickup, SUV): drawn by a hash of the spot when `body` is unset */
export const CAR_STYLES = 4;
/** a panel van */
export const BODY_VAN = 4;
/** a box truck: a painted cab and a white cargo box */
export const BODY_TRUCK = 5;
/** a city bus in its line's livery */
export const BODY_BUS = 6;
/** every body the art draws (car0..car6) */
export const VEHICLE_STYLES = 7;

/** length and width of each big body in world units (4 u a texel; ESC-01: a 5 m van, a 7.5 m truck, a 9 m bus at the town's ~0.8 scale) */
const BIG_L: ReadonlyArray<number> = [220, 320, 480];
const BIG_W: ReadonlyArray<number> = [100, 120, 120];

/** how long a parked vehicle is (a car's TOWN.CAR_L when `body` is a car or unset) */
export function bodyLength(body: number | undefined, carL: number): number {
	return body === undefined || body < CAR_STYLES ? carL : BIG_L[body - CAR_STYLES];
}

/** how wide a parked vehicle is (a car's TOWN.CAR_W when `body` is a car or unset) */
export function bodyWidth(body: number | undefined, carW: number): number {
	return body === undefined || body < CAR_STYLES ? carW : BIG_W[body - CAR_STYLES];
}

/**
 * Which body parks on this spot of the curb (`roll` an exact 0..1 hash of it), undefined for a car. Of a hundred
 * parked vehicles: on a street 10 vans (16 by the shops); on an avenue 12 vans, 14 trucks (18 by the shops) and 14 buses
 * -- asked for, since a long body often finds no room and steps down to a smaller one (world.ts `parkCars`).
 */
export function streetBody(roll: number, avenue: boolean, shops: boolean): number | undefined {
	let edge = avenue ? 0.12 : shops ? 0.16 : 0.1;
	if (roll < edge) return BODY_VAN;
	if (!avenue) return undefined;
	edge += shops ? 0.18 : 0.14;
	if (roll < edge) return BODY_TRUCK;
	edge += 0.14;
	if (roll < edge) return BODY_BUS;
	return undefined;
}

/** a car's paint: the colour and its share of the town's cars (the common colours of real streets, VEI-04) */
export interface Paint {
	rgb: [number, number, number];
	share: number;
}

export const CAR_PAINTS: ReadonlyArray<Paint> = [
	{ rgb: [214, 214, 208], share: 20 }, // white
	{ rgb: [168, 172, 176], share: 17 }, // silver
	{ rgb: [112, 116, 122], share: 13 }, // grey
	{ rgb: [60, 62, 68], share: 12 }, // charcoal (a "black" car that still reads at night)
	{ rgb: [64, 92, 132], share: 10 }, // blue
	{ rgb: [148, 52, 50], share: 8 }, // red
	{ rgb: [46, 58, 88], share: 5 }, // navy
	{ rgb: [184, 168, 136], share: 5 }, // beige
	{ rgb: [104, 44, 48], share: 4 }, // maroon
	{ rgb: [110, 84, 62], share: 3 }, // brown
	{ rgb: [196, 164, 72], share: 2 }, // yellow
	{ rgb: [128, 154, 176], share: 1 }, // light blue
];

/** a bus line's livery: the town's lines are mustard, blue and red */
export const BUS_LIVERIES: ReadonlyArray<[number, number, number]> = [
	[196, 160, 64],
	[70, 110, 150],
	[166, 60, 56],
];

/** the paint for `roll` (0..1): a bus by its line's livery, anything else by the share of each car colour */
export function paintOf(roll: number, body: number | undefined): [number, number, number] {
	if (body === BODY_BUS) {
		return BUS_LIVERIES[math.min(math.floor(roll * BUS_LIVERIES.size()), BUS_LIVERIES.size() - 1)];
	}
	let total = 0;
	for (const p of CAR_PAINTS) total += p.share;
	let at = roll * total;
	for (const p of CAR_PAINTS) {
		if (at < p.share) return p.rgb;
		at -= p.share;
	}
	return CAR_PAINTS[CAR_PAINTS.size() - 1].rgb;
}

/** where the driver's door hinges, as a share of the length from the middle toward the nose (the cab is up front) */
export function doorHinge(body: number | undefined): number {
	if (body === BODY_VAN) return 0.2;
	if (body === BODY_TRUCK) return 0.36;
	if (body === BODY_BUS) return 0.4;
	return 0.1;
}
