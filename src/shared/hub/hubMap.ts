/*
 * The lobby: the town square the survivors of a public server meet in (docs/DESIGN_RULES.md HUB-01..HUB-05; the owner,
 * 2026-12-27: "um lobby (mapa) ... em 2D no lugar do mapa atual da cidade", the first step towards a dungeon game).
 *
 * PURE LAYOUT, shared by the server (which only needs where the pads are) and the client (which walks and draws it).
 * One fixed, hand-made square for every server: no seed, no generator, nothing on the wire. The season (TEM-01) only
 * changes what is DRAWN: every solid is the same at Christmas (TEM-02), so a piece that exists in one season only has
 * no solid of its own, and the square's centrepiece is one footprint drawn as a fountain or as the Christmas tree.
 *
 * Units are the world's (1 texel = 4 u, ART-02); a prop's (x, y) is the middle of its FOOT (bottom centre), the way it
 * stands on the ground, and `solid` is the footprint under it.
 */

export const HUB_W = 2560;
export const HUB_H = 2176;
/** the cliffs round the square: the sides and the foot */
export const HUB_WALL = 160;
/** the cliff at the top, the one the gates are cut into */
export const HUB_TOP = 256;

export interface HubRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** what stands in the square; each is one cell of the hub's atlas (tools/hub-art.mjs) or, without it, a flat shape */
export type HubPiece =
	| "greatGate"
	| "gateSewer"
	| "gateMine"
	| "stall"
	| "tailor"
	| "board"
	| "trophy"
	| "forge"
	| "dummy"
	| "news"
	| "trunkA"
	| "trunkB"
	| "barrel"
	| "crates"
	| "lantern"
	| "banner"
	| "fountain"
	| "xmasTree"
	| "gifts"
	| "candyCane"
	| "snowPile"
	| "flowers"
	| "bench"
	| "exitArch";

export interface HubProp {
	piece: HubPiece;
	x: number;
	y: number;
	/** drawn in this season only (never with a solid) */
	season?: "normal" | "christmas";
	/** footprint `w` x `h` u, centred on x and ending at y */
	solidW?: number;
	solidH?: number;
}

/** what E (or a tap) does at a spot of the square */
export type HubAction =
	"gate" | "shop" | "wardrobe" | "leaderboard" | "hall" | "forge" | "training" | "news" | "sewer" | "mine";

export interface HubStation {
	action: HubAction;
	/** where a survivor stands to use it, and how near counts */
	x: number;
	y: number;
	r: number;
	/** the name over it (English; translated on screen) */
	name: string;
	/** where that name is drawn */
	signX: number;
	signY: number;
	/** not built yet: the sign says so and E only says it */
	soon?: boolean;
}

export interface HubNpc {
	name: string;
	x: number;
	y: number;
	/** the outfit drawn on them (OutfitLook) in the normal season and at Christmas */
	outfit: number;
	xmasOutfit: number;
	/** facing, radians (PI / 2 = towards the bottom of the screen) */
	angle: number;
}

/** a party pad: up to four stand on it and leave together (HUB-03) */
export interface HubPad extends HubRect {
	id: number;
}

export const HUB_PADS: ReadonlyArray<HubPad> = [
	{ id: 1, x: 800, y: 512, w: 272, h: 208 },
	{ id: 2, x: 800, y: 784, w: 272, h: 208 },
	{ id: 3, x: 1488, y: 512, w: 272, h: 208 },
	{ id: 4, x: 1488, y: 784, w: 272, h: 208 },
];

/** where a survivor arrives: just below the centrepiece */
export const HUB_SPAWN_X = 1280;
export const HUB_SPAWN_Y = 1520;
/** how fast a survivor walks the square (world units / s): a little brisker than the city's run */
export const HUB_SPEED = 260;
/** the centre of the round plaza */
export const PLAZA_X = 1280;
export const PLAZA_Y = 1312;
export const PLAZA_R = 352;

/** the cobbled roads (drawn over the ground, under the plaza) */
export const HUB_ROADS: ReadonlyArray<HubRect> = [
	// the avenue from the great gate down to the plaza
	{ x: 1136, y: 448, w: 288, h: 576 },
	// west and east, past the stalls
	{ x: 352, y: 1232, w: 608, h: 160 },
	{ x: 1600, y: 1232, w: 608, h: 160 },
	// south, to the way in
	{ x: 1184, y: 1600, w: 192, h: 416 },
	// the walks to the gates beside the great one
	{ x: 400, y: 448, w: 160, h: 800 },
	{ x: 2000, y: 448, w: 160, h: 800 },
];

export const HUB_PROPS: ReadonlyArray<HubProp> = [
	// ---- the gates, cut into the top cliff
	{ piece: "greatGate", x: 1280, y: 448 },
	{ piece: "gateSewer", x: 480, y: 432 },
	{ piece: "gateMine", x: 2080, y: 432 },
	// ---- the two old trunks that frame the great gate
	{ piece: "trunkA", x: 816, y: 448, solidW: 144, solidH: 96 },
	{ piece: "trunkB", x: 1744, y: 448, solidW: 144, solidH: 96 },
	// ---- the centrepiece: a fountain, or the town's tree at Christmas
	{ piece: "fountain", x: 1280, y: 1392, season: "normal" },
	{ piece: "xmasTree", x: 1280, y: 1392, season: "christmas" },
	// ---- the stalls and stations
	{ piece: "stall", x: 528, y: 1184, solidW: 272, solidH: 96 },
	{ piece: "tailor", x: 528, y: 1600, solidW: 240, solidH: 96 },
	{ piece: "board", x: 2032, y: 1184, solidW: 176, solidH: 48 },
	{ piece: "trophy", x: 2032, y: 1600, solidW: 176, solidH: 80 },
	{ piece: "forge", x: 2000, y: 1936, solidW: 240, solidH: 96 },
	{ piece: "news", x: 1568, y: 1888, solidW: 128, solidH: 48 },
	{ piece: "dummy", x: 448, y: 1888, solidW: 40, solidH: 32 },
	{ piece: "dummy", x: 560, y: 1920, solidW: 40, solidH: 32 },
	{ piece: "dummy", x: 672, y: 1888, solidW: 40, solidH: 32 },
	// ---- props
	{ piece: "barrel", x: 704, y: 1168, solidW: 56, solidH: 40 },
	{ piece: "barrel", x: 748, y: 1192, solidW: 56, solidH: 40 },
	{ piece: "crates", x: 336, y: 1168, solidW: 88, solidH: 56 },
	{ piece: "crates", x: 2200, y: 1936, solidW: 88, solidH: 56 },
	{ piece: "barrel", x: 1832, y: 1928, solidW: 56, solidH: 40 },
	{ piece: "bench", x: 920, y: 1600, solidW: 112, solidH: 32 },
	{ piece: "bench", x: 1640, y: 1600, solidW: 112, solidH: 32 },
	{ piece: "lantern", x: 1108, y: 620, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1452, y: 620, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1108, y: 940, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1452, y: 940, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 920, y: 1216, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1640, y: 1216, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1152, y: 1840, solidW: 24, solidH: 16 },
	{ piece: "lantern", x: 1408, y: 1840, solidW: 24, solidH: 16 },
	{ piece: "banner", x: 1016, y: 448 },
	{ piece: "banner", x: 1544, y: 448 },
	{ piece: "exitArch", x: 1280, y: 2016 },
	// ---- the season's own
	{ piece: "gifts", x: 1168, y: 1424, season: "christmas" },
	{ piece: "gifts", x: 1400, y: 1412, season: "christmas" },
	{ piece: "gifts", x: 736, y: 1176, season: "christmas" },
	{ piece: "candyCane", x: 1128, y: 776, season: "christmas" },
	{ piece: "candyCane", x: 1432, y: 776, season: "christmas" },
	{ piece: "candyCane", x: 1168, y: 1712, season: "christmas" },
	{ piece: "candyCane", x: 1392, y: 1712, season: "christmas" },
	{ piece: "snowPile", x: 248, y: 704, season: "christmas" },
	{ piece: "snowPile", x: 2312, y: 752, season: "christmas" },
	{ piece: "snowPile", x: 920, y: 1928, season: "christmas" },
	{ piece: "snowPile", x: 1752, y: 2000, season: "christmas" },
	{ piece: "flowers", x: 296, y: 720, season: "normal" },
	{ piece: "flowers", x: 2280, y: 760, season: "normal" },
	{ piece: "flowers", x: 872, y: 1928, season: "normal" },
	{ piece: "flowers", x: 1744, y: 1992, season: "normal" },
];

export const HUB_STATIONS: ReadonlyArray<HubStation> = [
	{ action: "gate", x: 1280, y: 488, r: 112, name: "The Last Town", signX: 1280, signY: 96 },
	{ action: "shop", x: 528, y: 1240, r: 128, name: "Cida's Supplies", signX: 528, signY: 952 },
	{ action: "wardrobe", x: 528, y: 1656, r: 128, name: "Nonato the Tailor", signX: 528, signY: 1400 },
	{ action: "leaderboard", x: 2032, y: 1232, r: 120, name: "Leaderboard", signX: 2032, signY: 1000 },
	{ action: "hall", x: 2032, y: 1656, r: 120, name: "Hall of Fame", signX: 2032, signY: 1396 },
	{ action: "forge", x: 2000, y: 1992, r: 112, name: "Bira's Forge", signX: 2000, signY: 1744, soon: true },
	{ action: "training", x: 560, y: 1968, r: 144, name: "Training Yard", signX: 560, signY: 1752 },
	{ action: "news", x: 1568, y: 1936, r: 96, name: "Town News", signX: 1568, signY: 1744 },
	{ action: "sewer", x: 480, y: 488, r: 96, name: "Sewers", signX: 480, signY: 176, soon: true },
	{ action: "mine", x: 2080, y: 488, r: 96, name: "Old Mine", signX: 2080, signY: 176, soon: true },
];

export const HUB_NPCS: ReadonlyArray<HubNpc> = [
	{ name: "Cida", x: 648, y: 1232, outfit: 15, xmasOutfit: 23, angle: 2.0 },
	{ name: "Nonato", x: 656, y: 1632, outfit: 20, xmasOutfit: 22, angle: 2.2 },
	{ name: "Zefa", x: 1896, y: 1232, outfit: 14, xmasOutfit: 23, angle: 1.0 },
	{ name: "Bira", x: 1840, y: 1960, outfit: 7, xmasOutfit: 7, angle: 0.9 },
	{ name: "Tonho", x: 792, y: 1960, outfit: 21, xmasOutfit: 1, angle: 2.6 },
];

/** every solid of the square: the cliffs, the footprints of what stands in it, and the centrepiece */
export function hubSolids(): Array<HubRect> {
	const out: Array<HubRect> = [
		{ x: 0, y: 0, w: HUB_W, h: HUB_TOP },
		{ x: 0, y: 0, w: HUB_WALL, h: HUB_H },
		{ x: HUB_W - HUB_WALL, y: 0, w: HUB_WALL, h: HUB_H },
		{ x: 0, y: HUB_H - HUB_WALL, w: HUB_W, h: HUB_WALL },
		// the great gate's two pillars and the ones of the smaller gates: the openings between them are walked up to
		{ x: 1024, y: 256, w: 112, h: 176 },
		{ x: 1424, y: 256, w: 112, h: 176 },
		{ x: 336, y: 256, w: 64, h: 168 },
		{ x: 560, y: 256, w: 64, h: 168 },
		{ x: 1936, y: 256, w: 64, h: 168 },
		{ x: 2160, y: 256, w: 64, h: 168 },
		// the centrepiece's basin / planter, the same in both seasons
		{ x: 1152, y: 1248, w: 256, h: 144 },
	];
	for (const p of HUB_PROPS) {
		if (p.solidW === undefined || p.solidH === undefined) continue;
		out.push({ x: p.x - p.solidW / 2, y: p.y - p.solidH, w: p.solidW, h: p.solidH });
	}
	return out;
}

/** is (x, y) on pad `p` (the whole stone, so a body at its edge is on it) */
export function onPad(p: HubPad, x: number, y: number): boolean {
	return x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h;
}

/** the pad under (x, y), or 0 */
export function padAt(x: number, y: number): number {
	for (const p of HUB_PADS) if (onPad(p, x, y)) return p.id;
	return 0;
}

/** the station a survivor at (x, y) can use: the nearest one in reach */
export function stationAt(x: number, y: number): HubStation | undefined {
	let best: HubStation | undefined;
	let bestD = math.huge;
	for (const s of HUB_STATIONS) {
		const dx = x - s.x;
		const dy = y - s.y;
		const d = dx * dx + dy * dy;
		if (d <= s.r * s.r && d < bestD) {
			best = s;
			bestD = d;
		}
	}
	return best;
}
