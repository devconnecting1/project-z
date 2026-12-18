/*
 * What a window looks like from above on each kind of building (DESIGN_RULES EDI-26; owner 2026-12-17: "as janelas
 * conforme cada construção específica e que faça sentido"). The window itself -- where it is, its size, its glass that
 * breaks, the way the horde climbs in -- is the same solid on every building (EDI-10, EDI-18, shared/game/interiors.ts
 * WINDOW_W); only its drawing changes, so a survivor still reads every window as a way in, and the building says what it
 * is a second time, after its roof colour and its sign (EDI-03):
 *
 * - home: the painted white frame, a stone sill, one mullion, a curtain now and then (the window as it always was);
 * - shop front: a dark aluminium frame flush with the pavement (no sill), lighter glass, the shop's goods behind it;
 * - civic stone (the bank, the town hall): a wide limestone surround and sill, two mullions -- a tall three-light window;
 * - institution (the school, the hospital, the college, the offices): a grey metal ribbon frame, blinds behind the glass;
 * - secure (the police, the gun shop, the pawn shop): bars across the glass, a steel frame;
 * - works (the fire station, the auto repair shop): a steel frame and wired glass, frosted, its grid showing.
 *
 * Every style keeps the glass dark and its broken state as it was (the teeth, the dark room: EDI-18), so a broken pane
 * reads the same on every building. Pure data and colours: no Instances.
 */
import { COLORS } from "shared/engine/colors";

const WHITE = Color3.fromRGB(255, 255, 255);
const BLACK = Color3.fromRGB(0, 0, 0);

export type WindowKind = "home" | "shopfront" | "stone" | "institution" | "secure" | "works";

export interface WindowStyle {
	kind: WindowKind;
	/** the frame round the glass */
	frame: Color3;
	/** the sill on the ground outside, or none (a shop front stands on the pavement) */
	sill?: Color3;
	/** how far the sill reaches past each jamb, in texels (a stone surround is wider) */
	sillOver: number;
	/** mullions across the glass: 1 (two lights) or 2 (three) */
	mullions: number;
	/** the glass: the room behind, and the sky on the outer texel */
	deep: Color3;
	sky: Color3;
	/** what may hang behind an intact pane, now and then */
	behind: "curtain" | "blinds" | "goods" | "none";
	/** bars across the glass (secure), a wire grid in it (works) */
	bars: boolean;
	wired: boolean;
}

const PANE_DEEP = COLORS.carGlass.Lerp(COLORS.glassCold, 0.18);
const PANE_SKY = COLORS.carGlass.Lerp(COLORS.glassCold, 0.55);

const HOME: WindowStyle = {
	kind: "home",
	frame: COLORS.windowFrame,
	sill: COLORS.windowFrame.Lerp(COLORS.curb, 0.35),
	sillOver: 1,
	mullions: 1,
	deep: PANE_DEEP,
	sky: PANE_SKY,
	behind: "curtain",
	bars: false,
	wired: false,
};

/** brushed aluminium, silver: the shop fronts of a real high street (light, so it reads on a dark roof: EDI-10) */
const ALU = Color3.fromRGB(184, 190, 198);
const SHOPFRONT: WindowStyle = {
	kind: "shopfront",
	frame: ALU,
	sillOver: 0,
	mullions: 1,
	deep: COLORS.carGlass.Lerp(COLORS.glassCold, 0.3),
	sky: COLORS.carGlass.Lerp(COLORS.glassCold, 0.7),
	behind: "goods",
	bars: false,
	wired: false,
};

/** limestone: the bank's and the town hall's dressed stone */
const LIMESTONE = Color3.fromRGB(214, 204, 178);
const STONE: WindowStyle = {
	kind: "stone",
	frame: LIMESTONE,
	sill: LIMESTONE.Lerp(BLACK, 0.12),
	sillOver: 2,
	mullions: 2,
	deep: PANE_DEEP,
	sky: PANE_SKY,
	behind: "blinds",
	bars: false,
	wired: false,
};

/** the pale grey powder-coated metal of a school's or a hospital's windows */
const METAL = Color3.fromRGB(196, 202, 206);
const INSTITUTION: WindowStyle = {
	kind: "institution",
	frame: METAL,
	sill: METAL.Lerp(COLORS.curb, 0.5),
	sillOver: 0,
	mullions: 1,
	deep: COLORS.carGlass.Lerp(COLORS.glassCold, 0.24),
	sky: COLORS.carGlass.Lerp(COLORS.glassCold, 0.62),
	behind: "blinds",
	bars: false,
	wired: false,
};

/** dark steel: bars and the frame they are set in */
const STEEL = Color3.fromRGB(58, 60, 64);
const SECURE: WindowStyle = {
	kind: "secure",
	frame: Color3.fromRGB(198, 200, 202),
	sill: COLORS.windowFrame.Lerp(COLORS.curb, 0.5),
	sillOver: 1,
	mullions: 1,
	deep: PANE_DEEP,
	sky: PANE_SKY,
	behind: "none",
	bars: true,
	wired: false,
};

const WORKS: WindowStyle = {
	kind: "works",
	frame: Color3.fromRGB(176, 180, 184),
	sill: COLORS.curb,
	sillOver: 0,
	mullions: 1,
	// frosted wired glass: paler, the room barely seen
	deep: COLORS.carGlass.Lerp(COLORS.glassCold, 0.5),
	sky: COLORS.glassCold.Lerp(WHITE, 0.25),
	behind: "none",
	bars: false,
	wired: true,
};

/** the window style of building type `bt` (shared/game/mapModel.ts names them: 3 school, 4 hospital, 22 bank...) */
export function windowStyle(bt: number): WindowStyle {
	// homes, and the college's dorm (15): a room someone lives in
	if (bt === 1 || bt === 2 || bt === 15) return HOME;
	// the bank and the town hall
	if (bt === 22 || bt === 23) return STONE;
	// the police station, the gun shop, the pawn shop
	if (bt === 25 || bt === 9 || bt === 20) return SECURE;
	// the fire station, the auto repair shop
	if (bt === 24 || bt === 17) return WORKS;
	// the school, the hospital, the campus (lectures, library, labs), the offices
	if (bt === 3 || bt === 4 || bt === 12 || bt === 13 || bt === 14 || bt === 26) return INSTITUTION;
	// the shops and the gas station's shop
	return SHOPFRONT;
}

/** the goods seen behind a shop front's glass: a shelf's colours, picked per window */
export const SHOP_GOODS: ReadonlyArray<Color3> = [
	COLORS.goodsC.Lerp(BLACK, 0.2),
	COLORS.rug.Lerp(BLACK, 0.15),
	COLORS.glassCold.Lerp(COLORS.furnWood, 0.5),
];
/** blinds: pale slats behind the glass */
export const BLINDS = COLORS.windowFrame.Lerp(COLORS.glassCold, 0.25);
/** the bars of a secure window */
export const BARS = STEEL;
