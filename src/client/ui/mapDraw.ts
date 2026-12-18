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
import { MapBuilding, MapLandmarkKind, MapModel, MapRect, isCivicType } from "shared/game/mapModel";
import { WorldData } from "shared/game/world";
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

/** a frame over the world rect (x, y, w, h) at `s` map pixels per world unit, at least one pixel on each side */
function worldRect(
	parent: Frame,
	name: string,
	s: number,
	r: MapRect,
	color: Color3,
	z: number,
	transparency?: number,
	shift = 0,
): Frame {
	return makeFrame(
		parent,
		name,
		r.x * s + shift,
		r.y * s + shift,
		math.max(1, r.w * s),
		math.max(1, r.h * s),
		color,
		{
			zIndex: z,
			transparency,
		},
	);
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

/**
 * Draws the town into `into` (a frame of `mapW` x `mapH` design units), back to front, from the SAME data the game draws it
 * from: the forest of the border, the blocks (sidewalk, then the yard in the colour worldView paints it), the parking lots,
 * forecourts, school yards and bare earth of the lots, the streets and the avenues' medians, then every building FOOTPRINT
 * (an L stays an L) in its own roof colour over the short shadow it throws to the lower right, and last every tree.
 * `detail` false (the Graphics setting on Low, a phone) leaves out the trees and the shadows: a third of the Frames.
 * With `layers` the pieces go into their own layers and the shadows are NOT shifted (the screen shifts the layer);
 * without, everything goes flat into `into` and a shadow carries its own shift. Exported for the Node renders
 * (tools/render-worldmap.mjs, compare-worldmap.mjs) and `npm run test:worldmap`; the full-screen map is its other caller.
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
): number {
	const s = mapW / world.width;
	// the town in the season drawn (TEM-06): under snow at Christmas
	const M = mapPalette();
	const ground = layers?.ground ?? into;
	let z = z0;
	let drawn = 0;
	makeFrame(ground, "Sea", 0, 0, mapW, mapH, M.sea, { zIndex: z });
	makeFrame(ground, "Forest", 0, 0, mapW, mapH, M.forest, { zIndex: z + 1 });
	const b = TOWN.BORDER * s;
	makeFrame(ground, "ForestEdge", b - 2, b - 2, mapW - b * 2 + 4, mapH - b * 2 + 4, M.forestEdge, {
		zIndex: z + 1,
	});
	makeFrame(ground, "Land", b, b, mapW - b * 2, mapH - b * 2, M.blockResidential, { zIndex: z + 2 });
	z += 3;
	drawn += 4;
	for (const lot of world.lots) {
		worldRect(ground, "Lot", s, lot, M.sidewalk, z);
		worldRect(ground, "Yard", s, lot.yard, yardTone(lot.kind, lot.zone), z + 1);
		drawn += 2;
	}
	z += 2;
	for (const sp of model.specials) {
		worldRect(ground, "Ground", s, sp, specialTone(sp.kind), z);
		drawn++;
	}
	z += 1;
	for (const road of world.roads) {
		worldRect(ground, road.avenue ? "Avenue" : "Street", s, road, road.avenue ? M.avenue : M.road, z);
		drawn++;
		for (const m of road.medians) {
			worldRect(ground, "Median", s, m, M.median, z + 1);
			drawn++;
		}
	}
	z += 2;
	if (detail) {
		for (const bld of model.buildings) {
			const tall = bld.lift >= TALL_LIFT;
			const host = layers === undefined ? into : tall ? layers.shadowTall : layers.shadowShort;
			const d = layers === undefined ? shadowPx(bld.lift) : 0;
			for (const p of bld.parts) {
				worldRect(host, "Shadow", s, p, M.shadow, z, 0.55, d);
				drawn++;
			}
		}
	}
	z += 1;
	const roofs = layers?.roofs ?? into;
	for (const bld of model.buildings) {
		const tone = roofTone(bld);
		for (const p of bld.parts) {
			worldRect(roofs, "Roof", s, p, tone, z);
			drawn++;
		}
	}
	z += 1;
	if (detail) {
		const trees = layers?.trees ?? into;
		// a crown is 84 to 200 world units across (shared/data/trees.ts): its own size on the map, never under 2 px
		const d = math.max(2, TREE_CROWN * s);
		for (const tr of model.trees) {
			makeFrame(trees, "Tree", tr.x * s - d / 2, tr.y * s - d / 2, d, d, M.tree, { zIndex: z });
			drawn++;
		}
	}
	return drawn;
}
