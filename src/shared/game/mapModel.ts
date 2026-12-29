/*
 * What the maps show of a town (docs/DESIGN_RULES.md UI-15): the buildings with the height their shadow is drawn
 * from, the landmarks that get a chip, and the districts' names. A pure function of the generated `WorldData`
 * (never of a body, a zombie or a loot spill: MP-07 -- the map shows what the survivor already knows, the streets and
 * the buildings, and where the civic buildings stand, which a sign on every roof tells anyway, ART-07), so the world map
 * (client/ui/worldMap.ts) and the HUD's minimap (client/ui/hudNav.ts) draw the same town, and `npm run test:worldmap`
 * can check it in Node without a screen.
 */
import { Lot, Solid, WorldData } from "./world";

/** the civic buildings the maps name with a chip: the letter on it and the word in the legend are the UI's */
export type MapLandmarkKind = "hospital" | "school" | "bank" | "townhall" | "fire" | "police" | "college" | "gas";

export interface MapRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface MapBuilding {
	x: number;
	y: number;
	w: number;
	h: number;
	type: number;
	/** how tall it reads on the relief: the shadow it throws to the lower right is longer the taller (a rank, not metres) */
	lift: number;
	/**
	 * The footprint as the game has it: the rectangles of `Solid.parts` (an L, a T, a U: EDI-14), never the bounding box
	 * (which covered 14% more ground than the buildings of a town really take); one rectangle when the building is a box.
	 */
	parts: Array<MapRect>;
	/** its roof's colour, the one the player sees from the street (`Solid.roofColor`); undefined: the map's own tone */
	roof: Color3 | undefined;
}

/** what worldView paints on a lot besides its grass, which the maps keep: parking, a forecourt, a school yard, bare earth */
export type MapSpecialKind = "parking" | "apron" | "playground" | "waste" | "bed" | "water" | "lawn";

export interface MapSpecial extends MapRect {
	kind: MapSpecialKind;
}

export interface MapLandmark {
	kind: MapLandmarkKind;
	x: number;
	y: number;
}

export interface MapDistrict {
	/** the name, which is also its lang.ts entry (a proper noun reads the same in every language) */
	name: string;
	/** where its label is centred, in world units */
	x: number;
	y: number;
}

export interface MapModel {
	/** the world point of the map's top-left corner: (0, 0) on the town, else the window round the survivor (MP-33) */
	x0: number;
	y0: number;
	width: number;
	height: number;
	buildings: Array<MapBuilding>;
	landmarks: Array<MapLandmark>;
	districts: Array<MapDistrict>;
	/** every tree of the town, at its trunk (streets, parks, yards: 1,700 and more) */
	trees: Array<MapPoint>;
	specials: Array<MapSpecial>;
}

export interface MapPoint {
	x: number;
	y: number;
}

/** building type -> the landmark it gets, for the types the maps name (shared/game/world.ts: 3 school, 4 hospital...) */
const LANDMARK_OF: Record<number, MapLandmarkKind> = {
	3: "school",
	4: "hospital",
	5: "gas",
	12: "college",
	22: "bank",
	23: "townhall",
	24: "fire",
	25: "police",
};

/** how tall a building type reads: houses low, shops a little taller, the civic buildings and the bank tallest */
const LIFT_OF: Record<number, number> = {
	3: 80,
	4: 96,
	22: 104,
	23: 88,
	24: 72,
	25: 72,
	12: 84,
	13: 64,
	14: 64,
	15: 64,
};
const LIFT_HOUSE = 36;
const LIFT_SHOP = 56;
/** the civic and campus buildings (a school, a hospital, the town hall, the fire station, the bank, the college's four): tinted apart */
const CIVIC_TYPES: ReadonlyArray<number> = [3, 4, 12, 13, 14, 15, 22, 23, 24, 25];

/** how tall a building type reads on the relief (the shadow it throws is this long, times the map's exaggeration) */
export function buildingLift(btype: number): number {
	return LIFT_OF[btype] ?? (btype <= 2 ? LIFT_HOUSE : LIFT_SHOP);
}

/** is this building type a civic one (the maps tint it apart from the houses and the shops) */
export function isCivicType(btype: number): boolean {
	return CIVIC_TYPES.includes(btype);
}

/**
 * The names a town's districts may take (the owner's "the map must make sense": a small North American town, DESIGN_RULES §1;
 * no brand, CON-02; nothing religious, CON-06). Eight of them are dealt to the eight blocks round the centre, a town's own
 * order each (`districtNames`); the centre is Downtown (lang.ts has all of them: a proper noun, translated by nobody).
 */
export const DISTRICT_NAMES: ReadonlyArray<string> = [
	"Maple Heights",
	"Oak Park",
	"Riverside",
	"Cedar Grove",
	"Elm Hollow",
	"Pine Ridge",
	"Lakeview",
	"Hillcrest",
	"Willow Creek",
	"Brookfield",
	"Fairview",
	"Sunset Park",
	"Harbor Row",
	"Birch Hollow",
	"Redwood Flats",
	"Stone Gate",
];
export const DOWNTOWN_NAME = "Downtown";

/**
 * Is it the town's? The maps show the town: the blocks of the city round it (MP-33) are laid and let go as survivors
 * walk, and a map drawn off them would change under them
 */
export function onMap(w: WorldData, r: { x: number; y: number; w: number; h: number }): boolean {
	return r.x >= 0 && r.y >= 0 && r.x + r.w <= w.width && r.y + r.h <= w.height;
}

/** a stable number out of the town's own streets (the same on the server and on every client: it reads the generated roads) */
function townSalt(w: WorldData): number {
	let n = w.width + w.height * 3;
	for (const r of w.roads) if (onMap(w, r)) n += math.floor(r.x) * 7 + math.floor(r.y) * 13;
	return n % 100003;
}

function hash(n: number, salt: number): number {
	const v = math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
	return v - math.floor(v);
}

/** eight different names out of DISTRICT_NAMES, in the town's own order */
export function districtNames(w: WorldData): Array<string> {
	const salt = townSalt(w);
	const used = new Set<number>();
	const out: Array<string> = [];
	for (let k = 0; k < 8; k++) {
		let i = math.floor(hash(k + 1, salt) * DISTRICT_NAMES.size());
		while (used.has(i)) i = (i + 1) % DISTRICT_NAMES.size();
		used.add(i);
		out.push(DISTRICT_NAMES[i]);
	}
	return out;
}

/** where the two avenues cross: the town's centre of gravity, where Downtown is */
export function downtownPoint(w: WorldData): [number, number] {
	let cx = w.width / 2;
	let cy = w.height / 2;
	for (const r of w.roads) {
		if (!r.avenue || !onMap(w, r)) continue;
		if (r.vertical) cx = r.x + r.w / 2;
		else cy = r.y + r.h / 2;
	}
	return [cx, cy];
}

/** is the rect on the map's ground, any part of it? */
export function inMap(model: MapModel, r: MapRect): boolean {
	return (
		r.x < model.x0 + model.width && r.y < model.y0 + model.height && r.x + r.w > model.x0 && r.y + r.h > model.y0
	);
}

/** the building `s` as the map draws it, with its chip when it is a civic one */
function addBuilding(model: MapModel, s: Solid): void {
	if (s.removed === true || s.buildingType === undefined || !inMap(model, s)) return;
	const t = s.buildingType;
	const lift = buildingLift(t);
	const parts: Array<MapRect> = [];
	if (s.parts !== undefined && s.parts.size() > 0) {
		for (const p of s.parts) parts.push({ x: p.x, y: p.y, w: p.w, h: p.h });
	} else {
		parts.push({ x: s.x, y: s.y, w: s.w, h: s.h });
	}
	model.buildings.push({ x: s.x, y: s.y, w: s.w, h: s.h, type: t, lift, parts, roof: s.roofColor });
	const kind = LANDMARK_OF[t];
	const cx = s.x + s.w / 2;
	const cy = s.y + s.h / 2;
	if (
		kind !== undefined &&
		cx >= model.x0 &&
		cy >= model.y0 &&
		cx <= model.x0 + model.width &&
		cy <= model.y0 + model.height
	) {
		model.landmarks.push({ kind, x: cx, y: cy });
	}
}

function addTree(model: MapModel, s: Solid): void {
	if (s.kind !== "tree" || s.removed === true) return;
	const at = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
	if (at.x >= model.x0 && at.y >= model.y0 && at.x <= model.x0 + model.width && at.y <= model.y0 + model.height) {
		model.trees.push(at);
	}
}

/** what a lot holds besides grass */
function addSpecials(model: MapModel, lot: Lot): void {
	for (const g of lot.ground) {
		if (
			(g.kind === "parking" ||
				g.kind === "apron" ||
				g.kind === "playground" ||
				g.kind === "waste" ||
				g.kind === "bed" ||
				g.kind === "water" ||
				g.kind === "lawn") &&
			inMap(model, g)
		) {
			model.specials.push({ kind: g.kind, x: g.x, y: g.y, w: g.w, h: g.h });
		}
	}
}

/**
 * One block of the city round the town (shared/game/sprawl.ts) added to the model: its buildings, chips, trees and
 * ground. Answers the model of just that block, on the same window, to be drawn over what is on the map already.
 */
export function addCityBlock(model: MapModel, lot: Lot, solids: Array<Solid>): MapModel {
	const added: MapModel = {
		x0: model.x0,
		y0: model.y0,
		width: model.width,
		height: model.height,
		buildings: [],
		landmarks: [],
		districts: [],
		trees: [],
		specials: [],
	};
	for (const s of solids) {
		if (s.kind === "building") addBuilding(added, s);
		else addTree(added, s);
	}
	addSpecials(added, lot);
	for (const b of added.buildings) model.buildings.push(b);
	for (const l of added.landmarks) model.landmarks.push(l);
	for (const t of added.trees) model.trees.push(t);
	for (const sp of added.specials) model.specials.push(sp);
	return added;
}

/**
 * The model of the town, or of the window `win` of the endless city round a survivor (MP-33): the town's own part of it
 * is here; the city's blocks are added as they are laid (`addCityBlock`). The window is the town's size.
 */
export function buildMapModel(w: WorldData, win?: MapRect): MapModel {
	const model: MapModel = {
		x0: win?.x ?? 0,
		y0: win?.y ?? 0,
		width: win?.w ?? w.width,
		height: win?.h ?? w.height,
		buildings: [],
		landmarks: [],
		districts: [],
		trees: [],
		specials: [],
	};
	for (const s of w.solids) if (s.kind === "building" && onMap(w, s)) addBuilding(model, s);
	// the districts: Downtown at the avenues' crossing, the other eight on a 3 x 3 grid of the town round it
	const [dx, dy] = downtownPoint(w);
	const names = districtNames(w);
	// Downtown's label stands above the crossing, not on it: the survivor's marker is usually right there
	const districts = model.districts;
	districts.push({ name: DOWNTOWN_NAME, x: dx, y: dy - 1100 });
	let n = 0;
	for (let row = 0; row < 3; row++) {
		for (let col = 0; col < 3; col++) {
			if (row === 1 && col === 1) continue;
			districts.push({ name: names[n], x: ((col + 0.5) * w.width) / 3, y: ((row + 0.5) * w.height) / 3 });
			n++;
		}
	}
	for (const s of w.solids) if (s.kind === "tree" && onMap(w, s)) addTree(model, s);
	for (const lot of w.lots) if (onMap(w, lot)) addSpecials(model, lot);
	return model;
}
