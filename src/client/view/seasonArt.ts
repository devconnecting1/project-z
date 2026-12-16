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
 */
import { COLORS } from "shared/engine/colors";
import { isChristmas } from "shared/data/theme";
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
