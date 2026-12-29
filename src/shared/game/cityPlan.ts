/*
 * The layout of the city over the WHOLE plane (docs/DESIGN_RULES.md MP-33, CID-06): where every street line runs, which
 * cells are joined into one big block, which of those is a park. The town the seed builds (world.ts generateTown) is
 * the middle of it, and the city goes on round it block by block for as far as anybody walks (./sprawl.ts).
 *
 * Everything here is a pure function of the seed and of whole numbers: the server and every client lay the same city,
 * and any block can be asked for on its own, in any order (MP-26). No clock, no random stream, no libm.
 *
 * A GRID OF CELLS. Line `k` of an axis is a road; cell `c` lies between line c and line c + 1. The town's lines are
 * 0 .. N (0 and N are its ring streets) and its cells 0 .. N - 1; lines and cells go on both ways past them.
 * A BLOCK is one cell, or a rectangle of cells with the streets between them taken out: that is where T junctions,
 * long blocks, superblocks and the big parks come from (CID-06).
 */
import { TOWN } from "shared/engine/constants";
import type { Crossing, Rect, Road } from "./world";

export interface RoadLine {
	/** where the road starts (its west or north kerb) */
	at: number;
	size: number;
	avenue: boolean;
}

/** a rectangle of cells that is one block, inclusive on both ends */
export interface Block {
	c0: number;
	r0: number;
	c1: number;
	r1: number;
	/** a big park (Central Park): the whole block is one */
	park: boolean;
}

export interface CityPlan {
	seed: number;
	/** the town's lines along x and y, the ring streets at both ends */
	xs: Array<RoadLine>;
	ys: Array<RoadLine>;
	/** the town's joined blocks (`planTownBlocks`) */
	town: Array<Block>;
	/** the joined blocks of each district outside the town, made when first asked for */
	districts: Map<number, Array<Block>>;
}

/** the mean distance between two lines outside the town */
export const PITCH = TOWN.LOT_TARGET + TOWN.ROAD_W;
/** how far a line outside the town strays from the even spacing: blocks from ~1180 to ~1890 u wide */
const JITTER = 176;
/** outside the town every so many lines is another avenue; the town's own two go on for ever too */
const AVENUE_EVERY = 7;
/** a district of the outer city: this many cells square; a joined block never crosses its border */
export const DISTRICT = 5;
/** share of the districts with a big park, and the chance of each of its other joined blocks */
const DISTRICT_PARK = 0.45;
const DISTRICT_JOIN = 0.55;
const DISTRICT_JOINS = 4;
/** share of the streets (not avenues: those always) with trees on both sides */
export const TREE_LINED_SHARE = 0.55;
/** cells run from -CELL_REACH to CELL_REACH - 1 on each axis: the ids of the blocks end there (./sprawl.ts) */
export const CELL_REACH = 724;
/** the town's superblocks: how many are tried */
const TOWN_JOIN_TRIES = 18;

const P = 999983;

function wrap(v: number): number {
	const m = math.floor(v) % P;
	return m < 0 ? m + P : m;
}

/**
 * An exact 0..1 hash of the seed and three whole numbers: the same on every machine and in the Node harnesses (which
 * keep a negative remainder where Luau does not: `wrap`)
 */
export function cityHash(seed: number, a: number, b: number, tag: number): number {
	let s = (wrap(a) * 7919 + wrap(b) * 4099 + wrap(tag) * 104729 + wrap(seed) * 131 + 12345) % P;
	s = (s * s + 7) % P;
	s = (s * 48271 + 11) % P;
	s = (s * s + wrap(tag) + 13) % P;
	s = (s * 16807 + wrap(seed)) % P;
	return s / P;
}

export function newPlan(seed: number, xs: Array<RoadLine>, ys: Array<RoadLine>): CityPlan {
	return { seed, xs, ys, town: [], districts: new Map() };
}

function snap8(v: number): number {
	return math.floor(v / 8 + 0.5) * 8;
}

/** line `k` of the axis: the town's own, or one of the outer city's */
export function lineAt(plan: CityPlan, vertical: boolean, k: number): RoadLine {
	const town = vertical ? plan.xs : plan.ys;
	const n = town.size() - 1;
	if (k >= 0 && k <= n) return town[k];
	const from = k < 0 ? -k : k - n;
	const base = k < 0 ? town[0].at + k * PITCH : town[n].at + (k - n) * PITCH;
	const avenue = from % AVENUE_EVERY === 0;
	const size = avenue ? TOWN.AVENUE_W : TOWN.ROAD_W;
	const j = snap8((cityHash(plan.seed, k, vertical ? 1 : 2, 11) * 2 - 1) * JITTER);
	return { at: base + j - (size - TOWN.ROAD_W) / 2, size, avenue };
}

/** where cell `c` of the axis begins and ends: between the two roads */
export function cellSpan(plan: CityPlan, vertical: boolean, c: number): [number, number] {
	const a = lineAt(plan, vertical, c);
	return [a.at + a.size, lineAt(plan, vertical, c + 1).at];
}

/** the cell (or the line's cell) a coordinate lies in: line c .. the next line */
export function cellOf(plan: CityPlan, vertical: boolean, v: number): number {
	const town = vertical ? plan.xs : plan.ys;
	const n = town.size() - 1;
	let c: number;
	if (v < town[0].at) {
		c = math.floor((v - town[0].at) / PITCH);
	} else if (v >= town[n].at) {
		c = n + math.floor((v - town[n].at) / PITCH);
	} else {
		c = 0;
		while (c < n - 1 && town[c + 1].at <= v) c++;
		return c;
	}
	// the jitter moves a line by less than half a pitch: one step either way settles it
	while (lineAt(plan, vertical, c).at > v) c--;
	while (lineAt(plan, vertical, c + 1).at <= v) c++;
	return c;
}

export function townCells(plan: CityPlan, vertical: boolean): number {
	return (vertical ? plan.xs : plan.ys).size() - 1;
}

export function inTown(plan: CityPlan, c: number, r: number): boolean {
	return c >= 0 && r >= 0 && c < townCells(plan, true) && r < townCells(plan, false);
}

function overlaps(a: Block, b: Block): boolean {
	return a.c0 <= b.c1 && a.c1 >= b.c0 && a.r0 <= b.r1 && a.r1 >= b.r0;
}

/** would the join take out a stretch of an avenue? (an avenue is never interrupted) */
function cutsAvenue(plan: CityPlan, b: Block): boolean {
	for (let k = b.c0 + 1; k <= b.c1; k++) if (lineAt(plan, true, k).avenue) return true;
	for (let k = b.r0 + 1; k <= b.r1; k++) if (lineAt(plan, false, k).avenue) return true;
	return false;
}

function fits(plan: CityPlan, list: Array<Block>, b: Block): boolean {
	if (cutsAvenue(plan, b)) return false;
	for (const o of list) if (overlaps(o, b)) return false;
	return true;
}

/** the joined blocks of the outer district (dx, dy): a big park now and then, a few long or double blocks */
function districtBlocks(plan: CityPlan, dx: number, dy: number): Array<Block> {
	const key = (dx + CELL_REACH) * 2048 + (dy + CELL_REACH);
	let list = plan.districts.get(key);
	if (list !== undefined) return list;
	list = [];
	const x0 = dx * DISTRICT;
	const y0 = dy * DISTRICT;
	const roll = (tag: number) => cityHash(plan.seed, dx, dy, tag);
	const place = (w: number, h: number, tag: number, park: boolean) => {
		const c0 = x0 + math.floor(roll(tag) * (DISTRICT - w + 1));
		const r0 = y0 + math.floor(roll(tag + 1) * (DISTRICT - h + 1));
		const b = { c0, r0, c1: c0 + w - 1, r1: r0 + h - 1, park };
		// (never a cell of the town: its blocks are its own)
		if (b.c1 >= 0 && b.r1 >= 0 && b.c0 < townCells(plan, true) && b.r0 < townCells(plan, false)) return;
		if (fits(plan, list as Array<Block>, b)) (list as Array<Block>).push(b);
	};
	if (roll(21) < DISTRICT_PARK) {
		const tall = roll(22) < 0.5;
		place(tall ? 2 : 3, tall ? 3 : 2, 23, true);
	}
	for (let i = 0; i < DISTRICT_JOINS; i++) {
		if (roll(31 + i) >= DISTRICT_JOIN) continue;
		const shape = roll(41 + i);
		place(shape < 0.45 ? 2 : shape < 0.9 ? 1 : 2, shape < 0.45 ? 1 : 2, 51 + i * 2, false);
	}
	plan.districts.set(key, list);
	return list;
}

/** the block cell (c, r) is part of */
export function blockOf(plan: CityPlan, c: number, r: number): Block {
	const list = inTown(plan, c, r)
		? plan.town
		: districtBlocks(plan, math.floor(c / DISTRICT), math.floor(r / DISTRICT));
	for (const b of list) if (c >= b.c0 && c <= b.c1 && r >= b.r0 && r <= b.r1) return b;
	return { c0: c, r0: r, c1: c, r1: r, park: false };
}

function sameBlock(plan: CityPlan, c: number, r: number, c2: number, r2: number): boolean {
	const b = blockOf(plan, c, r);
	return c2 >= b.c0 && c2 <= b.c1 && r2 >= b.r0 && r2 <= b.r1;
}

/** is there a stretch of street on vertical line `k` beside row `r`? (not inside a joined block) */
export function hasV(plan: CityPlan, k: number, r: number): boolean {
	return !sameBlock(plan, k - 1, r, k, r);
}

/** ... on horizontal line `k` beside column `c`? */
export function hasH(plan: CityPlan, c: number, k: number): boolean {
	return !sameBlock(plan, c, k - 1, c, k);
}

/** do a street along x and a street along y meet at vertical line `k`, horizontal line `j`? */
export function junctionAt(plan: CityPlan, k: number, j: number): boolean {
	return (hasV(plan, k, j - 1) || hasV(plan, k, j)) && (hasH(plan, k - 1, j) || hasH(plan, k, j));
}

export function junctionRect(plan: CityPlan, k: number, j: number): Rect {
	const v = lineAt(plan, true, k);
	const h = lineAt(plan, false, j);
	return { x: v.at, y: h.at, w: v.size, h: h.size };
}

/** the zebra crossings of the junction (k, j): one on each arm that exists, in line with the sidewalks it joins */
export function crossingsAt(plan: CityPlan, k: number, j: number, out: Array<Crossing>): Array<Crossing> {
	const q = junctionRect(plan, k, j);
	const SW = TOWN.SIDEWALK;
	const d = SW - 16;
	if (hasV(plan, k, j - 1)) out.push({ x: q.x, y: q.y - SW + 8, w: q.w, h: d, vertical: true });
	if (hasV(plan, k, j)) out.push({ x: q.x, y: q.y + q.h + 8, w: q.w, h: d, vertical: true });
	if (hasH(plan, k - 1, j)) out.push({ x: q.x - SW + 8, y: q.y, w: d, h: q.h, vertical: false });
	if (hasH(plan, k, j)) out.push({ x: q.x + q.w + 8, y: q.y, w: d, h: q.h, vertical: false });
	return out;
}

/** how a street line is planted: one pitch for both its kerbs, whoever lays the block beside it */
export function lineStyle(
	plan: CityPlan,
	vertical: boolean,
	k: number,
): { pitch: number; phase: number; treeLined: boolean } {
	const axis = vertical ? 1 : 2;
	const pitch = snap8(
		TOWN.TREE_PITCH_MIN + cityHash(plan.seed, k, axis, 12) * (TOWN.TREE_PITCH_MAX - TOWN.TREE_PITCH_MIN),
	);
	return {
		pitch,
		phase: math.floor(cityHash(plan.seed, k, axis, 13) * pitch),
		treeLined: lineAt(plan, vertical, k).avenue || cityHash(plan.seed, k, axis, 14) < TREE_LINED_SHARE,
	};
}

/**
 * The street of line `k` from cell `from` to cell `to` of the other axis (both ends' junctions included), with an
 * avenue's planted median broken at every junction
 */
export function roadRun(plan: CityPlan, vertical: boolean, k: number, from: number, to: number): Road {
	const line = lineAt(plan, vertical, k);
	const first = lineAt(plan, !vertical, from);
	const last = lineAt(plan, !vertical, to + 1);
	const a = first.at;
	const b = last.at + last.size;
	const road: Road = {
		x: vertical ? line.at : a,
		y: vertical ? a : line.at,
		w: vertical ? line.size : b - a,
		h: vertical ? b - a : line.size,
		vertical,
		avenue: line.avenue,
		treeLined: lineStyle(plan, vertical, k).treeLined,
		medians: [],
	};
	if (!line.avenue) return road;
	const SW = TOWN.SIDEWALK;
	const off = (line.size - TOWN.MEDIAN_W) / 2;
	let lo = a;
	for (let j = from; j <= to + 1; j++) {
		const meets = vertical ? junctionAt(plan, k, j) : junctionAt(plan, j, k);
		if (!meets) continue;
		const cross = lineAt(plan, !vertical, j);
		const hi = cross.at - SW - 16;
		if (hi - lo >= 200) {
			road.medians.push(
				vertical
					? { x: line.at + off, y: lo, w: TOWN.MEDIAN_W, h: hi - lo }
					: { x: lo, y: line.at + off, w: hi - lo, h: TOWN.MEDIAN_W },
			);
		}
		lo = cross.at + cross.size + SW + 16;
	}
	if (b - lo >= 200) {
		road.medians.push(
			vertical
				? { x: line.at + off, y: lo, w: TOWN.MEDIAN_W, h: b - lo }
				: { x: lo, y: line.at + off, w: b - lo, h: TOWN.MEDIAN_W },
		);
	}
	return road;
}

/**
 * The town's joined blocks: one big park near the avenues' crossing and a handful of long and double blocks, never on
 * downtown (Main Street keeps its blocks) and never across an avenue. `avX`, `avY`: the avenues' lines.
 */
export function planTownBlocks(plan: CityPlan, avX: number, avY: number, reach: number): void {
	const nx = townCells(plan, true);
	const ny = townCells(plan, false);
	const downtown = (c: number, r: number) => {
		const nearX = c === avX - 1 || c === avX;
		const nearY = r === avY - 1 || r === avY;
		return (
			(nearX && r >= avY - 1 - reach && r <= avY + reach) || (nearY && c >= avX - 1 - reach && c <= avX + reach)
		);
	};
	const clear = (b: Block) => {
		if (b.c0 < 0 || b.r0 < 0 || b.c1 >= nx || b.r1 >= ny || !fits(plan, plan.town, b)) return false;
		for (let c = b.c0; c <= b.c1; c++) {
			for (let r = b.r0; r <= b.r1; r++) if (downtown(c, r)) return false;
		}
		return true;
	};
	// the park: the places nearest the crossing that take it (2 x 3 or 3 x 2 cells), one of the few nearest
	const tall = cityHash(plan.seed, 0, 0, 61) < 0.5;
	const spots: Array<{ b: Block; d: number }> = [];
	for (const [w, h] of [
		[tall ? 2 : 3, tall ? 3 : 2],
		[tall ? 3 : 2, tall ? 2 : 3],
	]) {
		for (let c0 = 0; c0 + w <= nx; c0++) {
			for (let r0 = 0; r0 + h <= ny; r0++) {
				const b = { c0, r0, c1: c0 + w - 1, r1: r0 + h - 1, park: true };
				if (!clear(b)) continue;
				const dx = c0 + w / 2 - avX;
				const dy = r0 + h / 2 - avY;
				spots.push({ b, d: dx * dx + dy * dy });
			}
		}
		if (spots.size() > 0) break;
	}
	// (a stable order: the nearest first, ties by place)
	const near: Array<{ b: Block; d: number }> = [];
	for (const s of spots) {
		near.push(s);
		let i = near.size() - 1;
		while (i > 0 && near[i - 1].d > s.d) {
			near[i] = near[i - 1];
			i--;
		}
		near[i] = s;
	}
	if (near.size() > 0) {
		const pick = math.floor(cityHash(plan.seed, 0, 0, 62) * math.min(6, near.size()));
		plan.town.push(near[pick].b);
	}
	for (let i = 0; i < TOWN_JOIN_TRIES; i++) {
		const shape = cityHash(plan.seed, i, 1, 63);
		const w = shape < 0.45 ? 2 : shape < 0.9 ? 1 : 2;
		const h = shape < 0.45 ? 1 : 2;
		const c0 = math.floor(cityHash(plan.seed, i, 2, 64) * (nx - w + 1));
		const r0 = math.floor(cityHash(plan.seed, i, 3, 65) * (ny - h + 1));
		const b = { c0, r0, c1: c0 + w - 1, r1: r0 + h - 1, park: false };
		if (clear(b)) plan.town.push(b);
	}
}
