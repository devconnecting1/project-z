/*
 * The city that goes on round the town (docs/DESIGN_RULES.md MP-33): past the town's ring streets, in every direction,
 * blocks of the same city are laid as somebody gets near them. A block's content is a pure function of the town's seed
 * and the block's place (./cityPlan.ts), so the server and every client lay the same one, with the same ids, and nothing
 * about it travels on the wire until somebody changes it.
 *
 * A laid block is part of the world like the town is: its solids in `world.solids` and in the grids, its lot, streets and
 * crossings beside the town's. Nothing asks for a block by itself: the server and the client call `growAround` with where
 * their survivors stand (never from inside a query, so no list grows while somebody walks it). A block nobody has
 * changed may be let go again when everybody is far (`trim`); it comes back the same.
 *
 * No runtime import of world.ts (which imports this file): the block itself is built by the maker world.ts hands in.
 *
 * Past the town the dead get stronger the farther out (IA-10, shared/data/zones.ts).
 */
import { TOWN } from "shared/engine/constants";
import { CITY_ID_BASE } from "shared/net/mpConfig";
import * as CP from "./cityPlan";
import { gridInsert, gridRemove } from "./solidGrid";
import type { Crossing, Lot, Rect, Road, Solid, WorldData } from "./world";

export const IDS_PER_BLOCK = 1024;
const SPAN = CP.CELL_REACH * 2;
/** the farthest a survivor can walk from the origin, hours from town (the block ids end there, past this) */
export const CITY_REACH = 1300000;
/** blocks held before the ones nobody has changed, far from everybody, are let go */
export const MAX_BLOCKS = 220;
/** ...and never one this near a survivor */
const KEEP_NEAR = 4200;
/** round a survivor: what must stand before a step is taken, and what is laid ahead of them a block or so at a time */
const NEAR_REACH = 1400;
const AHEAD_REACH = 3000;

/** what `build` lays for one block: its solids in the order they were laid (any ids), its lot and its own streets */
export interface CityBlockData {
	solids: Array<Solid>;
	lot: Lot;
	roads: Array<Road>;
	junctions: Array<Rect>;
	crossings: Array<Crossing>;
}

export interface LoadedBlock {
	slot: number;
	data: CityBlockData;
	/** how its solids stood when it was laid: a block that no longer matches is kept (`changed`) */
	mark: number;
}

export interface Sprawl {
	plan: CP.CityPlan;
	/** the town's ground, its ring streets included: no block is laid in it */
	town: Rect;
	build: (plan: CP.CityPlan, block: CP.Block) => CityBlockData;
	blocks: Map<number, LoadedBlock>;
	/** how many `blocks` holds (a Map's size() is not in every Node harness that loads this) */
	held: number;
	/** the ground of the blocks laid or let go since it was last read: whoever keeps a map of the solids (the server's
	 * flow field) reads it and empties it */
	fresh: Array<Rect>;
	/** blocks something was taken out of: never let go, or it would come back */
	pinned: Set<number>;
}

export function newSprawl(w: WorldData, plan: CP.CityPlan, build: Sprawl["build"]): Sprawl {
	// solids outside the town's rect go to the grids' far cells (solidGrid.ts) instead of piling on its edge
	w.grid.far = new Map();
	w.fine.far = new Map();
	const x0 = plan.xs[0];
	const y0 = plan.ys[0];
	const x1 = plan.xs[plan.xs.size() - 1];
	const y1 = plan.ys[plan.ys.size() - 1];
	return {
		plan,
		town: { x: x0.at, y: y0.at, w: x1.at + x1.size - x0.at, h: y1.at + y1.size - y0.at },
		build,
		blocks: new Map(),
		held: 0,
		fresh: [],
		pinned: new Set(),
	};
}

/** may a body be at (x, y)? Inside the world's rect, or anywhere the city reaches */
export function onGround(w: WorldData, x: number, y: number, margin = 0): boolean {
	if (w.sprawl !== undefined) return math.abs(x) <= CITY_REACH && math.abs(y) <= CITY_REACH;
	return x >= margin && y >= margin && x <= w.width - margin && y <= w.height - margin;
}

/** `v`, on an axis the world is `size` long on, kept where a body may be */
export function clampGround(w: WorldData, v: number, size: number, margin: number): number {
	if (w.sprawl !== undefined) return math.clamp(v, -CITY_REACH, CITY_REACH);
	return math.clamp(v, margin, size - margin);
}

function slotOf(c: number, r: number): number {
	return (c + CP.CELL_REACH) * SPAN + (r + CP.CELL_REACH);
}

/** a block's ground with the streets round it */
function groundOf(lot: Rect): Rect {
	const m = TOWN.AVENUE_W;
	return { x: lot.x - m, y: lot.y - m, w: lot.w + m * 2, h: lot.h + m * 2 };
}

/** lays the block of cell (c, r) if it is a city block not laid yet; answers whether it did */
function layBlock(w: WorldData, f: Sprawl, c: number, r: number): boolean {
	if (math.abs(c) >= CP.CELL_REACH - 4 || math.abs(r) >= CP.CELL_REACH - 4) return false;
	if (CP.inTown(f.plan, c, r)) return false;
	const block = CP.blockOf(f.plan, c, r);
	const slot = slotOf(block.c0, block.r0);
	if (f.blocks.has(slot)) return false;
	const data = f.build(f.plan, block);
	const base = CITY_ID_BASE + slot * IDS_PER_BLOCK;
	// the block's own ids, from the order it was laid in, and the references between its solids with them
	const ids = new Map<number, number>();
	for (let i = 0; i < data.solids.size(); i++) ids.set(data.solids[i].id, base + i);
	const renamed = (id: number | undefined) => (id === undefined ? undefined : ids.get(id));
	for (let i = 0; i < math.min(data.solids.size(), IDS_PER_BLOCK); i++) {
		const s = data.solids[i];
		s.id = base + i;
		s.parentId = renamed(s.parentId);
		s.bankId = renamed(s.bankId);
		s.doorOf = renamed(s.doorOf);
		w.solids.push(s);
		gridInsert(s.parentId !== undefined ? w.fine : w.grid, s);
	}
	while (data.solids.size() > IDS_PER_BLOCK) data.solids.pop();
	w.lots.push(data.lot);
	for (const road of data.roads) w.roads.push(road);
	for (const j of data.junctions) w.junctions.push(j);
	for (const x of data.crossings) w.crossings.push(x);
	f.blocks.set(slot, { slot, data, mark: markOf(data.solids) });
	f.held += 1;
	f.fresh.push(groundOf(data.lot));
	w.revision += 1;
	return true;
}

/** lays every city block whose cells the rect touches, at most `most`; answers how many it laid */
export function growArea(w: WorldData, x0: number, y0: number, x1: number, y1: number, most = 1000000): number {
	const f = w.sprawl;
	if (f === undefined) return 0;
	const t = f.town;
	if (x0 >= t.x && y0 >= t.y && x1 <= t.x + t.w && y1 <= t.y + t.h) return 0;
	let laid = 0;
	const c0 = CP.cellOf(f.plan, true, x0);
	const c1 = CP.cellOf(f.plan, true, x1);
	const r0 = CP.cellOf(f.plan, false, y0);
	const r1 = CP.cellOf(f.plan, false, y1);
	for (let r = r0; r <= r1; r++) {
		for (let c = c0; c <= c1; c++) {
			if (laid >= most) return laid;
			if (layBlock(w, f, c, r)) laid += 1;
		}
	}
	return laid;
}

/**
 * The city round a survivor at (x, y): everything near is laid at once, and what lies ahead of them `ahead` blocks a
 * call, so a walk lays it a little at a time
 */
export function growAround(w: WorldData, x: number, y: number, ahead = 1): number {
	if (w.sprawl === undefined) return 0;
	const laid = growArea(w, x - NEAR_REACH, y - NEAR_REACH, x + NEAR_REACH, y + NEAR_REACH);
	return laid + growArea(w, x - AHEAD_REACH, y - AHEAD_REACH, x + AHEAD_REACH, y + AHEAD_REACH, ahead);
}

/** the city solid with this id (its block is laid if it was not yet), or undefined */
export function citySolid(w: WorldData, id: number): Solid | undefined {
	const f = w.sprawl;
	if (f === undefined || id < CITY_ID_BASE) return undefined;
	const slot = math.floor((id - CITY_ID_BASE) / IDS_PER_BLOCK);
	if (!f.blocks.has(slot)) layBlock(w, f, math.floor(slot / SPAN) - CP.CELL_REACH, (slot % SPAN) - CP.CELL_REACH);
	const block = f.blocks.get(slot);
	const s = block?.data.solids[(id - CITY_ID_BASE) % IDS_PER_BLOCK];
	return s !== undefined && s.removed !== true ? s : undefined;
}

/** a city solid was taken out of the world: its block is kept from now on, or it would come back */
export function keepBlockOf(w: WorldData, s: Solid): void {
	if (w.sprawl !== undefined && s.id >= CITY_ID_BASE) {
		w.sprawl.pinned.add(math.floor((s.id - CITY_ID_BASE) / IDS_PER_BLOCK));
	}
}

/** what a block's solids stand like: enough to tell an untouched block from one somebody changed */
function markOf(solids: Array<Solid>): number {
	let n = 0;
	for (let i = 0; i < solids.size(); i++) {
		const s = solids[i];
		n += s.hp + (i + 1) * ((s.open === true ? 1 : 0) + (s.passable === true ? 2 : 0));
	}
	return n;
}

function changed(block: LoadedBlock): boolean {
	for (const s of block.data.solids) {
		if (s.removed === true || s.spent !== undefined || s.stock !== undefined || s.refillAt !== undefined) {
			return true;
		}
		if (s.claimOwner !== undefined || s.powered !== undefined) return true;
	}
	return markOf(block.data.solids) !== block.mark;
}

function distance(rect: Rect, x: number, y: number): number {
	const dx = math.max(0, rect.x - x, x - rect.x - rect.w);
	const dy = math.max(0, rect.y - y, y - rect.y - rect.h);
	return math.max(dx, dy);
}

/** keeps the elements of `list` that `drop` does not hold, in order */
function without<T extends defined>(list: Array<T>, drop: Set<T>): void {
	let n = 0;
	for (let i = 0; i < list.size(); i++) {
		const v = list[i];
		if (drop.has(v)) continue;
		list[n] = v;
		n += 1;
	}
	while (list.size() > n) list.pop();
}

/**
 * Past MAX_BLOCKS, lets go of the unchanged blocks farthest from every survivor (`at`): they are laid again, the same,
 * when somebody comes back. Silent: nothing was destroyed, so nothing is told.
 */
export function trim(w: WorldData, at: Array<{ x: number; y: number }>): number {
	const f = w.sprawl;
	if (f === undefined || f.held <= MAX_BLOCKS) return 0;
	const far: Array<{ block: LoadedBlock; d: number }> = [];
	for (const [slot, block] of f.blocks) {
		if (f.pinned.has(slot)) continue;
		let d = math.huge;
		for (const p of at) d = math.min(d, distance(block.data.lot, p.x, p.y));
		if (d <= KEEP_NEAR || changed(block)) continue;
		// (farthest first: an insertion sort, the list is short)
		const entry = { block, d };
		far.push(entry);
		let i = far.size() - 1;
		while (i > 0 && far[i - 1].d < d) {
			far[i] = far[i - 1];
			i--;
		}
		far[i] = entry;
	}
	const solids = new Set<Solid>();
	const lots = new Set<Lot>();
	const roads = new Set<Road>();
	const junctions = new Set<Rect>();
	const crossings = new Set<Crossing>();
	let dropped = 0;
	for (const e of far) {
		if (f.held <= MAX_BLOCKS - 40) break;
		const data = e.block.data;
		for (const s of data.solids) {
			solids.add(s);
			gridRemove(s.parentId !== undefined ? w.fine : w.grid, s);
		}
		lots.add(data.lot);
		for (const road of data.roads) roads.add(road);
		for (const j of data.junctions) junctions.add(j);
		for (const x of data.crossings) crossings.add(x);
		f.blocks.delete(e.block.slot);
		f.fresh.push(groundOf(data.lot));
		f.held -= 1;
		dropped += 1;
	}
	if (dropped > 0) {
		without(w.solids, solids);
		without(w.lots, lots);
		without(w.roads, roads);
		without(w.junctions, junctions);
		without(w.crossings, crossings);
		w.revision += 1;
	}
	return dropped;
}

// ------------------------------------------------------------------------------------- what the maps show of the city

/**
 * The block of cell (c, r) of the city, laid if it was not yet; undefined for a cell of the town or past the city's
 * reach
 */
export function blockAt(w: WorldData, c: number, r: number): CityBlockData | undefined {
	const f = w.sprawl;
	if (f === undefined || CP.inTown(f.plan, c, r)) return undefined;
	const block = CP.blockOf(f.plan, c, r);
	const slot = slotOf(block.c0, block.r0);
	if (!f.blocks.has(slot)) layBlock(w, f, c, r);
	return f.blocks.get(slot)?.data;
}

/** the city's streets that cross the rect, one stretch a cell (the town's own are in the world already) */
export function cityStreets(plan: CP.CityPlan, rect: Rect): Array<Road> {
	const out: Array<Road> = [];
	const nx = CP.townCells(plan, true);
	const ny = CP.townCells(plan, false);
	const c0 = CP.cellOf(plan, true, rect.x) - 1;
	const c1 = CP.cellOf(plan, true, rect.x + rect.w) + 1;
	const r0 = CP.cellOf(plan, false, rect.y) - 1;
	const r1 = CP.cellOf(plan, false, rect.y + rect.h) + 1;
	for (let c = c0; c <= c1; c++) {
		for (let r = r0; r <= r1; r++) {
			if (CP.hasV(plan, c, r) && !(r >= 0 && r < ny && c >= 0 && c <= nx)) {
				out.push(CP.roadRun(plan, true, c, r, r));
			}
			if (CP.hasH(plan, c, r) && !(c >= 0 && c < nx && r >= 0 && r <= ny)) {
				out.push(CP.roadRun(plan, false, r, c, c));
			}
		}
	}
	return out;
}

/** one cell of each city block that reaches into the rect, the nearest to (x, y) first */
export function cityCells(plan: CP.CityPlan, rect: Rect, x: number, y: number): Array<[number, number]> {
	const found: Array<{ c: number; r: number; d: number }> = [];
	const seen = new Set<number>();
	const c1 = CP.cellOf(plan, true, rect.x + rect.w);
	const r1 = CP.cellOf(plan, false, rect.y + rect.h);
	for (let c = CP.cellOf(plan, true, rect.x); c <= c1; c++) {
		for (let r = CP.cellOf(plan, false, rect.y); r <= r1; r++) {
			if (CP.inTown(plan, c, r)) continue;
			const block = CP.blockOf(plan, c, r);
			const slot = slotOf(block.c0, block.r0);
			if (seen.has(slot)) continue;
			seen.add(slot);
			const [ax] = CP.cellSpan(plan, true, c);
			const [ay] = CP.cellSpan(plan, false, r);
			found.push({ c, r, d: (ax - x) * (ax - x) + (ay - y) * (ay - y) });
		}
	}
	found.sort((a, b) => a.d < b.d);
	const out: Array<[number, number]> = [];
	for (const f of found) out.push([f.c, f.r]);
	return out;
}
