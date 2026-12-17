/*
 * What grows in the town on its own (docs/DESIGN_RULES.md VEG-07): a flower bed along a house's front wall, long grass
 * gone to seed in the yards nobody mows any more and round a park's edge, weeds where the park meets the sidewalk.
 *
 * Ground, never solid (COL-02): each is a flat `GroundRect` of the lot, drawn by the pixel art only (ART-04, like the
 * squares' weeds and leaves) and low -- a zombie in the long grass stands over it, whole (VEG-04). Placed last, once
 * every solid of the town stands, from an exact hash of where it lies (MP-26: integer arithmetic, the same on the
 * server and every client), never from the town's random stream: the rest of the town is, solid by solid, the one
 * before. It reserves nothing and moves nothing.
 *
 * Pure layout run once per town by shared/game/world.ts `generateTown`; like townLots.ts it never imports world.ts at
 * run time (a require cycle Luau refuses): only its types.
 */
import type { GroundKind, Lot, Rect } from "./world";
import { alongX, edgeRect } from "./townLots";
import type { TownKit } from "./townLots";

/** a flower bed: along the wall × out from it */
export const BED_ALONG = 96;
export const BED_DEPTH = 24;
/** a clump of long grass (square) and a tuft of weeds (square) */
export const GRASS = 48;
export const WEEDS = 32;

/** a bed at each end of a house's front wall, each this likely */
const BED_SHARE = 0.6;
/** long grass in a residential yard: one try per this many units each way, this likely */
const YARD_STEP = 160;
const YARD_GRASS = 0.16;
/** a park: one try per this many units; the band this deep inside its edge is the uncut verge */
const PARK_STEP = 112;
const PARK_EDGE = 128;
const PARK_EDGE_GRASS = 0.34;
const PARK_EDGE_WEEDS = 0.22;
const PARK_INNER_GRASS = 0.05;
/** what grows keeps this far off anything standing (a trunk, a bin, a bench): it lies round it, not under it */
const PAD = 8;

/** the exact hash every tree and plant is placed by (world.ts treeHash: integers only, MP-26) */
const P = 67108859;
function hash01(x: number, y: number, salt: number): number {
	let s = (math.floor(x) * 7919 + math.floor(y) * 4099 + salt * 104729 + 12345) % P;
	s = (s * s + 7) % P;
	s = (s * 48271 + 11) % P;
	s = (s * s + 13) % P;
	s = (s * 16807 + 17) % P;
	return s / P;
}

function overlaps(a: Rect, b: Rect, pad: number): boolean {
	return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

/** inside the yard, off every solid and reserved zone, off the lot's other ground and its footpaths */
function clear(kit: TownKit, lot: Lot, r: Rect, pad: number): boolean {
	const y = lot.yard;
	if (r.x < y.x || r.y < y.y || r.x + r.w > y.x + y.w || r.y + r.h > y.y + y.h) return false;
	if (!kit.canPlace(r.x, r.y, r.w, r.h, pad)) return false;
	for (const g of lot.ground) if (overlaps(g, r, 8)) return false;
	for (const p of lot.paths) if (overlaps(p, r, 8)) return false;
	return true;
}

function lay(lot: Lot, r: Rect, kind: GroundKind, look: number): void {
	lot.ground.push({ x: r.x, y: r.y, w: r.w, h: r.h, kind, variant: look });
}

/** the flower beds along each house's front wall (a bed at each end of it, the walk to the door between) */
function frontBeds(kit: TownKit, lot: Lot): void {
	for (const p of kit.placedOn(lot)) {
		if (p.type !== 1 && p.type !== 2) continue;
		const e = p.edge;
		const b = p.solid;
		const ax = alongX(e.side);
		const u0 = ax ? b.x : b.y;
		const u1 = u0 + (ax ? b.w : b.h);
		const near = ax ? b.y : b.x;
		const far = near + (ax ? b.h : b.w);
		// the front wall, as a distance from the curb
		const front = e.inward > 0 ? near - e.curb : e.curb - far;
		for (const [a, salt] of [
			[u0 + 16, 61],
			[u1 - 16 - BED_ALONG, 62],
		] as Array<[number, number]>) {
			const r = edgeRect(e, a, a + BED_ALONG, front - BED_DEPTH - 4, front - 4);
			if (hash01(r.x, r.y, salt) >= BED_SHARE) continue;
			if (!clear(kit, lot, r, 0)) continue;
			lay(lot, r, "flowers", math.floor(hash01(r.x, r.y, salt + 10) * 3));
		}
	}
}

/** long grass in a residential yard's corners nobody mowed: a few clumps, off the paths and the doors' approaches */
function yardGrass(kit: TownKit, lot: Lot): void {
	const y = lot.yard;
	for (let gy = y.y + 24; gy + GRASS <= y.y + y.h - 24; gy += YARD_STEP) {
		for (let gx = y.x + 24; gx + GRASS <= y.x + y.w - 24; gx += YARD_STEP) {
			if (hash01(gx, gy, 63) >= YARD_GRASS) continue;
			const r = { x: gx, y: gy, w: GRASS, h: GRASS };
			if (!clear(kit, lot, r, 24)) continue;
			lay(lot, r, "tallgrass", math.floor(hash01(gx, gy, 64) * 3));
		}
	}
}

/** a park's uncut verge: long grass and weeds round its edge, a rare clump inside it */
function parkGrass(kit: TownKit, lot: Lot): void {
	const y = lot.yard;
	for (let gy = y.y + 8; gy + GRASS <= y.y + y.h - 8; gy += PARK_STEP) {
		for (let gx = y.x + 8; gx + GRASS <= y.x + y.w - 8; gx += PARK_STEP) {
			// jittered off the lattice, so the clumps do not read as a grid
			const jx = gx + math.floor(hash01(gx, gy, 65) * 40);
			const jy = gy + math.floor(hash01(gx, gy, 66) * 40);
			const edge =
				jx - y.x < PARK_EDGE ||
				jy - y.y < PARK_EDGE ||
				y.x + y.w - jx - GRASS < PARK_EDGE ||
				y.y + y.h - jy - GRASS < PARK_EDGE;
			const roll = hash01(jx, jy, 67);
			if (edge && roll < PARK_EDGE_WEEDS) {
				const r = { x: jx, y: jy, w: WEEDS, h: WEEDS };
				if (clear(kit, lot, r, PAD)) lay(lot, r, "weeds", math.floor(hash01(jx, jy, 68) * 3));
				continue;
			}
			const share = edge ? PARK_EDGE_WEEDS + PARK_EDGE_GRASS : PARK_INNER_GRASS;
			if (roll >= share) continue;
			const r = { x: jx, y: jy, w: GRASS, h: GRASS };
			if (clear(kit, lot, r, PAD)) lay(lot, r, "tallgrass", math.floor(hash01(jx, jy, 69) * 3));
		}
	}
}

/** what grows on its own, over the whole town, once everything else is placed (VEG-07) */
export function growFlora(kit: TownKit): void {
	for (const lot of kit.w.lots) {
		if (lot.kind === "park") {
			parkGrass(kit, lot);
		} else if (lot.kind === "block" && lot.zone === "residential") {
			frontBeds(kit, lot);
			yardGrass(kit, lot);
		}
	}
}
