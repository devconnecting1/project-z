/*
 * A town's locked door (docs/DESIGN_RULES.md EDI-35), drawn in its building's own door (the owner, 2026-12-21: the
 * locked door "na cor da casa", like the fallen one). A house's front door in its paint (the four of entrance-art's
 * painted leaves), its back door in its planks' paint, a shop's glass in an aluminium frame, a school's steel, the town
 * hall's oak, the bank's dark glass, the gun shop's grille: the same material the doorway's art gives that building,
 * so a shut door reads as THAT door, and a forced house door lies on the step in the same paint (entranceArt `forced`).
 *
 * Seen from above it is a thin slab across the gap: the outline, a lit top edge, the face (a painted door's two
 * panel grooves, a glass door's mullion, a grille's bars) with its handle, and the shaded edge. Drawn as flat texels of
 * MACHINE_TEXEL, in runs, like a build without its texture: no asset to upload, nothing allocated per frame but the
 * renderer's pooled rects.
 */
import { MACHINE_TEXEL } from "shared/data/machineArt";

/** a door's face, five texels across the doorway: the outline, the lit edge, the face, the shaded edge, the outline */
const PANEL = [
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
	"kLLLLLLLLLLLLLLLLLLLLLLLLLLk",
	"kBBBBBBBBGBBBBBBBBGBBBBYYBBk",
	"kDDDDDDDDDDDDDDDDDDDDDDDDDDk",
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];
const GLASS = [
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
	"kLLLLLLLLLLLLLLLLLLLLLLLLLLk",
	"kLBBBBBBBBBBBLLBBBBBBBBBBBLk",
	"kLLLLLLLLLLLYLLYLLLLLLLLLLLk",
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];
const STEEL = [
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
	"kLLLLLLLLLLLLLLLLLLLLLLLLLLk",
	"kBBBBBBBBBBBBGBBBBBBBBBYYYBk",
	"kDDDDDDDDDDDDDDDDDDDDDDDDDDk",
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];
const BARS = [
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
	"kLLLLLLLLLLLLLLLLLLLLLLLLLLk",
	"kBGBGBGBGBGBGBGBGBGBGBGBGBBk",
	"kDDDDDDDDDDDDDDDDDDDDDDDDDDk",
	"kkkkkkkkkkkkkkkkkkkkkkkkkkkk",
];
const COLS = 28;
const ROWS = 5;

const INK = Color3.fromRGB(26, 24, 28);
const BRASS = Color3.fromRGB(178, 148, 80);
const CHROME = Color3.fromRGB(224, 228, 234);
/** entrance-art's painted leaves, in its order: the four front-door paints, then the back door's two (tools/entrance-art.mjs) */
const PAINTS = [
	Color3.fromRGB(220, 216, 204),
	Color3.fromRGB(62, 100, 74),
	Color3.fromRGB(56, 68, 104),
	Color3.fromRGB(114, 52, 46),
	Color3.fromRGB(66, 112, 116),
	Color3.fromRGB(206, 196, 164),
];
const ALU = Color3.fromRGB(172, 176, 180);
const GLASS_DARK = Color3.fromRGB(70, 84, 94);
const STEEL_SCHOOL = Color3.fromRGB(98, 118, 106);
const STEEL_CAMPUS = Color3.fromRGB(128, 50, 68);
const STEEL_GREY = Color3.fromRGB(124, 128, 132);
const IRON = Color3.fromRGB(58, 60, 66);
const OAK = Color3.fromRGB(116, 80, 48);
const BANK_GLASS = Color3.fromRGB(36, 38, 44);

const WHITE = new Color3(1, 1, 1);
const BLACK = new Color3(0, 0, 0);

/** one run of texels of one colour along a row */
export interface DoorRun {
	row: number;
	col: number;
	len: number;
	color: Color3;
}

function shades(base: Color3, handle: Color3): Record<string, Color3> {
	return {
		k: INK,
		L: base.Lerp(WHITE, 0.3),
		B: base,
		D: base.Lerp(BLACK, 0.35),
		G: base.Lerp(BLACK, 0.5),
		Y: handle,
	};
}

function runsOf(rows: Array<string>, palette: Record<string, Color3>): Array<DoorRun> {
	const out = new Array<DoorRun>();
	for (let row = 0; row < ROWS; row++) {
		const line = rows[row];
		let col = 0;
		while (col < COLS) {
			const ch = line.sub(col + 1, col + 1);
			let len = 1;
			while (col + len < COLS && line.sub(col + len + 1, col + len + 1) === ch) len++;
			out.push({ row, col, len, color: palette[ch] ?? INK });
			col += len;
		}
	}
	return out;
}

const cache = new Map<string, Array<DoorRun>>();

/** the runs of a locked door of leaf `kind` and `look` (client/view/entrances.ts `lockedDoorLook`), built once each */
export function townDoorRuns(kind: string, look: number): Array<DoorRun> {
	const key = `${kind}:${look}`;
	const known = cache.get(key);
	if (known !== undefined) return known;
	let runs: Array<DoorRun>;
	if (kind === "wood" || kind === "plank") {
		runs = runsOf(PANEL, shades(PAINTS[math.clamp(look, 0, PAINTS.size() - 1)], BRASS));
	} else if (kind === "glass" || kind === "gas") {
		runs = runsOf(GLASS, { k: INK, L: ALU, B: GLASS_DARK, Y: CHROME });
	} else if (kind === "dark") {
		runs = runsOf(GLASS, { k: INK, L: BRASS, B: BANK_GLASS, Y: BRASS.Lerp(WHITE, 0.3) });
	} else if (kind === "steel") {
		runs = runsOf(STEEL, shades(look === 1 ? STEEL_CAMPUS : STEEL_SCHOOL, CHROME));
	} else if (kind === "oak") {
		runs = runsOf(PANEL, shades(OAK, BRASS));
	} else if (kind === "grille") {
		runs = runsOf(BARS, shades(IRON, CHROME));
	} else {
		// a police wired-glass door, a service door, a bay with no leaf of its own: a grey steel shutter
		runs = runsOf(BARS, shades(STEEL_GREY, CHROME));
	}
	cache.set(key, runs);
	return runs;
}

/** how many texels across and along a door's face (the tests) */
export const TOWN_DOOR_GRID = { cols: COLS, rows: ROWS, texel: MACHINE_TEXEL };
