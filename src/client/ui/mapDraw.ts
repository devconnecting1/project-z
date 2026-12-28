/*
 * The town as the maps draw it (docs/DESIGN_RULES.md UI-15): the forest of the border, the blocks, the lots' parking and
 * yards, the streets and the avenues' medians, every building FOOTPRINT over the short shadow it throws to the lower
 * right, and every tree -- all from the SAME data the game draws it from (`WorldData`, `MapModel`). Split out of
 * worldMap.ts, which now carries the screen: the camera, the gestures, the controls.
 *
 * Every Frame is placed as a fraction of the container it is drawn into (`makeFrame` over a DesignW x DesignH space), which
 * is what makes ONE write of the container's Size a zoom and one write of its Position a drag. `drawTown` draws flat into
 * one Frame (the Node renders, the minimap's comparison), or -- given `TownLayers` -- into five layers of the full-screen
 * map: the ground, two kinds of shadow, the roofs and the trees, so a zoom level can switch the trees off with one write and
 * every shadow is offset by moving its layer, not by rewriting a thousand Frames.
 */
import { MAP, mapPalette, mapRoof } from "shared/engine/mapColors";
import { TOWN } from "shared/engine/constants";
import { MapBuilding, MapLandmarkKind, MapModel, MapRect, isCivicType, onMap } from "shared/game/mapModel";
import { Lot, Road, WorldData } from "shared/game/world";
import { makeFrame, setDesign } from "./widgets";

/** the crown of a tree on the map, in world units: the middle of the 84 to 200 the tree kinds span (VEG-05, shared/data/trees.ts) */
const TREE_CROWN = 130;
/** a building at least this high throws the longer shadow (MapBuilding.lift) */
export const TALL_LIFT = 64;

/** the chips: the letter on it, its tone, the lettering's tone, the word in the legend (a lang.ts entry) */
export const CHIPS: ReadonlyArray<{ kind: MapLandmarkKind; letter: string; fill: Color3; ink: Color3; label: string }> =
	[
		{
			kind: "hospital",
			letter: "H",
			fill: MAP.chipHospital,
			ink: Color3.fromRGB(255, 255, 255),
			label: "Hospital",
		},
		{ kind: "school", letter: "S", fill: MAP.chipSchool, ink: Color3.fromRGB(255, 255, 255), label: "School" },
		{ kind: "bank", letter: "B", fill: MAP.chipBank, ink: Color3.fromRGB(32, 24, 4), label: "Bank" },
		{
			kind: "townhall",
			letter: "T",
			fill: MAP.chipTownhall,
			ink: Color3.fromRGB(255, 255, 255),
			label: "Town hall",
		},
		{ kind: "fire", letter: "F", fill: MAP.chipFire, ink: Color3.fromRGB(32, 12, 2), label: "Fire station" },
		{ kind: "police", letter: "P", fill: MAP.chipPolice, ink: Color3.fromRGB(255, 255, 255), label: "Police" },
		{ kind: "college", letter: "C", fill: MAP.chipCollege, ink: Color3.fromRGB(255, 255, 255), label: "College" },
		{ kind: "gas", letter: "G", fill: MAP.chipGas, ink: Color3.fromRGB(255, 255, 255), label: "Gas station" },
	];

/** the map's height for its width: the town's own proportions */
export function mapHeightFor(world: { width: number; height: number }, mapW: number): number {
	return math.floor((mapW * world.height) / world.width + 0.5);
}

/** the colour a building's roof takes on the map: its own (what the player sees from the street), else the map's tone for its kind */
function roofTone(b: MapBuilding): Color3 {
	if (b.roof !== undefined) return mapRoof(b.roof);
	const M = mapPalette();
	if (isCivicType(b.type)) return M.civic;
	return b.type <= 2 ? M.house : M.shop;
}

/** the map being drawn on: map pixels per world unit, and the window of the world it shows (MP-33) */
interface MapPen {
	s: number;
	view: MapRect;
}

/**
 * A frame over the world rect `r`, at least one pixel on each side, cut at the window's edges; nothing when no part of
 * it is in the window
 */
function worldRect(
	parent: Frame,
	name: string,
	pen: MapPen,
	r: MapRect,
	color: Color3,
	z: number,
	transparency?: number,
	shift = 0,
): number {
	const v = pen.view;
	const x0 = math.max(r.x, v.x);
	const y0 = math.max(r.y, v.y);
	const x1 = math.min(r.x + r.w, v.x + v.w);
	const y1 = math.min(r.y + r.h, v.y + v.h);
	if (x1 <= x0 || y1 <= y0) return 0;
	const s = pen.s;
	makeFrame(
		parent,
		name,
		(x0 - v.x) * s + shift,
		(y0 - v.y) * s + shift,
		math.max(1, (x1 - x0) * s),
		math.max(1, (y1 - y0) * s),
		color,
		{
			zIndex: z,
			transparency,
		},
	);
	return 1;
}

/** the shadow a building throws on a flat map, in map pixels: a rank of its height, short -- a relief cue, not a measurement */
function shadowPx(lift: number): number {
	return lift >= TALL_LIFT ? 3 : 2;
}

/** the colour of a lot's yard, the way worldView paints it: a downtown block paved, a park its own grass, the rest grass */
function yardTone(kind: string, zone: string): Color3 {
	const M = mapPalette();
	if (kind === "plaza") return M.plaza;
	if (zone === "commercial") return M.blockCommercial;
	if (kind === "park") return M.park;
	if (zone === "civic") return M.blockCivic;
	return M.blockResidential;
}

function specialTone(kind: string): Color3 {
	const M = mapPalette();
	if (kind === "parking") return M.parking;
	if (kind === "apron") return M.apron;
	if (kind === "playground") return M.playground;
	// a pocket park's planted bed: grass in the paving, and the map says so (owner, 2026-12-10: "no minimapa não é gramado")
	if (kind === "bed") return M.park;
	if (kind === "water") return M.water;
	if (kind === "lawn") return M.lawn;
	return M.waste;
}

/** the layers the full-screen map draws the town into (each a Frame over the whole world, drawn in this order) */
export interface TownLayers {
	ground: Frame;
	/** the shadows of the low buildings, and of the tall ones: the screen moves each layer a little to the lower right */
	shadowShort: Frame;
	shadowTall: Frame;
	roofs: Frame;
	trees: Frame;
}

/** a transparent full-size Frame to draw one layer into: the container's own design space, drawn over its siblings in order */
function layerFrame(parent: Frame, name: string, z: number, mapW: number, mapH: number): Frame {
	const f = new Instance("Frame");
	f.Name = name;
	f.BackgroundTransparency = 1;
	f.BorderSizePixel = 0;
	f.Size = UDim2.fromScale(1, 1);
	f.ZIndex = z;
	setDesign(f, mapW, mapH);
	f.Parent = parent;
	return f;
}

/** the five layers of the map's world container, under `world` (a Frame whose design space is mapW x mapH) */
export function makeTownLayers(world: Frame, mapW: number, mapH: number): TownLayers {
	return {
		ground: layerFrame(world, "Ground", 1, mapW, mapH),
		shadowShort: layerFrame(world, "ShadowShort", 2, mapW, mapH),
		shadowTall: layerFrame(world, "ShadowTall", 3, mapW, mapH),
		roofs: layerFrame(world, "Roofs", 4, mapW, mapH),
		trees: layerFrame(world, "Trees", 5, mapW, mapH),
	};
}

/** where each kind of piece goes, and its ZIndex: the same for the town and for a block of the city added later */
interface Sheets {
	into: Frame;
	mapW: number;
	z0: number;
	detail: boolean;
	layers?: TownLayers;
}

const Z_LOT = 3;
const Z_SPECIAL = 5;
const Z_ROAD = 6;
const Z_SHADOW = 8;
const Z_ROOF = 9;
const Z_TREE = 10;

function penOf(model: MapModel, mapW: number): MapPen {
	return { s: mapW / model.width, view: { x: model.x0, y: model.y0, w: model.width, h: model.height } };
}

function drawLot(at: Sheets, pen: MapPen, lot: Lot): number {
	const M = mapPalette();
	const ground = at.layers?.ground ?? at.into;
	const z = at.z0 + Z_LOT;
	return (
		worldRect(ground, "Lot", pen, lot, M.sidewalk, z) +
		worldRect(ground, "Yard", pen, lot.yard, yardTone(lot.kind, lot.zone), z + 1)
	);
}

function drawRoad(at: Sheets, pen: MapPen, road: Road): number {
	const M = mapPalette();
	const ground = at.layers?.ground ?? at.into;
	const z = at.z0 + Z_ROAD;
	let drawn = worldRect(ground, road.avenue ? "Avenue" : "Street", pen, road, road.avenue ? M.avenue : M.road, z);
	for (const m of road.medians) drawn += worldRect(ground, "Median", pen, m, M.median, z + 1);
	return drawn;
}

/** what the model holds that stands on the ground: the special patches, the buildings over their shadows, the trees */
function drawContents(at: Sheets, pen: MapPen, model: MapModel): number {
	const M = mapPalette();
	const ground = at.layers?.ground ?? at.into;
	const s = pen.s;
	let drawn = 0;
	for (const sp of model.specials) {
		drawn += worldRect(ground, "Ground", pen, sp, specialTone(sp.kind), at.z0 + Z_SPECIAL);
	}
	if (at.detail) {
		for (const bld of model.buildings) {
			const tall = bld.lift >= TALL_LIFT;
			const host = at.layers === undefined ? at.into : tall ? at.layers.shadowTall : at.layers.shadowShort;
			const d = at.layers === undefined ? shadowPx(bld.lift) : 0;
			for (const p of bld.parts) drawn += worldRect(host, "Shadow", pen, p, M.shadow, at.z0 + Z_SHADOW, 0.55, d);
		}
	}
	const roofs = at.layers?.roofs ?? at.into;
	for (const bld of model.buildings) {
		const tone = roofTone(bld);
		for (const p of bld.parts) drawn += worldRect(roofs, "Roof", pen, p, tone, at.z0 + Z_ROOF);
	}
	if (at.detail) {
		const trees = at.layers?.trees ?? at.into;
		// a crown is 84 to 200 world units across (shared/data/trees.ts): its own size on the map, never under 2 px
		const d = math.max(2, TREE_CROWN * s);
		for (const tr of model.trees) {
			const x = (tr.x - pen.view.x) * s - d / 2;
			const y = (tr.y - pen.view.y) * s - d / 2;
			makeFrame(trees, "Tree", x, y, d, d, M.tree, { zIndex: at.z0 + Z_TREE });
			drawn++;
		}
	}
	return drawn;
}

/**
 * Draws the town into `into` (a frame of `mapW` x `mapH` design units), back to front, from the SAME data the game draws it
 * from: the forest of the border, the blocks (sidewalk, then the yard in the colour worldView paints it), the parking lots,
 * forecourts, school yards and bare earth of the lots, the streets and the avenues' medians, then every building FOOTPRINT
 * (an L stays an L) in its own roof colour over the short shadow it throws to the lower right, and last every tree.
 * `detail` false (the Graphics setting on Low, a phone) leaves out the trees and the shadows: a third of the Frames.
 * With `layers` the pieces go into their own layers and the shadows are NOT shifted (the screen shifts the layer);
 * without, everything goes flat into `into` and a shadow carries its own shift. Exported for the Node renders
 * (tools/render-worldmap.mjs, compare-worldmap.mjs) and `npm run test:worldmap`; the full-screen map is its other caller.
 *
 * With the city going on round the town (MP-33), `model` may be a window of it: `streets` are the city's streets in the
 * window (the town's own are read off `world`), and its blocks' contents are added as they are laid (`drawCityBlock`).
 */
export function drawTown(
	into: Frame,
	world: WorldData,
	model: MapModel,
	mapW: number,
	mapH: number,
	z0: number,
	detail = true,
	layers?: TownLayers,
	streets: Array<Road> = [],
): number {
	const at: Sheets = { into, mapW, z0, detail, layers };
	const pen = penOf(model, mapW);
	// the town in the season drawn (TEM-06): under snow at Christmas
	const M = mapPalette();
	const ground = layers?.ground ?? into;
	let drawn = 0;
	makeFrame(ground, "Sea", 0, 0, mapW, mapH, M.sea, { zIndex: z0 });
	makeFrame(ground, "Forest", 0, 0, mapW, mapH, M.forest, { zIndex: z0 + 1 });
	// the town has no edge (MP-33): the city goes on off the map; a hand-made world keeps its border of forest
	const b = world.sprawl !== undefined ? 0 : TOWN.BORDER * pen.s;
	makeFrame(ground, "ForestEdge", b - 2, b - 2, mapW - b * 2 + 4, mapH - b * 2 + 4, M.forestEdge, {
		zIndex: z0 + 1,
	});
	makeFrame(ground, "Land", b, b, mapW - b * 2, mapH - b * 2, M.blockResidential, { zIndex: z0 + 2 });
	drawn += 4;
	// the town's own lots and streets: a city block's are drawn with the block
	for (const lot of world.lots) if (onMap(world, lot)) drawn += drawLot(at, pen, lot);
	for (const road of world.roads) if (onMap(world, road)) drawn += drawRoad(at, pen, road);
	for (const road of streets) drawn += drawRoad(at, pen, road);
	return drawn + drawContents(at, pen, model);
}

/**
 * One block of the city added to a map already drawn: `added` is the model of that block alone (`addCityBlock`), on the
 * same window
 */
export function drawCityBlock(
	into: Frame,
	lot: Lot,
	added: MapModel,
	mapW: number,
	z0: number,
	detail: boolean,
	layers?: TownLayers,
): number {
	const at: Sheets = { into, mapW, z0, detail, layers };
	const pen = penOf(added, mapW);
	return drawLot(at, pen, lot) + drawContents(at, pen, added);
}
