/*
 * Constructions: what can be placed (PLACEABLES) and where (docs/MULTIPLAYER.md §8.1 "place", §11.2). Pure rules
 * shared by the client's build ghost and, from F3 on, the server's validation of a `place` intent.
 */
import { CRAFT_RECIPES, CraftRecipe } from "shared/data/crafts";
import { ItemKind } from "shared/data/kinds";
import type { ZombieState } from "shared/game/entities";
import type { Opening } from "shared/game/interiors";
import { blocksShots, PLAYER_RADIUS, raycast, ZOMBIE_RADIUS } from "shared/game/physics";
import type { PlayerState } from "shared/game/player";
import type { PlayerSaveData } from "shared/game/save";
import { querySolids, Solid, SolidKind, WorldData } from "shared/game/world";
import { claimBlocks } from "./claim";
import { countItem } from "./inventory";

export interface PlaceableDef {
	tag: string;
	kind: SolidKind;
	w: number;
	h: number;
	hp: number;
	destructible: boolean;
	rotatable: boolean;
	powered?: boolean;
	/**
	 * Bodies walk through it (Solid.passable). Only the parked vehicles (VEI-05): a low bike or motorcycle is stepped
	 * round, never a wall -- so nobody can bar a door with somebody else's, and getting off always works.
	 */
	passable?: boolean;
}

function p(
	tag: string,
	kind: SolidKind,
	w: number,
	h: number,
	hp: number,
	destructible = true,
	rotatable = false,
	powered?: boolean,
	passable?: boolean,
): PlaceableDef {
	return { tag, kind, w, h, hp, destructible, rotatable, powered, passable };
}

/** by ETC item index (the kit a craftKind-1 recipe produces) */
export const PLACEABLES: Record<number, PlaceableDef> = {
	0: p("craftdesk", "structure", 96, 72, 200),
	1: p("craftdesk_pro", "structure", 112, 80, 400),
	2: p("turret", "structure", 64, 64, 400),
	3: p("turret_drone", "structure", 48, 48, 300),
	4: p("lamp", "structure", 48, 48, 400, true, false, false),
	5: p("lamp_drone", "structure", 40, 40, 300, true, false, false),
	6: p("battery", "structure", 40, 40, 300),
	// the three generators differ in what they burn (shared/data/power.ts MACHINES), so each has its own tag
	7: p("solar", "structure", 72, 72, 500),
	8: p("reactor", "structure", 80, 80, 500),
	9: p("oil_generator", "structure", 72, 72, 500),
	10: p("barricade", "barricade", 128, 32, 700, true, true),
	11: p("door", "door", 96, 24, 500, true, true),
	12: p("iron_barricade", "iron_barricade", 128, 32, 1700, true, true),
	13: p("iron_door", "iron_door", 96, 24, 1500, true, true),
	14: p("campfire", "structure", 64, 64, 400, true, false, true),
	15: p("brazier", "structure", 64, 64, 400, true, false, true),
	16: p("electric_turret", "structure", 64, 64, 400),
	17: p("trap", "structure", 64, 64, 100),
	18: p("gps", "structure", 48, 48, 100),
	19: p("cooker", "structure", 56, 48, 300),
	20: p("furnace", "structure", 56, 48, 300),
	// the vehicles' footprint IS their drawing (VEHICLES length × width, shared/data/buildings.ts), nose along +x
	21: p("vehicle", "structure", 72, 28, 100, true, true, undefined, true),
	22: p("vehicle", "structure", 88, 32, 120, true, true, undefined, true),
	39: p("craftdesk", "structure", 96, 72, 240),
	40: p("craftdesk_pro", "structure", 112, 80, 480),
};

/**
 * Is ETC item `id` a construction kit -- a key of PLACEABLES, the night desks (39, 40) included? What the Bag's Build
 * tab lists (DESIGN_RULES ITM-09) and the only thing the Place verb takes onto the cursor.
 */
export function isPlaceable(id: number): boolean {
	return PLACEABLES[id] !== undefined;
}

/** the PLACEABLES ids in ETC order: the Build tab's order (the Luau table's own `pairs` order is not one) */
export const PLACEABLE_IDS: ReadonlyArray<number> = ((): Array<number> => {
	const out = new Array<number>();
	for (let id = 0; id <= 255; id++) if (PLACEABLES[id] !== undefined) out.push(id);
	return out;
})();

/** why a kit from the backpack cannot go onto the cursor now (the Place verb, protocol.ts note 26) */
export type KitRefusal = "unknown" | "owned" | "busy" | "dead";

/**
 * The ONE rule for taking a construction kit out of the backpack onto the build cursor (DESIGN_RULES ITM-09): it is a
 * kit (`isPlaceable`), the backpack holds one, nothing is on the cursor already (`placing`), and the survivor is alive
 * and on foot -- on a vehicle the build edges are the vehicle's (server/sim/simulation.ts `stepWorldActions`). The
 * server refuses with it (server/sim/craft.ts `placeKit`); the client's prediction and the Bag's Place button ask the
 * same (client/net/bagPrediction.ts, client/systems/craftSystem.ts). Undefined = it may go.
 */
export function kitRefusal(
	save: PlayerSaveData,
	id: number,
	placing: boolean,
	body?: { dead: boolean; hp: number; ride?: unknown },
): KitRefusal | undefined {
	if (!isPlaceable(id)) return "unknown";
	if (body !== undefined && (body.dead || body.hp <= 0)) return "dead";
	if (placing || (body !== undefined && body.ride !== undefined)) return "busy";
	if (countItem(save, ItemKind.Etc, id) < 1) return "owned";
	return undefined;
}

/** the ghost sits this far in front of the survivor (along the aim) ... */
export const PLACE_DISTANCE = 96;
/**
 * ... at a whole unit: there is no grid (ITM-13). It was 128 u (the ghost jumped four survivors at a time and few
 * spots were free), then 32 u (ITM-11), and the owner still found it limiting (2026-12-20: "esse grade está limitando
 * de qualquer forma.. tem que permitir em qualquer lugar mesmo"). The ghost now follows the aim unit by unit; what
 * keeps it still is the deadband below, and what helps it fit is the nudge (`settleGhost`).
 */
export const PLACE_GRID = 1;

/** axis-aligned footprint of a construction (top-left corner + size) */
export interface PlaceRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** closest-point (rect × circle) overlap test */
export function rectCircleOverlap(
	rx: number,
	ry: number,
	rw: number,
	rh: number,
	cx: number,
	cy: number,
	cr: number,
): boolean {
	const qx = math.clamp(cx, rx, rx + rw);
	const qy = math.clamp(cy, ry, ry + rh);
	const dx = cx - qx;
	const dy = cy - qy;
	return dx * dx + dy * dy < cr * cr;
}

/**
 * Where the ghost of `def` goes for a survivor at (px, py) aiming at `aim`, with `rot` quarter turns
 * (rotatable pieces swap width and height on turns 1 and 3).
 */
export function ghostRect(def: PlaceableDef, px: number, py: number, aim: number, rot: number): PlaceRect {
	const cx = px + math.cos(aim) * PLACE_DISTANCE;
	const cy = py + math.sin(aim) * PLACE_DISTANCE;
	let w = def.w;
	let h = def.h;
	if (def.rotatable && (rot === 1 || rot === 3)) {
		w = def.h;
		h = def.w;
	}
	return { x: math.floor(cx - w / 2 + 0.5), y: math.floor(cy - h / 2 + 0.5), w, h };
}

/**
 * How far the aim has to move the ghost before it moves at all. The drawn position is prediction plus the server's
 * correction, which wobbles by a fraction of a unit every frame (MP_PHASE 2): a ghost that followed it unit by unit
 * would shiver in place. Three units is under one texel of the town's art (4 u), so it never reads as a step.
 */
export const GHOST_DEADBAND = 3;

/** one axis: keep the last spot until the aim has clearly moved it */
function stickyAxis(raw: number, prev: number | undefined): number {
	const here = math.floor(raw + 0.5);
	if (prev === undefined) return here;
	return math.abs(here - prev) <= GHOST_DEADBAND ? prev : here;
}

/**
 * `ghostRect` with a memory: the same rectangle, but it will not change cell for sub-unit noise.
 *
 * `prevX`/`prevY` are the last rectangle this ghost occupied, or undefined the first time. The aim and the
 * distance are unchanged -- only the decision of WHICH cell that lands in gains a deadband.
 */
export function ghostRectSticky(
	def: PlaceableDef,
	px: number,
	py: number,
	aim: number,
	rot: number,
	prevX?: number,
	prevY?: number,
): PlaceRect {
	const cx = px + math.cos(aim) * PLACE_DISTANCE;
	const cy = py + math.sin(aim) * PLACE_DISTANCE;
	let w = def.w;
	let h = def.h;
	if (def.rotatable && (rot === 1 || rot === 3)) {
		w = def.h;
		h = def.w;
	}
	return { x: stickyAxis(cx - w / 2, prevX), y: stickyAxis(cy - h / 2, prevY), w, h };
}

/** how far from a building's doorway a construction that does not fortify it must stay (a survivor's width) */
export const DOORWAY_CLEAR = PLAYER_RADIUS * 2;

/** how close the ghost's centre must come to a doorway or a window to drop into it */
export const OPENING_SNAP = 88;

/** the openings a barricade or a door can fill: a building's doorways and windows, never an interior opening */
function fortifiable(o: Opening): boolean {
	return o.kind === "door" || o.kind === "window";
}

/** a barricade or a door: the pieces that fortify an opening (EDI-13) */
export function fortifies(def: PlaceableDef): boolean {
	return def.kind === "barricade" || def.kind === "iron_barricade" || def.kind === "door" || def.kind === "iron_door";
}

/**
 * Fortifying a building (docs/DESIGN_RULES.md EDI-13): a barricade or a door whose ghost comes near a doorway or
 * a window of a building fills that opening exactly -- its gap, wall thick -- instead of landing where it was aimed,
 * where it could never fit between two walls. The placed piece keeps its own hit points, so the horde
 * breaks in at the usual rate (it paths to it as a SOFT cell and hits it: shared/sim/ai/zombieBrain.ts).
 * Only the building's doorways and windows (`fortifiable`): an interior opening can be an open-plan side 300 u
 * wide, and one 700 HP barricade must not seal a whole room off (review of ea5cf71). Everything else, and a ghost
 * with no such opening near, keeps the aimed rect. Pure: the client's ghost and the server's placement
 * (server/sim/build.ts `ghost` and `place`) run this same function on the same world.
 */
export function snapToOpening(world: WorldData, def: PlaceableDef, r: PlaceRect): PlaceRect {
	if (!fortifies(def)) return r;
	const cx = r.x + r.w / 2;
	const cy = r.y + r.h / 2;
	let best: PlaceRect | undefined;
	let bestD = OPENING_SNAP;
	for (const s of querySolids(world, cx - OPENING_SNAP, cy - OPENING_SNAP, cx + OPENING_SNAP, cy + OPENING_SNAP)) {
		const openings = s.openings;
		if (s.kind !== "building" || openings === undefined) continue;
		for (const o of openings) {
			if (!fortifiable(o)) continue;
			const d = math.max(math.abs(o.x + o.w / 2 - cx), math.abs(o.y + o.h / 2 - cy));
			if (d < bestD) {
				bestD = d;
				best = { x: o.x, y: o.y, w: o.w, h: o.h };
			}
		}
	}
	return best ?? r;
}

/**
 * The doorway or window whose gap starts at (x, y), if any (within the wire's half unit). A construction snapped
 * into one travels in its `SolidAdd` as a placeable, a position and a rotation -- not a size -- so the client's
 * mirror of the world rebuilds its rect with this (client/net/worldMirror.ts; docs/MULTIPLAYER.md §4.5).
 */
export function openingAt(world: WorldData, x: number, y: number): PlaceRect | undefined {
	for (const s of querySolids(world, x - 1, y - 1, x + 1, y + 1)) {
		const openings = s.openings;
		if (s.kind !== "building" || openings === undefined) continue;
		for (const o of openings) {
			if (!fortifiable(o)) continue;
			if (math.abs(o.x - x) < 0.5 && math.abs(o.y - y) < 0.5) return { x: o.x, y: o.y, w: o.w, h: o.h };
		}
	}
	return undefined;
}

/**
 * Why a construction cannot stand on `r` (ITM-11: the ghost says it when a click is refused), or undefined when it
 * can: off the map, on a wall or anything else solid, in a building's doorway or right in front of it (only a barricade
 * or a door may go there, EDI-13), on a survivor, on a live zombie.
 */
export type PlaceBlock = "edge" | "solid" | "doorway" | "wall" | "owned" | "survivor" | "zombie";

export function placementBlocker(
	world: WorldData,
	r: PlaceRect,
	players: ReadonlyArray<PlayerState>,
	zombies: ReadonlyArray<ZombieState>,
	def?: PlaceableDef,
	from?: { x: number; y: number },
	slot?: number,
): PlaceBlock | undefined {
	const gx = r.x;
	const gy = r.y;
	const w = r.w;
	const h = r.h;
	if (!(gx >= 0 && gy >= 0 && gx + w < world.width && gy + h < world.height)) return "edge";
	// EDI-34: somebody else's house is theirs to build in -- the first thing said, whatever else is in the way there
	if (claimBlocks(world, r, slot)) return "owned";
	for (const s of querySolids(world, gx, gy, gx + w, gy + h)) {
		// a parked vehicle is walked through, not built over: a wall on top would hide it for good
		if (s.passable === true && s.tags !== "vehicle") continue;
		// a window's gap is where a barricade or a door goes (EDI-13): over the glass as over an open frame (EDI-18) --
		// and only those: a pane of glass is a wall to anything else (the review of ef98768, L3)
		if (s.kind === "window" && def !== undefined && fortifies(def)) continue;
		if (gx < s.x + s.w && gx + w > s.x && gy < s.y + s.h && gy + h > s.y) return "solid";
	}
	// a doorway stays a way in (ITM-11): with the finer grid a turret, a desk or a fire could stand in the gap or just in
	// front of it and shut it -- only what fortifies an opening goes there; a parked vehicle is walked through
	if (def === undefined || (!fortifies(def) && def.passable !== true)) {
		const m = DOORWAY_CLEAR;
		for (const s of querySolids(world, gx - m, gy - m, gx + w + m, gy + h + m)) {
			const openings = s.openings;
			if (s.kind !== "building" || openings === undefined) continue;
			for (const o of openings) {
				if (o.kind !== "door") continue;
				if (gx < o.x + o.w + m && gx + w > o.x - m && gy < o.y + o.h + m && gy + h > o.y - m) return "doorway";
			}
		}
	}
	// ITM-13: nothing is built on the far side of a wall, a window's glass or a tall shelf from the builder -- the
	// ghost stands 96 u ahead, so with the wall at arm's length it used to land in the next room. A barricade or a
	// door that fills an opening is in that wall by design, so it is not asked
	if (from !== undefined && !(def !== undefined && fortifies(def) && openingAt(world, gx, gy) !== undefined)) {
		const tx = gx + w / 2 - from.x;
		const ty = gy + h / 2 - from.y;
		const d = math.sqrt(tx * tx + ty * ty);
		if (d > 1 && raycast(world, from.x, from.y, math.atan2(ty, tx), d, blocksShots).solid !== undefined) {
			return "wall";
		}
	}
	for (const pl of players) {
		if (rectCircleOverlap(gx, gy, w, h, pl.x, pl.y, PLAYER_RADIUS)) return "survivor";
	}
	for (const z of zombies) {
		if (z.hp <= 0) continue;
		const zr = ZOMBIE_RADIUS * (z.scale ?? 1);
		if (rectCircleOverlap(gx, gy, w, h, z.x, z.y, zr)) return "zombie";
	}
	return undefined;
}

/** inside the world, on no (non-passable) solid, and on no survivor's or live zombie's body */
export function placementValid(
	world: WorldData,
	r: PlaceRect,
	players: ReadonlyArray<PlayerState>,
	zombies: ReadonlyArray<ZombieState>,
	def?: PlaceableDef,
	from?: { x: number; y: number },
	slot?: number,
): boolean {
	return placementBlocker(world, r, players, zombies, def, from, slot) === undefined;
}

/**
 * How far the ghost may slide to fit beside what it was aimed at (ITM-13): enough for a desk aimed half onto a wall
 * (half of the widest piece, the Pro desk's 112 u, plus a margin).
 */
export const GHOST_NUDGE = 64;
/** the slide is looked for coarse first, then refined to a couple of units, nearest first (a bounded cost a frame) */
const NUDGE_COARSE = 8;
const NUDGE_FINE = 2;
const NO_BODIES: ReadonlyArray<never> = [];

/** offsets within `radius`, `step` apart, nearest first (the order is fixed, so client and server agree) */
function ringOffsets(radius: number, step: number): Array<[number, number]> {
	const out = new Array<[number, number]>();
	for (let dy = -radius; dy <= radius; dy += step) {
		for (let dx = -radius; dx <= radius; dx += step) {
			const d = dx * dx + dy * dy;
			if (d > 0 && d <= radius * radius) out.push([dx, dy]);
		}
	}
	out.sort((a, b) => {
		const da = a[0] * a[0] + a[1] * a[1];
		const db = b[0] * b[0] + b[1] * b[1];
		if (da !== db) return da < db;
		return a[1] !== b[1] ? a[1] < b[1] : a[0] < b[0];
	});
	return out;
}
const COARSE = ringOffsets(GHOST_NUDGE, NUDGE_COARSE);
const FINE = ringOffsets(NUDGE_COARSE, NUDGE_FINE);

/**
 * (ITM-13) A ghost aimed half onto a wall, a bed or a doorway slides to the nearest spot within GHOST_NUDGE where it
 * fits, so "against the wall" or "beside the sofa" is where it goes, as a player means it. Only what stays put counts
 * (the town, the furniture, the doorways, the reach from `from`): a survivor or a zombie in the way still turns it
 * red, since they move. Searched in a fixed order, so the client's ghost and the server's placement, running this on
 * the same world, land on the same spot. No spot fits: the rect as aimed, red, with its reason.
 */
export function settleGhost(
	world: WorldData,
	def: PlaceableDef,
	r: PlaceRect,
	from?: { x: number; y: number },
): PlaceRect {
	const fits = (x: number, y: number): boolean =>
		placementBlocker(world, { x, y, w: r.w, h: r.h }, NO_BODIES, NO_BODIES, def, from) === undefined;
	if (fits(r.x, r.y)) return r;
	// a held ghost asks the same question every frame (and the server every tick): the answer is kept while the aim,
	// the piece, the builder (to 4 u) and the world's solids are the same -- a slide is a search of up to ~300 spots
	const key = `${def.tag}|${r.x}|${r.y}|${r.w}|${r.h}|${from !== undefined ? `${math.floor(from.x / 4)}|${math.floor(from.y / 4)}` : "-"}|${world.solids.size()}`;
	const known = settled.get(key);
	if (known !== undefined) return known;
	if (settledCount >= SETTLED_MAX) {
		settled.clear();
		settledCount = 0;
	}
	const found = slide(r, fits);
	settled.set(key, found);
	settledCount += 1;
	return found;
}

/** the slides found lately (`settleGhost`), a few per builder; dropped whole when full */
const settled = new Map<string, PlaceRect>();
let settledCount = 0;
const SETTLED_MAX = 64;

/** the nearest spot to `r` where `fits`, coarse then fine; `r` itself when none is within GHOST_NUDGE */
function slide(r: PlaceRect, fits: (x: number, y: number) => boolean): PlaceRect {
	let cx: number | undefined;
	let cy = 0;
	for (const [dx, dy] of COARSE) {
		if (fits(r.x + dx, r.y + dy)) {
			cx = r.x + dx;
			cy = r.y + dy;
			break;
		}
	}
	if (cx === undefined) return r;
	// the coarse spot, closer to the aim where a finer step still fits
	let bx = cx;
	let by = cy;
	let bestD = (cx - r.x) * (cx - r.x) + (cy - r.y) * (cy - r.y);
	for (const [dx, dy] of FINE) {
		const x = cx + dx;
		const y = cy + dy;
		const d = (x - r.x) * (x - r.x) + (y - r.y) * (y - r.y);
		if (d < bestD && fits(x, y)) {
			bx = x;
			by = y;
			bestD = d;
		}
	}
	return { x: bx, y: by, w: r.w, h: r.h };
}

/**
 * Where the ghost of `def` stands for a survivor at (px, py) aiming at `aim`: the aimed spot with its deadband
 * (`ghostRectSticky`), filling a doorway or a window for a barricade or a door (`snapToOpening`, EDI-13), else slid
 * to fit (`settleGhost`). `aimed` is the spot before the snap and the slide: the next call's deadband keeps that.
 * The client draws this and the server places this (server/sim/build.ts), so the two cannot disagree.
 */
export function placeGhost(
	world: WorldData,
	def: PlaceableDef,
	px: number,
	py: number,
	aim: number,
	rot: number,
	prevX?: number,
	prevY?: number,
): { rect: PlaceRect; aimed: PlaceRect } {
	const aimed = ghostRectSticky(def, px, py, aim, rot, prevX, prevY);
	const snapped = snapToOpening(world, def, aimed);
	if (snapped !== aimed) return { rect: snapped, aimed };
	return { rect: settleGhost(world, def, aimed, { x: px, y: py }), aimed };
}

/** what the HUD says when a click on a red ghost is refused (lang.ts holds each) */
export function placeBlockText(b: PlaceBlock): string {
	if (b === "edge") return "Too close to the edge of the town";
	if (b === "survivor") return "Someone is standing there";
	if (b === "zombie") return "A zombie is in the way";
	if (b === "doorway") return "Keep the doorway clear";
	if (b === "wall") return "A wall is in the way";
	if (b === "owned") return "This house is someone else's";
	return "Something is in the way";
}

/** the solid a placed construction becomes (doors start closed; lamps off, fires lit) */
export function placedSolid(def: PlaceableDef, r: PlaceRect, rot: number): Omit<Solid, "id"> {
	return {
		kind: def.kind,
		x: r.x,
		y: r.y,
		w: r.w,
		h: r.h,
		hp: def.hp,
		hpMax: def.hp,
		destructible: def.destructible,
		tags: def.tag,
		rot,
		open: def.kind === "door" || def.kind === "iron_door" ? false : undefined,
		powered: def.powered,
		passable: def.passable,
	};
}

/**
 * The craftKind-1 recipe that makes placeable `resultIndex` (the onboarding's campfire lesson reads its cost). A
 * cancel never gives a recipe's ingredients back: what a craft makes is a kit the backpack keeps (ITM-09).
 */
export function placeRecipe(resultIndex: number): CraftRecipe | undefined {
	for (const r of CRAFT_RECIPES) {
		if (r.craftKind === 1 && r.resultIndex === resultIndex) return r;
	}
	return undefined;
}
