/*
 * What the town's season changes in the drawing (shared/data/theme.ts; docs/DESIGN_RULES.md TEM-01..TEM-04). Every
 * view asks here instead of reading the theme itself, so the Christmas look is one list of swaps:
 *
 *   - the ground's textures: a lawn, a long yard and the forest outside the fence have a snowed-on twin
 *     (tools/gen-world-art.mjs `snow`, `snowLong`, `forestSnow`); a twin with no asset id yet is drawn flat in the
 *     snow's colour, never as the green it replaces (ART-01's fallback, in the season's colour);
 *   - the colours that are not textures: the roof's tint is lifted toward the snow but keeps its hue, so a building's
 *     kind still reads from above (EDI-03); a crown's green is frosted; the flat lawns are snow.
 *
 * In the normal season every function here hands back what it was given.
 *
 * And the season of the town's green (VEG-07, shared/data/theme.ts `townSeason`): every crown's colour in spring,
 * summer, autumn and winter, which crowns stand bare in winter, and what a crown carries -- spring's blossom, a fruit
 * tree's fruit. Summer is the town as it has always been drawn.
 */
import { COLORS } from "shared/engine/colors";
import { isChristmas, Season } from "shared/data/theme";
import {
	FRUIT_APPLE,
	FRUIT_MANGO,
	FRUIT_ORANGE,
	TREE_COLUMN,
	TREE_DEAD,
	TREE_FRUIT,
	TREE_LOBED,
	TREE_PINE,
	TREE_ROUND,
	TREE_SHRUB,
	TREE_SPECIES,
	TREE_WIDE,
	TREE_YOUNG,
	treeFruit,
	treeLosesLeaves,
} from "shared/data/trees";
import type { GroundRect, Solid } from "shared/game/world";
import type { WorldArtName } from "./worldArtAssets";

/** fresh snow on a flat lawn, its lit drift and its shade (the art's own colours, tools/gen-world-art.mjs SNOW*) */
export const SNOW = Color3.fromRGB(226, 232, 238);
export const SNOW_LIT = Color3.fromRGB(244, 247, 250);
export const SNOW_SHADE = Color3.fromRGB(190, 202, 216);
/** the forest outside the fence, snowed on, when its texture is not live */
const FOREST_SNOW = COLORS.borderForest.Lerp(SNOW_SHADE, 0.45);
/** how far a roof's colour goes toward the snow: enough to read as snowed on, little enough to keep EDI-03's hue */
export const ROOF_SNOW = 0.42;
/** how far a crown's green goes toward the frost */
export const LEAF_FROST = 0.34;
const FROST = Color3.fromRGB(214, 226, 230);

/** the texture drawn for `name` in this season (the snowed-on twin at Christmas, else `name` itself) */
export function seasonalArt(name: WorldArtName): WorldArtName {
	if (!isChristmas()) return name;
	if (name === "grass") return "snow";
	if (name === "grassLong") return "snowLong";
	if (name === "forest") return "forestSnow";
	return name;
}

/** a flat lawn's colour (the yard, the park, a verge, a bed) when no texture is drawn */
export function lawnColor(normal: Color3): Color3 {
	return isChristmas() ? SNOW : normal;
}

/** the forest's flat colour when its texture is not live */
export function forestColor(): Color3 {
	return isChristmas() ? FOREST_SNOW : COLORS.borderForest;
}

/** a roof's tint (EDI-03): lifted toward the snow at Christmas, its hue kept */
export function roofColor(normal: Color3): Color3 {
	return isChristmas() ? normal.Lerp(SNOW_LIT, ROOF_SNOW) : normal;
}

/** a crown's green: frosted at Christmas */
export function leafColor(normal: Color3): Color3 {
	return isChristmas() ? normal.Lerp(FROST, LEAF_FROST) : normal;
}

/** a tint laid on a lawn texture (the park's deeper green): none on snow, which a green multiply would dirty */
export function lawnTint(normal: Color3 | undefined): Color3 | undefined {
	return isChristmas() ? undefined : normal;
}

// ------------------------------------------------------------------ the seasons of the green (VEG-07)

/** spring's fresh green: every crown a step toward it (the new leaves are lighter and yellower) */
const SPRING_GREEN = Color3.fromRGB(128, 172, 74);
const SPRING_LEAF = 0.42;
const SPRING_PINE = 0.12;
/**
 * Autumn's colours, muted to sit in the town's palette: gold, orange, rust, an olive turning gold and a green only
 * starting to turn. No vivid red (LEG-02: that is the survivor's blood) and nothing near a zombie's colour (LEG-03): a
 * crown is over the bodies, and see-through when one is under it (VEG-04).
 */
const AUTUMN_GOLD = Color3.fromRGB(196, 160, 60);
const AUTUMN_ORANGE = Color3.fromRGB(194, 116, 46);
const AUTUMN_RUST = Color3.fromRGB(148, 74, 42);
const AUTUMN_OLIVE = Color3.fromRGB(150, 138, 58);
const AUTUMN_TURNING = Color3.fromRGB(112, 128, 52);
/**
 * Each kind turns its own colour, as a street of one species turns together in a real town (a row of maples orange, of
 * oaks rust): the kind's colour, and how far each tree goes toward a neighbour of it on the palette
 */
const AUTUMN_OF: Record<number, [Color3, Color3]> = {
	[TREE_ROUND]: [AUTUMN_ORANGE, AUTUMN_GOLD],
	[TREE_LOBED]: [AUTUMN_RUST, AUTUMN_ORANGE],
	[TREE_WIDE]: [AUTUMN_GOLD, AUTUMN_OLIVE],
	[TREE_COLUMN]: [AUTUMN_GOLD, AUTUMN_TURNING],
	[TREE_YOUNG]: [AUTUMN_OLIVE, AUTUMN_GOLD],
	[TREE_FRUIT]: [AUTUMN_OLIVE, AUTUMN_TURNING],
};
/** how much of its summer green an autumn crown keeps (a dense park's darker crowns stay a little darker) */
const AUTUMN_KEEP = 0.16;
/** winter's bare limbs: the bark's grey-brown (the snow on them is the cell's own light) */
export const BARE_BARK = COLORS.treeTrunk.Lerp(COLORS.treeDead, 0.45);
/** spring's blossom: a cherry's pale pink, an apple's white-pink, an orange's white, a mango's cream */
const BLOOM_PINK = Color3.fromRGB(238, 196, 210);
const BLOOM_APPLE = Color3.fromRGB(244, 222, 228);
const BLOOM_WHITE = Color3.fromRGB(246, 244, 234);
const BLOOM_MANGO = Color3.fromRGB(228, 212, 146);
/**
 * The fruit (VEG-07: drawn only, no item for now): a deep carmine apple (never the survivor's vivid red, LEG-02), an
 * orange, a mango's gold; small (two texels) and in the crown, over the bodies' layer -- never on the ground, where
 * the items lie, so nothing there reads as loot (LEG-01)
 */
const FRUIT_TINT: Record<number, Color3> = {
	[FRUIT_APPLE]: Color3.fromRGB(162, 42, 52),
	[FRUIT_ORANGE]: Color3.fromRGB(226, 136, 38),
	[FRUIT_MANGO]: Color3.fromRGB(212, 176, 60),
};

/** a 0..1 hash of a spot (colour only: the drawing's own, never the simulation's) */
function spot01(x: number, y: number, salt: number): number {
	const v = math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
	return v - math.floor(v);
}

/** does this crown stand bare (VEG-07): a deciduous tree in winter */
export function crownBare(season: Season, species: number, look: number): boolean {
	return season === "winter" && treeLosesLeaves(species, look);
}

/**
 * A crown's colour in its season (VEG-07), from its summer green (`Solid.tint`); a bare crown is the bark (`BARE_BARK`),
 * an evergreen's winter the frost of before. Allocates: call it once per tree (worldView keeps it).
 */
export function crownColor(
	normal: Color3,
	season: Season,
	species: number,
	look: number,
	x: number,
	y: number,
): Color3 {
	if (species === TREE_DEAD) return season === "winter" ? leafColor(normal) : normal;
	if (season === "summer") return normal;
	if (season === "winter") return crownBare(season, species, look) ? BARE_BARK : leafColor(normal);
	if (season === "spring") return normal.Lerp(SPRING_GREEN, species === TREE_PINE ? SPRING_PINE : SPRING_LEAF);
	// autumn: the deciduous turn their kind's colour, the evergreens (a pine, a shrub, an orange, a mango) stay green
	const turns = AUTUMN_OF[species];
	if (turns === undefined || !treeLosesLeaves(species, look) || species === TREE_SHRUB) return normal;
	const own = turns[0].Lerp(turns[1], spot01(x, y, 3) * 0.6);
	return own.Lerp(normal, AUTUMN_KEEP);
}

/**
 * What a crown carries over its leaves in its season (VEG-07): "bloom" (spring's blossom, on a share of the kinds that
 * flower and on every fruit tree), "fruit" (a fruit tree's fruit: an apple in summer and autumn, an orange from summer
 * through winter -- it ripens in the cold -- a mango in summer), or undefined; and its tint
 */
export function crownCarries(
	season: Season,
	species: number,
	look: number,
	x: number,
	y: number,
): { what: "bloom" | "fruit"; tint: Color3 } | undefined {
	const sp = TREE_SPECIES[species];
	if (sp === undefined || !(sp.blossom > 0)) return undefined;
	if (species !== TREE_FRUIT) {
		if (season !== "spring" || spot01(x, y, 5) >= sp.blossom) return undefined;
		return { what: "bloom", tint: species === TREE_YOUNG || spot01(x, y, 6) < 0.5 ? BLOOM_PINK : BLOOM_WHITE };
	}
	const fruit = treeFruit(look);
	if (season === "spring") {
		return {
			what: "bloom",
			tint: fruit === FRUIT_APPLE ? BLOOM_APPLE : fruit === FRUIT_ORANGE ? BLOOM_WHITE : BLOOM_MANGO,
		};
	}
	const bearing =
		fruit === FRUIT_ORANGE ||
		(fruit === FRUIT_APPLE && (season === "summer" || season === "autumn")) ||
		(fruit === FRUIT_MANGO && season === "summer");
	return bearing ? { what: "fruit", tint: FRUIT_TINT[fruit] } : undefined;
}

/** the season of the town on screen (VEG-07): set by worldView as it draws, read by what draws the ground's plants */
let drawn: Season = "summer";
export function setDrawnSeason(season: Season): void {
	drawn = season;
}
export function drawnSeason(): Season {
	return drawn;
}

/**
 * What grows on its own in the town's season (VEG-07): a flower bed and long grass vanish under winter's snow; in
 * autumn the long grass is the same clump gone to straw (its look + 3 in the atlas). The ground rect to draw, or
 * undefined for none; the dry twin is made once per clump and kept.
 */
const dryOf = new Map<GroundRect, GroundRect>();
export function seasonalGround(g: GroundRect): GroundRect | undefined {
	if (g.kind !== "flowers" && g.kind !== "tallgrass") return g;
	if (drawn === "winter") return undefined;
	if (g.kind !== "tallgrass" || drawn !== "autumn") return g;
	let d = dryOf.get(g);
	if (d === undefined) {
		d = { x: g.x, y: g.y, w: g.w, h: g.h, kind: g.kind, variant: ((g.variant ?? 0) % 3) + 3 };
		dryOf.set(g, d);
	}
	return d;
}

/**
 * Autumn's fallen leaves under a broadleaf tree that loses them (VEG-07): two or three flat patches of litter at the
 * crown's rim, where they show past its edge, on most of them, by a hash of where the tree stands; the rects are
 * made once per tree and kept
 */
const LEAF_SHARE = 0.85;
const LEAF_LITTER = 48;
const fallenOf = new Map<Solid, ReadonlyArray<GroundRect> | false>();
export function fallenLeaves(tree: Solid, species: number, look: number): ReadonlyArray<GroundRect> | undefined {
	if (drawn !== "autumn" || !treeLosesLeaves(species, look) || species === TREE_SHRUB) return undefined;
	let f = fallenOf.get(tree);
	if (f === undefined) {
		const cx = tree.x + tree.w / 2;
		const cy = tree.y + tree.h / 2;
		if (spot01(cx, cy, 47) < LEAF_SHARE) {
			// the litter lies where the crown drops it, at its rim, so it shows past the crown's edge on the ground
			const rad = tree.canopyR ?? 80;
			const n = spot01(cx, cy, 48) < 0.5 ? 2 : 3;
			const base = spot01(cx, cy, 49) * math.pi * 2;
			const out: Array<GroundRect> = [];
			for (let i = 0; i < n; i++) {
				const ang = base + (i * math.pi * 2) / n + (spot01(cx, cy, 50 + i) - 0.5) * 0.9;
				const dist = rad * (0.95 + spot01(cx, cy, 54 + i) * 0.2);
				out.push({
					x: math.floor(cx + math.cos(ang) * dist - LEAF_LITTER / 2),
					y: math.floor(cy + math.sin(ang) * dist - LEAF_LITTER / 2),
					w: LEAF_LITTER,
					h: LEAF_LITTER,
					kind: "leafLitter",
					variant: math.floor(spot01(cx, cy, 58 + i) * 3),
				});
			}
			f = out;
		} else {
			f = false;
		}
		fallenOf.set(tree, f);
	}
	return f === false ? undefined : f;
}
