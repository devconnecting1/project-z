import { COLORS, Z } from "shared/engine/colors";
import { DESIGN, TOWN } from "shared/engine/constants";
// one name each for these, not one per import: a Luau module chunk holds at most 200 locals (check:registers)
import * as TR from "shared/data/trees";
import type { TreeSite } from "shared/data/trees";
import * as BD from "shared/data/vehicles";
import { chance, rnd, rndInt, rndRange } from "shared/engine/rng";
import { Vec2, v2 } from "shared/engine/vec2";
import { DYNAMIC_ID_BASE } from "shared/net/mpConfig";
import { campusLayout, campusQuad, CampusRng, campusSeed, CAMPUS_SETBACK, CAMPUS_SIDES } from "./campus";
import type { CampusBuilding } from "./campus";
import { buildingSeed, planBuilding } from "./interiors";
import type { BuildingPlan, Decor, Opening, RoomRect } from "./interiors";
import { shopCap, sizedShop, TOWN_RANGE, townProfile } from "./townProfile";
import type { TownProfile } from "./townProfile";
import * as TL from "./townLots";
import { furnishSquares } from "./townSquares";
import { growFlora } from "./flora";
import * as CP from "./cityPlan";
import * as SP from "./sprawl";
import type { Sprawl } from "./sprawl";
import * as SG from "./solidGrid";
import { GLASS_HITS } from "./windows";
import * as TD from "./townDoors";

// the spatial grid and its queries live in ./solidGrid (compiled natively, unlike the generator below); every caller
// keeps importing them from here
export { isBlocking, pointInSolid, queryParts, querySegment, querySolids, queryTown, rectHitsSolid } from "./solidGrid";

export type SolidKind =
	| "wall_h"
	| "wall_v"
	| "building"
	| "tree"
	| "car"
	| "barricade"
	| "iron_barricade"
	| "door"
	| "iron_door"
	| "structure"
	/** a building's furniture (tags: the piece, shared/game/interiors.ts): blocks bodies; `low` ones let bullets by */
	| "furniture"
	/**
	 * A window's gap (tags "window", shared/game/windows.ts): with its glass INTACT it stops bodies and bullets but not
	 * the eyes; BROKEN it is passable -- bodies climb through slowly and the horde's field prices the sill (EDI-10,
	 * EDI-18)
	 */
	| "window"
	/**
	 * A gas station's canopy over its pump islands (tags "canopy", EDI-16): aerial like a tree's crown (COL-02),
	 * passable, drawn over the actors and see-through while a body is under it (`canopyAlpha`, the crown's fade).
	 * The same kind covers the everyday town's other roofs on posts (EDI-21, MOB-04): a market stall's tent (tags
	 * "tent") and a bus shelter's roof (tags "shelter").
	 */
	| "canopy"
	/**
	 * a fixture of the town that belongs to no building (tags: what it is -- the campus quad's fountain, statue and
	 * benches, EDI-17; a street lamp, a hydrant, a market stall, a swing set, a shed: shared/game/townLots.ts): blocks
	 * bodies; a `low` one lets bullets by; it never hides anyone from a zombie's eyes (perception.ts `blocksSight`)
	 */
	| "prop";

export type DoorSide = "top" | "bottom" | "left" | "right";

export interface Solid {
	id: number;
	kind: SolidKind;
	x: number;
	y: number;
	w: number;
	h: number;
	hp: number;
	hpMax: number;
	/** building only */
	buildingType?: number;
	roofColor?: Color3;
	roofAlpha?: number;
	open?: boolean;
	/** loot slots */
	lootSlots?: number;
	/** a rare special house (EDI-29, townLots.ts houseSpecial): the prepper's, the one decorated for Christmas */
	special?: string;
	/** a house's style (EDI-31, interiors.ts PlanInput.style): its fabrics, its wood floor's tone, its rugs */
	style?: number;
	lootItems?: Array<{ kind: number; id: number; count: number }>;
	lootTimer?: number;
	/**
	 * building only (EDI-34): the slot of the survivor whose house this is, or undefined -- the server's word, laid here
	 * by the mirror from a `BuildingOwner` (shared/sim/claim.ts)
	 */
	claimOwner?: number;
	powered?: boolean;
	rot?: number;
	destructible: boolean;
	tags: string;
	/** seconds of hit-shake left (tree/car/trash when struck); renderer offsets the sprite */
	hitShake?: number;
	/**
	 * tree, car, bin (docs/DESIGN_RULES.md ITM-10): nothing left to take, for everybody. Undefined until the first look:
	 * `mapItemSpent` (shared/sim/loot.ts) derives the first fill from the town's seed, so every client agrees with the server
	 * about the ones that were empty from the start without a byte on the wire. After that the SERVER's word, as a `DoorSet`
	 * with Open set (protocol.ts note 28), which the mirror lays here (client/net/worldMirror.ts).
	 */
	spent?: boolean;
	/**
	 * server and the offline client only (shared/sim/loot.ts `touchMapItem`): what is still to take from this tree, car or bin
	 * (wood pieces / searches), the refill cycle it is in, whether its fruit is still to come (the first harvest of a fill),
	 * and the game hour it fills again. Set by the first hit; never generated, never on the wire.
	 */
	stock?: number;
	stockCycle?: number;
	fresh?: boolean;
	refillAt?: number;
	/** true → ignored by collision (e.g. the building record whose walls are separate solids) */
	passable?: boolean;
	/**
	 * building only: its MAIN entrance -- the doorway facing the street (EDI-01) -- by the centre of its gap (on
	 * the wall's mid-line) and the side of the box that wall faces. It may be set back from the box's edge into a
	 * porch or an entrance court (the facade that holds it is the street edge of `mainWing`). Every entrance,
	 * this one first: `entrancesOf`.
	 */
	doorX?: number;
	doorY?: number;
	doorSide?: DoorSide;
	/** building walls (tags "bwall"), windows and furniture: id of the building record they belong to */
	parentId?: number;
	/**
	 * The bank's own fixtures (EDI-24): its vault door, the vault's deposit boxes, the portico and its columns -- the id
	 * of the bank's record. Not `parentId`: E reaches the door and the boxes, and they are drawn with the town.
	 */
	bankId?: number;
	/**
	 * (EDI-35) a town door's building: the id of the building whose doorway it shuts. Not `parentId`: E reaches it, and
	 * it is drawn with the town, over the roof's edge, so the street sees which doors are still locked.
	 */
	doorOf?: number;
	/**
	 * building only (shared/game/interiors.ts): the footprint as non-overlapping rects (the record's own rect is
	 * their bounding box: a porch or a loading notch lies inside the box and outside every part), the rooms' floors,
	 * every doorway / window / interior opening, the flat decoration, and where the loot can be searched (EDI-03).
	 */
	parts?: Array<Rect>;
	/**
	 * building: the main wing -- the block behind the stretch of facade that holds the main entrance, as deep as
	 * the footprint stays full behind all of it (inside the footprint; its street edge is that facade). The
	 * storefront sign stands on its edge by the door (client/view/buildingSigns.ts), the roof units on its back.
	 */
	mainWing?: Rect;
	rooms?: Array<RoomRect>;
	openings?: Array<Opening>;
	decor?: Array<Decor>;
	lootSpots?: Array<{ x: number; y: number }>;
	/** building wall: a partition inside the building (not an outside wall) */
	inner?: boolean;
	/** furniture: bullets fly over it (a table, a bed); a tall piece stops them (a shelf, a wardrobe) */
	low?: boolean;
	/**
	 * furniture: the side facing into the room, and a small number the drawing uses. A pump island: the side its
	 * street is on (where a car pulls up). A car at a pump (`placeGas`): PUMP_CAR_PARKED, or PUMP_CAR_FILLING when it
	 * was abandoned mid-fill (the hose in its tank, the driver's door open).
	 */
	face?: DoorSide;
	/**
	 * furniture, a prop, a car at a pump: see above. A tree: its look, `species * TR.TREE_LOOKS_MAX + look`
	 * (shared/data/trees.ts, VEG-06) -- libm-free, the same on the server and every client (MP-26).
	 */
	variant?: number;
	/** tree only: visual canopy radius (its species' range, shared/data/trees.ts) */
	canopyR?: number;
	/** tree, a gas station's canopy and its price sign: the renderer-eased opacity (see-through with a body under it) */
	canopyAlpha?: number;
	/** visual tint picked at generation (car paint, tree foliage) */
	tint?: Color3;
	/**
	 * car only: where the nose points (radians, world frame). Parked cars follow right-hand traffic;
	 * abandoned ones sit a few degrees askew. Collision stays the axis-aligned rect.
	 */
	heading?: number;
	/**
	 * car only: its body when it is not one of the four cars (VEI-06, shared/data/vehicles.ts): BODY_VAN, BODY_TRUCK or
	 * BODY_BUS, longer (and the last two wider) than a car. Unset, a car, its style a hash of the spot as before.
	 */
	body?: number;
	/**
	 * Server (docs/MULTIPLAYER.md §4.5): the PLACEABLES id this construction was built from, and the slot of
	 * whoever built it. Both travel in the `SolidAdd` delta — the id so the mirror knows what to draw, the
	 * owner so the per-player build cap (§8.1) can be kept by the construction itself rather than by a
	 * bookkeeping table that a destroyed wall could desynchronise.
	 */
	placeable?: number;
	owner?: number;
	/**
	 * Server only (MP-24): the UserId of the account that built it. `owner` is a slot, and a slot is only somebody's
	 * while they are in the world; the per-player cap and the rot of an abandoned construction go by the account.
	 * Never on the wire.
	 */
	builder?: number;
	/** set by removeSolid, so stale references (AI targets, UI) can notice */
	removed?: boolean;
	/** internal: spatial-grid query stamp used to de-duplicate multi-cell solids */
	gridStamp?: number;
}

/**
 * Something lying on the ground, waiting to be picked up.
 *
 * On a client there is no lifetime here: items leave by being picked up, by the population's cleanup (nobody
 * within ITEM_SPAWN_MAX) or, in a server session, when the server says so. On the SERVER every ground item is
 * world litter — a zombie's drop, a bin's contents, a tree's wood, the population's scatter, a boss's trophy:
 * there is no verb that puts a player's own item down — and litter rots: server/sim/items.ts expires it after
 * GROUND_ITEM_LIFE_S and never holds more than GROUND_ITEM_CAP (the oldest go first), because a chainsaw at one
 * car made 73 a minute that nothing ever took away (security review of 5967a18, #3). A drop verb, if one is ever
 * added, must mark what it drops and be exempt: a player's stash in their base is not litter.
 */
export interface GroundItem {
	id: number;
	kind: number;
	itemId: number;
	count: number;
	x: number;
	y: number;
	/** 0 when at rest, which is the common case and the one `updateGroundItems` skips */
	vx: number;
	vy: number;
	/** server only: the simulation time (s) it appeared at, for its lifetime (server/sim/items.ts) */
	born?: number;
	/**
	 * An admin dropped it (server/admin/adminWorld.ts, §10): whoever picks it up gets the item and nothing else -- no
	 * collector credit (`creditTaken`) -- and the pickup is logged. Server-side only; never on the wire. It is litter
	 * like any other ground item (the lifetime and the cap of server/sim/items.ts apply to it too).
	 */
	unpaid?: boolean;
}

/**
 * Server only (docs/MULTIPLAYER.md §4.5): the ground items filed in coarse square cells, so what asks "which items
 * are near here" — the interest sweep of every survivor twice a second, the E press, a newcomer's WorldInit — reads
 * the cells around it instead of every item in the town. Kept by the item functions below and nothing else: an item
 * that moves is re-filed by `updateGroundItems`, one that goes is taken out by `removeGroundItem`/`removeGroundItemAt`.
 * A world without it (every client) answers the same questions with a scan, exactly as before.
 */
export interface ItemGrid {
	cell: number;
	cols: number;
	rows: number;
	/** a world with a city round it (./sprawl.ts): a cell is filed by its own place, never clamped to the rect */
	open: boolean;
	/** cell index -> the items filed there (a cell nobody filed into yet has no entry) */
	cells: Map<number, Array<GroundItem>>;
	/** the cell each item is filed under */
	at: Map<GroundItem, number>;
}

/** the ground items' cell: an E press reads one to four of them, a 1800 u interest sweep 225 */
export const ITEM_GRID_CELL = 256;

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export type LotKind = "block" | "park" | "plaza";

/** Land use: shops line downtown (around the avenue crossing), houses the rest, civic = school/hospital. */
export type LotZone = "residential" | "commercial" | "civic";

/** Flat ground features of a lot (visual only: nothing here collides). */
export type GroundKind =
	/** grass service strip along the curb (street trees, bins) */
	/** a big park's open meadow and its pond (CID-07) */
	| "lawn"
	| "water"
	| "verge"
	/** tree pit in a paved service strip (downtown) */
	| "pit"
	/** footpath from a door to the sidewalk */
	| "walk"
	/** curb cut / driveway through the service strip */
	| "drive"
	/** gas-station forecourt */
	| "apron"
	/** parking-lot asphalt and its stall lines */
	| "parking"
	| "stall"
	/** school yard */
	| "playground"
	/** tactile curb ramp where a crosswalk lands */
	| "ramp"
	/** a house's porch: the wooden deck in the front notch its door opens into */
	| "porch"
	/** a paved notch of a building's footprint: back patio, loading bay, courtyard */
	| "patio"
	/** a basketball court: asphalt with its painted lines (a park's, a school yard's; the hoops are props) */
	| "court"
	/** a playground's sand pit */
	| "sandbox"
	/** a construction site's poured slab (EDI-22), and the churned earth round it inside the fence */
	| "pad"
	| "site"
	/** a backyard vegetable bed */
	| "garden"
	/** the bank's broad stone steps, from the sidewalk up to its portico (EDI-24) */
	| "steps"
	/**
	 * what the street market's crowd dropped as it ran (EDI-21, APO-01): produce rolled out of a crate or off a table,
	 * paper, a shopping bag -- flat on the ground, smaller and darker than anything a survivor picks up (LEG-03)
	 */
	| "spill"
	| "paper"
	| "bag"
	/**
	 * A downtown square's floor (MOB-07, shared/game/townSquares.ts): the paving's mosaic in the middle (a compass rose,
	 * rings, a star: two paver tones, `variant` its look), a drain's grate, a few cracked or sunken slabs, weeds in the
	 * joints, fallen leaves under the trees, a vigil's flowers and candles at a memorial's plinth, a hopscotch chalked on
	 * the paving -- flat, never solid (COL-02), darker and smaller than anything to pick up (LEG-03)
	 */
	| "medallion"
	| "drain"
	| "cracked"
	| "weeds"
	| "leaves"
	| "vigil"
	| "chalk"
	/** a pocket park's planted bed (grass in a stone kerb), a cafe's timber deck, a cleared lot's bare earth (MOB-07) */
	| "bed"
	| "terrace"
	| "waste"
	/**
	 * What grows on its own (VEG-07, shared/game/flora.ts): a flower bed along a house's front wall (`variant` its
	 * planting), long grass gone to seed in a yard or round a park's edge (`variant` 0..2 its look; the view draws the
	 * same look dry in autumn and none in winter) -- flat and low, never solid (COL-02), the pixel art's only (ART-04)
	 */
	| "flowers"
	| "tallgrass"
	/** autumn's drift of fallen leaves at a tree's crown rim (VEG-07): only the view lays it, never the world */
	| "leafLitter";

/**
 * A downtown square's program (MOB-07, shared/game/townSquares.ts): what the town made of the paving the shops left
 * over -- a fountain in the middle of a civic square, the memorial with its vigil, a pocket park's planted bed, a
 * paved court of trees in their grates, a cafe's terrace, a newsstand corner, or (rarer) a lot cleared for a building
 * that never came
 */
export type SquareProgram = "fountain" | "memorial" | "garden" | "grove" | "cafe" | "kiosk" | "cleared";

/** A downtown square (MOB-07): the rect it was laid in, its program and its look (0..2: the mosaic, the colours) */
export interface TownSquare extends Rect {
	program: SquareProgram;
	look: number;
}

/**
 * What a lot was given to besides its buildings (the everyday town, shared/game/townLots.ts): the street market
 * (EDI-21), a public parking lot (MOB-05) or, on a residential block, a house going up among the others (EDI-22; the
 * campus never takes a block with a program). A lot without one is the ordinary block its zone says.
 */
export type LotProgram = "market" | "parking" | "construction" | "central";

export interface GroundRect extends Rect {
	kind: GroundKind;
	/** which of its kind's looks it is (a square's mosaic, MOB-07); undefined: its own pick from where it lies */
	variant?: number;
}

/**
 * A street-facing edge of a lot. The sidewalk band (TOWN.SIDEWALK deep) runs inside the lot along it:
 * the first TOWN.VERGE from the curb is the service strip, the rest is the clear path.
 */
export interface LotEdge {
	/** side of the lot that faces the street (= the wall a building on this edge has its door in) */
	side: DoorSide;
	/** curb (lot boundary) coordinate: y for top/bottom edges, x for left/right */
	curb: number;
	/** +1 when the lot lies at larger coordinates than the curb (top/left), -1 otherwise */
	inward: number;
	/** extent along the edge (x for top/bottom, y for left/right) */
	a: number;
	b: number;
	/** a cross street meets this edge at `a` / at `b` (a street corner, not the map border) */
	cornerA: boolean;
	cornerB: boolean;
	/** index into WorldData.roads of the street this edge faces */
	road: number;
}

/** A city block between roads (visual ground data; collision lives in solids). */
export interface Lot extends Rect {
	kind: LotKind;
	zone: LotZone;
	/** the lot minus the sidewalk band on its road-facing edges */
	yard: Rect;
	/** lighter grass tufts (visual only) */
	patches: Array<Rect>;
	/** dirt footpaths in parks (visual only, kept free of trees) */
	paths: Array<Rect>;
	/** street-facing edges (sidewalk bands) */
	edges: Array<LotEdge>;
	/** verges, tree pits, footpaths, driveways, forecourts, parking lots, playgrounds, ramps */
	ground: Array<GroundRect>;
	/** a special lot's program (the street market, a parking lot, a construction site); undefined: an ordinary block */
	program?: LotProgram;
	/** the squares laid in what a downtown block's shops left paved and empty (MOB-07); undefined: none */
	squares?: Array<TownSquare>;
}

export interface Road extends Rect {
	vertical: boolean;
	/** two lanes each way + planted median */
	avenue: boolean;
	/** street trees line both sides of this street */
	treeLined: boolean;
	/** planted median segments (avenues only), interrupted at every crossing */
	medians: Array<Rect>;
}

/** Zebra crossing on one arm of an intersection, in line with the sidewalks it connects. */
export interface Crossing extends Rect {
	/** the crossed road runs vertically: stripes are vertical bars laid out along x */
	vertical: boolean;
}

/** Uniform spatial hash of solids; maintained ONLY by addSolid/removeSolid. */
export interface SolidGrid {
	cell: number;
	cols: number;
	rows: number;
	/** a cell that never held a solid is the shared EMPTY_CELL (a fine grid is ~22,000 cells, most of them empty) */
	cells: Array<Array<Solid>>;
	stamp: number;
	/** solids held: a grid that holds none is skipped by every query (the fine grid, while the town is being laid) */
	count: number;
	/** the cells outside the grid's rect (the city round the town, ./sprawl.ts); undefined: cells are clamped */
	far?: Map<number, Array<Solid>>;
}

export interface WorldData {
	/**
	 * The seed this town was generated from (`generateTown`; 0 for a hand-made world): what draws the stock of every tree, car and
	 * bin (ITM-10). The same on the server and every client, because it IS the seed.
	 */
	townSeed?: number;
	solids: Array<Solid>;
	items: Array<GroundItem>;
	width: number;
	height: number;
	roads: Array<Road>;
	lots: Array<Lot>;
	/**
	 * The city that goes on round a generated town (MP-33, ./sprawl.ts): its blocks join `solids`, the grids, `lots` and
	 * the streets where somebody gets near. Undefined in a hand-made world, which ends at its edges.
	 */
	sprawl?: Sprawl;
	/** moves whenever a city block is laid or let go: whatever caches the solids of a world watches it */
	revision: number;
	/** road × road overlap boxes */
	junctions: Array<Rect>;
	crossings: Array<Crossing>;
	bossAnchors: Array<{ day: number; x: number; y: number; type: number; nextDay: number }>;
	nextId: number;
	grid: SolidGrid;
	/**
	 * The walls, windows and furniture of the buildings (`Solid.parentId` set, shared/game/interiors.ts) live in
	 * this finer grid instead of `grid`: a 512 u cell of a built-up block holds a hundred of them, and every
	 * collision query of every body would walk them all. Both grids answer every query; a solid is in one.
	 */
	fine: SolidGrid;
	/**
	 * Server only (docs/MULTIPLAYER.md §4.5). 0 = off, which is the map generator and every client.
	 *
	 * The static map is generated identically on both sides from the same seed, so a static solid has the
	 * same id everywhere and travels for free. Anything created AFTER generation — a construction, a dropped
	 * item, a loot spill — exists only because the server made it, and its id has to be one the client could
	 * not have invented: `DYNAMIC_ID_BASE` (1 000 000) upwards. Switching this on is what turns a world into
	 * THE world; `serverWorld()` does it.
	 */
	nextDynamicId: number;
	/**
	 * Server only: told about every change a client has to be told about, at the single place that makes it
	 * (§4.5 deltas). A hook instead of call sites, because the creators are scattered — a zombie's death drop
	 * is in shared/sim/ai/zombieBrain.ts, a boss's in bossBrain.ts, the horde's in population.ts, a player's
	 * in the interaction code. Routing all of them by hand is a list you can forget to add to; a hook on the
	 * mutation itself cannot be forgotten, which is the whole point when the failure mode is "one player sees
	 * an item that does not exist for anyone else".
	 */
	onItemAdd?: (w: WorldData, item: GroundItem) => void;
	onItemRemove?: (w: WorldData, item: GroundItem) => void;
	onSolidAdd?: (w: WorldData, solid: Solid) => void;
	onSolidRemove?: (w: WorldData, solid: Solid) => void;
	/**
	 * Server only (EDI-18, §4.5): a window's glass just broke (shared/game/windows.ts `breakWindow`, the one place that
	 * breaks one). The hook on the mutation, like the two above: a zombie's blow, a shot, a blade and an E press all
	 * reach the outbox through it.
	 */
	onWindowBroken?: (w: WorldData, solid: Solid) => void;
	/**
	 * Server only (EDI-18): panes that may still break this tick (WINDOW_BREAKS_PER_TICK, reset at every tick's start);
	 * undefined on every client, where nothing is budgeted.
	 */
	windowBudget?: number;
	/** server only: the ground items by cell (`ItemGrid`, `enableItemGrid`); undefined on every client */
	itemGrid?: ItemGrid;
}

/**
 * Turns a freshly generated world into the SERVER's world (§4.5): from here on everything it creates takes a
 * dynamic id. Call it once, after `generateTown`, before anybody plays in it.
 */
export function serverWorld(w: WorldData, from = DYNAMIC_ID_BASE): WorldData {
	w.nextDynamicId = math.max(from, w.nextId + 1);
	enableItemGrid(w);
	return w;
}

/** the id the next created object takes: dynamic on the server, the plain counter everywhere else */
function takeId(w: WorldData): number {
	if (w.nextDynamicId > 0) {
		const id = w.nextDynamicId;
		w.nextDynamicId += 1;
		return id;
	}
	const id = w.nextId;
	w.nextId += 1;
	return id;
}

/** the cell of the grid of building parts (walls, windows, furniture): a room, not a block */
const FINE_CELL = 128;

export function createWorld(width: number, height: number): WorldData {
	return {
		solids: [],
		items: [],
		width,
		height,
		roads: [],
		lots: [],
		junctions: [],
		crossings: [],
		bossAnchors: [
			{ day: DESIGN.BOSS1_DAY, x: DESIGN.BOSS1_X, y: DESIGN.BOSS1_Y, type: 1, nextDay: DESIGN.BOSS1_DAY },
			{ day: DESIGN.BOSS2_DAY, x: DESIGN.BOSS2_X, y: DESIGN.BOSS2_Y, type: 2, nextDay: DESIGN.BOSS2_DAY },
			{ day: DESIGN.BOSS3_DAY, x: DESIGN.BOSS3_X, y: DESIGN.BOSS3_Y, type: 3, nextDay: DESIGN.BOSS3_DAY },
			{ day: DESIGN.BOSS4_DAY, x: DESIGN.BOSS4_X, y: DESIGN.BOSS4_Y, type: 4, nextDay: DESIGN.BOSS4_DAY },
		],
		nextId: 1,
		nextDynamicId: 0,
		revision: 0,
		grid: SG.newGrid(width, height, TOWN.GRID_CELL),
		fine: SG.newGrid(width, height, FINE_CELL),
	};
}

// ---------------------------------------------------------------------------
// spatial grid

/** The ONLY way to add a solid (keeps the spatial grid in sync). Solids must not move afterwards. */
export function addSolid(w: WorldData, s: Omit<Solid, "id">): Solid {
	const solid: Solid = { ...s, id: takeId(w) };
	w.solids.push(solid);
	SG.gridInsert(SG.gridOf(w, solid), solid);
	if (w.onSolidAdd !== undefined) w.onSolidAdd(w, solid);
	return solid;
}

/** Remove a solid (destroyed structure, etc.). Always go through here so spatial indexes stay in sync. */
export function removeSolid(w: WorldData, s: Solid): void {
	const i = w.solids.indexOf(s);
	if (i >= 0) w.solids.remove(i);
	SG.gridRemove(SG.gridOf(w, s), s);
	// taken out of a city block (MP-33): the block is kept, or it would come back
	SP.keepBlockOf(w, s);
	s.removed = true;
	if (w.onSolidRemove !== undefined) w.onSolidRemove(w, s);
}

/**
 * Is the point inside this building's footprint (walls included)? The union of its parts: a porch, a patio or a
 * loading notch inside the bounding box is OUTSIDE (EDI-04: the roof fades only with the survivor really inside).
 */
export function insideBuilding(s: Solid, x: number, y: number): boolean {
	if (x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) return false;
	const parts = s.parts;
	if (parts === undefined) return true;
	for (const p of parts) {
		if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) return true;
	}
	return false;
}

/**
 * Every entrance of a building (EDI-09), the MAIN one first: the doorways of its plan, each with its gap (the
 * wall-thick rect) and the side it looks out of. Windows are not entrances here (`Solid.openings` has them).
 * `out` is filled and returned (no allocation per call); a building without a plan has none.
 */
export function entrancesOf(s: Solid, out: Array<Opening>): Array<Opening> {
	out.clear();
	const list = s.openings;
	if (list === undefined) return out;
	for (const o of list) if (o.kind === "door" && o.main) out.push(o);
	for (const o of list) if (o.kind === "door" && !o.main) out.push(o);
	return out;
}

/** Building record whose footprint contains the point (walls included), if any. */
export function buildingAt(w: WorldData, x: number, y: number): Solid | undefined {
	for (const s of SG.querySolids(w, x - 1, y - 1, x + 1, y + 1)) {
		if (s.kind === "building" && insideBuilding(s, x, y)) {
			return s;
		}
	}
	return undefined;
}

// ---------------------------------------------------------------------------
// procedural town
//
// Layout rules (docs/DESIGN_RULES.md, checked by tools/validate-world.mjs):
// - one avenue each way through the middle (median with trees), two-lane streets elsewhere;
//   zebra crossings on every arm of every intersection, in line with the sidewalks;
// - sidewalk band = service strip at the curb (grass verge, or tree pits downtown) + a clear path
//   that nothing solid ever enters; street trees and bins live only in the service strip;
// - shops around the avenue crossing stand at the sidewalk, houses keep a front yard, gas stations
//   take a corner with an open forecourt, schools/hospitals get a yard or a parking lot;
// - every door faces its street with a free approach (no tree, bin or parked car in front);
// - cars park parallel to the curb in the direction of traffic (right-hand), never near corners;
//   a few are abandoned askew in a lane, always leaving one lane free.

/** MINSTD (Park–Miller): every product stays below 2^53, so it is exact in Luau doubles. */
class TownRng {
	private s: number;

	constructor(seed: number) {
		let s = math.floor(math.abs(seed)) % 2147483647;
		if (s === 0) s = 1;
		this.s = s;
	}

	next(): number {
		this.s = (this.s * 48271) % 2147483647;
		return (this.s - 1) / 2147483646;
	}

	range(a: number, b: number): number {
		return a + this.next() * (b - a);
	}

	int(a: number, b: number): number {
		return math.min(b, a + math.floor(this.next() * (b - a + 1)));
	}

	chance(p: number): boolean {
		return this.next() < p;
	}
}

/**
 * sin and cos of a SMALL angle (|a| ≤ 0.5 rad) from +, - and × alone: Horner on the Taylor series to the 13th power
 * (the first term left out is under 1e-17 there). `math.sin` is the platform's libm, and two platforms may disagree
 * in the last bit -- a server on Linux and a client on a phone -- which is harmless in a colour and not in a solid:
 * the abandoned cars' collision rects are floored from these, and the server and every client must build the same
 * solids to the unit (docs/MULTIPLAYER.md §4.5; npm run test:seed runs the generator with a perturbed libm to prove
 * no solid reads it). Every IEEE-754 +, -, × and ÷ is exactly rounded, so this is the same number everywhere.
 */
export function smallSin(a: number): number {
	const x2 = a * a;
	return (
		a *
		(1 -
			(x2 / 6) *
				(1 -
					(x2 / 20) *
						(1 - (x2 / 42) * (1 - (x2 / 72) * (1 - (x2 / 110) * (1 - (x2 / 156) * (1 - x2 / 210)))))))
	);
}

export function smallCos(a: number): number {
	const x2 = a * a;
	return (
		1 -
		(x2 / 2) *
			(1 - (x2 / 12) * (1 - (x2 / 30) * (1 - (x2 / 56) * (1 - (x2 / 90) * (1 - (x2 / 132) * (1 - x2 / 182))))))
	);
}

/**
 * Deterministic 0..1 hash of a position (original: random_set_seed(x + y + object_index)). It goes through `math.sin`,
 * so it may differ in the last bit between platforms: it only ever picks COLOURS and a canopy's radius (what each
 * client draws), never a solid's rect, id or kind -- see `smallSin`.
 */
export function hash01(x: number, y: number, salt = 0): number {
	const n = math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
	return n - math.floor(n);
}

/** a prime under 2^26: the square of anything below it stays under 2^53, exact in every double */
const TREE_P = 67108859;

/**
 * An exact 0..1 hash of a point, for the trees (VEG-06): integer steps only -- two squares and three multiplies, each
 * modulo a prime, every intermediate under 2^53 -- so it is the same number on every platform, unlike `hash01`, which
 * goes through the libm. A tree's species and look ride on it, and they are part of the solid (its `variant`), which
 * the server and every client must build to the bit (MP-26, npm run test:seed). Non-linear on purpose: a street's
 * trees stand at a regular pitch, and a linear hash of a regular lattice is a regular pattern again.
 */
export function treeHash(x: number, y: number, salt: number): number {
	let s = (math.floor(x) * 7919 + math.floor(y) * 4099 + salt * 104729 + 12345) % TREE_P;
	s = (s * s + 7) % TREE_P;
	s = (s * 48271 + 11) % TREE_P;
	s = (s * s + 13) % TREE_P;
	s = (s * 16807 + 17) % TREE_P;
	return s / TREE_P;
}

interface BuildingDef {
	type: number;
	w: number;
	h: number;
	slots: number;
	name: string;
	weight: number;
}

/** houses (types 1/2): footprints are Dead Town's sprites × 4 */
const HOUSE_DEFS: Array<BuildingDef> = [
	{ type: 1, w: 428, h: 552, slots: 3, name: "house", weight: 4 },
	{ type: 1, w: 684, h: 556, slots: 2, name: "house", weight: 3 },
	{ type: 2, w: 808, h: 684, slots: 3, name: "house", weight: 2 },
	{ type: 2, w: 1068, h: 1068, slots: 3, name: "house", weight: 0.4 },
];

/**
 * The shops of old. The pharmacy and the gun shop search three slots (two until 2026-09-24): a town holds two or three
 * of each now instead of six and five (EDI-19), and the medicine and the ammunition they held are where they were --
 * a little richer each, never a jackpot (the loot per town is in EDI-19).
 */
const SHOP_DEFS: Record<number, BuildingDef> = {
	6: { type: 6, w: 684, h: 556, slots: 3, name: "pharmacy", weight: 1 },
	7: { type: 7, w: 1064, h: 1068, slots: 4, name: "market", weight: 1 },
	8: { type: 8, w: 684, h: 556, slots: 2, name: "market", weight: 1 },
	9: { type: 9, w: 684, h: 556, slots: 3, name: "gunshop", weight: 1 },
	10: { type: 10, w: 684, h: 556, slots: 2, name: "cloth", weight: 1 },
	11: { type: 11, w: 1064, h: 1068, slots: 4, name: "restaurant", weight: 1 },
};

/**
 * The everyday town (docs/DESIGN_RULES.md EDI-19): Main Street's small shops, offices and police station on the small
 * shop's footprint, the town hall and the fire station on the avenue (placed by shared/game/townLots.ts).
 */
const TOWN_DEFS: Record<number, BuildingDef> = {
	16: { type: 16, w: 684, h: 556, slots: 2, name: "hardware", weight: 1 },
	17: { type: 17, w: 684, h: 556, slots: 2, name: "autorepair", weight: 1 },
	18: { type: 18, w: 684, h: 556, slots: 2, name: "electronics", weight: 1 },
	19: { type: 19, w: 684, h: 556, slots: 2, name: "bakery", weight: 1 },
	20: { type: 20, w: 684, h: 556, slots: 2, name: "pawn", weight: 1 },
	21: { type: 21, w: 684, h: 556, slots: 2, name: "postoffice", weight: 1 },
	// the bank (EDI-24): not from the stock -- one a town, on the avenue by the crossing (townLots.ts placeBank)
	22: { type: 22, w: 808, h: 620, slots: 3, name: "bank", weight: 1 },
	// the town hall (TOWN_HALLS): one a town, placed by townLots.ts placeTownHall
	23: { type: 23, w: 808, h: 684, slots: 3, name: "townhall", weight: 1 },
	24: { type: 24, w: 808, h: 684, slots: 3, name: "firestation", weight: 1 },
	25: { type: 25, w: 684, h: 556, slots: 3, name: "police", weight: 1 },
	26: { type: 26, w: 684, h: 556, slots: 2, name: "office", weight: 1 },
};

/**
 * Main Street's mix (EDI-19, EDI-20): at most `cap` of each kind a town, and two of a kind at least `apart` blocks
 * apart (Chebyshev, on the grid of lots: 1 = never on one block, 2 = never on neighbouring blocks either, the street
 * between them included). The owner (2026-09-24): "Evitar repetições de mercados, hospitais, etc em cada esquina".
 * A small North American town has one or two of each, not six pharmacies: the quota is dealt as a shuffled stock,
 * downtown first and then the residential corners on the avenues, and a kind whose last one stands too close is held
 * back for a block further off. What the stock cannot fill stays a parking lot or a plaza (townLots.ts).
 */
interface ShopQuota {
	type: number;
	cap: number;
	apart: number;
}
export const SHOP_QUOTA: ReadonlyArray<ShopQuota> = [
	{ type: 6, cap: 5, apart: 3 },
	{ type: 7, cap: 5, apart: 3 },
	{ type: 8, cap: 7, apart: 2 },
	{ type: 9, cap: 7, apart: 3 },
	{ type: 10, cap: 5, apart: 2 },
	{ type: 11, cap: 5, apart: 3 },
	{ type: 16, cap: 5, apart: 3 },
	{ type: 17, cap: 5, apart: 3 },
	{ type: 18, cap: 3, apart: 3 },
	{ type: 19, cap: 5, apart: 2 },
	{ type: 20, cap: 3, apart: 3 },
	{ type: 21, cap: 3, apart: 3 },
	{ type: 25, cap: 3, apart: 3 },
	{ type: 26, cap: 7, apart: 2 },
];
/** the kinds that also open on a residential corner along an avenue (from the same stock, under the same rules) */
const CORNER_SHOPS: Array<number> = [8, 6, 10, 9, 17, 19];
/** Main Street's buildings a downtown block holds at most: the stock spreads over the blocks, not the first few */
const SHOPS_PER_BLOCK = 3;

const GAS_DEF: BuildingDef = { type: 5, w: 684, h: 556, slots: 2, name: "gas", weight: 1 };
/** the largest buildings, with room left on the lot for a school yard / parking lot */
const SCHOOL_DEF: BuildingDef = { type: 3, w: 1064, h: 812, slots: 4, name: "school", weight: 1 };
/** the hospital searches five slots (four until 2026-09-24, with three hospitals a town; now two: EDI-19) */
const HOSPITAL_DEF: BuildingDef = { type: 4, w: 1064, h: 812, slots: 5, name: "hospital", weight: 1 };

/**
 * A small town's civic buildings (EDI-19, EDI-20): two schools (the elementary and the high school) and two hospitals,
 * three blocks apart or more among their own kind. Until 2026-09-24 three of each: with six pharmacies and ten food
 * stores on twenty downtown blocks, a town of a hundred houses had a hospital for every thirty-five.
 */
export const SCHOOLS = TOWN_RANGE.schools[1];
export const HOSPITALS = TOWN_RANGE.hospitals[1];
/**
 * Gas stations (EDI-16, EDI-20): four, at most `GAS_PER_AVENUE` on each of the two avenues -- the highways through town,
 * where a real one stands -- and two blocks apart or more, so never two at one crossing. Five until 2026-09-24, with
 * three on one avenue.
 */
export const GAS_STATIONS = TOWN_RANGE.gas[1];
export const GAS_PER_AVENUE = 3;
/**
 * Every town has at least this many gas stations (EDI-16): the pumps are where the motorcycle and the oil generator
 * get their fuel. If a picked lot turns one down, one of GAS_SPARE more lots (picked by the same shuffle, after the
 * stations') takes it -- only then.
 */
export const GAS_MIN = 2;
const GAS_SPARE = 4;
/**
 * The bank (EDI-24): at most one a town, the landmark of Main Street -- on a downtown block of an avenue, one of the
 * BANK_LOTS blocks nearest the avenues' crossing, at the end of its face towards the crossing.
 */
export const BANKS = 1;
const BANK_LOTS = 4;
/**
 * The town hall (EDI-19): one a town, on a residential street behind a front lawn -- the records office, the clerk,
 * the meeting hall where the town met, and the emergency supplies it handed out when the town fell. A civic
 * building, never a religious one (docs/DESIGN_RULES.md CON-06).
 */
export const TOWN_HALLS = 1;
/** Fire stations (EDI-23): one for each half of the town (the map doubled on 2026-12-09); three blocks apart or more. */
export const FIRE_STATIONS = TOWN_RANGE.fire[1];

// ---- the forecourt of a gas station (placeGas), along its street edge e1: `u` from the street corner, `v` from the
// curb (the sidewalk is v 0..SIDEWALK, the shop's front wall at SIDEWALK + FORECOURT)

/** a pump island: a raised concrete curb parallel to the street, two dispensers on it, the canopy's column between */
export const PUMP_ISLAND_L = 150;
export const PUMP_ISLAND_D = 40;
/** where each island starts, from the corner */
const PUMP_ISLAND_AT: ReadonlyArray<number> = [70, 300];
/** each dispenser's centre, from the island's centre, as a share of its length */
export const PUMP_DISPENSER_AT = 0.25;
/** a car at a pump: on the island's street side, this far from its curb */
export const PUMP_CAR_GAP = 12;
/** `Solid.variant` of a car at a pump: parked there, or abandoned mid-fill (EDI-16) */
export const PUMP_CAR_PARKED = 1;
export const PUMP_CAR_FILLING = 2;
/** share of the islands with a car at them, and of those cars left mid-fill (a hash of the island: every client) */
const PUMP_CAR_SHARE = 0.55;
const PUMP_FILLING_SHARE = 0.5;
/**
 * The canopy over both islands: its `u` span from the corner, and its depth from the islands' middle -- towards the
 * street only to the eave over a pump car's flank (12 u of its 100: a car cut in half by a closed roof reads as a
 * box), towards the shop over the lane where a survivor stands to drain the pump. It stops 88 u short of the shop's
 * front wall: the shop's doors and windows are planned where the ground outside is really free (planInteriors), and a
 * canopy touching that ground would change them. 452 x 116 u: the texture of its roof is 113 x 29 texels
 * (tools/gen-world-art.mjs `gasCanopy`).
 */
const PUMP_CANOPY_U0 = 34;
const PUMP_CANOPY_U1 = 486;
export const PUMP_CANOPY_L = PUMP_CANOPY_U1 - PUMP_CANOPY_U0;
const PUMP_CANOPY_STREET = PUMP_ISLAND_D / 2 + PUMP_CAR_GAP + 12;
const PUMP_CANOPY_SHOP = 72;
export const PUMP_CANOPY_D = PUMP_CANOPY_STREET + PUMP_CANOPY_SHOP;
/** the price sign's concrete footing at the street corner of the forecourt (the pylon above it is aerial) */
export const GAS_SIGN_SIZE = 24;
const GAS_SIGN_U = 8;
const GAS_SIGN_V = 8;
/**
 * Lots on each side of the avenue crossing (along each avenue) that are downtown: Main Street is the two blocks each way
 * from the crossing (EDI-06, EDI-19). Two until 2026-09-24 (twenty blocks of shops for a hundred houses); the blocks it
 * gave back are houses again, with a corner shop now and then on the avenue.
 */
const DOWNTOWN_REACH = 2;
/** a block beside the avenues, what it grows by to the town's edge, and its wobble (layoutRoads) */
const LOT_NEAR = 1440;
const LOT_GROWTH = 96;
const LOT_WOBBLE = 0.13;
const CIVIC_LONG = 1720;
const PLAZA_MAX_SIDE = 2400;
/** one ordinary block's face: a joined block's longer one takes houses for each length of it */
const FACE_LEN = 1600;
/** a block both of whose sides are past this is a superblock: its empty middle grows trees */
const SUPERBLOCK_SIDE = 2600;
const CIVIC_SIDE = 1440;

/** Shops get a signature roof so the player can navigate by colour; houses use Dead Town's HSV. */
const SHOP_ROOF: Record<number, Color3> = {
	3: Color3.fromRGB(176, 140, 90),
	4: Color3.fromRGB(222, 222, 216),
	5: Color3.fromRGB(206, 176, 64),
	6: Color3.fromRGB(88, 158, 108),
	7: Color3.fromRGB(204, 124, 62),
	8: Color3.fromRGB(204, 124, 62),
	9: Color3.fromRGB(78, 82, 90),
	10: Color3.fromRGB(150, 100, 160),
	11: Color3.fromRGB(172, 62, 56),
	// the everyday town (EDI-19): each its own, apart from every other type's once the roof texture tints it (EDI-03)
	16: Color3.fromRGB(140, 88, 58),
	17: Color3.fromRGB(124, 130, 134),
	18: Color3.fromRGB(50, 128, 140),
	19: Color3.fromRGB(228, 178, 160),
	20: Color3.fromRGB(128, 124, 62),
	21: Color3.fromRGB(142, 166, 204),
	22: Color3.fromRGB(192, 184, 160),
	23: Color3.fromRGB(96, 62, 84),
	24: Color3.fromRGB(120, 32, 36),
	25: Color3.fromRGB(40, 52, 84),
	26: Color3.fromRGB(148, 172, 150),
};

function pickWeighted(rng: TownRng, defs: Array<BuildingDef>): BuildingDef {
	let total = 0;
	for (const b of defs) total += b.weight;
	let r = rng.next() * total;
	for (const b of defs) {
		r -= b.weight;
		if (r < 0) return b;
	}
	return defs[0];
}

function snap8(v: number): number {
	return math.floor(v / 8 + 0.5) * 8;
}

interface Circle {
	x: number;
	y: number;
	r: number;
}

function circleHitsRect(c: Circle, x: number, y: number, w: number, h: number): boolean {
	const nx = math.clamp(c.x, x, x + w);
	const ny = math.clamp(c.y, y, y + h);
	const dx = c.x - nx;
	const dy = c.y - ny;
	return dx * dx + dy * dy < c.r * c.r;
}

function isAlongX(side: DoorSide): boolean {
	return side === "top" || side === "bottom";
}

/** rect of [u0,u1] along an edge × [v0,v1] measured inward from its curb (v < 0 lies on the road) */
function edgeRect(e: LotEdge, u0: number, u1: number, v0: number, v1: number): Rect {
	const p0 = e.curb + e.inward * v0;
	const p1 = e.curb + e.inward * v1;
	const lo = math.min(p0, p1);
	const hi = math.max(p0, p1);
	const a = math.min(u0, u1);
	const b = math.max(u0, u1);
	return isAlongX(e.side) ? { x: a, y: lo, w: b - a, h: hi - lo } : { x: lo, y: a, w: hi - lo, h: b - a };
}

/** extent of the lot's yard along an edge */
function yardSpan(lot: Lot, e: LotEdge): { a: number; b: number } {
	return isAlongX(e.side)
		? { a: lot.yard.x, b: lot.yard.x + lot.yard.w }
		: { a: lot.yard.y, b: lot.yard.y + lot.yard.h };
}

/** depth of the yard measured from an edge's sidewalk */
function yardDepth(lot: Lot, e: LotEdge): number {
	return isAlongX(e.side) ? lot.yard.h : lot.yard.w;
}

/** Rect bucket index (reserved zones: door approaches, driveways, no-parking, parking lots...). */
class RectIndex {
	private cells: Array<Array<Rect>> = [];
	private cols: number;
	private rows: number;

	constructor(
		width: number,
		height: number,
		private cell: number,
	) {
		this.cols = math.max(1, math.ceil(width / cell));
		this.rows = math.max(1, math.ceil(height / cell));
		for (let i = 0; i < this.cols * this.rows; i++) this.cells.push([]);
	}

	add(r: Rect): void {
		const c0 = math.clamp(math.floor(r.x / this.cell), 0, this.cols - 1);
		const c1 = math.clamp(math.floor((r.x + r.w) / this.cell), 0, this.cols - 1);
		const r0 = math.clamp(math.floor(r.y / this.cell), 0, this.rows - 1);
		const r1 = math.clamp(math.floor((r.y + r.h) / this.cell), 0, this.rows - 1);
		for (let row = r0; row <= r1; row++) {
			for (let col = c0; col <= c1; col++) this.cells[row * this.cols + col].push(r);
		}
	}

	/** every rect overlapping the box (a rect spanning several cells may appear more than once) */
	query(x: number, y: number, w: number, h: number, out: Array<Rect>): Array<Rect> {
		const c0 = math.clamp(math.floor(x / this.cell), 0, this.cols - 1);
		const c1 = math.clamp(math.floor((x + w) / this.cell), 0, this.cols - 1);
		const r0 = math.clamp(math.floor(y / this.cell), 0, this.rows - 1);
		const r1 = math.clamp(math.floor((y + h) / this.cell), 0, this.rows - 1);
		for (let row = r0; row <= r1; row++) {
			for (let col = c0; col <= c1; col++) {
				for (const r of this.cells[row * this.cols + col]) {
					if (SG.rectOverlap(x, y, w, h, r.x, r.y, r.w, r.h)) out.push(r);
				}
			}
		}
		return out;
	}

	hits(x: number, y: number, w: number, h: number): boolean {
		const c0 = math.clamp(math.floor(x / this.cell), 0, this.cols - 1);
		const c1 = math.clamp(math.floor((x + w) / this.cell), 0, this.cols - 1);
		const r0 = math.clamp(math.floor(y / this.cell), 0, this.rows - 1);
		const r1 = math.clamp(math.floor((y + h) / this.cell), 0, this.rows - 1);
		for (let row = r0; row <= r1; row++) {
			for (let col = c0; col <= c1; col++) {
				for (const r of this.cells[row * this.cols + col]) {
					if (SG.rectOverlap(x, y, w, h, r.x, r.y, r.w, r.h)) return true;
				}
			}
		}
		return false;
	}
}

/** Placement bookkeeping for one generation pass. */
class Placer {
	/** door approaches, driveways, forecourts, parking lots, park paths, no-parking zones */
	readonly reserved: RectIndex;
	/** nothing is placed outside this: the town between its ring streets, or a block of the city and its streets */
	bossClear: Array<Circle> = [];
	private scratch: Array<Solid> = [];

	constructor(
		private w: WorldData,
		readonly bounds: Rect,
	) {
		this.reserved = new RectIndex(w.width, w.height, TOWN.GRID_CELL);
	}

	reserve(r: Rect): void {
		this.reserved.add(r);
	}

	/** free of every solid (building footprints too), reserved area, boss plaza (and roads unless allowed) */
	canPlace(x: number, y: number, rw: number, rh: number, pad: number, allowRoad = false): boolean {
		const w = this.w;
		const b = this.bounds;
		if (x < b.x || y < b.y || x + rw > b.x + b.w || y + rh > b.y + b.h) return false;
		this.scratch.clear();
		if (SG.querySolids(w, x - pad, y - pad, x + rw + pad, y + rh + pad, this.scratch).size() > 0) return false;
		if (this.reserved.hits(x, y, rw, rh)) return false;
		for (const c of this.bossClear) {
			if (circleHitsRect(c, x, y, rw, rh)) return false;
		}
		if (!allowRoad) {
			for (const r of w.roads) {
				if (SG.rectOverlap(x, y, rw, rh, r.x, r.y, r.w, r.h)) return false;
			}
		}
		return true;
	}
}

interface RoadSpan {
	start: number;
	size: number;
	avenue: boolean;
}

/**
 * The town's inner streets along one axis; the middle one is the avenue. No two blocks are spaced alike (CID-06): the
 * blocks round the avenue, where Main Street's shops stand, are never narrower than an even spacing would make them (a
 * shop on both sides has to fit), and the others grow a little with their distance from it, wobble from the seed and
 * take up what is left of the town.
 */
function layoutRoads(total: number, rng: TownRng): Array<RoadSpan> {
	const inner = total - TOWN.BORDER * 2;
	const n = math.max(1, math.floor((inner - TOWN.LOT_TARGET) / (TOWN.LOT_TARGET + TOWN.ROAD_W) + 0.5));
	const avenue = math.floor((n + 1) / 2);
	const far = math.max(1, avenue - 1, n - avenue);
	const room = inner - (n - 1) * TOWN.ROAD_W - TOWN.AVENUE_W;
	const even = room / (n + 1);
	const want: Array<number> = [];
	const downtown: Array<boolean> = [];
	let fixed = 0;
	let others = 0;
	// lot k (0..n) lies before road k + 1; lots avenue - 1 and avenue touch the avenue
	for (let k = 0; k <= n; k++) {
		const d = (k < avenue ? avenue - 1 - k : k - avenue) / far;
		const core = k >= avenue - 1 - DOWNTOWN_REACH && k <= avenue + DOWNTOWN_REACH;
		const size = core
			? even * (1 + rng.range(0, LOT_WOBBLE / 2))
			: (LOT_NEAR + LOT_GROWTH * d) * (1 + rng.range(-LOT_WOBBLE, LOT_WOBBLE));
		want.push(size);
		downtown.push(core);
		if (core) fixed += size;
		else others += size;
	}
	const scale = others > 0 ? (room - fixed) / others : 1;
	for (let k = 0; k <= n; k++) if (!downtown[k]) want[k] = want[k] * scale;
	const spans: Array<RoadSpan> = [];
	let pos = TOWN.BORDER;
	for (let i = 1; i <= n; i++) {
		pos += want[i - 1];
		const size = i === avenue ? TOWN.AVENUE_W : TOWN.ROAD_W;
		const start = snap8(pos);
		spans.push({ start, size, avenue: i === avenue });
		pos = start + size;
	}
	return spans;
}

/** the town's street lines along one axis: its ring streets in the old border strip, and the inner ones between */
function townLines(total: number, rng: TownRng): Array<CP.RoadLine> {
	const out: Array<CP.RoadLine> = [{ at: TOWN.BORDER - TOWN.ROAD_W, size: TOWN.ROAD_W, avenue: false }];
	for (const s of layoutRoads(total, rng)) out.push({ at: s.start, size: s.size, avenue: s.avenue });
	out.push({ at: total - TOWN.BORDER, size: TOWN.ROAD_W, avenue: false });
	return out;
}

/** a stretch of an edge's service strip that must stay paved and empty (footpath, driveway, forecourt) */
interface Cut {
	a: number;
	b: number;
	kind: GroundKind;
}

/** a building placed by the generator, remembered for bins/walkways */
interface Placed {
	solid: Solid;
	edge: LotEdge;
	/** door centre along the edge axis */
	doorU: number;
	def: BuildingDef;
}

/** generator state shared by the passes */
interface Gen {
	w: WorldData;
	rng: TownRng;
	placer: Placer;
	cuts: Map<LotEdge, Array<Cut>>;
	placed: Map<Lot, Array<Placed>>;
	/** per road index: the street's line (the same for every stretch of it, town or city), its tree pitch and phase */
	line: Array<number>;
	pitch: Array<number>;
	phase: Array<number>;
	/** Main Street's stock (SHOP_QUOTA): one card per building still to place, shuffled once */
	shopDeck: Array<number>;
	/** every non-house building placed so far, by type, with its lot: two of a kind keep their distance (EDI-20) */
	shopsPlaced: Array<{ type: number; lot: Lot }>;
	/** each lot's column and row on the lot grid (the "blocks" of EDI-20's distances) */
	lotCell: Map<Lot, { c: number; r: number }>;
	/** the town's seed: mixed into every building's own seed (interiors never draw from `rng`) */
	townSeed: number;
	/** what this town has, dealt from its seed (townProfile.ts, EDI-25) */
	profile: TownProfile;
	/** called between two buildings' interiors (generateTown's `pace`): may yield, never changes the town */
	pace?: () => void;
	/** laying a block of the city (./sprawl.ts): its own streets -- its north and west ones; undefined: the town */
	block?: Set<Road>;
	/** the T junctions on this town or block's joined sides (`teeCuts`): no tree grows within a corner of one */
	tees: Array<Rect>;
}

/**
 * A block with a street on all four sides, its sidewalk band and its yard. `roads`: the street along its top, bottom,
 * left and right
 */
function blockLot(x: number, y: number, bw: number, bh: number, roads: Array<number>): Lot {
	const SW = TOWN.SIDEWALK;
	const edge = (side: DoorSide, curb: number, inward: number, a: number, b: number, road: number): LotEdge => ({
		side,
		curb,
		inward,
		a,
		b,
		cornerA: true,
		cornerB: true,
		road,
	});
	return {
		x,
		y,
		w: bw,
		h: bh,
		kind: "block",
		zone: "residential",
		yard: { x: x + SW, y: y + SW, w: bw - SW * 2, h: bh - SW * 2 },
		patches: [],
		paths: [],
		edges: [
			edge("top", y, 1, x, x + bw, roads[0]),
			edge("bottom", y + bh, -1, x, x + bw, roads[1]),
			edge("left", x, 1, y, y + bh, roads[2]),
			edge("right", x + bw, -1, y, y + bh, roads[3]),
		],
		ground: [],
	};
}

/**
 * The T junctions along a joined block's sides: a street from across ends there, so its mouth is kept clear of trees,
 * furniture and verge like any corner (CID-03, VEG-01)
 */
function teeCuts(g: Gen, plan: CP.CityPlan, block: CP.Block, lot: Lot): void {
	for (const e of lot.edges) {
		const alongX = e.side === "top" || e.side === "bottom";
		const [from, to] = alongX ? [block.c0, block.c1] : [block.r0, block.r1];
		for (let k = from + 1; k <= to; k++) {
			const meets =
				e.side === "top"
					? CP.hasV(plan, k, block.r0 - 1)
					: e.side === "bottom"
						? CP.hasV(plan, k, block.r1 + 1)
						: e.side === "left"
							? CP.hasH(plan, block.c0 - 1, k)
							: CP.hasH(plan, block.c1 + 1, k);
			if (!meets) continue;
			const line = CP.lineAt(plan, alongX, k);
			const side = e.side === "top" || e.side === "left" ? e.curb - TOWN.ROAD_W : e.curb;
			g.tees.push(
				alongX
					? { x: line.at, y: side, w: line.size, h: TOWN.ROAD_W }
					: { x: side, y: line.at, w: TOWN.ROAD_W, h: line.size },
			);
			cutsOf(g, e).push({
				a: line.at - TOWN.CORNER_CLEAR,
				b: line.at + line.size + TOWN.CORNER_CLEAR,
				kind: "walk",
			});
		}
	}
}

function cutsOf(g: Gen, e: LotEdge): Array<Cut> {
	let c = g.cuts.get(e);
	if (c === undefined) {
		c = [];
		g.cuts.set(e, c);
	}
	return c;
}

function inCut(g: Gen, e: LotEdge, u0: number, u1: number, margin: number): boolean {
	for (const c of cutsOf(g, e)) {
		if (u1 > c.a - margin && u0 < c.b + margin) return true;
	}
	return false;
}

/** keep the road in front of [u0,u1] of an edge free of parked cars (doors, driveways) */
function noParking(g: Gen, e: LotEdge, u0: number, u1: number): void {
	g.placer.reserve(edgeRect(e, u0, u1, -(TOWN.CURB_GAP + TOWN.CAR_W + 24), 0));
}

/** a static piece of a building (wall, window, furniture): indestructible, belongs to the record `parentId` */
function addPart(
	w: WorldData,
	kind: SolidKind,
	q: Rect,
	parentId: number,
	tags: string,
	extra?: Partial<Solid>,
): Solid | undefined {
	if (q.w < 2 || q.h < 2) return undefined;
	return addSolid(w, {
		kind,
		x: q.x,
		y: q.y,
		w: q.w,
		h: q.h,
		hp: 999999,
		hpMax: 999999,
		destructible: false,
		tags,
		parentId,
		...extra,
	});
}

/**
 * A real building: a passable footprint record (loot, roof, the main door) whose street face looks onto edge `e`,
 * with its main door at `doorU` along it (EDI-01); `front` = curb → the footprint's street face. The walls, the
 * rooms, the other entrances, the windows and the furniture come later, from shared/game/interiors.ts, once the
 * whole town stands (`planInteriors`): until then the record's box keeps everything else out, exactly as the four
 * walls of the old box did, so the town around the buildings is the one it always was.
 */
function addBuilding(g: Gen, lot: Lot, b: BuildingDef, r: Rect, e: LotEdge, doorU: number, front: number): Solid {
	const w = g.w;
	const T = TOWN.WALL_T;
	const D = TOWN.DOOR_W;
	const side = e.side;
	const along = isAlongX(side) ? doorU - r.x : doorU - r.y;
	// the door on the street face (the plan may set it back into a porch)
	let doorX = r.x + along;
	let doorY = r.y + along;
	if (side === "top") doorY = r.y + T / 2;
	else if (side === "bottom") doorY = r.y + r.h - T / 2;
	else if (side === "left") doorX = r.x + T / 2;
	else doorX = r.x + r.w - T / 2;
	const roof =
		SHOP_ROOF[b.type] ??
		TL.houseRoof(
			hash01(r.x, r.y, b.type),
			hash01(r.x, r.y, b.type + 3),
			b.type === 2 && r.w >= TL.MANSION_MIN && r.h >= TL.MANSION_MIN,
		);
	const rec = addSolid(w, {
		kind: "building",
		x: r.x,
		y: r.y,
		w: r.w,
		h: r.h,
		hp: 99999,
		hpMax: 99999,
		destructible: false,
		tags: b.name,
		buildingType: b.type,
		roofColor: roof,
		roofAlpha: 1,
		lootSlots: b.slots,
		lootItems: [],
		lootTimer: 0,
		passable: true,
		doorX,
		doorY,
		doorSide: side,
	});
	// keep the approach free from the curb to 110 inside, and nobody parks in front of it
	const half = D / 2 + 24;
	g.placer.reserve(edgeRect(e, doorU - half, doorU + half, 0, front + 110));
	noParking(g, e, doorU - 110, doorU + 110);
	// footpath across the front yard, and through the service strip
	if (front > TOWN.SIDEWALK + 24) {
		const pw = b.type === 1 || b.type === 2 ? 36 : D / 2;
		lot.ground.push({ ...edgeRect(e, doorU - pw, doorU + pw, TOWN.SIDEWALK, front), kind: "walk" });
	}
	cutsOf(g, e).push({ a: doorU - 52, b: doorU + 52, kind: "walk" });
	let list = g.placed.get(lot);
	if (list === undefined) {
		list = [];
		g.placed.set(lot, list);
	}
	list.push({ solid: rec, edge: e, doorU, def: b });
	return rec;
}

/**
 * Try to put building `b` on edge `e` at `u` along it (front `setback` behind the sidewalk).
 * Returns the far end along the edge, or undefined when it does not fit.
 */
function tryFront(
	g: Gen,
	lot: Lot,
	e: LotEdge,
	b: BuildingDef,
	u: number,
	setback: number,
	longAlong: boolean,
	doorJitter: number,
	onlyFirst = false,
): number | undefined {
	const span = yardSpan(lot, e);
	const depthMax = yardDepth(lot, e);
	const longFirst = b.w >= b.h;
	const firstFlip = longAlong ? !longFirst : g.rng.chance(0.5);
	for (const flip of onlyFirst ? [firstFlip] : [firstFlip, !firstFlip]) {
		const along = flip ? b.h : b.w;
		const depth = flip ? b.w : b.h;
		if (u + along > span.b - TOWN.SIDE_YARD) continue;
		if (setback + depth > depthMax - TOWN.SIDE_YARD) continue;
		const front = TOWN.SIDEWALK + setback;
		const r = edgeRect(e, u, u + along, front, front + depth);
		if (!g.placer.canPlace(r.x, r.y, r.w, r.h, TOWN.BUILDING_GAP)) continue;
		const slack = math.max(0, along / 2 - TOWN.DOOR_W / 2 - 80);
		const doorU = math.floor(u + along / 2 + g.rng.range(-1, 1) * slack * doorJitter);
		addBuilding(g, lot, b, r, e, doorU, front);
		return u + along;
	}
	return undefined;
}

interface PackOpts {
	setMin: number;
	setMax: number;
	gapMin: number;
	gapMax: number;
	max: number;
	longAlong: boolean;
	doorJitter: number;
}

/** Line buildings up along one street face of a lot, each facing that street. */
function packFace(
	g: Gen,
	lot: Lot,
	e: LotEdge,
	cands: () => Array<BuildingDef>,
	taken: (b: BuildingDef) => void,
	o: PackOpts,
): number {
	const span = yardSpan(lot, e);
	let u = snap8(span.a + TOWN.SIDE_YARD + g.rng.range(0, 64));
	let placed = 0;
	let guard = 0;
	const tries = o.max > 3 ? o.max * 5 : 14;
	while (placed < o.max && u < span.b - TOWN.SIDE_YARD - 400 && guard < tries) {
		guard++;
		let farEnd: number | undefined;
		for (const b of cands()) {
			farEnd = tryFront(g, lot, e, b, u, snap8(g.rng.range(o.setMin, o.setMax)), o.longAlong, o.doorJitter);
			if (farEnd !== undefined) {
				taken(b);
				break;
			}
		}
		if (farEnd !== undefined) {
			placed++;
			u = snap8(farEnd + g.rng.range(o.gapMin, o.gapMax));
		} else {
			u += 96;
		}
	}
	return placed;
}

function shuffle<T>(rng: TownRng, arr: Array<T>): Array<T> {
	for (let i = arr.size() - 1; i > 0; i--) {
		const j = rng.int(0, i);
		const t = arr[i];
		arr[i] = arr[j];
		arr[j] = t;
	}
	return arr;
}

/** a non-house building's definition by type: the shops of old, or the everyday town's (EDI-19) */
function shopDef(t: number): BuildingDef {
	return SHOP_DEFS[t] ?? TOWN_DEFS[t];
}

/** this block's shop of kind `t`: the type's plan with the footprint this town gives it (townProfile.ts sizedShop) */
function sizedDef(g: Gen, t: number, lot: Lot): BuildingDef {
	const def = shopDef(t);
	const cell = g.lotCell.get(lot);
	const s = sizedShop(g.townSeed, t, cell === undefined ? 0 : cell.c, cell === undefined ? 0 : cell.r, def.w, def.h);
	return { ...def, w: s.w, h: s.h };
}

/** blocks between two lots on the lot grid (Chebyshev: a neighbour across a street or a corner is 1) */
function blocksApart(g: Gen, a: Lot, b: Lot): number {
	const p = g.lotCell.get(a);
	const q = g.lotCell.get(b);
	if (p === undefined || q === undefined) return math.huge;
	return math.max(math.abs(p.c - q.c), math.abs(p.r - q.r));
}

/** how far apart two of this kind must stand, in blocks (SHOP_QUOTA; 0 for a kind without a rule) */
function quotaApart(t: number): number {
	for (const q of SHOP_QUOTA) if (q.type === t) return q.apart;
	return 0;
}

/**
 * May a building of type `t` go up on `lot` (EDI-20)? Never a second one of its kind on the same block, and never
 * closer than its `apart` to another of its kind.
 */
function kindFits(g: Gen, t: number, lot: Lot): boolean {
	const apart = math.max(1, quotaApart(t));
	for (const p of g.shopsPlaced) {
		if (p.type === t && blocksApart(g, p.lot, lot) < apart) return false;
	}
	return true;
}

/**
 * What every town has at least one of (EDI-19): the medicine, the food, the ammunition, the tools and the law -- and
 * two gun shops, the town's ammunition (one alone left a town with half the rounds of the others). Their first cards
 * lead the stock, so none is left out by a town whose Main Street filled up first.
 */
const SHOP_ESSENTIAL: Record<number, number> = { 6: 1, 7: 1, 8: 1, 9: 2, 16: 1, 25: 1 };

/**
 * Main Street's stock, shuffled once before the buildings go up (SHOP_QUOTA: `cap` cards of each kind): the essential
 * kinds' first cards first, in a shuffled order, then every other card shuffled.
 */
function stockShops(g: Gen): void {
	const first: Array<number> = [];
	const rest: Array<number> = [];
	for (const q of SHOP_QUOTA) {
		for (let i = 0; i < shopCap(g.profile, q.type); i++) {
			if (i < (SHOP_ESSENTIAL[q.type] ?? 0)) first.push(q.type);
			else rest.push(q.type);
		}
	}
	for (const t of shuffle(g.rng, first)) g.shopDeck.push(t);
	for (const t of shuffle(g.rng, rest)) g.shopDeck.push(t);
}

function shopStock(g: Gen): Array<number> {
	return g.shopDeck;
}

/**
 * The next kinds of the stock that may go up on this lot (EDI-20): at most `n`, each kind once, in the stock's order.
 * `only`: the kinds allowed here (a residential corner takes only the small everyday shops).
 */
function shopCandidates(g: Gen, lot: Lot, n: number, only?: Array<number>): Array<BuildingDef> {
	const out: Array<BuildingDef> = [];
	const seen: Array<number> = [];
	for (const t of shopStock(g)) {
		if (out.size() >= n) break;
		if (seen.includes(t)) continue;
		seen.push(t);
		if (only !== undefined && !only.includes(t)) continue;
		if (kindFits(g, t, lot)) out.push(sizedDef(g, t, lot));
	}
	return out;
}

/** a kind went up on `lot`: its card leaves the stock, and it is remembered for the distances (EDI-20) */
function takeShop(g: Gen, lot: Lot, b: BuildingDef): void {
	const i = g.shopDeck.indexOf(b.type);
	if (i >= 0) g.shopDeck.remove(i);
	g.shopsPlaced.push({ type: b.type, lot });
}

function houseCandidates(g: Gen): Array<BuildingDef> {
	const first = pickWeighted(g.rng, HOUSE_DEFS);
	const out: Array<BuildingDef> = [first];
	for (const b of HOUSE_DEFS) {
		if (b !== first && b.w * b.h <= first.w * first.h) out.push(b);
	}
	return out;
}

// ---------------------------------------------------------------------------
// lot programs

/** [u0,u1] along an edge × [v0,v1] from its curb */
interface FrontRect {
	u0: number;
	u1: number;
	v0: number;
	v1: number;
}

/** free 32 u cells of a lot's yard: kept 32 u off every solid, outside reserved zones and boss plazas */
interface YardGrid {
	x0: number;
	y0: number;
	cols: number;
	rows: number;
	free: Array<boolean>;
}

const CELL = 32;

/**
 * rasterised (cheap in Luau): each solid (+32) and reserved zone blocks the cells it overlaps, and each of `extra`
 * (a building not placed yet, `civicYard`)
 */
function yardGrid(g: Gen, lot: Lot, extra?: Array<Rect>): YardGrid {
	const y = lot.yard;
	const x0 = y.x + 8;
	const y0 = y.y + 8;
	const cols = math.max(0, math.floor((y.w - 16) / CELL));
	const rows = math.max(0, math.floor((y.h - 16) / CELL));
	const free: Array<boolean> = [];
	for (let k = 0; k < cols * rows; k++) free.push(true);
	const block = (ax: number, ay: number, bx: number, by: number) => {
		const i0 = math.max(0, math.floor((ax - x0) / CELL));
		const i1 = math.min(cols - 1, math.ceil((bx - x0) / CELL) - 1);
		const j0 = math.max(0, math.floor((ay - y0) / CELL));
		const j1 = math.min(rows - 1, math.ceil((by - y0) / CELL) - 1);
		for (let j = j0; j <= j1; j++) {
			for (let i = i0; i <= i1; i++) free[j * cols + i] = false;
		}
	};
	const P = 32;
	for (const s of SG.querySolids(g.w, y.x - P, y.y - P, y.x + y.w + P, y.y + y.h + P)) {
		block(s.x - P, s.y - P, s.x + s.w + P, s.y + s.h + P);
	}
	for (const r of g.placer.reserved.query(y.x, y.y, y.w, y.h, [])) block(r.x, r.y, r.x + r.w, r.y + r.h);
	if (extra !== undefined) for (const r of extra) block(r.x, r.y, r.x + r.w, r.y + r.h);
	for (const c of g.placer.bossClear) {
		if (!circleHitsRect(c, y.x, y.y, y.w, y.h)) continue;
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < cols; i++) {
				if (circleHitsRect(c, x0 + i * CELL, y0 + j * CELL, CELL, CELL)) free[j * cols + i] = false;
			}
		}
	}
	return { x0, y0, cols, rows, free };
}

/**
 * Largest free rectangle of the yard that opens onto edge `e`'s side (parking lot, school yard),
 * as [u0,u1] along the edge × [v0,v1] from the curb.
 */
function freeFrontRect(grid: YardGrid, e: LotEdge, minAlong: number, minDepth: number): FrontRect | undefined {
	const { x0, y0, cols, rows, free } = grid;
	const horizontal = isAlongX(e.side);
	const nu = horizontal ? cols : rows;
	const nv = horizontal ? rows : cols;
	if (nu <= 0 || nv <= 0) return undefined;
	// free depth from this edge's side of the yard, per column along it
	const depth: Array<number> = [];
	for (let i = 0; i < nu; i++) {
		let d = 0;
		for (let k = 0; k < nv; k++) {
			const j = e.inward > 0 ? k : nv - 1 - k;
			const idx = horizontal ? j * cols + i : i * cols + j;
			if (!free[idx]) break;
			d++;
		}
		depth.push(d);
	}
	const u0 = horizontal ? x0 : y0;
	let v0: number;
	if (e.side === "top") v0 = y0 - e.curb;
	else if (e.side === "bottom") v0 = e.curb - (y0 + rows * CELL);
	else if (e.side === "left") v0 = x0 - e.curb;
	else v0 = e.curb - (x0 + cols * CELL);
	let best: FrontRect | undefined;
	let bestArea = 0;
	for (let i = 0; i < nu; i++) {
		let h = math.huge;
		for (let j = i; j < nu; j++) {
			h = math.min(h, depth[j]);
			if (h <= 0) break;
			const along = (j - i + 1) * CELL;
			const dep = h * CELL;
			if (along >= minAlong && dep >= minDepth && along * dep > bestArea) {
				bestArea = along * dep;
				best = { u0: u0 + i * CELL, u1: u0 + (j + 1) * CELL, v0, v1: v0 + dep };
			}
		}
	}
	return best;
}

function addCar(w: WorldData, x: number, y: number, cw: number, ch: number, heading: number, body?: number): Solid {
	const q = math.floor(heading / (math.pi / 2) + 0.5);
	const paint = BD.paintOf(hash01(x, y, 17), body);
	return addSolid(w, {
		kind: "car",
		x,
		y,
		w: cw,
		h: ch,
		hp: 300,
		hpMax: 300,
		destructible: true,
		tags: "car",
		rot: q - math.floor(q / 4) * 4,
		heading,
		body,
		// a real car colour (VEI-04), a bus its line's livery
		tint: Color3.fromRGB(paint[0], paint[1], paint[2]),
	});
}

function addTrash(w: WorldData, x: number, y: number): Solid {
	return addSolid(w, {
		kind: "car",
		x,
		y,
		w: TOWN.TRASH,
		h: TOWN.TRASH,
		hp: 1,
		hpMax: 1,
		destructible: true,
		tags: "trash",
	});
}

/** heading of edge e's inward normal (radians) */
function inwardHeading(e: LotEdge): number {
	if (e.side === "top") return math.pi / 2;
	if (e.side === "bottom") return -math.pi / 2;
	if (e.side === "left") return 0;
	return math.pi;
}

/** Largest free rectangle opening onto any street edge of the lot. */
function bestFrontRect(
	lot: Lot,
	grid: YardGrid,
	minAlong: number,
	minDepth: number,
): { e: LotEdge; r: FrontRect } | undefined {
	let best: { e: LotEdge; r: FrontRect } | undefined;
	let bestArea = 0;
	for (const e of lot.edges) {
		const r = freeFrontRect(grid, e, minAlong, minDepth);
		if (r !== undefined && (r.u1 - r.u0) * (r.v1 - r.v0) > bestArea) {
			bestArea = (r.u1 - r.u0) * (r.v1 - r.v0);
			best = { e, r };
		}
	}
	return best;
}

/** Head-in parking lot opening onto edge `e` (one or two stall rows behind an aisle). */
function addParking(g: Gen, lot: Lot, e: LotEdge, free: FrontRect): boolean {
	const SW = 112;
	const SD = 224;
	const AISLE = 200;
	// no deeper than two rows + aisle, no wider than nine stalls (centred in the free space)
	const mid0 = (free.u0 + free.u1) / 2;
	const half = math.min(free.u1 - free.u0, SW * 9 + 16) / 2;
	const p = { u0: mid0 - half, u1: mid0 + half, v0: free.v0, v1: math.min(free.v1, free.v0 + SD * 2 + AISLE) };
	const depth = p.v1 - p.v0;
	const n = math.floor((p.u1 - p.u0 - 16) / SW);
	if (n < 3 || depth < SD + AISLE) return false;
	const us = p.u0 + (p.u1 - p.u0 - n * SW) / 2;
	const mid = (p.u0 + p.u1) / 2;
	lot.ground.push({ ...edgeRect(e, p.u0, p.u1, p.v0, p.v1), kind: "parking" });
	const rows: Array<{ v0: number; nose: number }> = [{ v0: p.v1 - SD, nose: inwardHeading(e) }];
	if (depth >= SD * 2 + AISLE) rows.push({ v0: p.v0, nose: inwardHeading(e) + math.pi });
	for (const row of rows) {
		const front = row.v0 === p.v0;
		for (let k = 0; k <= n; k++) {
			const u = us + k * SW;
			// the front row leaves the entrance open
			if (front && math.abs(u - mid) < 150) continue;
			lot.ground.push({ ...edgeRect(e, u - 3, u + 3, row.v0 + 8, row.v0 + SD - 8), kind: "stall" });
		}
		for (let k = 0; k < n; k++) {
			const su = us + k * SW;
			if (front && math.abs(su + SW / 2 - mid) < 150) continue;
			if (!g.rng.chance(0.4)) continue;
			const r = edgeRect(e, su + 6, su + 6 + TOWN.CAR_W, row.v0 + 12, row.v0 + 12 + TOWN.CAR_L);
			if (!g.placer.canPlace(r.x, r.y, r.w, r.h, 4)) continue;
			const nose = g.rng.chance(0.3) ? row.nose + math.pi : row.nose;
			addCar(g.w, r.x, r.y, r.w, r.h, math.atan2(math.sin(nose), math.cos(nose)));
		}
	}
	cutsOf(g, e).push({ a: mid - 120, b: mid + 120, kind: "drive" });
	lot.ground.push({ ...edgeRect(e, mid - 120, mid + 120, 0, p.v0), kind: "drive" });
	g.placer.reserve(edgeRect(e, mid - 128, mid + 128, 0, p.v0));
	noParking(g, e, mid - 150, mid + 150);
	g.placer.reserve(edgeRect(e, p.u0, p.u1, p.v0, p.v1));
	return true;
}

/**
 * Gas station on the corner where edge `e1` (forecourt + door) meets the cross street at its
 * `a` end (atA) or `b` end: shop at the back, pump islands on an open forecourt facing e1 (EDI-02, EDI-16).
 *
 * The forecourt says what it is at a glance: two pump islands (each a container of oil, searched like a building,
 * MP-05) under a canopy on one column per island, a car pulled up at some of them -- half of those abandoned
 * mid-fill -- and the price sign on its footing at the street corner. Everything new is laid inside the forecourt the
 * station always reserved and decided by hashes of where it stands, never by the town's rng: the rest of the town is
 * the one it always was.
 */
function placeGas(g: Gen, lot: Lot, e1: LotEdge, e2: LotEdge, atA: boolean): boolean {
	const b = GAS_DEF;
	const along = b.w;
	const depth = b.h;
	const span = yardSpan(lot, e1);
	const u0 = atA ? span.a + 32 : span.b - 32 - along;
	const front = TOWN.SIDEWALK + TOWN.FORECOURT;
	if (front - TOWN.SIDEWALK + depth > yardDepth(lot, e1) - TOWN.SIDE_YARD) return false;
	const r = edgeRect(e1, u0, u0 + along, front, front + depth);
	if (!g.placer.canPlace(r.x, r.y, r.w, r.h, TOWN.BUILDING_GAP)) return false;
	const apU0 = atA ? span.a : u0 - 96;
	const apU1 = atA ? u0 + along + 96 : span.b;
	const apron = edgeRect(e1, apU0, apU1, TOWN.SIDEWALK, front);
	if (!g.placer.canPlace(apron.x, apron.y, apron.w, apron.h, 0)) return false;
	const doorU = atA ? u0 + along - 130 : u0 + 130;
	addBuilding(g, lot, b, r, e1, doorU, front);
	// [u0, u1] measured from the corner, as a span along e1 (the far side mirrors the near one)
	const fromCorner = (o0: number, o1: number): [number, number] =>
		atA ? [span.a + o0, span.a + o1] : [span.b - o1, span.b - o0];
	// two pump islands parallel to the street, clear of the door approach: each one a container of oil (EDI-16,
	// MP-05: searched like a building, shared, back after ITEM_RESPAWN_HOURS)
	const vMid = TOWN.SIDEWALK + TOWN.FORECOURT / 2;
	const half = PUMP_ISLAND_D / 2;
	for (const off of PUMP_ISLAND_AT) {
		const [a0, a1] = fromCorner(off, off + PUMP_ISLAND_L);
		const p = edgeRect(e1, a0, a1, vMid - half, vMid + half);
		const island = addSolid(g.w, {
			kind: isAlongX(e1.side) ? "wall_h" : "wall_v",
			x: p.x,
			y: p.y,
			w: p.w,
			h: p.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: "pump",
			face: e1.side,
			lootSlots: 1,
			lootItems: [],
			lootTimer: 0,
		});
		// a car pulled up on the street side, its right flank to the island, left there when the town fell: some
		// with the nozzle still in the tank. A hash of the island (never the town's rng): the rest of the town is the
		// one it always was
		if (hash01(island.x, island.y, 83) < PUMP_CAR_SHARE) {
			const c = edgeRect(e1, a0, a1, vMid - half - PUMP_CAR_GAP - TOWN.CAR_W, vMid - half - PUMP_CAR_GAP);
			const mid = (a0 + a1) / 2;
			const car = isAlongX(e1.side)
				? { x: mid - TOWN.CAR_L / 2, y: c.y, w: TOWN.CAR_L, h: TOWN.CAR_W }
				: { x: c.x, y: mid - TOWN.CAR_L / 2, w: TOWN.CAR_W, h: TOWN.CAR_L };
			const heading = inwardHeading(e1) - math.pi / 2;
			const parked = addCar(g.w, car.x, car.y, car.w, car.h, math.atan2(math.sin(heading), math.cos(heading)));
			parked.variant = hash01(island.x, island.y, 84) < PUMP_FILLING_SHARE ? PUMP_CAR_FILLING : PUMP_CAR_PARKED;
		}
	}
	// the canopy over the islands (aerial: nothing collides with it; its column stands on each island)
	{
		const [c0, c1] = fromCorner(PUMP_CANOPY_U0, PUMP_CANOPY_U1);
		const q = edgeRect(e1, c0, c1, vMid - PUMP_CANOPY_STREET, vMid + PUMP_CANOPY_SHOP);
		addSolid(g.w, {
			kind: "canopy",
			x: q.x,
			y: q.y,
			w: q.w,
			h: q.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: "canopy",
			passable: true,
			// the side its street is on: the roof's art is drawn for that side (its eave, its drains over the columns)
			face: e1.side,
			canopyAlpha: 1,
		});
	}
	// the price sign on its footing at the street corner (its pylon is drawn over it, upright; no brand, no text)
	{
		const [s0, s1] = fromCorner(GAS_SIGN_U, GAS_SIGN_U + GAS_SIGN_SIZE);
		const q = edgeRect(e1, s0, s1, TOWN.SIDEWALK + GAS_SIGN_V, TOWN.SIDEWALK + GAS_SIGN_V + GAS_SIGN_SIZE);
		addSolid(g.w, {
			kind: "wall_v",
			x: q.x,
			y: q.y,
			w: q.w,
			h: q.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: "gas_sign",
			canopyAlpha: 1,
		});
	}
	lot.ground.push({ ...apron, kind: "apron" });
	g.placer.reserve(apron);
	// wide curb cuts on both streets
	cutsOf(g, e1).push({ a: apU0, b: apU1, kind: "drive" });
	lot.ground.push({ ...edgeRect(e1, apU0, apU1, 0, TOWN.SIDEWALK), kind: "drive" });
	g.placer.reserve(edgeRect(e1, apU0, apU1, 0, TOWN.SIDEWALK));
	noParking(g, e1, apU0 - 60, apU1 + 60);
	const c0 = e1.curb + e1.inward * TOWN.SIDEWALK;
	const c1 = e1.curb + e1.inward * front;
	const a2 = math.min(c0, c1);
	const b2 = math.max(c0, c1);
	cutsOf(g, e2).push({ a: a2, b: b2, kind: "drive" });
	lot.ground.push({ ...edgeRect(e2, a2, b2, 0, TOWN.SIDEWALK), kind: "drive" });
	g.placer.reserve(edgeRect(e2, a2, b2, 0, TOWN.SIDEWALK));
	noParking(g, e2, a2 - 60, b2 + 60);
	return true;
}

/** School / hospital on its own lot, with a school yard or a parking lot beside it. */
function placeCivic(g: Gen, lot: Lot, def: BuildingDef, edges: Array<LotEdge>): boolean {
	// a face that leaves room for the school yard (or the hospital's parking lot or bay) first, then any face (EDI-02:
	// seed 767563920's school took the first face and left a strip 4 u too shallow for its yard). A school first asks
	// for a roomy yard (416 x 320 free: the yard inside it 384 x 288); on a block too small for that beside the full
	// school, a compact school with a roomy yard, before the full one with the smallest yard (#111: a
	// big school on a tight block had a yard a fifth of the usual; the owner, 2026-12-21: "pátio maior nas escolas
	// grandes"). Each pass draws the town's stream only where an earlier one refused every face, so a town whose school
	// already had room is the same town
	if (def === SCHOOL_DEF) {
		// the compact schools: a bay of classrooms shorter, and, tighter still, a little shallower too (still past the
		// 700,000 u² of a civic building, EDI-02). Built here, not as module constants: world.ts is at Luau's local limit
		for (const d of [SCHOOL_DEF, { ...SCHOOL_DEF, w: 920 }, { ...SCHOOL_DEF, w: 960, h: 740 }]) {
			const roomy = placeCivicOn(g, lot, d, edges, 416);
			if (roomy !== undefined) return roomy;
		}
	}
	// the smallest yard on the drawn side of a face; then (-1) either side of any face, the full building first and a
	// compact school next; only then (0) any face at all (EDI-02: seeds 18326732, 183093132, 279615406)
	const passes: Array<[BuildingDef, number]> = [
		[def, 288],
		[def, -1],
	];
	if (def === SCHOOL_DEF) {
		passes.push([{ ...def, w: 920 }, -1]);
		passes.push([{ ...def, w: 960, h: 740 }, -1]);
	}
	passes.push([def, 0]);
	for (const [d, yard] of passes) {
		const placed = placeCivicOn(g, lot, d, edges, yard);
		if (placed !== undefined) return placed;
	}
	return false;
}

/**
 * `placeCivic` over the faces, keeping to those that leave a free stretch for a yard `yard` wide along the street (416
 * or 288, the depth 96 or 64 less, on the side drawn; -1: the smallest yard on either side; 0: any face); undefined:
 * none took it
 */
function placeCivicOn(g: Gen, lot: Lot, def: BuildingDef, edges: Array<LotEdge>, yard: number): boolean | undefined {
	for (const e of edges) {
		const span = yardSpan(lot, e);
		const len = span.b - span.a;
		if (def.w > len - TOWN.SIDE_YARD * 2) continue;
		// off-centre towards one corner, leaving the widest free strip on the other side
		const low = snap8(span.a + TOWN.SIDE_YARD);
		const high = snap8(span.b - TOWN.SIDE_YARD - def.w);
		let u = g.rng.chance(0.5) ? low : high;
		if (yard > 0 && civicYard(g, lot, e, def, u, yard, yard > 288 ? yard - 96 : yard - 64) === undefined) continue;
		if (yard < 0 && civicYard(g, lot, e, def, u, 288, 224) === undefined) {
			u = u === low ? high : low;
			if (civicYard(g, lot, e, def, u, 288, 224) === undefined) continue;
		}
		if (tryFront(g, lot, e, def, u, TOWN.SETBACK + 16, true, 0) === undefined) continue;
		layCivicYard(g, lot, def);
		return true;
	}
	return undefined;
}

/**
 * (EDI-02) room for a school or a hospital with its yard beside it, now that block sizes vary: one long side, or two
 * that are both long enough
 */
function roomyForCivic(lot: Lot): boolean {
	return math.max(lot.w, lot.h) >= CIVIC_LONG || math.min(lot.w, lot.h) >= CIVIC_SIDE;
}

/** a civic building just placed on `lot`: the hospital's parking lot if one fits; otherwise (and for schools) a yard */
function layCivicYard(g: Gen, lot: Lot, def: BuildingDef): void {
	const grid = yardGrid(g, lot);
	const park = def === HOSPITAL_DEF ? bestFrontRect(lot, grid, 360, 424) : undefined;
	if (park !== undefined && addParking(g, lot, park.e, park.r)) return;
	const best = bestFrontRect(lot, grid, 288, 224);
	if (best === undefined) return;
	const f = best.r;
	const r = { u0: f.u0, u1: f.u1, v0: f.v0, v1: math.min(f.v1, f.v0 + 576) };
	// school yard, or the hospital's ambulance bay
	const kind: GroundKind = def === HOSPITAL_DEF ? "apron" : "playground";
	lot.ground.push({ ...edgeRect(best.e, r.u0 + 16, r.u1 - 16, r.v0 + 16, r.v1 - 16), kind });
	g.placer.reserve(edgeRect(best.e, r.u0, r.u1, r.v0, r.v1));
	const mid = (r.u0 + r.u1) / 2;
	cutsOf(g, best.e).push({ a: mid - 52, b: mid + 52, kind: "walk" });
}

/**
 * The free stretch civic building `def` on edge `e` at `u` would leave for its yard -- the way round `tryFront` would
 * take it, the first that fits -- at least minAlong x minDepth, opening onto a street; undefined: none. Read off the lot's yard grid as it would be with the building's
 * box and its door's approach in it. Draws nothing.
 */
function civicYard(
	g: Gen,
	lot: Lot,
	e: LotEdge,
	def: BuildingDef,
	u: number,
	minAlong: number,
	minDepth: number,
): FrontRect | undefined {
	const span = yardSpan(lot, e);
	const depthMax = yardDepth(lot, e);
	const setback = TOWN.SETBACK + 16;
	const longFirst = def.w >= def.h;
	for (const flip of [!longFirst, longFirst]) {
		const along = flip ? def.h : def.w;
		const depth = flip ? def.w : def.h;
		if (u + along > span.b - TOWN.SIDE_YARD) continue;
		if (setback + depth > depthMax - TOWN.SIDE_YARD) continue;
		const front = TOWN.SIDEWALK + setback;
		const r = edgeRect(e, u, u + along, front, front + depth);
		if (!g.placer.canPlace(r.x, r.y, r.w, r.h, TOWN.BUILDING_GAP)) continue;
		// the box as `yardGrid` blocks a solid (32 u round it), and the approach `addBuilding` reserves before the
		// door -- in the middle of the face: a civic building's door does not wander
		const P = 32;
		const doorU = math.floor(u + along / 2);
		const half = TOWN.DOOR_W / 2 + 24;
		const grid = yardGrid(g, lot, [
			{ x: r.x - P, y: r.y - P, w: r.w + P * 2, h: r.h + P * 2 },
			edgeRect(e, doorU - half, doorU + half, 0, front + 110),
		]);
		return bestFrontRect(lot, grid, minAlong, minDepth)?.r;
	}
	return undefined;
}

// ---- trees (VEG-06, shared/data/trees.ts): what each one is, drawn from where it stands and never from the town's
// stream -- so choosing them moves nothing else of the town

/** one of `weights` (a TR.TREE_SITE_MIX row), picked by `h` in 0..1 */
function pickSpecies(weights: ReadonlyArray<number>, h: number): number {
	let total = 0;
	for (const x of weights) total += x;
	let r = h * total;
	let last = 0;
	for (let i = 0; i < weights.size(); i++) {
		if (weights[i] <= 0) continue;
		last = i;
		r -= weights[i];
		if (r < 0) return i;
	}
	return last;
}

/** a colour of the palette by its name (shared/data/trees.ts names its tints so) */
function paletteColor(name: string): Color3 {
	return (COLORS as unknown as Record<string, Color3>)[name] ?? COLORS.treeLeaf;
}

const twinScratch: Array<Solid> = [];

/**
 * The look of a new tree of species `sp` at (cx, cy) (VEG-06): never one a tree of its kind already has within
 * TR.TREE_TWIN_NEAR while another look is free there; among those, the one its kind's trees within TR.TREE_TWIN_CLEAR use
 * least (each counting by 1 / its distance squared: under 1/3600 each, so a near twin always weighs more than every far
 * one together), starting from the look its spot hashes to. Exact arithmetic only (no libm, no Map).
 */
function freeLook(w: WorldData, cx: number, cy: number, sp: number): number {
	const looks = TR.TREE_SPECIES[sp].looks;
	const first = math.min(looks - 1, math.floor(treeHash(cx, cy, 2) * looks));
	const R = TR.TREE_TWIN_CLEAR;
	twinScratch.clear();
	SG.querySolids(w, cx - R, cy - R, cx + R, cy + R, twinScratch);
	const crowd: Array<number> = [];
	for (let i = 0; i < looks; i++) crowd.push(0);
	for (const s of twinScratch) {
		if (s.kind !== "tree" || s.variant === undefined || TR.treeSpecies(s.variant) !== sp) continue;
		const dx = s.x + s.w / 2 - cx;
		const dy = s.y + s.h / 2 - cy;
		const d2 = dx * dx + dy * dy;
		if (d2 > R * R) continue;
		crowd[TR.treeLook(s.variant)] += (d2 < TR.TREE_TWIN_NEAR * TR.TREE_TWIN_NEAR ? 1 : 0) + 1 / math.max(3600, d2);
	}
	let best = first;
	for (let k = 1; k < looks; k++) {
		const look = (first + k) % looks;
		if (crowd[look] < crowd[best]) best = look;
	}
	return best;
}

/**
 * A tree centred at (cx, cy), planted at `site`: its species (`species`, or the site's mix), its look (`freeLook`), its
 * crown's size in the species' range and one of its greens (VEG-06). The solid is what it always was: the 44 u trunk
 * (TOWN.TREE_TRUNK), whatever grows on it.
 */
function addTree(w: WorldData, cx: number, cy: number, site: TreeSite, species?: number): Solid {
	const sp = species ?? pickSpecies(TR.TREE_SITE_MIX[site], treeHash(cx, cy, 1));
	return addSolid(w, treeSolid(cx, cy, sp, freeLook(w, cx, cy, sp)));
}

/** the solid of a tree of species `sp` and look `look` centred at (cx, cy) */
function treeSolid(cx: number, cy: number, sp: number, look: number): Omit<Solid, "id"> {
	const t = TOWN.TREE_TRUNK;
	const def = TR.TREE_SPECIES[sp];
	const k = def.tints[math.min(def.tints.size() - 1, math.floor(treeHash(cx, cy, 4) * def.tints.size()))];
	return {
		kind: "tree",
		x: cx - t / 2,
		y: cy - t / 2,
		w: t,
		h: t,
		hp: 100,
		hpMax: 100,
		destructible: true,
		tags: "tree",
		canopyR: def.rMin + math.floor(treeHash(cx, cy, 3) * (def.rMax - def.rMin + 1)),
		canopyAlpha: 1,
		tint: paletteColor(k[0]).Lerp(paletteColor(k[1]), k[2]),
		variant: sp * TR.TREE_LOOKS_MAX + look,
	};
}

/** tree trunk centred at (cx, cy) with `pad` of walkable space around it */
/** (VEG-01) within a corner's clearance of a street that ends on a joined block's side */
function nearTee(g: Gen, cx: number, cy: number): boolean {
	for (const j of g.tees) {
		const dx = math.max(j.x - cx, 0, cx - j.x - j.w);
		const dy = math.max(j.y - cy, 0, cy - j.y - j.h);
		if (dx * dx + dy * dy < TOWN.CORNER_CLEAR * TOWN.CORNER_CLEAR) return true;
	}
	return false;
}

function tryTree(
	g: Gen,
	cx: number,
	cy: number,
	pad: number,
	site: TreeSite,
	species?: number,
	allowRoad = false,
): boolean {
	const t = TOWN.TREE_TRUNK;
	if (nearTee(g, cx, cy)) return false;
	if (!g.placer.canPlace(cx - t / 2, cy - t / 2, t, t, pad, allowRoad)) return false;
	addTree(g.w, cx, cy, site, species);
	return true;
}

/** one number for street line `k` of an axis, the same whoever lays a stretch of it */
function lineKey(vertical: boolean, k: number): number {
	return (k + CP.CELL_REACH) * 2 + (vertical ? 0 : 1);
}

/**
 * A planted street's tree (a verge, a pit, a median): the street's species -- one per street, both sides alike, from
 * its index and the town -- but for a young one where one was lost, now and then another kind and, off downtown,
 * rarely one that died (APO-01: a few).
 */
function streetSpecies(g: Gen, site: TreeSite, line: number, cx: number, cy: number, odd = true): number {
	const mix = TR.TREE_SITE_MIX[site];
	const main = pickSpecies(mix, treeHash(line * 131 + 7, g.townSeed % 1000003, 21));
	const roll = treeHash(cx, cy, 22);
	if (roll < TR.STREET_YOUNG) return TR.TREE_YOUNG;
	if (site !== "pit" && roll < TR.STREET_YOUNG + TR.STREET_DEAD) return TR.TREE_DEAD;
	if (odd && roll < TR.STREET_YOUNG + TR.STREET_DEAD + TR.STREET_OTHER) return pickSpecies(mix, treeHash(cx, cy, 23));
	return main;
}

/**
 * Plants one tree of a planted street through `plant`, keeping the street to one kind (VEG-06): a second tree of another
 * kind only after five grown ones. `tally` counts the grown trees (not young, not dead) and those of another kind.
 */
function plantStreetTree(
	g: Gen,
	tally: { grown: number; others: number },
	site: TreeSite,
	line: number,
	cx: number,
	cy: number,
	plant: (species: number) => boolean,
): void {
	const sp = streetSpecies(g, site, line, cx, cy, tally.others * 5 <= tally.grown);
	if (!plant(sp) || sp === TR.TREE_YOUNG || sp === TR.TREE_DEAD) return;
	tally.grown++;
	if (sp !== streetSpecies(g, site, line, cx, cy, false)) tally.others++;
}

/** usable [u0,u1] of an edge's service strip: one car length (+ the trunk) clear of each street corner */
function stripRange(e: LotEdge, clear: number): { a: number; b: number } {
	return { a: e.cornerA ? e.a + clear : e.a + 64, b: e.cornerB ? e.b - clear : e.b - 64 };
}

/** Bins at the curb beside some entrances (service strip, never in front of the door). */
function binsAtEntrances(g: Gen, lot: Lot): void {
	const list = g.placed.get(lot);
	if (list === undefined) return;
	for (const p of list) {
		const t = p.def.type;
		const prob = t === 1 || t === 2 ? 0.35 : t === 3 || t === 4 ? 0.8 : 0.6;
		if (!g.rng.chance(prob)) continue;
		const e = p.edge;
		const range = stripRange(e, TOWN.CORNER_CLEAR);
		const s = TOWN.TRASH;
		const dir = g.rng.chance(0.5) ? 1 : -1;
		for (const sgn of [dir, -dir]) {
			const u = p.doorU + sgn * g.rng.range(112, 150);
			if (u - s / 2 < range.a || u + s / 2 > range.b) continue;
			if (inCut(g, e, u - s / 2, u + s / 2, 8)) continue;
			const r = edgeRect(e, u - s / 2, u + s / 2, TOWN.VERGE / 2 - s / 2, TOWN.VERGE / 2 + s / 2);
			if (!g.placer.canPlace(r.x, r.y, r.w, r.h, 8)) continue;
			addTrash(g.w, r.x, r.y);
			break;
		}
	}
}

/** Dumpster-style bins behind shops (back of the lot, against the rear wall). */
function binsBehindShops(g: Gen, lot: Lot): void {
	const list = g.placed.get(lot);
	if (list === undefined) return;
	for (const p of list) {
		const t = p.def.type;
		if (t === 1 || t === 2 || !g.rng.chance(0.45)) continue;
		const b = p.solid;
		const s = TOWN.TRASH;
		for (let k = 0; k < 4; k++) {
			const f = g.rng.range(0.15, 0.85);
			let x: number;
			let y: number;
			if (b.doorSide === "top") {
				x = b.x + f * (b.w - s);
				y = b.y + b.h + 8;
			} else if (b.doorSide === "bottom") {
				x = b.x + f * (b.w - s);
				y = b.y - s - 8;
			} else if (b.doorSide === "left") {
				x = b.x + b.w + 8;
				y = b.y + f * (b.h - s);
			} else {
				x = b.x - s - 8;
				y = b.y + f * (b.h - s);
			}
			if (!g.placer.canPlace(x, y, s, s, 6)) continue;
			// the rear yard must stay passable: 60 u free around the bin on its three open sides
			const m = 60;
			let ok: boolean;
			if (b.doorSide === "top") ok = g.placer.canPlace(x - m, y, s + m * 2, s + m, 0);
			else if (b.doorSide === "bottom") ok = g.placer.canPlace(x - m, y - m, s + m * 2, s + m, 0);
			else if (b.doorSide === "left") ok = g.placer.canPlace(x, y - m, s + m, s + m * 2, 0);
			else ok = g.placer.canPlace(x - m, y - m, s + m, s + m * 2, 0);
			if (!ok) continue;
			addTrash(g.w, x, y);
			break;
		}
	}
}

/** Street trees on a lattice per street (both sides line up), in the service strip only. */
function streetTrees(g: Gen, lot: Lot): void {
	for (const e of lot.edges) {
		const road = g.w.roads[e.road];
		const pits = lot.zone === "commercial";
		if (!road.treeLined && !pits) continue;
		const pitch = g.pitch[e.road];
		const phase = g.phase[e.road];
		const half = TOWN.TREE_TRUNK / 2;
		const range = stripRange(e, TOWN.CORNER_CLEAR + half + 8);
		let k = math.ceil((range.a - phase) / pitch);
		const tally = { grown: 0, others: 0 };
		while (phase + k * pitch <= range.b) {
			const u = phase + k * pitch;
			k++;
			if (inCut(g, e, u - half, u + half, 24)) continue;
			const c = edgeRect(e, u, u, TOWN.VERGE / 2, TOWN.VERGE / 2);
			const t = TOWN.TREE_TRUNK;
			if (!g.placer.canPlace(c.x - t / 2, c.y - t / 2, t, t, 24)) continue;
			if (pits) {
				lot.ground.push({ ...edgeRect(e, u - 32, u + 32, 2, TOWN.VERGE - 2), kind: "pit" });
			}
			if (g.rng.chance(pits ? 0.55 : 0.85)) {
				const site: TreeSite = pits ? "pit" : "street";
				plantStreetTree(g, tally, site, g.line[e.road], c.x, c.y, sp => {
					addTree(g.w, c.x, c.y, site, sp);
					return true;
				});
			}
		}
	}
}

/** what grows in a lot's yard on its own (VEG-06): a downtown planter, a school's grounds, a plaza, a house's yard */
function yardSite(lot: Lot): TreeSite {
	if (lot.kind === "plaza") return "plaza";
	if (lot.zone === "commercial") return "shop";
	if (lot.zone === "civic") return "civic";
	return "yard";
}

/** Trees in yards, plazas and vacant corners: most of the town's trees (a park's are `parkTrees`). */
function yardTrees(g: Gen, lot: Lot, n: number, pad: number): void {
	const yard = lot.yard;
	const site = yardSite(lot);
	let placedTrees = 0;
	for (let attempt = 0; attempt < n * 6 && placedTrees < n; attempt++) {
		const cx = snap8(yard.x + 56 + g.rng.next() * math.max(1, yard.w - 112));
		const cy = snap8(yard.y + 56 + g.rng.next() * math.max(1, yard.h - 112));
		if (tryTree(g, cx, cy, pad, site)) {
			placedTrees++;
			// downtown yards are paved: the tree grows in a planter
			if (lot.zone === "commercial") lot.ground.push({ x: cx - 36, y: cy - 36, w: 72, h: 72, kind: "pit" });
		}
	}
}

/**
 * How many trees `yardTrees(g, lot, n, pad)` would plant here -- with exactly its draws from the town's stream -- but
 * planting none: a trunk it would have planted is only remembered, and a later one must keep clear of it as it would
 * of the planted tree (querySolids' own test). `parkTrees` lays the park out in groves from its own stream; drawing
 * this from the town's keeps that stream, and so every car, lawn patch and yard tree drawn after a park, exactly where
 * this seed always had it (the validated towns, the goldens: tools/golden/world-flat.json `noTrees`).
 */
function scatterDry(g: Gen, lot: Lot, n: number, pad: number): number {
	const yard = lot.yard;
	const t = TOWN.TREE_TRUNK;
	const ghosts: Array<Rect> = [];
	for (let attempt = 0; attempt < n * 6 && ghosts.size() < n; attempt++) {
		const cx = snap8(yard.x + 56 + g.rng.next() * math.max(1, yard.w - 112));
		const cy = snap8(yard.y + 56 + g.rng.next() * math.max(1, yard.h - 112));
		const x = cx - t / 2;
		const y = cy - t / 2;
		if (!g.placer.canPlace(x, y, t, t, pad)) continue;
		let free = true;
		for (const q of ghosts) {
			if (q.x < x + t + pad && q.x + q.w > x - pad && q.y < y + t + pad && q.y + q.h > y - pad) {
				free = false;
				break;
			}
		}
		if (free) ghosts.push({ x, y, w: t, h: t });
	}
	return ghosts.size();
}

/** a park's own stream (`parkTrees`): from the town's seed and where the park lies, never from the town's stream */
function parkSeed(town: number, lot: Lot): number {
	const a = (math.floor(lot.x) * 7919 + math.floor(lot.y) * 104729 + 49999) % 2147483647;
	return ((a + (math.floor(math.abs(town)) % 1000003) * 131) % 2147483646) + 1;
}

/** a park's grove (`parkTrees`) */
interface Grove {
	x: number;
	y: number;
	/** its size: how far its first trees stand from its middle (its edge is past 0.55 of it) */
	rad: number;
	/** its kind of tree */
	sp: number;
	/** the walkable space kept round each trunk in it: trees closer in one grove than in another (40 lets a body by) */
	pad: number;
	/** how far its tries reach now: `rad`, wider each time its middle is packed (GROVE_MISSES), up to GROVE_SPREAD × */
	reach: number;
	/** its tries in a row that found no room */
	misses: number;
}

/** the yard of the big park, in square units, for each of its trees */
const BIG_PARK_PER_TREE = 120000;
/** trees standing closer than this to a park tree make it a dense spot: its green darker */
const PARK_DENSE_R = 240;
/** the grid a park's open lawn is read on (`parkTrees`): on the 8 u grid, a little wider than a trunk */
const PARK_LAWN_STEP = 32;
/** a grove's middle is the best of this many spots of the open lawn: the one with the most lawn round it no grove has */
const GROVE_SEATS = 8;
/**
 * a grove whose tries miss this many times in a row has its middle packed: it spreads (its reach × 1.25) and, past
 * GROVE_SPREAD × its size, is full -- the tries go to the other groves
 */
const GROVE_MISSES = 10;
const GROVE_SPREAD = 2;
/** a loner stands between the groves: never within this share of a grove's size of its middle */
const GROVE_CORE = 0.6;

/** the big park's trees (CID-07): its four quarters each planted as a park of their own, groves and lawns */
function bigParkTrees(g: Gen, lot: Lot): void {
	const y = lot.yard;
	for (const fx of [0, 1]) {
		for (const fy of [0, 1]) {
			const q = { x: y.x + (y.w / 2) * fx, y: y.y + (y.h / 2) * fy, w: y.w / 2, h: y.h / 2 };
			parkTrees(g, { ...lot, x: q.x, y: q.y, yard: q }, math.floor((q.w * q.h) / BIG_PARK_PER_TREE), 56);
		}
	}
}

/**
 * A park's trees (VEG-03, VEG-06): as many as the uniform scatter would have planted (`scatterDry`), laid out as a
 * real park grows -- three to five groves, each a stand of one kind (oaks, limes, pines...) with its own spacing and
 * its trees thicker towards its middle, a companion of another kind here and there, a shrub or two at its edge, rarely
 * a dead one -- and a fifth of them loners on the open lawn between the groves. The greens are darker where the trees
 * stand thick. All from the park's own stream (`parkSeed`) and exact arithmetic (a grove's spread is a sum of
 * uniforms, not an angle; the lawn a grid of integers): the server and every client lay the same park (MP-26).
 *
 * The paths, the playground, the court, the benches and the picnic table (MOB-05) take much of a park and are
 * reserved, so a grove seated anywhere would mostly miss (it did: most parks were half loners). Each grove is seated
 * on the OPEN lawn, where the most of it round the spot is no other grove's yet, and is of a kind the others are not;
 * a grove whose middle is packed spreads, and past twice its size is full, its tries going to the others; the trees
 * the groves still had no room for grow as the kind of the grove nearest them -- the stands grow outwards, never a
 * random mix. The loners are only ever the fifth.
 */
function parkTrees(g: Gen, lot: Lot, n: number, pad: number): void {
	const count = scatterDry(g, lot, n, pad);
	const yard = lot.yard;
	const r = new TownRng(parkSeed(g.townSeed, lot));
	r.next();
	r.next();
	const t = TOWN.TREE_TRUNK;
	const step = PARK_LAWN_STEP;
	// the open lawn: the spots of a grid over the yard (56 u in from its edges) where a trunk fits, a body's width clear
	// of anything standing, before any of the park's trees -- never on a reserve (the paths, the playground...)
	const x0 = math.ceil((yard.x + 56) / 8) * 8;
	const y0 = math.ceil((yard.y + 56) / 8) * 8;
	const nx = math.max(0, math.floor((yard.x + yard.w - 56 - x0) / step) + 1);
	const ny = math.max(0, math.floor((yard.y + yard.h - 56 - y0) / step) + 1);
	const open: Array<boolean> = [];
	const lawn: Array<number> = [];
	for (let j = 0; j < ny; j++) {
		for (let i = 0; i < nx; i++) {
			const ok = g.placer.canPlace(x0 + i * step - t / 2, y0 + j * step - t / 2, t, t, 40);
			open.push(ok);
			if (ok) lawn.push(j * nx + i);
		}
	}
	const groves: Array<Grove> = [];
	// the open lawn within `rad` of the lawn's spot (i0, j0) that no grove seated before reaches
	const roomAt = (i0: number, j0: number, rad: number): number => {
		const s = math.floor(rad / step);
		let room = 0;
		for (let j = math.max(0, j0 - s); j <= math.min(ny - 1, j0 + s); j++) {
			for (let i = math.max(0, i0 - s); i <= math.min(nx - 1, i0 + s); i++) {
				const di = (i - i0) * step;
				const dj = (j - j0) * step;
				if (!open[j * nx + i] || di * di + dj * dj > rad * rad) continue;
				let free = true;
				for (const o of groves) {
					const ox = x0 + i * step - o.x;
					const oy = y0 + j * step - o.y;
					if (ox * ox + oy * oy < o.rad * o.rad) free = false;
				}
				if (free) room++;
			}
		}
		return room;
	};
	// three to five groves, each of a kind the park's other groves are not (while its kinds last): stands that read
	// apart, not two of one kind side by side that read as one
	const kinds = [...TR.TREE_SITE_MIX.park];
	const k = r.int(3, 5);
	for (let gi = 0; gi < k; gi++) {
		const rad = r.range(130, 240);
		let left = 0;
		for (const x of kinds) left += x;
		const sp = pickSpecies(left > 0 ? kinds : TR.TREE_SITE_MIX.park, r.next());
		kinds[sp] = 0;
		const keep = r.int(40, 56);
		let gx = x0;
		let gy = y0;
		let most = -1;
		for (let s = 0; s < GROVE_SEATS && lawn.size() > 0; s++) {
			const c = lawn[r.int(0, lawn.size() - 1)];
			const i0 = c % nx;
			const j0 = (c - i0) / nx;
			const room = roomAt(i0, j0, rad);
			if (room > most) {
				most = room;
				gx = x0 + i0 * step;
				gy = y0 + j0 * step;
			}
		}
		groves.push({ x: gx, y: gy, rad, sp, pad: keep, reach: rad, misses: 0 });
	}
	const loners = math.floor(count * 0.2);
	const inYard = (cx: number, cy: number) =>
		cx >= yard.x + 56 && cx <= yard.x + yard.w - 56 && cy >= yard.y + 56 && cy <= yard.y + yard.h - 56;
	const fits = (cx: number, cy: number, keep: number) =>
		inYard(cx, cy) && !nearTee(g, cx, cy) && g.placer.canPlace(cx - t / 2, cy - t / 2, t, t, keep);
	/** the grove whose middle is nearest (cx, cy) */
	const nearest = (cx: number, cy: number): Grove => {
		let home = groves[0];
		let best = math.huge;
		for (const o of groves) {
			const d2 = (cx - o.x) * (cx - o.x) + (cy - o.y) * (cy - o.y);
			if (d2 < best) {
				best = d2;
				home = o;
			}
		}
		return home;
	};
	const planted: Array<Solid> = [];
	// one dead tree a park at most (APO-01: a few in the whole town)
	let dead = false;
	// a grove's tree: the kind of the grove whose middle is nearest (where two groves meet, stands of one kind, not a
	// mix), but for a companion of another kind here and there, a shrub at its edge, rarely a dead one
	const groveTree = (cx: number, cy: number): void => {
		const home = nearest(cx, cy);
		const d2 = (cx - home.x) * (cx - home.x) + (cy - home.y) * (cy - home.y);
		const roll = r.next();
		let sp = home.sp;
		if (roll < TR.GROVE_DEAD && !dead) sp = TR.TREE_DEAD;
		else if (d2 > home.rad * home.rad * 0.3 && roll < TR.GROVE_DEAD + TR.GROVE_EDGE_SHRUB) sp = TR.TREE_SHRUB;
		else if (roll > 1 - TR.GROVE_COMPANION) sp = pickSpecies(TR.TREE_SITE_MIX.park, r.next());
		if (sp === TR.TREE_DEAD) dead = true;
		planted.push(addTree(g.w, cx, cy, "park", sp));
	};
	/** a spot of the open lawn, anywhere in its cell (on the 8 u grid) */
	const lawnSpot = (): [number, number] => {
		const c = lawn[r.int(0, lawn.size() - 1)];
		const i = c % nx;
		return [x0 + i * step + r.int(-2, 1) * 8, y0 + ((c - i) / nx) * step + r.int(-2, 1) * 8];
	};
	// the groves: a try at one with room left, its trees thicker towards its middle (the sum of two uniforms); a grove
	// whose middle is packed spreads, and past twice its size is full
	const full = (o: Grove) => o.reach > o.rad * GROVE_SPREAD;
	for (let attempt = 0; attempt < count * 30 && planted.size() < count - loners; attempt++) {
		let live = 0;
		for (const o of groves) {
			if (!full(o)) live++;
		}
		if (live === 0) break;
		let pick = r.int(1, live);
		let gr = groves[0];
		for (const o of groves) {
			if (full(o)) continue;
			pick--;
			if (pick === 0) {
				gr = o;
				break;
			}
		}
		const cx = snap8(gr.x + (r.next() + r.next() - 1) * gr.reach);
		const cy = snap8(gr.y + (r.next() + r.next() - 1) * gr.reach);
		if (!fits(cx, cy, gr.pad)) {
			gr.misses++;
			if (gr.misses >= GROVE_MISSES) {
				gr.misses = 0;
				gr.reach *= 1.25;
			}
			continue;
		}
		gr.misses = 0;
		groveTree(cx, cy);
	}
	// the groves full before their share of the park: the rest of it on the open lawn, the nearest to a grove of a few
	// spots drawn, each tree the kind of the grove nearest it (and as far from its neighbours as that grove keeps
	// them) -- the stands grow outwards, the lawn never a random mix
	for (let tries = 0; tries < count * 20 && planted.size() < count - loners && lawn.size() > 0; tries++) {
		let bx = 0;
		let by = 0;
		let bd = math.huge;
		for (let s = 0; s < 3; s++) {
			const [cx, cy] = lawnSpot();
			const o = nearest(cx, cy);
			const d = ((cx - o.x) * (cx - o.x) + (cy - o.y) * (cy - o.y)) / (o.rad * o.rad);
			if (d < bd) {
				bd = d;
				bx = cx;
				by = cy;
			}
		}
		if (fits(bx, by, nearest(bx, by).pad)) groveTree(bx, by);
	}
	// the loners, a fifth of the park's trees: any of its kinds, alone on the open lawn between the groves -- outside
	// every grove's middle and 72 u clear -- or, if the lawn has no such room left, anywhere on it a body's width clear
	const lonersFrom = planted.size();
	for (let tries = 0; tries < count * 20 && planted.size() < count && lawn.size() > 0; tries++) {
		if (planted.size() - lonersFrom >= loners) break;
		const [cx, cy] = lawnSpot();
		const sp = pickSpecies(TR.TREE_SITE_MIX.park, r.next());
		const apart = tries < count * 10;
		let inCore = false;
		for (const o of groves) {
			const d2 = (cx - o.x) * (cx - o.x) + (cy - o.y) * (cy - o.y);
			if (d2 < o.rad * o.rad * GROVE_CORE * GROVE_CORE) inCore = true;
		}
		if ((apart && inCore) || !fits(cx, cy, apart ? 72 : 40)) continue;
		planted.push(addTree(g.w, cx, cy, "park", sp));
	}
	// Rarely the lawn runs out of tries before the scatter's count (a park whose playground and court take the open
	// quarters): the rest go on the first free spots of the lawn, row by row, still a body's width apart, each the kind
	// of the grove nearest -- so the park always plants exactly the scatter's count and every id after it stays put
	for (let y = yard.y + 56; planted.size() < count && y <= yard.y + yard.h - 56; y += 8) {
		for (let x = yard.x + 56; planted.size() < count && x <= yard.x + yard.w - 56; x += 8) {
			if (!nearTee(g, x, y) && g.placer.canPlace(x - t / 2, y - t / 2, t, t, 40)) groveTree(x, y);
		}
	}
	// the dense spots darker: each crown's green towards the dark by how many trees stand round it
	for (const s of planted) {
		const sp = TR.treeSpecies(s.variant ?? 0);
		if (sp === TR.TREE_DEAD || s.tint === undefined) continue;
		let near = 0;
		for (const o of planted) {
			const dx = o.x - s.x;
			const dy = o.y - s.y;
			if (o !== s && dx * dx + dy * dy < PARK_DENSE_R * PARK_DENSE_R) near++;
		}
		const dark = sp === TR.TREE_PINE ? COLORS.treePineDark : COLORS.treeLeafDark;
		s.tint = s.tint.Lerp(dark, math.min(0.4, 0.08 + near * 0.07));
	}
}

/** Grass verges (residential) along each edge, interrupted at corners and cuts; ramps at crossings. */
function sidewalkGround(g: Gen, lot: Lot): void {
	const SW = TOWN.SIDEWALK;
	for (const e of lot.edges) {
		// tactile ramps where the crosswalks land (both ends of a street corner)
		if (e.cornerA) lot.ground.push({ ...edgeRect(e, e.a + 8, e.a + SW - 8, 0, 16), kind: "ramp" });
		if (e.cornerB) lot.ground.push({ ...edgeRect(e, e.b - SW + 8, e.b - 8, 0, 16), kind: "ramp" });
		if (lot.zone === "commercial") continue;
		const range = stripRange(e, SW + 32);
		const cuts = [...cutsOf(g, e)];
		cuts.sort((p, q) => p.a < q.a || (p.a === q.a && p.b < q.b));
		let a = range.a;
		for (const c of cuts) {
			if (c.b <= a) continue;
			if (c.a >= range.b) break;
			if (c.a - 8 > a + 32) lot.ground.push({ ...edgeRect(e, a, c.a - 8, 0, TOWN.VERGE), kind: "verge" });
			a = math.max(a, c.b + 8);
		}
		if (range.b > a + 32) lot.ground.push({ ...edgeRect(e, a, range.b, 0, TOWN.VERGE), kind: "verge" });
		// walk cuts through the verge are paved
		for (const c of cuts) {
			if (c.kind === "walk" && c.b > range.a && c.a < range.b) {
				lot.ground.push({ ...edgeRect(e, c.a + 16, c.b - 16, 0, TOWN.VERGE), kind: "walk" });
			}
		}
	}
}

function overlapsGround(lot: Lot, r: Rect): boolean {
	for (const q of lot.ground) {
		if (SG.rectOverlap(r.x, r.y, r.w, r.h, q.x, q.y, q.w, q.h)) return true;
	}
	return false;
}

// ---------------------------------------------------------------------------
// cars

/** occupied spans across a road (from its low side) of every car overlapping [t0,t1] along it */
function laneSpans(w: WorldData, road: Road, t0: number, t1: number, lo: number, hi: number): Array<Array<number>> {
	const v = road.vertical;
	const spans: Array<Array<number>> = [];
	const q = v
		? SG.querySolids(w, road.x, t0, road.x + road.w, t1)
		: SG.querySolids(w, t0, road.y, t1, road.y + road.h);
	for (const s of q) {
		if (s.tags !== "car") continue;
		const a = v ? s.x : s.y;
		const b = v ? s.x + s.w : s.y + s.h;
		if (b > lo && a < hi) spans.push([math.max(a, lo), math.min(b, hi)]);
	}
	return spans;
}

/** widest contiguous free width of [lo,hi] across a road given occupied spans */
function freeWidth(spans: Array<Array<number>>, lo: number, hi: number): number {
	spans.sort((p, q) => p[0] < q[0]);
	let best = 0;
	let at = lo;
	for (const s of spans) {
		if (s[0] > at) best = math.max(best, s[0] - at);
		at = math.max(at, s[1]);
	}
	return math.max(best, hi - at);
}

function lotAt(w: WorldData, x: number, y: number): Lot | undefined {
	for (const l of w.lots) {
		if (x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h) return l;
	}
	return undefined;
}

/** Parallel parking (right-hand traffic) and a few abandoned cars per street segment. */
function parkCars(g: Gen): void {
	const w = g.w;
	const L = TOWN.CAR_L;
	const W = TOWN.CAR_W;
	for (const road of w.roads) {
		const v = road.vertical;
		const cuts: Array<Rect> = [];
		// (the junctions along this stretch: a line is laid in several, one for each run of street, CID-06)
		for (const j of w.junctions) {
			const on = v
				? j.x === road.x && j.y < road.y + road.h && j.y + j.h > road.y
				: j.y === road.y && j.x < road.x + road.w && j.x + j.w > road.x;
			if (on) cuts.push(j);
		}
		cuts.sort((p, q) => (v ? p.y < q.y : p.x < q.x));
		const segs: Array<{ a: number; b: number; ja: boolean; jb: boolean }> = [];
		let a = v ? road.y : road.x;
		let ja = false;
		for (const c of cuts) {
			segs.push({ a, b: v ? c.y : c.x, ja, jb: true });
			a = v ? c.y + c.h : c.x + c.w;
			ja = true;
		}
		segs.push({ a, b: v ? road.y + road.h : road.x + road.w, ja, jb: false });
		const clear = TOWN.CORNER_CLEAR + 40;
		for (const seg of segs) {
			const lo = seg.a + (seg.ja ? clear : 120);
			const hi = seg.b - (seg.jb ? clear : 120);
			if (hi - lo < L) continue;
			// both curbs: west/north (low side) and east/south (high side)
			let kerbs = 0;
			for (const high of [false, true]) {
				// right-hand traffic: vertical road → east curb faces north, west curb faces south;
				// horizontal road → south curb faces east, north curb faces west
				const heading = v ? (high ? -math.pi / 2 : math.pi / 2) : high ? 0 : math.pi;
				const across = v
					? high
						? road.x + road.w - TOWN.CURB_GAP - W
						: road.x + TOWN.CURB_GAP
					: high
						? road.y + road.h - TOWN.CURB_GAP - W
						: road.y + TOWN.CURB_GAP;
				const probe = v
					? lotAt(w, high ? road.x + road.w + 64 : road.x - 64, (lo + hi) / 2)
					: lotAt(w, (lo + hi) / 2, high ? road.y + road.h + 64 : road.y - 64);
				// no lot beside this kerb: it is a city block's to park (the far side of a ring street, ./sprawl.ts)
				if (probe === undefined) continue;
				kerbs += 1;
				const p =
					probe.kind !== "block"
						? 0.1
						: probe.zone === "commercial"
							? 0.3
							: probe.zone === "civic"
								? 0.22
								: 0.14;
				const shops = probe.kind === "block" && probe.zone === "commercial";
				// the curb is taken up to here: a van, a truck or a bus runs past its slot (VEI-01: a stall's gap after it)
				let free = lo;
				for (let t = lo; t + L <= hi; t += TOWN.PARK_SLOT) {
					if (!g.rng.chance(p)) continue;
					const at = math.floor(t + g.rng.range(0, 16));
					if (at < free) continue;
					// a bigger body here and there (VEI-06): an exact hash of the spot (it is the solid's rect, MP-26);
					// where it does not fit -- the curb ends, something is in the way -- a car parks instead
					// (with no room for a bus, a truck may fit, then a van)
					let placed = false;
					for (let big = BD.streetBody(treeHash(at, across, 31), road.avenue, shops); big !== undefined;) {
						const bl = BD.bodyLength(big, L);
						const bw = BD.bodyWidth(big, W);
						// near the corner a long body backs up to end where the parking does, never past it
						const from = math.min(at, hi - bl);
						const bAcross = high ? across + W - bw : across;
						const bx = v ? bAcross : from;
						const by = v ? from : bAcross;
						const bcw = v ? bw : bl;
						const bch = v ? bl : bw;
						if (from >= free && g.placer.canPlace(bx, by, bcw, bch, 8, true)) {
							addCar(w, bx, by, bcw, bch, heading, big);
							free = from + bl + 40;
							placed = true;
							break;
						}
						big = big > BD.BODY_VAN ? big - 1 : undefined;
					}
					if (placed) continue;
					const x = v ? across : at;
					const y = v ? at : across;
					const cw = v ? W : L;
					const ch = v ? L : W;
					if (g.placer.canPlace(x, y, cw, ch, 8, true)) {
						addCar(w, x, y, cw, ch, heading);
						free = at + L + 40;
					}
				}
			}
			// abandoned: askew in a travel lane, only if a lane stays free beside it -- where both kerbs are known (the
			// town), or on a block's own avenue, beside its own kerb (the other carriageway is past the median)
			const known = g.block === undefined ? kerbs === 2 : road.avenue && g.block.has(road);
			if (known && hi - lo > L + 400 && g.rng.chance(0.09)) {
				const size = v ? road.w : road.h;
				const carriage = road.avenue ? (size - TOWN.MEDIAN_W) / 2 : size;
				const high = g.rng.chance(0.5) || g.block !== undefined;
				const base = v ? road.x : road.y;
				const c0 = high ? base + size - carriage : base;
				const c1 = c0 + carriage;
				// in the curb lane but clearly off the parking line (it stopped, it did not park)
				const center = high ? c1 - carriage / 4 - g.rng.range(4, 28) : c0 + carriage / 4 + g.rng.range(4, 28);
				const travel = v ? (high ? -math.pi / 2 : math.pi / 2) : high ? 0 : math.pi;
				const skew = g.rng.range(0.1, 0.24) * (g.rng.chance(0.5) ? 1 : -1);
				const heading = travel + skew + (g.rng.chance(0.2) ? math.pi : 0);
				// collision: halfway between the car's own rect and its rotated bounding box. The skew is small (0.1-0.24
				// rad) and the rect is floored from it: the same bits on every machine, never the platform's libm
				const cs = math.abs(smallCos(skew));
				const sn = math.abs(smallSin(skew));
				const hl = L / 2 + ((L / 2) * cs + (W / 2) * sn - L / 2) / 2;
				const hw = W / 2 + ((L / 2) * sn + (W / 2) * cs - W / 2) / 2;
				const t = g.rng.range(lo + 200, hi - 200 - L);
				const cx = v ? center : t + L / 2;
				const cy = v ? t + L / 2 : center;
				const x = math.floor(cx - (v ? hw : hl));
				const y = math.floor(cy - (v ? hl : hw));
				const cw = math.floor((v ? hw : hl) * 2);
				const ch = math.floor((v ? hl : hw) * 2);
				const span0 = v ? x : y;
				const span1 = v ? x + cw : y + ch;
				if (span0 > c0 + 4 && span1 < c1 - 4 && g.placer.canPlace(x, y, cw, ch, 24, true)) {
					const spans = laneSpans(w, road, t - 24, t + L + 24, c0, c1);
					spans.push([span0, span1]);
					if (freeWidth(spans, c0, c1) >= TOWN.LANE_FREE) addCar(w, x, y, cw, ch, heading);
				}
			}
		}
	}
}

// ---------------------------------------------------------------------------
// the everyday town (shared/game/townLots.ts, docs/DESIGN_RULES.md EDI-19..EDI-23, MOB-04..MOB-06)

/** which of the town's lots its landmarks go on, and how many stand already (a block of the city has none) */
interface SpecialLots {
	banks: number;
	halls: number;
	bank: (l: Lot) => boolean;
	fire: (l: Lot) => boolean;
	hall: (l: Lot) => boolean;
	crossX: number;
	crossY: number;
}

/**
 * The lot's street faces in the order they are built: the avenues' first (that is where the shops and the forecourt
 * go), each in a shuffled order. A stable partition, not a sort: Luau's table.sort is unstable and would change the town
 */
function frontEdges(g: Gen, lot: Lot): Array<LotEdge> {
	const shuffled = shuffle(g.rng, [...lot.edges]);
	const edges: Array<LotEdge> = [];
	for (const e of shuffled) if (g.w.roads[e.road].avenue) edges.push(e);
	for (const e of shuffled) if (!g.w.roads[e.road].avenue) edges.push(e);
	return edges;
}

/** a block's buildings along its street faces, its special lot and its bins: the town's blocks and the city's alike */
function layFronts(g: Gen, kit: TL.TownKit, lot: Lot, edges: Array<LotEdge>, want: SpecialLots): void {
	const w = g.w;
	const rng = g.rng;
	const houseOpts: PackOpts = {
		setMin: TOWN.SETBACK_HOUSE_MIN,
		setMax: TOWN.SETBACK_HOUSE_MAX,
		gapMin: TOWN.BUILDING_GAP,
		gapMax: TOWN.BUILDING_GAP + 96,
		max: 3,
		longAlong: false,
		doorJitter: 0.6,
	};
	const shopOpts: PackOpts = {
		setMin: 0,
		setMax: TOWN.SETBACK_SHOP_MAX,
		gapMin: TOWN.BUILDING_GAP,
		gapMax: TOWN.BUILDING_GAP + 48,
		max: 2,
		longAlong: true,
		doorJitter: 0,
	};
	// the street market (EDI-21) and the public parking lot (MOB-05) take their whole block; one that does not fit
	// leaves an ordinary block of Main Street
	if (lot.program === "market" && !TL.placeMarket(kit, lot)) lot.program = undefined;
	if (lot.program === "parking" && !TL.placePublicParking(kit, lot)) lot.program = undefined;
	if (lot.zone === "commercial" && lot.program === undefined) {
		// Main Street (EDI-19, EDI-20): the stock's next kinds that may stand on this block, a few a block
		let budget = SHOPS_PER_BLOCK;
		// the bank first, on its avenue, at the end of the face towards the crossing (EDI-24)
		if (want.banks < BANKS && want.bank(lot)) {
			for (const e of edges) {
				if (!w.roads[e.road].avenue) continue;
				const cross = isAlongX(e.side) ? want.crossX : want.crossY;
				if (TL.placeBank(kit, lot, e, math.abs(e.a - cross) <= math.abs(e.b - cross)) !== undefined) {
					want.banks += 1;
					budget -= 1;
					break;
				}
			}
		}
		for (const e of edges) {
			if (budget <= 0) break;
			budget -= packFace(
				g,
				lot,
				e,
				() => shopCandidates(g, lot, 4),
				b => takeShop(g, lot, b),
				{ ...shopOpts, max: math.min(shopOpts.max, budget) },
			);
		}
		// a parking lot in the back if there is room
		const park = bestFrontRect(lot, yardGrid(g, lot), 360, 424);
		if (park !== undefined) addParking(g, lot, park.e, park.r);
	} else if (lot.zone === "residential") {
		// the fire station takes one end of the avenue's face (EDI-23), the town hall one end of a residential
		// street's (EDI-19); the houses fill the rest
		if (want.fire(lot)) {
			for (const e of edges) {
				if (!w.roads[e.road].avenue) continue;
				if (TL.placeFireStation(kit, lot, e)) break;
			}
		}
		if (want.hall(lot) && want.halls < TOWN_HALLS) {
			for (const e of edges) {
				if (w.roads[e.road].avenue) continue;
				if (TL.placeTownHall(kit, lot, e)) {
					want.halls += 1;
					break;
				}
			}
		}
		// a house going up in the middle of a residential street's face (EDI-22)
		if (lot.program === "construction") {
			let site = false;
			for (const e of edges) {
				if (site || w.roads[e.road].avenue) continue;
				site = TL.placeConstruction(kit, lot, e);
			}
			if (!site) lot.program = undefined;
		}
		for (const e of edges) {
			// the avenue side of a residential lot may open a corner shop, from Main Street's stock (EDI-20)
			if (w.roads[e.road].avenue && rng.chance(0.4)) {
				packFace(
					g,
					lot,
					e,
					() => shopCandidates(g, lot, 6, CORNER_SHOPS),
					b => takeShop(g, lot, b),
					{ ...shopOpts, max: 1 },
				);
			}
			// a joined block's long face takes as many houses as the blocks it is made of would
			const faces = math.max(1, math.floor((e.b - e.a) / FACE_LEN + 0.5));
			packFace(
				g,
				lot,
				e,
				() => houseCandidates(g),
				() => {},
				{ ...houseOpts, max: houseOpts.max * faces },
			);
		}
	}
	binsAtEntrances(g, lot);
	if (lot.zone === "commercial") binsBehindShops(g, lot);
}

/** the trees along the avenues\' medians (a block of the city plants its own streets\' only) */
function medianTrees(g: Gen): void {
	const w = g.w;
	for (const road of w.roads) {
		if (!road.avenue || (g.block !== undefined && !g.block.has(road))) continue;
		const idx = w.roads.indexOf(road);
		const pitch = g.pitch[idx];
		const phase = g.phase[idx];
		for (const m of road.medians) {
			const a0 = road.vertical ? m.y : m.x;
			const a1 = road.vertical ? m.y + m.h : m.x + m.w;
			const lo = a0 + (a0 > (road.vertical ? road.y : road.x) ? 96 : 64);
			const hi = a1 - (a1 < (road.vertical ? road.y + road.h : road.x + road.w) ? 96 : 64);
			const tally = { grown: 0, others: 0 };
			let k = math.ceil((lo - phase) / pitch);
			while (phase + k * pitch <= hi) {
				const u = phase + k * pitch;
				k++;
				const cx = road.vertical ? m.x + m.w / 2 : u;
				const cy = road.vertical ? u : m.y + m.h / 2;
				if (g.rng.chance(0.9)) {
					plantStreetTree(g, tally, "median", g.line[idx], cx, cy, sp =>
						tryTree(g, cx, cy, 16, "median", sp, true),
					);
				}
			}
		}
	}
}

/** what grows in a lot\'s yard, by what the lot is */
function lotTrees(g: Gen, lot: Lot): void {
	const rng = g.rng;
	if (lot.program === "central") bigParkTrees(g, lot);
	else if (lot.kind === "park") parkTrees(g, lot, rng.int(20, 30), 56);
	else if (lot.kind === "plaza") yardTrees(g, lot, rng.int(10, 16), 56);
	else if (lot.zone === "commercial") yardTrees(g, lot, rng.int(0, 2), 72);
	else if (lot.zone === "civic") yardTrees(g, lot, rng.int(2, 5), 64);
	else if (math.min(lot.w, lot.h) > SUPERBLOCK_SIDE) yardTrees(g, lot, rng.int(28, 40), 96);
	else yardTrees(g, lot, rng.int(4, 8), 64);
}

/** a lot\'s verges and ramps, and the grass tufts where nothing else is drawn */
function lotGround(g: Gen, lot: Lot): void {
	sidewalkGround(g, lot);
	if (lot.zone === "commercial") return;
	const yard = lot.yard;
	const nPatch = g.rng.int(4, 8);
	for (let i = 0; i < nPatch; i++) {
		const pw = g.rng.range(80, 220);
		const ph = g.rng.range(60, 180);
		const p = {
			x: yard.x + g.rng.range(0, math.max(1, yard.w - pw)),
			y: yard.y + g.rng.range(0, math.max(1, yard.h - ph)),
			w: pw,
			h: ph,
		};
		if (!overlapsGround(lot, p)) lot.patches.push(p);
	}
}

/** a park\'s two crossing walks, their ends opening on the sidewalks (MOB-05) */
function parkPaths(g: Gen, lot: Lot): void {
	const yard = lot.yard;
	const pathW = 88;
	const px = snap8(yard.x + yard.w / 2 + g.rng.range(-120, 120) - pathW / 2);
	const py = snap8(yard.y + yard.h / 2 + g.rng.range(-120, 120) - pathW / 2);
	lot.paths.push({ x: px, y: yard.y, w: pathW, h: yard.h });
	lot.paths.push({ x: yard.x, y: py, w: yard.w, h: pathW });
	for (const p of lot.paths) {
		g.placer.reserve({ x: p.x - 20, y: p.y - 20, w: p.w + 40, h: p.h + 40 });
	}
	// the paths start at the sidewalk: keep the service strip open there
	for (const e of lot.edges) {
		const c = isAlongX(e.side) ? px + pathW / 2 : py + pathW / 2;
		cutsOf(g, e).push({ a: c - pathW / 2, b: c + pathW / 2, kind: "walk" });
	}
}

/** the generator's placement rules and builders, handed to townLots.ts (which never imports this module at run time) */
function townKit(g: Gen): TL.TownKit {
	return {
		w: g.w,
		rng: g.rng,
		canPlace: (x, y, w, h, pad, allowRoad) => g.placer.canPlace(x, y, w, h, pad, allowRoad === true),
		reserve: r => g.placer.reserve(r),
		reserved: (x, y, w, h) => g.placer.reserved.hits(x, y, w, h),
		build: (lot, e, t, u, setback) => {
			const list = g.placed.get(lot);
			const before = list === undefined ? 0 : list.size();
			if (tryFront(g, lot, e, shopDef(t), u, setback, true, 0, true) === undefined) return undefined;
			const after = g.placed.get(lot);
			if (after === undefined || after.size() === before) return undefined;
			g.shopsPlaced.push({ type: t, lot });
			return after[after.size() - 1].solid;
		},
		cut: (e, a, b, kind) => {
			cutsOf(g, e).push({ a, b, kind });
		},
		inCut: (e, u0, u1, margin) => inCut(g, e, u0, u1, margin),
		noParking: (e, u0, u1) => noParking(g, e, u0, u1),
		parking: (lot, e, free) => addParking(g, lot, e, free),
		freeFront: (lot, minAlong, minDepth) => bestFrontRect(lot, yardGrid(g, lot), minAlong, minDepth),
		car: (x, y, w, h, heading) => addCar(g.w, x, y, w, h, heading),
		add: s => addSolid(g.w, s),
		placedOn: lot => {
			const out: Array<TL.PlacedBuilding> = [];
			for (const p of g.placed.get(lot) ?? []) {
				if (p.solid.removed === true) continue;
				out.push({ solid: p.solid, edge: p.edge, doorU: p.doorU, type: p.def.type });
			}
			return out;
		},
		solidsIn: (x, y, w, h) => SG.querySolids(g.w, x, y, x + w, y + h),
		treeLattice: road => ({ pitch: g.pitch[road], phase: g.phase[road] }),
		tree: (x, y, site) => addTree(g.w, x, y, site),
		bin: (x, y) => addTrash(g.w, x, y),
	};
}

// ---------------------------------------------------------------------------
// the college campus (docs/DESIGN_RULES.md EDI-17, shared/game/campus.ts)

/** the campus's buildings, by type (the footprint comes from the campus plan; w / h are only its bounds) */
const CAMPUS_DEFS: Record<number, BuildingDef> = {
	12: { type: 12, w: 760, h: 400, slots: 3, name: "college", weight: 1 },
	13: { type: 13, w: 760, h: 352, slots: 2, name: "library", weight: 1 },
	14: { type: 14, w: 760, h: 352, slots: 2, name: "lab", weight: 1 },
	15: { type: 15, w: 760, h: 352, slots: 2, name: "dorm", weight: 1 },
};
/**
 * One roof for the whole campus: the blue slate of an old college hall, a colour no other building has (EDI-03) --
 * ΔE 27 from the nearest, the gun shop's grey and the clothes shop's violet, further than the school is from the
 * market. The campus is one institution; which building is which, the storefront plate says (ART-07), as the two
 * food stores share their roof and not their sign.
 */
export const CAMPUS_ROOF = Color3.fromRGB(64, 88, 140);
/** the lot a campus takes stands at least this many blocks (Chebyshev) from a school or a hospital */
const CAMPUS_CIVIC_SPACING = 2;
/** how many of the campus curbs' parking places hold a car (the students' cars: the campus has no lot of its own) */
const CAMPUS_CURB_PARKING = 0.4;
/**
 * where a campus building's main door may slide along its facade to miss a street tree (EDI-01, VEG-01): a little
 * only, so every template's middle column still holds it (interiors.ts `fitMain`); failing that, the tree goes
 */
const CAMPUS_DOOR_OFFSETS: Array<number> = [0, -16, 16];
/** a street tree this close (along the edge) to a door's centre stands in its approach (the validator's corridor) */
const DOOR_TREE_CLEAR = TOWN.DOOR_W / 2 + 24 + TOWN.TREE_TRUNK / 2;

/** (u along, v inward from the curb) of a point, relative to a lot edge */
function edgeUV(e: LotEdge, x: number, y: number): { u: number; v: number } {
	return isAlongX(e.side) ? { u: x, v: (y - e.curb) * e.inward } : { u: y, v: (x - e.curb) * e.inward };
}

/** the street trees in the service strip of edge `e` whose trunk would stand in front of a door at `doorU` */
function treesAtDoor(g: Gen, e: LotEdge, doorU: number): Array<Solid> {
	const out: Array<Solid> = [];
	const band = edgeRect(e, doorU - DOOR_TREE_CLEAR, doorU + DOOR_TREE_CLEAR, 0, TOWN.SIDEWALK);
	for (const s of SG.querySolids(g.w, band.x, band.y, band.x + band.w, band.y + band.h)) {
		if (s.kind !== "tree") continue;
		const c = edgeUV(e, s.x + s.w / 2, s.y + s.h / 2);
		if (c.v >= 0 && c.v <= TOWN.SIDEWALK && math.abs(c.u - doorU) < DOOR_TREE_CLEAR) out.push(s);
	}
	return out;
}

/** lots from the map's border to this one (0 = on the border): the campus prefers the town's outskirts */
function lotRing(w: WorldData, lot: Lot): number {
	const pitch = TOWN.LOT_TARGET + TOWN.ROAD_W;
	const cx = lot.x + lot.w / 2;
	const cy = lot.y + lot.h / 2;
	const B = TOWN.BORDER;
	return math.floor(math.min(cx - B, w.width - B - cx, cy - B, w.height - B - cy) / pitch);
}

/** the side of `lot` that looks towards the avenues' crossing (downtown): where the campus's main hall faces */
function sideTowardsTown(w: WorldData, lot: Lot): DoorSide {
	let ax = w.width / 2;
	let ay = w.height / 2;
	for (const r of w.roads) {
		if (!r.avenue) continue;
		if (r.vertical) ax = r.x + r.w / 2;
		else ay = r.y + r.h / 2;
	}
	const dx = ax - (lot.x + lot.w / 2);
	const dy = ay - (lot.y + lot.h / 2);
	if (math.abs(dx) >= math.abs(dy)) return dx > 0 ? "right" : "left";
	return dy > 0 ? "bottom" : "top";
}

/**
 * The college campus (EDI-17): at most one a town, on a whole residential block of its outskirts (four streets
 * round it, none of them an avenue, only houses on it, two blocks from any school or hospital) big enough for four
 * buildings and a quad (shared/game/campus.ts). A town without such a block has no campus.
 *
 * Laid LAST, once the rest of the town stands (every tree, bin and car), from its own random stream: the block's
 * houses, yard trees, bins and lawns give way to the campus, and nothing else in the town moves -- every other lot,
 * street, tree and car is exactly the town this seed always made (the validated towns, the tests' and the goldens').
 * That is also what happened in a real town: the college bought a block of houses and built on it.
 */
function placeCampus(g: Gen): void {
	const w = g.w;
	const rng = new CampusRng(campusSeed(g.townSeed));
	const pitch = TOWN.LOT_TARGET + TOWN.ROAD_W;
	// the schools and hospitals, to keep the campus apart from them
	const civic: Array<Solid> = [];
	for (const lot of w.lots) {
		for (const p of g.placed.get(lot) ?? []) if (p.def.type === 3 || p.def.type === 4) civic.push(p.solid);
	}
	const eligible: Array<{ lot: Lot; ring: number }> = [];
	for (const lot of w.lots) {
		if (lot.kind !== "block" || lot.zone !== "residential" || lot.edges.size() !== 4) continue;
		// a block given to something (a house going up, EDI-22) keeps it
		if (lot.program !== undefined) continue;
		let ok = true;
		for (const e of lot.edges) if (w.roads[e.road].avenue) ok = false;
		for (const p of g.placed.get(lot) ?? []) if (p.def.type !== 1 && p.def.type !== 2) ok = false;
		const cx = lot.x + lot.w / 2;
		const cy = lot.y + lot.h / 2;
		for (const c of civic) {
			const d = math.max(math.abs(c.x + c.w / 2 - cx), math.abs(c.y + c.h / 2 - cy)) / pitch;
			if (d < CAMPUS_CIVIC_SPACING - 0.5) ok = false;
		}
		if (ok) eligible.push({ lot, ring: lotRing(w, lot) });
	}
	if (eligible.size() === 0) return;
	// the outskirts first (the fewest blocks to the forest), in the campus's own shuffled order within a ring
	for (let i = eligible.size() - 1; i > 0; i--) {
		const j = rng.int(0, i);
		const t = eligible[i];
		eligible[i] = eligible[j];
		eligible[j] = t;
	}
	let best: { lot: Lot; plan: NonNullable<ReturnType<typeof campusLayout>> } | undefined;
	let bestRing = math.huge;
	for (const cand of eligible) {
		if (cand.ring >= bestRing) continue;
		// the hall faces the town, then the other sides; the pinwheel's turn and the side buildings from the seed
		const toward = sideTowardsTown(w, cand.lot);
		const i0 = CAMPUS_SIDES.indexOf(toward);
		const cw = rng.chance(0.5);
		const swap = rng.chance(0.5);
		for (const k of [0, 1, 3, 2]) {
			if (best !== undefined && best.lot === cand.lot) break;
			for (const turn of [cw, !cw]) {
				const plan = campusLayout(cand.lot.yard, CAMPUS_SIDES[(i0 + k) % 4], turn, swap);
				if (plan === undefined) continue;
				let clear = true;
				for (const b of plan.buildings) {
					for (const c of g.placer.bossClear) {
						if (circleHitsRect(c, b.rect.x, b.rect.y, b.rect.w, b.rect.h)) clear = false;
					}
				}
				if (!clear) continue;
				best = { lot: cand.lot, plan };
				bestRing = cand.ring;
				break;
			}
		}
	}
	if (best === undefined) return;
	buildCampus(g, best.lot, best.plan.buildings, best.plan.quad, best.plan.lanes, rng);
}

/** clears the block and lays the campus on it: buildings, lanes, the quad, bins at the entrances, cars at the curbs */
function buildCampus(
	g: Gen,
	lot: Lot,
	buildings: Array<CampusBuilding>,
	quad: Rect,
	lanes: Array<{ side: DoorSide; rect: Rect; a: number; b: number }>,
	rng: CampusRng,
): void {
	const w = g.w;
	// --- the block's houses, yard trees and bins go; its street trees and the street itself stay
	for (const p of g.placed.get(lot) ?? []) removeSolid(w, p.solid);
	g.placed.set(lot, []);
	const gone: Array<Solid> = [];
	for (const s of SG.querySolids(w, lot.x, lot.y, lot.x + lot.w, lot.y + lot.h)) {
		const cx = s.x + s.w / 2;
		const cy = s.y + s.h / 2;
		const inLot = cx >= lot.x && cx <= lot.x + lot.w && cy >= lot.y && cy <= lot.y + lot.h;
		const inYard =
			cx >= lot.yard.x && cx <= lot.yard.x + lot.yard.w && cy >= lot.yard.y && cy <= lot.yard.y + lot.yard.h;
		if ((s.kind === "tree" && inYard) || (s.tags === "trash" && inLot)) gone.push(s);
	}
	for (const s of gone) removeSolid(w, s);
	lot.ground.clear();
	lot.patches.clear();
	for (const e of lot.edges) g.cuts.set(e, []);
	lot.zone = "civic";
	// --- the four buildings, each with its main door on its street (slid along the facade to miss a street tree)
	const front = TOWN.SIDEWALK + CAMPUS_SETBACK;
	const doors: Array<{ e: LotEdge; u: number }> = [];
	for (const b of buildings) {
		let e: LotEdge | undefined;
		for (const q of lot.edges) if (q.side === b.side) e = q;
		if (e === undefined) continue;
		const r = b.rect;
		const mid = isAlongX(e.side) ? r.x + r.w / 2 : r.y + r.h / 2;
		let doorU = mid;
		let found = false;
		for (const off of CAMPUS_DOOR_OFFSETS) {
			if (treesAtDoor(g, e, mid + off).size() === 0) {
				doorU = mid + off;
				found = true;
				break;
			}
		}
		// no free place along it: the street tree in front of the door is not planted (an empty pit, VEG-02)
		if (!found) for (const t of treesAtDoor(g, e, doorU)) removeSolid(w, t);
		const rec = addBuilding(g, lot, CAMPUS_DEFS[b.type], r, e, doorU, front);
		rec.roofColor = CAMPUS_ROOF;
		doors.push({ e, u: doorU });
	}
	// --- nobody parks in front of a campus door (VEI-02): the cars the houses' street left there are towed
	for (const d of doors) {
		const z = edgeRect(d.e, d.u - 110, d.u + 110, -(TOWN.CURB_GAP + TOWN.CAR_W + 24), 0);
		const towed: Array<Solid> = [];
		for (const s of SG.querySolids(w, z.x, z.y, z.x + z.w, z.y + z.h)) if (s.tags === "car") towed.push(s);
		for (const s of towed) removeSolid(w, s);
	}
	// --- the lanes into the quad: a paved walk from the sidewalk, and the verge left open where it meets the street
	for (const l of lanes) {
		let e: LotEdge | undefined;
		for (const q of lot.edges) if (q.side === l.side) e = q;
		const inset = 16;
		const along = l.side === "top" || l.side === "bottom";
		const walk = along
			? { x: l.rect.x + inset, y: l.rect.y, w: l.rect.w - inset * 2, h: l.rect.h }
			: { x: l.rect.x, y: l.rect.y + inset, w: l.rect.w, h: l.rect.h - inset * 2 };
		if (walk.w > 8 && walk.h > 8) lot.ground.push({ ...walk, kind: "walk" });
		if (e !== undefined) cutsOf(g, e).push({ a: l.a + inset, b: l.b - inset, kind: "walk" });
	}
	// --- the quad: its walks and plaza, the centrepiece, benches and trees
	const q = campusQuad(quad, rng);
	for (const gr of q.ground) lot.ground.push({ x: gr.x, y: gr.y, w: gr.w, h: gr.h, kind: gr.kind });
	for (const p of q.props) {
		let clear = true;
		for (const c of g.placer.bossClear) if (circleHitsRect(c, p.x, p.y, p.w, p.h)) clear = false;
		if (!clear) continue;
		addSolid(w, {
			kind: "prop",
			x: p.x,
			y: p.y,
			w: p.w,
			h: p.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: p.kind,
			low: p.kind !== "statue",
			face: p.face,
			variant: rng.int(0, 3),
		});
	}
	for (const t of q.trees) {
		let clear = true;
		for (const c of g.placer.bossClear) if (circleHitsRect(c, t.x - 22, t.y - 22, 44, 44)) clear = false;
		if (clear) addTree(w, t.x, t.y, "quad");
	}
	// --- the verges, ramps and paved cuts of the block's sidewalks, again, round the campus's own entrances
	sidewalkGround(g, lot);
	campusBins(g, doors, rng);
	campusCurbParking(g, lot, doors, rng);
	// --- a few lighter tufts on the lawns
	const n = rng.int(3, 6);
	for (let i = 0; i < n; i++) {
		const pw = 80 + rng.int(0, 100);
		const ph = 60 + rng.int(0, 80);
		const p = {
			x: lot.yard.x + rng.int(0, math.max(1, math.floor(lot.yard.w - pw))),
			y: lot.yard.y + rng.int(0, math.max(1, math.floor(lot.yard.h - ph))),
			w: pw,
			h: ph,
		};
		if (!overlapsGround(lot, p)) lot.patches.push(p);
	}
}

/** a bin at the curb beside most campus entrances (MOB-01), in the service strip, never in front of a door */
function campusBins(g: Gen, doors: Array<{ e: LotEdge; u: number }>, rng: CampusRng): void {
	const s = TOWN.TRASH;
	for (const d of doors) {
		if (!rng.chance(0.8)) continue;
		const e = d.e;
		const range = stripRange(e, TOWN.CORNER_CLEAR);
		const dir = rng.chance(0.5) ? 1 : -1;
		for (const sgn of [dir, -dir]) {
			const u = d.u + sgn * (112 + rng.int(0, 38));
			if (u - s / 2 < range.a || u + s / 2 > range.b) continue;
			if (inCut(g, e, u - s / 2, u + s / 2, 8)) continue;
			const r = edgeRect(e, u - s / 2, u + s / 2, TOWN.VERGE / 2 - s / 2, TOWN.VERGE / 2 + s / 2);
			if (SG.querySolids(g.w, r.x - 8, r.y - 8, r.x + r.w + 8, r.y + r.h + 8).size() > 0) continue;
			// out of the boss plazas, like every bin `canPlace` lays (INT-01; seed 827849897: a bin in boss 3's)
			let plaza = false;
			for (const c of g.placer.bossClear) if (circleHitsRect(c, r.x, r.y, r.w, r.h)) plaza = true;
			if (plaza) continue;
			addTrash(g.w, r.x, r.y);
			break;
		}
	}
}

/**
 * The campus has no parking lot of its own (the block is all buildings and quad): the students park on its four
 * streets, parallel to the curb in the direction of traffic (VEI-01), a car length off every corner (CID-03), never
 * in front of a door (VEI-02) and a stall apart from the next car.
 */
function campusCurbParking(g: Gen, lot: Lot, doors: Array<{ e: LotEdge; u: number }>, rng: CampusRng): void {
	const w = g.w;
	const L = TOWN.CAR_L;
	const W = TOWN.CAR_W;
	for (const e of lot.edges) {
		const road = w.roads[e.road];
		const v = road.vertical;
		// the lot lies on the road's high side when the road is above it or to its left
		const high = e.side === "top" || e.side === "left";
		const heading = v ? (high ? -math.pi / 2 : math.pi / 2) : high ? 0 : math.pi;
		const across = v
			? high
				? road.x + road.w - TOWN.CURB_GAP - W
				: road.x + TOWN.CURB_GAP
			: high
				? road.y + road.h - TOWN.CURB_GAP - W
				: road.y + TOWN.CURB_GAP;
		const lo = e.a + (e.cornerA ? TOWN.CORNER_CLEAR + 40 : 120);
		const hi = e.b - (e.cornerB ? TOWN.CORNER_CLEAR + 40 : 120);
		for (let t = lo; t + L <= hi; t += TOWN.PARK_SLOT) {
			if (!rng.chance(CAMPUS_CURB_PARKING)) continue;
			const at = math.floor(t + rng.int(0, 16));
			let atDoor = false;
			for (const d of doors) if (d.e === e && at < d.u + 110 && at + L > d.u - 110) atDoor = true;
			if (atDoor) continue;
			const x = v ? across : at;
			const y = v ? at : across;
			const cw = v ? W : L;
			const ch = v ? L : W;
			// nothing within 8 u, and no other car within a stall gap (40 u, VEI-01) plus a margin
			let free = true;
			// (CID-03) a car's length from any junction, a street that ends on this side of a joined block included
			const clear = TOWN.CORNER_CLEAR + 8;
			for (const j of w.junctions) {
				const bx = v ? x : x - clear;
				const by = v ? y - clear : y;
				if (SG.rectOverlap(bx, by, v ? cw : cw + clear * 2, v ? ch + clear * 2 : ch, j.x, j.y, j.w, j.h)) {
					free = false;
				}
			}
			for (const s of SG.querySolids(w, x - 44, y - 44, x + cw + 44, y + ch + 44)) {
				if (s.tags === "car" || SG.rectOverlap(x - 8, y - 8, cw + 16, ch + 16, s.x, s.y, s.w, s.h)) {
					free = false;
				}
			}
			for (const c of g.placer.bossClear) if (circleHitsRect(c, x, y, cw, ch)) free = false;
			if (!free) continue;
			// VEI-03: a lane of 150 stays free across the street beside it, the cars parked and the wrecks left
			// across the way counted (the campus's streets are never avenues: one carriageway, curb to curb)
			const base = v ? road.x : road.y;
			const size = v ? road.w : road.h;
			const spans = laneSpans(w, road, at - 24, at + L + 24, base, base + size);
			spans.push(v ? [x, x + cw] : [y, y + ch]);
			if (freeWidth(spans, base, base + size) >= TOWN.LANE_FREE) addCar(w, x, y, cw, ch, heading);
		}
	}
}

// ---------------------------------------------------------------------------
// interiors

/**
 * The inside of every building (shared/game/interiors.ts, docs/DESIGN_RULES.md EDI-08..EDI-15), planned once the
 * whole town stands: walls with their doorways and windows, the rooms, the furniture, the loot spots, and the
 * notches that make the footprint an L, a T or a U (a house's porch, a patio, a loading bay).
 *
 * Why at the very end: a building's box already kept everything else out while the town was laid (its record is a
 * solid for every placement query), so planning now changes nothing around it -- the town is the one it always
 * was -- and a secondary door (back door, service door, emergency exit) can be kept only where the ground outside it
 * is REALLY free: no tree, bin, pump, parked car or other building in the way, now that all of them are placed.
 * Nothing here draws from the town's `rng`: each building has its own seed (`buildingSeed`), integers only.
 */
/** the bank's type (buildings.ts BuildingType.Bank) */
const BANK_TYPE = 22;
/** the vault door is this much thicker than the wall its doorway is cut in, half on each side (EDI-24) */
const VAULT_DOOR_THICK = 16;

/**
 * The bank's vault (EDI-24), once its plan is laid: a steel door in the vault's one doorway -- shut, and opened only by
 * cracking it (shared/sim/vault.ts) -- and the wall of deposit boxes at its back, a container of its own searched like
 * a market stall and filled once a town (spawns.ts VAULT_LOOT). Both carry the bank's id (`bankId`), not `parentId`:
 * E reaches them, and they are drawn with the town, under the bank's roof.
 */
function bankVault(w: WorldData, rec: Solid, plan: BuildingPlan): void {
	const vault = new Array<Rect>();
	for (const r of plan.rooms) if (r.kind === "vault") vault.push(r);
	if (vault.size() === 0) return;
	for (const o of plan.openings) {
		if (o.kind !== "inner") continue;
		let touches = false;
		for (const r of vault) {
			if (SG.rectOverlap(o.x - 4, o.y - 4, o.w + 8, o.h + 8, r.x, r.y, r.w, r.h)) touches = true;
		}
		if (!touches) continue;
		// the doorway's rect is the wall's thickness across the gap: the door is a slab a little thicker than the wall
		const alongX = o.w >= o.h;
		const d = VAULT_DOOR_THICK / 2;
		addSolid(w, {
			kind: "iron_door",
			x: alongX ? o.x : o.x - d,
			y: alongX ? o.y - d : o.y,
			w: alongX ? o.w : o.w + d * 2,
			h: alongX ? o.h + d * 2 : o.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: "vault",
			open: false,
			bankId: rec.id,
		});
	}
	for (const f of plan.furniture) {
		if (f.kind !== "deposit") continue;
		addSolid(w, {
			kind: "prop",
			x: f.x,
			y: f.y,
			w: f.w,
			h: f.h,
			hp: 999999,
			hpMax: 999999,
			destructible: false,
			tags: "vault",
			low: false,
			face: f.face,
			bankId: rec.id,
			lootSlots: 1,
			lootItems: [],
			lootTimer: 0,
		});
	}
}

function planInteriors(g: Gen): void {
	const w = g.w;
	const scratch: Array<Solid> = [];
	for (const lot of w.lots) {
		const list = g.placed.get(lot);
		if (list === undefined) continue;
		for (const p of list) {
			const rec = p.solid;
			// a rare special house (EDI-29): by where it stands, never by the town's rng
			rec.special = TL.houseSpecial(p.def.type, hash01(rec.x, rec.y, 131), rec.w, rec.h);
			// a house's style (EDI-31): by where it stands too
			if (p.def.type === 1 || p.def.type === 2) rec.style = math.floor(hash01(rec.x, rec.y, 137) * 3) % 3;
			const plan = planBuilding({
				special: rec.special,
				style: rec.style,
				type: p.def.type,
				rect: { x: rec.x, y: rec.y, w: rec.w, h: rec.h },
				side: p.edge.side,
				doorU: p.doorU,
				seed: buildingSeed(rec.x, rec.y, p.def.type, g.townSeed),
				canOpen: a => {
					const b = g.placer.bounds;
					if (a.x < b.x || a.y < b.y || a.x + a.w > b.x + b.w || a.y + a.h > b.y + b.h) return false;
					scratch.clear();
					for (const s of SG.querySolids(w, a.x, a.y, a.x + a.w, a.y + a.h, scratch)) {
						if (s !== rec) return false;
					}
					for (const road of w.roads) {
						if (SG.rectOverlap(a.x, a.y, a.w, a.h, road.x, road.y, road.w, road.h)) return false;
					}
					return true;
				},
			});
			rec.doorX = plan.doorX;
			rec.doorY = plan.doorY;
			rec.parts = plan.parts;
			rec.mainWing = plan.mainWing;
			rec.rooms = plan.rooms;
			rec.openings = plan.openings;
			rec.decor = plan.decor;
			rec.lootSpots = plan.loot;
			const id = rec.id;
			for (const q of plan.walls) {
				addPart(w, q.w >= q.h ? "wall_h" : "wall_v", q, id, "bwall", q.inner ? { inner: true } : undefined);
			}
			for (const o of plan.openings) {
				if (o.kind !== "window") continue;
				// EDI-18: glass in most frames, a seeded share already broken (the plan decided which, `Opening.broken`);
				// the drawing reads the state off the solid the opening keeps (`Opening.glass`)
				const broken = o.broken === true;
				o.glass = addPart(w, "window", o, id, "window", {
					passable: broken ? true : undefined,
					open: broken,
					hp: broken ? 0 : GLASS_HITS,
					hpMax: broken ? 0 : GLASS_HITS,
				});
			}
			for (const f of plan.furniture) {
				// the vault's deposit boxes are a container of their own, not a piece of the bank (`bankVault`)
				if (f.kind === "deposit") continue;
				addPart(w, "furniture", f, id, f.kind, { low: f.low, face: f.face, variant: f.variant });
			}
			// a prepper's house is one whose racks of cans found a wall (EDI-29: no shelves, no extra food)
			// (and the Christmas house one whose tree found its corner)
			const mark = rec.special === "prepper" ? "shelf" : "xmastree";
			if (rec.special !== undefined && !plan.furniture.some(f => f.kind === mark)) rec.special = undefined;
			if (p.def.type === BANK_TYPE) bankVault(w, rec, plan);
			// EDI-35: most of the town's doors are still shut and locked; the rest were forced in the first days
			for (const o of plan.openings) {
				if (o.kind !== "door" || treeHash(o.x, o.y, TD.TOWN_DOOR_SALT) >= TD.TOWN_DOOR_LOCKED) continue;
				// a house door already torn off or broken through (its look, APO-01) has no door left to lock
				if (
					(p.def.type === 1 || p.def.type === 2) &&
					hash01(o.x, o.y, TD.DOOR_WEAR_SALT) < TD.DOOR_WORN_BELOW
				) {
					continue;
				}
				o.townDoor = addSolid(w, {
					kind: "door",
					x: o.x,
					y: o.y,
					w: o.w,
					h: o.h,
					hp: TD.TOWN_DOOR_HP,
					hpMax: TD.TOWN_DOOR_HP,
					destructible: true,
					tags: TD.TOWN_DOOR_TAG,
					open: false,
					doorOf: id,
				});
			}
			// the notches of the footprint: a house's porch in front, a patio / loading bay / courtyard elsewhere
			const house = p.def.type === 1 || p.def.type === 2;
			for (const y of plan.yards) {
				lot.ground.push({ ...y, kind: house && y.front ? "porch" : "patio" });
				// the grass tufts were laid before the notch existed: none on a porch or a patio
				for (let i = lot.patches.size() - 1; i >= 0; i--) {
					const q = lot.patches[i];
					if (SG.rectOverlap(q.x, q.y, q.w, q.h, y.x, y.y, y.w, y.h)) lot.patches.remove(i);
				}
			}
			// between two buildings, and only there: nothing is half-planned while the caller yields
			if (g.pace !== undefined) g.pace();
		}
	}
}

/**
 * (EDI-10, EDI-11) The horde climbs in by any window: a car parked so close that it covers every free 32 u cell of the
 * flow field in front of a pane seals it (seeds 992059628, 1106986841), so that car is towed. Cars alone: the rest
 * that stands keeps off the walls.
 */
function towFromWindows(g: Gen): void {
	const w = g.w;
	const C = 32;
	const found: Array<Solid> = [];
	for (const lot of w.lots) {
		for (const p of g.placed.get(lot) ?? []) {
			const rec = p.solid;
			for (const o of rec.openings ?? []) {
				if (o.kind !== "window") continue;
				const alongX = o.w >= o.h;
				// outside on the low side of the pane, the first row of cells out there, and the columns clear of the jambs
				const low = alongX
					? insideBuilding(rec, o.x + o.w / 2, o.y + o.h + 8)
					: insideBuilding(rec, o.x + o.w + 8, o.y + o.h / 2);
				const face = alongX ? (low ? o.y : o.y + o.h) : low ? o.x : o.x + o.w;
				const row = low ? math.ceil((face - C / 2) / C) - 1 : math.floor((face - C / 2) / C) + 1;
				const a = alongX ? o.x : o.y;
				const len = alongX ? o.w : o.h;
				const first = math.floor((a + 4) / C) + 1;
				const last = math.floor((a + len - 4) / C) - 1;
				if (last < first) continue;
				// past the inflation: a car ending exactly 4 u short of the row still covers it, and the query is strict
				const x0 = (alongX ? first : row) * C - 8;
				const y0 = (alongX ? row : first) * C - 8;
				const x1 = (alongX ? last + 1 : row + 1) * C + 8;
				const y1 = (alongX ? row + 1 : last + 1) * C + 8;
				found.clear();
				const cars = SG.querySolids(w, x0, y0, x1, y1, found).filter(s => s.kind === "car");
				if (cars.size() === 0) continue;
				const sealing: Array<Solid> = [];
				let sealed = true;
				for (let k = first; k <= last && sealed; k++) {
					const i = alongX ? k : row;
					const j = alongX ? row : k;
					const car = cars.find(
						s =>
							i >= math.floor((s.x - 4) / C) &&
							i <= math.floor((s.x + s.w + 4) / C) &&
							j >= math.floor((s.y - 4) / C) &&
							j <= math.floor((s.y + s.h + 4) / C),
					);
					if (car === undefined) sealed = false;
					else if (!sealing.includes(car)) sealing.push(car);
				}
				if (sealed) for (const s of sealing) removeSolid(w, s);
			}
		}
	}
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// the city round the town (MP-33, ./sprawl.ts)

/** what a city block holds, by its seed: shops along the avenues, houses, now and then a school, a hospital, a park */
const BLOCK_SHOPS_SHARE = 0.7;
const BLOCK_SCHOOL = 0.05;
const BLOCK_HOSPITAL = 0.08;
const BLOCK_PARK = 0.14;
/** the shop kinds a block of shops draws its stock from */
const BLOCK_STOCK = 5;
/** share of the city's blocks whose stock may hold a police station: not one on every corner */
const BLOCK_POLICE = 0.08;
/** (EDI-16) outside the town a station stands at most every GAS_EVERY blocks of an avenue, on one side of it */
const GAS_EVERY = 6;

/** may this block of the city hold a filling station? `sides`: its north, south, west and east streets */
function stationSpot(plan: CP.CityPlan, block: CP.Block, sides: Array<Road>): boolean {
	const spot = (from: number, to: number) => {
		for (let k = from; k <= to; k++) if (((k % GAS_EVERY) + GAS_EVERY) % GAS_EVERY === 2) return true;
		return false;
	};
	return (sides[1].avenue && spot(block.c0, block.c1)) || (sides[3].avenue && spot(block.r0, block.r1));
}

/**
 * One block of the city round the town, laid by itself in a world of its own: a pure function of the town's seed and
 * the block's place (MP-26), so it is the same whenever and wherever it is laid. Its own streets are its north and west
 * sides; the others belong to its neighbours and are only there to lay it against.
 */
function buildBlock(plan: CP.CityPlan, block: CP.Block): SP.CityBlockData {
	const w = createWorld(1, 1);
	w.grid.far = new Map();
	w.fine.far = new Map();
	w.bossAnchors = [];
	w.townSeed = plan.seed;
	const seed = math.floor(CP.cityHash(plan.seed, block.c0, block.r0, 70) * 2147000000) + 1;
	const rng = new TownRng(seed);
	const nx = CP.townCells(plan, true);
	const ny = CP.townCells(plan, false);
	const sides = [
		CP.roadRun(plan, false, block.r0, block.c0, block.c1),
		CP.roadRun(plan, false, block.r1 + 1, block.c0, block.c1),
		CP.roadRun(plan, true, block.c0, block.r0, block.r1),
		CP.roadRun(plan, true, block.c1 + 1, block.r0, block.r1),
	];
	// the block's streets: the stretch beside each of its cells on the north and west sides, but for the town's own
	const own: Array<Road> = [];
	const junctions: Array<Rect> = [];
	const crossings: Array<Crossing> = [];
	for (let c = block.c0; c <= block.c1; c++) {
		for (let r = block.r0; r <= block.r1; r++) {
			if (CP.hasH(plan, c, r) && !(c >= 0 && c < nx && r >= 0 && r <= ny)) {
				own.push(CP.roadRun(plan, false, r, c, c));
			}
			if (CP.hasV(plan, c, r) && !(r >= 0 && r < ny && c >= 0 && c <= nx)) {
				own.push(CP.roadRun(plan, true, c, r, r));
			}
			if (CP.junctionAt(plan, c, r) && !(c >= 0 && c <= nx && r >= 0 && r <= ny)) {
				junctions.push(CP.junctionRect(plan, c, r));
				CP.crossingsAt(plan, c, r, crossings);
			}
		}
	}
	const left = CP.lineAt(plan, true, block.c0);
	const right = CP.lineAt(plan, true, block.c1 + 1);
	const top = CP.lineAt(plan, false, block.r0);
	const bottom = CP.lineAt(plan, false, block.r1 + 1);
	const placer = new Placer(w, {
		x: left.at,
		y: top.at,
		w: right.at + right.size - left.at,
		h: bottom.at + bottom.size - top.at,
	});
	const g: Gen = {
		w,
		rng,
		placer,
		cuts: new Map(),
		placed: new Map(),
		tees: [],
		line: [],
		pitch: [],
		phase: [],
		shopDeck: [],
		shopsPlaced: [],
		lotCell: new Map(),
		townSeed: plan.seed,
		profile: townProfile(seed, SHOP_QUOTA, SHOP_ESSENTIAL),
		block: new Set(),
	};
	// the block's own avenue stretches get their median trees and, now and then, an abandoned car
	const lines = [
		[false, block.r0],
		[false, block.r1 + 1],
		[true, block.c0],
		[true, block.c1 + 1],
	] as const;
	for (let i = 0; i < sides.size(); i++) {
		const [vertical, k] = lines[i];
		const style = CP.lineStyle(plan, vertical, k);
		w.roads.push(sides[i]);
		g.line.push(lineKey(vertical, k));
		g.pitch.push(style.pitch);
		g.phase.push(style.phase);
		const townOwned = vertical
			? k >= 0 && k <= nx && block.r0 < ny && block.r1 >= 0
			: k >= 0 && k <= ny && block.c0 < nx && block.c1 >= 0;
		if ((i === 0 || i === 2) && !townOwned) (g.block as Set<Road>).add(sides[i]);
		else sides[i].medians = [];
	}
	for (let k = block.c0; k <= block.c1 + 1; k++) {
		for (let j = block.r0; j <= block.r1 + 1; j++) {
			const onSide = k === block.c0 || k === block.c1 + 1 || j === block.r0 || j === block.r1 + 1;
			if (onSide && CP.junctionAt(plan, k, j)) w.junctions.push(CP.junctionRect(plan, k, j));
		}
	}
	const [x0] = CP.cellSpan(plan, true, block.c0);
	const [, x1] = CP.cellSpan(plan, true, block.c1);
	const [y0] = CP.cellSpan(plan, false, block.r0);
	const [, y1] = CP.cellSpan(plan, false, block.r1);
	const lot = blockLot(x0, y0, x1 - x0, y1 - y0, [0, 1, 2, 3]);
	const avenue = sides.some(s => s.avenue);
	const roll = CP.cityHash(plan.seed, block.c0, block.r0, 71);
	if (block.park) {
		lot.kind = "park";
		lot.program = "central";
	} else if (avenue && roll < BLOCK_SHOPS_SHARE) {
		lot.zone = "commercial";
	} else if (roll < BLOCK_PARK && roll >= BLOCK_HOSPITAL) {
		lot.kind = "park";
	}
	w.lots.push(lot);
	g.lotCell.set(lot, { c: block.c0, r: block.r0 });
	teeCuts(g, plan, block, lot);
	// a few shop kinds of its own (Main Street's stock, a block at a time)
	const kinds: Array<number> = [];
	const station = CP.cityHash(plan.seed, block.c0, block.r0, 73) < BLOCK_POLICE;
	for (const q of SHOP_QUOTA) if (q.type !== 25 || station) kinds.push(q.type);
	const stock = shuffle(rng, kinds);
	for (let i = 0; i < BLOCK_STOCK; i++) g.shopDeck.push(stock[i]);
	const kit = townKit(g);
	if (lot.program === "central") {
		TL.layCentralPark(kit, lot);
	} else if (lot.kind === "park") {
		parkPaths(g, lot);
		TL.furnishPark(kit, lot);
	} else if (lot.kind === "block") {
		const edges = frontEdges(g, lot);
		if (lot.zone === "residential" && roll < BLOCK_HOSPITAL && roomyForCivic(lot)) {
			const def = roll < BLOCK_SCHOOL ? SCHOOL_DEF : HOSPITAL_DEF;
			lot.zone = "civic";
			if (!placeCivic(g, lot, def, edges)) lot.zone = "residential";
		} else if (stationSpot(plan, block, sides)) {
			blockStation(g, lot, edges);
		}
		layFronts(g, kit, lot, edges, {
			banks: BANKS,
			halls: TOWN_HALLS,
			bank: () => false,
			fire: () => false,
			hall: () => false,
			crossX: 0,
			crossY: 0,
		});
	}
	streetTrees(g, lot);
	medianTrees(g);
	lotTrees(g, lot);
	lotGround(g, lot);
	parkCars(g);
	if (lot.kind === "block" && lot.zone === "residential") TL.furnishBackyards(kit, lot);
	TL.furnishStreets(kit, lot);
	planInteriors(g);
	towFromWindows(g);
	furnishSquares(kit, seed);
	growFlora(kit);
	lot.edges.forEach(e => (e.road = -1));
	return { solids: w.solids, lot, roads: own, junctions, crossings };
}

/** a filling station on one of the block's avenue corners, if one fits (EDI-16) */
function blockStation(g: Gen, lot: Lot, edges: Array<LotEdge>): void {
	for (const e1 of edges) {
		if (!g.w.roads[e1.road].avenue) continue;
		for (const e2 of lot.edges) {
			if (isAlongX(e2.side) === isAlongX(e1.side)) continue;
			// e2 meets e1 at e1's a end when it is the low (top/left) side
			if (placeGas(g, lot, e1, e2, e2.side === "top" || e2.side === "left")) {
				g.shopsPlaced.push({ type: GAS_DEF.type, lot });
				return;
			}
		}
	}
}

/**
 * Procedural town: avenues and streets, sidewalks, zoned lots with enterable buildings, trees, cars, bins.
 *
 * A pure function of `seed` (0: a random one). `pace`, when given, is called between two lots while the town is laid
 * out and between two buildings' interiors -- the bulk of the work -- so a caller can yield there: the server
 * rebuilding the world (server/net/mpHost.ts, at a world reset) and a client generating the lobby's town a slice per
 * frame (client/boot/townCache.ts). It cannot change the town (it draws nothing from the town's RNG and touches no
 * part of it), and nothing is half-built when it runs -- a building's interior is planned whole between two calls,
 * which is also what lets another town be generated in the same VM while this one waits there (npm run test:seed).
 */
export function generateTown(seed = 0, pace?: () => void): WorldData {
	const w = createWorld(DESIGN.WORLD_W, DESIGN.WORLD_H);
	const townSeed = seed !== 0 ? seed : rndInt(1, 2147483646);
	w.townSeed = townSeed;
	const rng = new TownRng(townSeed);
	// from one ring street to the other, their outer kerbs included
	const margin = TOWN.BORDER - TOWN.ROAD_W;
	const placer = new Placer(w, { x: margin, y: margin, w: w.width - margin * 2, h: w.height - margin * 2 });
	const g: Gen = {
		w,
		rng,
		placer,
		cuts: new Map(),
		placed: new Map(),
		tees: [],
		line: [],
		pitch: [],
		phase: [],
		shopDeck: [],
		shopsPlaced: [],
		lotCell: new Map(),
		townSeed,
		profile: townProfile(townSeed, SHOP_QUOTA, SHOP_ESSENTIAL),
		pace,
	};
	for (const a of w.bossAnchors) {
		placer.bossClear.push({ x: a.x, y: a.y, r: TOWN.BOSS_CLEAR });
	}

	// --- the street lines: the two ring streets and the inner ones between them, blocks of all sizes (CID-06) ---
	const xs = townLines(w.width, rng);
	const ys = townLines(w.height, rng);
	const plan = CP.newPlan(townSeed, xs, ys);
	const nx = xs.size() - 1;
	const ny = ys.size() - 1;
	let avX = -1;
	let avY = -1;
	for (let k = 1; k < nx; k++) if (xs[k].avenue) avX = k;
	for (let k = 1; k < ny; k++) if (ys[k].avenue) avY = k;
	// the town's big park and its long and double blocks: the streets between a block's cells are not there (CID-07)
	CP.planTownBlocks(plan, avX, avY, DOWNTOWN_REACH);
	// each line's runs of street: the index of the run beside each cell, by line and cell
	const roadV = new Map<number, number>();
	const roadH = new Map<number, number>();
	for (const vertical of [true, false]) {
		const lines = vertical ? nx : ny;
		const cells = vertical ? ny : nx;
		const has = (k: number, c: number) => (vertical ? CP.hasV(plan, k, c) : CP.hasH(plan, c, k));
		const index = vertical ? roadV : roadH;
		for (let k = 0; k <= lines; k++) {
			const style = CP.lineStyle(plan, vertical, k);
			let c = 0;
			while (c < cells) {
				if (!has(k, c)) {
					c++;
					continue;
				}
				let e = c;
				while (e + 1 < cells && has(k, e + 1)) e++;
				for (let i = c; i <= e; i++) index.set(k * 1000 + i, w.roads.size());
				w.roads.push(CP.roadRun(plan, vertical, k, c, e));
				g.line.push(lineKey(vertical, k));
				g.pitch.push(style.pitch);
				g.phase.push(style.phase);
				c = e + 1;
			}
		}
	}
	// zebra crossings on every arm, in line with the sidewalks they connect
	for (let k = 0; k <= nx; k++) {
		for (let j = 0; j <= ny; j++) {
			if (!CP.junctionAt(plan, k, j)) continue;
			w.junctions.push(CP.junctionRect(plan, k, j));
			CP.crossingsAt(plan, k, j, w.crossings);
		}
	}

	// --- lots (blocks between streets), their sidewalk edges and zoning ---
	const lotCol = new Map<Lot, number>();
	const lotRow = new Map<Lot, number>();
	for (let ci = 0; ci < nx; ci++) {
		for (let ri = 0; ri < ny; ri++) {
			const block = CP.blockOf(plan, ci, ri);
			// a joined block is one lot, made at its first cell
			if (block.c0 !== ci || block.r0 !== ri) continue;
			const [lx, rx] = [CP.cellSpan(plan, true, block.c0)[0], CP.cellSpan(plan, true, block.c1)[1]];
			const [ly, ry] = [CP.cellSpan(plan, false, block.r0)[0], CP.cellSpan(plan, false, block.r1)[1]];
			const nearAvX = ci === avX - 1 || ci === avX;
			const nearAvY = ri === avY - 1 || ri === avY;
			const downtown =
				(nearAvX && ri >= avY - 1 - DOWNTOWN_REACH && ri <= avY + DOWNTOWN_REACH) ||
				(nearAvY && ci >= avX - 1 - DOWNTOWN_REACH && ci <= avX + DOWNTOWN_REACH);
			const lot = blockLot(lx, ly, rx - lx, ry - ly, [
				roadH.get(block.r0 * 1000 + ci) as number,
				roadH.get((block.r1 + 1) * 1000 + ci) as number,
				roadV.get(block.c0 * 1000 + ri) as number,
				roadV.get((block.c1 + 1) * 1000 + ri) as number,
			]);
			lot.zone = downtown && !block.park ? "commercial" : "residential";
			if (block.park) {
				lot.kind = "park";
				lot.program = "central";
			}
			lotCol.set(lot, ci);
			lotRow.set(lot, ri);
			g.lotCell.set(lot, { c: ci, r: ri });
			w.lots.push(lot);
			// a street that runs into the block from across one of its sides ends there, at a T (CID-07)
			teeCuts(g, plan, block, lot);
		}
	}
	const onAvenue = (l: Lot) => {
		const ci = lotCol.get(l) ?? -9;
		const ri = lotRow.get(l) ?? -9;
		return ci === avX - 1 || ci === avX || ri === avY - 1 || ri === avY;
	};
	const cheb = (p: Lot, q: Lot) =>
		math.max(
			math.abs((lotCol.get(p) ?? 0) - (lotCol.get(q) ?? 0)),
			math.abs((lotRow.get(p) ?? 0) - (lotRow.get(q) ?? 0)),
		);

	// boss plazas: the lot holding each anchor (or the nearest lot when the anchor is on a road)
	for (const a of w.bossAnchors) {
		let best: Lot | undefined;
		let bestD = math.huge;
		for (const l of w.lots) {
			// (never a joined block: an empty square twice the size reads as nothing there)
			if (math.max(l.w, l.h) > PLAZA_MAX_SIDE) continue;
			const nx = math.clamp(a.x, l.yard.x, l.yard.x + l.yard.w);
			const ny = math.clamp(a.y, l.yard.y, l.yard.y + l.yard.h);
			const d = (nx - a.x) * (nx - a.x) + (ny - a.y) * (ny - a.y);
			if (d < bestD) {
				bestD = d;
				best = l;
			}
		}
		if (best !== undefined) {
			best.kind = "plaza";
			best.zone = "residential";
		}
	}
	// pick lots for parks, schools, hospitals, gas stations (spread out, seeded)
	const pickLots = (count: number, ok: (l: Lot) => boolean, spacing: number, taken: Array<Lot>): Array<Lot> => {
		const out: Array<Lot> = [];
		const pool = shuffle(rng, w.lots.filter(ok));
		for (const l of pool) {
			if (out.size() >= count) break;
			let far = true;
			for (const o of taken) if (cheb(l, o) < spacing) far = false;
			for (const o of out) if (cheb(l, o) < spacing) far = false;
			if (far) out.push(l);
		}
		return out;
	};
	const special: Array<Lot> = w.lots.filter(l => l.kind === "plaza");
	const residentialFree = (l: Lot) => l.kind === "block" && l.zone === "residential" && l.edges.size() >= 2;
	const parks = pickLots(g.profile.parks, l => residentialFree(l) && !onAvenue(l), 2, special);
	for (const l of parks) {
		l.kind = "park";
		special.push(l);
	}
	// the fire stations (EDI-23): on residential blocks of an avenue, three blocks apart and away from the hospitals --
	// picked FIRST (the hospitals keep away from them): with four hospitals on the avenues, no block was left three away
	// from every one of them in 2 towns of 25, and the town had no fire station at all
	const fireLots = pickLots(g.profile.fire, l => residentialFree(l) && onAvenue(l), 3, []);
	// schools in the neighbourhoods, hospitals on the avenues; spread out among their own kind
	const schools = pickLots(g.profile.schools, l => residentialFree(l) && !onAvenue(l) && roomyForCivic(l), 3, []);
	for (const l of schools) l.zone = "civic";
	const ward = (l: Lot) => residentialFree(l) && onAvenue(l) && roomyForCivic(l);
	const hospitals = pickLots(g.profile.hospitals, ward, 3, fireLots);
	// (two at least where it can be helped: beside a fire station when no roomy avenue block stands away from them all,
	// still three blocks from each other; the town is never left without one)
	const free = (l: Lot) => ward(l) && !fireLots.includes(l) && !hospitals.includes(l);
	if (hospitals.size() < 2) {
		for (const l of pickLots(2 - hospitals.size(), free, 3, hospitals)) hospitals.push(l);
	}
	if (hospitals.size() === 0) {
		for (const l of pickLots(1, free, 0, [])) hospitals.push(l);
	}
	for (const l of hospitals) l.zone = "civic";
	// the town hall (EDI-19): on a residential street, behind its front lawn -- a few candidate blocks, the first whose
	// face takes it builds it (the others stay ordinary blocks)
	const hallLots = pickLots(TOWN_HALLS + 2, l => residentialFree(l) && !onAvenue(l), 2, []);
	// the stations, then GAS_SPARE more lots from the same shuffle (the shuffle's draws do not depend on how many are
	// taken): the rest stand by for GAS_MIN (EDI-16)
	const gasPick = pickLots(
		g.profile.gas + GAS_SPARE,
		l => l.kind === "block" && l.zone !== "civic" && onAvenue(l) && !fireLots.includes(l),
		2,
		[],
	);
	const gasLots: Array<Lot> = [];
	const gasSpare: Array<Lot> = [];
	{
		// GAS_PER_AVENUE a road (EDI-20): a lot on a full avenue waits among the spares
		const perAvenue = new Map<number, number>();
		for (const l of gasPick) {
			let best = -1;
			for (const e of l.edges) {
				if (!w.roads[e.road].avenue) continue;
				const n = perAvenue.get(e.road) ?? 0;
				if (n < GAS_PER_AVENUE && (best < 0 || n < (perAvenue.get(best) ?? 0))) best = e.road;
			}
			if (best < 0 || gasLots.size() >= g.profile.gas) {
				gasSpare.push(l);
				continue;
			}
			perAvenue.set(best, (perAvenue.get(best) ?? 0) + 1);
			gasLots.push(l);
		}
	}
	/** stations standing, and picked lots not laid out yet: a spare lot is used only if these two cannot reach GAS_MIN */
	let gasPlaced = 0;
	let gasPending = gasLots.size();
	/** stations standing on each avenue (by road index): at most GAS_PER_AVENUE (EDI-20) */
	const gasOnAvenue = new Map<number, number>();
	// the bank (EDI-24): the downtown blocks on an avenue nearest the avenues' crossing, nearest first (an insertion
	// sort on a key, stable: Luau's table.sort is not, and would change the town)
	const crossX = avX >= 0 ? xs[avX].at + xs[avX].size / 2 : w.width / 2;
	const crossY = avY >= 0 ? ys[avY].at + ys[avY].size / 2 : w.height / 2;
	const bankLots: Array<Lot> = [];
	{
		const keyOf = (l: Lot) => math.abs(l.x + l.w / 2 - crossX) + math.abs(l.y + l.h / 2 - crossY);
		for (const l of w.lots) {
			if (l.kind !== "block" || l.zone !== "commercial" || !onAvenue(l) || gasLots.includes(l)) continue;
			bankLots.push(l);
			let i = bankLots.size() - 1;
			while (i > 0 && keyOf(bankLots[i - 1]) > keyOf(l)) {
				bankLots[i] = bankLots[i - 1];
				i--;
			}
			bankLots[i] = l;
		}
		while (bankLots.size() > BANK_LOTS) bankLots.pop();
	}
	// the everyday town's special lots (townLots.ts): the street market and a public parking lot on downtown blocks
	// (never a bank's or a station's, two blocks apart), a house going up on a residential street
	const specialOk = (l: Lot) =>
		l.kind === "block" && l.zone === "commercial" && !gasLots.includes(l) && !bankLots.includes(l);
	const marketLots = pickLots(1, l => specialOk(l) && l.edges.size() >= 3, 1, []);
	for (const l of marketLots) l.program = "market";
	for (const l of pickLots(1, l => specialOk(l) && l.program === undefined, 2, marketLots)) l.program = "parking";
	const siteLots = pickLots(
		1,
		l => residentialFree(l) && !onAvenue(l) && !hallLots.includes(l) && !fireLots.includes(l),
		1,
		[],
	);
	for (const l of siteLots) l.program = "construction";
	const kit = townKit(g);

	// --- parks: dirt paths (kept free of trees) ---
	for (const lot of w.lots) {
		if (lot.kind !== "park") continue;
		if (lot.program === "central") {
			// the big park has its own walks, pond, meadow and everything on them (CID-07)
			TL.layCentralPark(kit, lot);
			continue;
		}
		parkPaths(g, lot);
		// the playground, a court, benches and a picnic table, before the park's trees grow round them (MOB-05)
		TL.furnishPark(kit, lot);
	}

	// --- buildings, by lot program ---
	stockShops(g);
	const landmarks: SpecialLots = {
		banks: 0,
		halls: 0,
		bank: l => bankLots.includes(l),
		fire: l => fireLots.includes(l),
		hall: l => hallLots.includes(l),
		crossX,
		crossY,
	};
	for (const lot of w.lots) {
		if (lot.kind !== "block") continue;
		const edges = frontEdges(g, lot);
		if (lot.zone === "civic") {
			const def = hospitals.includes(lot) ? HOSPITAL_DEF : SCHOOL_DEF;
			if (!placeCivic(g, lot, def, edges)) lot.zone = "residential";
			else g.shopsPlaced.push({ type: def.type, lot });
		}
		const gasPrimary = gasLots.includes(lot);
		if (gasPrimary) gasPending -= 1;
		// a spare stands down on a block the market or the public parking lot already took whole (EDI-21, MOB-05): the
		// special lots are picked among the blocks that are not a primary station's, and a spare is not one of those
		// (seeds 2010567813 and 1521880358: a station built on the market's block, on the parking lot)
		const gasSpareFree = gasSpare.includes(lot) && lot.program === undefined;
		if (gasPrimary || (gasSpareFree && gasPlaced + gasPending < g.profile.gas)) {
			let done = false;
			for (const e1 of edges) {
				if (done) break;
				if (!w.roads[e1.road].avenue) continue;
				// never a third station on one avenue (EDI-20)
				if ((gasOnAvenue.get(e1.road) ?? 0) >= GAS_PER_AVENUE) continue;
				for (const e2 of lot.edges) {
					if (done || isAlongX(e2.side) === isAlongX(e1.side)) continue;
					// e2 meets e1 at e1's a end when it is the low (top/left) side
					const atA = e2.side === "top" || e2.side === "left";
					if ((atA && !e1.cornerA) || (!atA && !e1.cornerB)) continue;
					done = placeGas(g, lot, e1, e2, atA);
					if (done) gasOnAvenue.set(e1.road, (gasOnAvenue.get(e1.road) ?? 0) + 1);
				}
			}
			if (done) {
				gasPlaced += 1;
				g.shopsPlaced.push({ type: GAS_DEF.type, lot });
			}
		}
		layFronts(g, kit, lot, edges, landmarks);
		// between two lots, too: a caller slicing the work over frames (a client's lobby, client/boot/townCache.ts)
		// must not meet one long stretch before the first interior. `pace` draws nothing from `rng` and touches
		// nothing of the town, so where it is called can never change the town (npm run test:seed)
		if (g.pace !== undefined) g.pace();
	}

	// --- trees: street trees in the service strip, the rest in yards, parks and plazas ---
	for (const lot of w.lots) {
		streetTrees(g, lot);
		if (g.pace !== undefined) g.pace();
	}
	medianTrees(g);
	for (const lot of w.lots) lotTrees(g, lot);

	// --- ground: verges, ramps; grass tufts where nothing else is drawn ---
	for (const lot of w.lots) lotGround(g, lot);

	// --- cars: parallel parking, a few abandoned ---
	if (g.pace !== undefined) g.pace();
	parkCars(g);
	if (g.pace !== undefined) g.pace();

	// --- the college campus, last: one block's houses give way to it, and nothing else in the town moves ---
	placeCampus(g);

	// --- the backyards and the street furniture, once everything else stands (MOB-04, MOB-06) ---
	for (const lot of w.lots) {
		if (lot.kind === "block" && lot.zone === "residential") TL.furnishBackyards(kit, lot);
	}
	for (const lot of w.lots) TL.furnishStreets(kit, lot);

	// --- the inside of every building, now that nothing else is placed on the blocks round it ---
	planInteriors(g);
	towFromWindows(g);

	// --- the downtown squares, last (MOB-07): in the paving the shops left empty, from their own streams -- every other
	// solid of the town keeps its rect and its id ---
	furnishSquares(kit, townSeed, pace);

	// --- what grows on its own (VEG-07): flat ground from an exact hash of where it lies, after everything stands ---
	growFlora(kit);

	// --- the town has no edge (MP-33): the city goes on in every direction, block by block, where somebody goes ---
	w.sprawl = SP.newSprawl(w, plan, buildBlock);

	return w;
}

// ---------------------------------------------------------------- ground items

/** the cell of (x, y) in the item grid, clamped to it (an item in flight may be a little outside the map) */
function itemCellOf(g: ItemGrid, x: number, y: number): number {
	// a NaN or an infinity (a velocity gone wrong) files in cell 0 rather than make a NaN key, which Luau refuses (a
	// NaN fails both comparisons)
	const fx = x > -math.huge && x < math.huge ? x : 0;
	const fy = y > -math.huge && y < math.huge ? y : 0;
	return itemKey(g, itemCoord(g, fx, g.cols), itemCoord(g, fy, g.rows));
}

function itemCoord(g: ItemGrid, v: number, n: number): number {
	const c = math.floor(v / g.cell);
	return g.open ? c : math.clamp(c, 0, n - 1);
}

/** a cell's key: row by row inside the town; with the city round it (MP-33), any column and row, negative ones too */
function itemKey(g: ItemGrid, c: number, r: number): number {
	return g.open ? (r + 32768) * 65536 + (c + 32768) : r * g.cols + c;
}

function fileItem(g: ItemGrid, item: GroundItem): void {
	const ix = itemCellOf(g, item.x, item.y);
	let list = g.cells.get(ix);
	if (list === undefined) {
		list = [];
		g.cells.set(ix, list);
	}
	list.push(item);
	g.at.set(item, ix);
}

function unfileItem(g: ItemGrid, item: GroundItem): void {
	const ix = g.at.get(item);
	if (ix === undefined) return;
	g.at.delete(item);
	const list = g.cells.get(ix);
	if (list === undefined) return;
	const i = list.indexOf(item);
	if (i >= 0) list.unorderedRemove(i);
}

/**
 * Server only: files the ground items by cell from here on (`ItemGrid`). `serverWorld` calls it; calling it again
 * keeps the grid it has.
 */
export function enableItemGrid(w: WorldData, cell = ITEM_GRID_CELL): ItemGrid {
	const have = w.itemGrid;
	if (have !== undefined) return have;
	const cols = math.max(1, math.ceil(w.width / cell));
	const rows = math.max(1, math.ceil(w.height / cell));
	const g: ItemGrid = { cell, cols, rows, open: w.sprawl !== undefined, cells: new Map(), at: new Map() };
	for (const item of w.items) fileItem(g, item);
	w.itemGrid = g;
	return g;
}

/**
 * Every ground item whose position is in [x0, x1] × [y0, y1], appended to `out` (in no particular order). With the
 * item grid only the cells of the box are read; without it (a client) the whole list is scanned, as before.
 */
export function queryGroundItems(
	w: WorldData,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	out: Array<GroundItem>,
): Array<GroundItem> {
	const g = w.itemGrid;
	if (g === undefined) {
		for (const it of w.items) {
			if (it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1) out.push(it);
		}
		return out;
	}
	const c0 = itemCoord(g, x0, g.cols);
	const c1 = itemCoord(g, x1, g.cols);
	const r0 = itemCoord(g, y0, g.rows);
	const r1 = itemCoord(g, y1, g.rows);
	for (let r = r0; r <= r1; r++) {
		for (let c = c0; c <= c1; c++) {
			const list = g.cells.get(itemKey(g, c, r));
			if (list === undefined) continue;
			for (const it of list) {
				if (it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1) out.push(it);
			}
		}
	}
	return out;
}

export function spawnGroundItem(
	w: WorldData,
	kind: number,
	itemId: number,
	count: number,
	x: number,
	y: number,
	vx = 0,
	vy = 0,
): GroundItem {
	const item: GroundItem = {
		id: takeId(w),
		kind,
		itemId,
		count,
		x,
		y,
		vx,
		vy,
	};
	w.items.push(item);
	const g = w.itemGrid;
	if (g !== undefined) fileItem(g, item);
	if (w.onItemAdd !== undefined) w.onItemAdd(w, item);
	return item;
}

/**
 * Takes one ground item out of the world; answers whether it was still there.
 *
 * The answer is the whole point on the server (§8.3 "Atomicidade"): two survivors pressing E on the same
 * can of food in the same tick both find it with `interactTarget`, and this is the check-and-remove that
 * decides which of them is holding it. Luau is single-threaded and nothing here yields, so the second call
 * returns false and that player gets nothing — never a second copy.
 */
export function removeGroundItem(w: WorldData, item: GroundItem): boolean {
	const i = w.items.indexOf(item);
	if (i < 0) return false;
	removeGroundItemAt(w, i);
	return true;
}

/**
 * The item at index `i` of `w.items` leaves the world — through the grid and the `onItemRemove` hook, which is how a
 * client that was told about it is told it is gone. Every removal goes through here or `removeGroundItem`: the
 * population's cleanup used to splice the list itself, and on the server that left a ghost on every screen that had
 * been shown the item (and would leave a stale entry in the grid).
 */
export function removeGroundItemAt(w: WorldData, i: number): GroundItem | undefined {
	const item = w.items[i];
	if (item === undefined) return undefined;
	w.items.remove(i);
	const g = w.itemGrid;
	if (g !== undefined) unfileItem(g, item);
	if (w.onItemRemove !== undefined) w.onItemRemove(w, item);
	return item;
}

/** every ground item gone at once, WITHOUT the hooks (the client's mirror before a WorldInit, worldMirror.ts) */
export function clearGroundItems(w: WorldData): void {
	w.items.clear();
	const g = w.itemGrid;
	if (g === undefined) return;
	g.cells.clear();
	g.at.clear();
}

/**
 * Slides the items that are still moving, and leaves the rest alone.
 *
 * An item spends a fraction of a second in flight after it is thrown and the rest of the run lying still, so
 * almost every entry of this list is at rest almost all of the time. Integrating a velocity of exactly zero
 * — and re-testing the world bounds of something that has not moved — is work that grows with the size of
 * the town and buys nothing. The early exit turns the per-frame cost of a scavenged town into one compare
 * per item.
 *
 * It runs on the client today (client/gameLoop.ts) and, from MP_PHASE 3, on the authoritative server as
 * well (server/sim/simulation.ts), which is the other reason it is worth being cheap.
 */
export function updateGroundItems(w: WorldData, dt: number): void {
	const g = w.itemGrid;
	for (let i = w.items.size() - 1; i >= 0; i--) {
		const it = w.items[i];
		// at rest: it cannot move, and something that has not moved cannot have left the world
		if (it.vx === 0 && it.vy === 0) continue;
		it.x += it.vx * dt;
		it.y += it.vy * dt;
		it.vx *= 0.9;
		it.vy *= 0.9;
		if (it.vx * it.vx + it.vy * it.vy < 1) {
			it.vx = 0;
			it.vy = 0;
		}
		if (!SP.onGround(w, it.x, it.y)) {
			removeGroundItemAt(w, i);
			continue;
		}
		// it slid into another cell: filed there now, or a query around it would miss it
		if (g !== undefined && g.at.get(it) !== itemCellOf(g, it.x, it.y)) {
			unfileItem(g, it);
			fileItem(g, it);
		}
	}
}

export function nearestInteractables(
	w: WorldData,
	x: number,
	y: number,
	radius: number,
): { solid?: Solid; item?: GroundItem } {
	let bestD = radius;
	let solid: Solid | undefined;
	for (const s of SG.querySolids(w, x - radius, y - radius, x + radius, y + radius)) {
		const cx = s.x + s.w / 2;
		const cy = s.y + s.h / 2;
		const d = math.max(math.abs(cx - x) - s.w / 2, math.abs(cy - y) - s.h / 2);
		if (d < bestD) {
			bestD = d;
			solid = s;
		}
	}
	// box first, then squared distance: no square root per item (same reasoning as
	// shared/sim/interactQuery.ts's nearestGroundItem, which is the one the E key actually uses)
	const reach = DESIGN.ITEM_GET_DISTANCE + 20;
	let item: GroundItem | undefined;
	let bestI2 = reach * reach;
	for (const it of queryGroundItems(w, x - reach, y - reach, x + reach, y + reach, [])) {
		const dx = it.x - x;
		if (dx > reach || dx < -reach) continue;
		const dy = it.y - y;
		if (dy > reach || dy < -reach) continue;
		const d2 = dx * dx + dy * dy;
		if (d2 < bestI2) {
			bestI2 = d2;
			item = it;
		}
	}
	return { solid, item };
}

export function isOnRoad(w: WorldData, x: number, y: number): boolean {
	for (const r of w.roads) {
		if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true;
	}
	return false;
}

/** Random point in the box with 40 u free of solids; never returns a blocked point unless the box is full. */
export function randomOpenPoint(w: WorldData, minX: number, minY: number, maxX: number, maxY: number): Vec2 {
	for (let tries = 0; tries < 60; tries++) {
		const x = rndRange(minX, maxX);
		const y = rndRange(minY, maxY);
		if (!SG.pointInSolid(w, x, y, 40)) {
			return v2(x, y);
		}
	}
	// deterministic sweep from the centre outwards
	const cx = (minX + maxX) / 2;
	const cy = (minY + maxY) / 2;
	const reach = math.max(maxX - minX, maxY - minY) / 2;
	// past the box only when nothing in it is open (seed 1862470539: it answered a point inside a solid, COL-03)
	for (let r = 0; r <= reach * 3; r += 48) {
		const n = math.max(1, math.floor((r * math.pi * 2) / 48));
		for (let i = 0; i < n; i++) {
			const a = (i / n) * math.pi * 2;
			let x = cx + math.cos(a) * r;
			let y = cy + math.sin(a) * r;
			if (r > reach) {
				x = math.clamp(x, 40, w.width - 40);
				y = math.clamp(y, 40, w.height - 40);
			}
			if (!SG.pointInSolid(w, x, y, 40)) return v2(x, y);
		}
	}
	return v2(cx, cy);
}

export function randomRingPoint(cx: number, cy: number, minR: number, maxR: number): Vec2 {
	const a = rnd() * math.pi * 2;
	const r = minR + rnd() * (maxR - minR);
	return v2(cx + math.cos(a) * r, cy + math.sin(a) * r);
}

export { chance, Z };
