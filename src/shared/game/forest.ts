import { TOWN } from "shared/engine/constants";
import type { Solid, WorldData } from "./world";

/*
 * The endless forest round the town (MP-33). Everything past the town's edge -- the old border strip and all beyond it,
 * in every direction -- is grown a chunk at a time as somebody gets near: the trees of a chunk are a pure function of
 * the town's seed and the chunk's place, so the server and every client grow the same ones, in the same order, with the
 * same ids, and nothing about them travels on the wire until somebody harvests one (ITM-10).
 *
 * The forest's trees live HERE, never in `world.solids`: that list is the town the seed built, which the two sides
 * compare (map hash) and which several systems walk whole. Every spatial query (shared/game/solidGrid.ts) asks both.
 *
 * No runtime import of world.ts (which imports this file): the tree itself is built by the maker world.ts hands in.
 *
 * Past the town the dead get stronger the farther out (IA-10, shared/data/zones.ts).
 */

/** side of a chunk, world units; a tree's trunk never crosses its chunk's edge */
export const FOREST_CHUNK = 1024;
/** planting slots per chunk side (25 in a chunk), each with one jittered tree or none */
const SLOTS = 5;
/** chunk indices run −CHUNK_RANGE .. CHUNK_RANGE − 1: ±4 194 304 u */
const CHUNK_RANGE = 4096;
/** the farthest a survivor can walk past the origin, hours from town (the wire carries ±4 194 303 u) */
export const FOREST_REACH = 4000000;
/** a forest tree's id: above every static and dynamic id, and the chunk and slot can be read back from it */
export const FOREST_ID_BASE = 2147483648;
const IDS_PER_CHUNK = 32;
const CHUNKS_PER_ROW = CHUNK_RANGE * 2;

/** a strip of dirt that leads out of town along a road, where no tree stands */
export interface Trail {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface Forest {
	seed: number;
	/** the town's own ground: nothing grows inside it */
	town: { x: number; y: number; w: number; h: number };
	trails: Array<Trail>;
	chunks: Map<number, Array<Solid>>;
	/** how many chunks `chunks` holds (a Map's size() is not in every Node harness that loads this) */
	held: number;
	/** chunks a tree was taken out of: never let go, or it would grow back */
	pinned: Set<number>;
	/** an exact 0..1 hash of three integers, the same on every platform (world.ts `treeHash`) */
	hash: (x: number, y: number, salt: number) => number;
	/** the tree solid centred at (cx, cy), drawn from `h` and `k` (0..1); no id yet */
	tree: (cx: number, cy: number, h: number, k: number) => Omit<Solid, "id">;
}

const NONE: Array<Solid> = [];

/** width of the dirt trail each avenue goes on as, out of town: the way back (MP-33) */
const TRAIL_W = 128;
/** no trunk this close to the town's ground: two bodies pass between a tree and anything in town (EDI-11) */
const TOWN_CLEAR = 88;
/** chunks held before the ones nobody has touched are let go (they grow back identical) */
const MAX_CHUNKS = 2048;

/** the forest of a generated town: everything outside its border strip's inner edge, with the avenues going on as trails */
export function newForest(w: WorldData, seed: number, hash: Forest["hash"], tree: Forest["tree"]): Forest {
	const t = TOWN.BORDER;
	const trails: Array<Trail> = [];
	for (const road of w.roads) {
		if (!road.avenue) continue;
		if (road.vertical) {
			const x = road.x + road.w / 2 - TRAIL_W / 2;
			trails.push({ x, y: -FOREST_REACH, w: TRAIL_W, h: FOREST_REACH + t });
			trails.push({ x, y: w.height - t, w: TRAIL_W, h: FOREST_REACH + t });
		} else {
			const y = road.y + road.h / 2 - TRAIL_W / 2;
			trails.push({ x: -FOREST_REACH, y, w: FOREST_REACH + t, h: TRAIL_W });
			trails.push({ x: w.width - t, y, w: FOREST_REACH + t, h: TRAIL_W });
		}
	}
	return {
		seed,
		town: { x: t, y: t, w: w.width - t * 2, h: w.height - t * 2 },
		trails,
		chunks: new Map(),
		held: 0,
		pinned: new Set(),
		hash,
		tree,
	};
}

/** may a body be at (x, y)? Inside the world's rect, or anywhere the forest reaches */
export function onGround(w: WorldData, x: number, y: number, margin = 0): boolean {
	if (w.forest !== undefined) return math.abs(x) <= FOREST_REACH && math.abs(y) <= FOREST_REACH;
	return x >= margin && y >= margin && x <= w.width - margin && y <= w.height - margin;
}

/** `v`, on an axis the world is `size` long on, kept where a body may be */
export function clampGround(w: WorldData, v: number, size: number, margin: number): number {
	if (w.forest !== undefined) return math.clamp(v, -FOREST_REACH, FOREST_REACH);
	return math.clamp(v, margin, size - margin);
}

/** lets go of the chunks where no tree was hit, harvested or taken down: they grow back the same */
function trim(f: Forest): void {
	const drop: Array<number> = [];
	for (const [key, list] of f.chunks) {
		if (f.pinned.has(key)) continue;
		let touched = false;
		for (const s of list) {
			if (s.stock !== undefined || s.spent !== undefined || s.refillAt !== undefined || s.hp < s.hpMax) {
				touched = true;
			}
		}
		if (!touched) drop.push(key);
	}
	for (const key of drop) f.chunks.delete(key);
	f.held -= drop.size();
}

/** every forest tree grown so far (in no fixed order) */
export function eachForestSolid(f: Forest, visit: (s: Solid) => void): void {
	for (const [, list] of f.chunks) for (const s of list) visit(s);
}

function overlaps(x: number, y: number, w: number, h: number, r: { x: number; y: number; w: number; h: number }) {
	return x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y;
}

function chunkKey(cx: number, cy: number): number {
	return (cy + CHUNK_RANGE) * CHUNKS_PER_ROW + (cx + CHUNK_RANGE);
}

function grow(f: Forest, cx: number, cy: number): Array<Solid> {
	const x0 = cx * FOREST_CHUNK;
	const y0 = cy * FOREST_CHUNK;
	const t = f.town;
	// wholly town: nothing to plant
	if (x0 >= t.x && y0 >= t.y && x0 + FOREST_CHUNK <= t.x + t.w && y0 + FOREST_CHUNK <= t.y + t.h) return NONE;
	const salt = f.seed % 100003;
	// now and then a clearing; the rest more or less thick
	const open = f.hash(cx, cy, salt + 91) < 0.12;
	const fill = open ? 0.1 : 0.66 + 0.24 * f.hash(cx, cy, salt + 92);
	const cell = FOREST_CHUNK / SLOTS;
	const base = FOREST_ID_BASE + chunkKey(cx, cy) * IDS_PER_CHUNK;
	const out: Array<Solid> = [];
	for (let j = 0; j < SLOTS; j++) {
		for (let i = 0; i < SLOTS; i++) {
			const gx = cx * SLOTS + i;
			const gy = cy * SLOTS + j;
			if (f.hash(gx, gy, salt + 1) >= fill) continue;
			// jittered off its slot's centre: a body still passes between two neighbours, and no trunk leaves the chunk
			const jx = (f.hash(gx, gy, salt + 2) - 0.5) * cell * 0.62;
			const jy = (f.hash(gx, gy, salt + 3) - 0.5) * cell * 0.62;
			const px = math.floor(x0 + (i + 0.5) * cell + jx);
			const py = math.floor(y0 + (j + 0.5) * cell + jy);
			const s = f.tree(px, py, f.hash(gx, gy, salt + 4), f.hash(gx, gy, salt + 5)) as Solid;
			if (overlaps(s.x - TOWN_CLEAR, s.y - TOWN_CLEAR, s.w + TOWN_CLEAR * 2, s.h + TOWN_CLEAR * 2, t)) continue;
			let onTrail = false;
			for (const trail of f.trails) if (overlaps(s.x - 20, s.y - 20, s.w + 40, s.h + 40, trail)) onTrail = true;
			if (onTrail) continue;
			s.id = base + j * SLOTS + i;
			out.push(s);
		}
	}
	return out;
}

/** the trees of one chunk, grown on first ask */
export function forestChunk(f: Forest, cx: number, cy: number): Array<Solid> {
	if (cx < -CHUNK_RANGE || cy < -CHUNK_RANGE || cx >= CHUNK_RANGE || cy >= CHUNK_RANGE) return NONE;
	const key = chunkKey(cx, cy);
	let list = f.chunks.get(key);
	if (list === undefined) {
		if (f.held >= MAX_CHUNKS) trim(f);
		list = grow(f, cx, cy);
		f.chunks.set(key, list);
		f.held += 1;
	}
	return list;
}

/** every forest tree overlapping [x0,x1]×[y0,y1], appended to `out`, chunk by chunk in a fixed order */
export function queryForest(f: Forest, x0: number, y0: number, x1: number, y1: number, out: Array<Solid>) {
	const t = f.town;
	// the common case, a query inside the town, costs four comparisons
	if (x0 >= t.x && y0 >= t.y && x1 <= t.x + t.w && y1 <= t.y + t.h) return;
	const c0 = math.floor(x0 / FOREST_CHUNK);
	const c1 = math.floor(x1 / FOREST_CHUNK);
	const r0 = math.floor(y0 / FOREST_CHUNK);
	const r1 = math.floor(y1 / FOREST_CHUNK);
	for (let cy = r0; cy <= r1; cy++) {
		for (let cx = c0; cx <= c1; cx++) {
			for (const s of forestChunk(f, cx, cy)) {
				if (s.x < x1 && s.x + s.w > x0 && s.y < y1 && s.y + s.h > y0) out.push(s);
			}
		}
	}
}

/** the forest tree with this id (its chunk is grown if it was not yet), or undefined */
export function forestSolid(f: Forest, id: number): Solid | undefined {
	if (id < FOREST_ID_BASE) return undefined;
	const key = math.floor((id - FOREST_ID_BASE) / IDS_PER_CHUNK);
	const cx = (key % CHUNKS_PER_ROW) - CHUNK_RANGE;
	const cy = math.floor(key / CHUNKS_PER_ROW) - CHUNK_RANGE;
	for (const s of forestChunk(f, cx, cy)) if (s.id === id) return s;
	return undefined;
}

/** takes a forest tree down for good (its chunk is kept, so it does not grow back) */
export function removeForestSolid(f: Forest, s: Solid): void {
	const key = math.floor((s.id - FOREST_ID_BASE) / IDS_PER_CHUNK);
	const list = f.chunks.get(key);
	if (list === undefined) return;
	const i = list.indexOf(s);
	if (i >= 0) list.remove(i);
	f.pinned.add(key);
}
