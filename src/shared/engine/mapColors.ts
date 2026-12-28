import { isChristmas } from "shared/data/theme";
import { COLORS } from "./colors";

/**
 * The maps' palette (DESIGN_RULES UI-15): the world map (client/ui/worldMap.ts) and the HUD's minimap (hudNav.ts) draw the
 * town from above in the town's OWN colours -- the very `COLORS` and Lerps client/view/worldView.ts paints the ground with
 * (the grass, the park's grass, the paved downtown yard, the asphalt, the sidewalk, the border forest), the buildings in
 * their own roof colour (`Solid.roofColor`: the signature colour of each shop, the house's random one) and the trees in
 * the canopy's green -- so what the map shows is the picture the survivor sees from the street, not a second palette.
 * Only what the game has no colour for is the map's: the sea beyond the fence, the chips of the landmarks, the markers.
 */
export const MAP = {
	/** beyond the fence: nothing mapped */
	sea: Color3.fromRGB(26, 34, 44),
	/** the dense forest of the map border (TOWN.BORDER) and its inner edge */
	forest: COLORS.borderForest,
	forestEdge: COLORS.borderForest.Lerp(COLORS.grass, 0.35),
	/** a lot's sidewalk band, and the yard inside it: grass, a park's grass, a downtown block's paving (worldView GROUND.plaza) */
	sidewalk: COLORS.sidewalk,
	blockResidential: COLORS.grass,
	park: COLORS.parkGrass,
	/** the big park's pond and its open meadow (CID-07) */
	water: Color3.fromRGB(64, 152, 196),
	lawn: COLORS.parkGrass.Lerp(COLORS.grassLight, 0.6),
	plaza: COLORS.sidewalk.Lerp(COLORS.white, 0.1),
	blockCommercial: COLORS.sidewalk.Lerp(COLORS.white, 0.1),
	/** the boss plaza and a civic block: paved like downtown */
	blockCivic: COLORS.sidewalk.Lerp(COLORS.white, 0.1),
	road: COLORS.road,
	avenue: COLORS.road,
	roadEdge: COLORS.road.Lerp(COLORS.shadow, 0.3),
	median: COLORS.grassLight,
	/** a building's shadow (the relief: ART-02's light from the upper left) and a tree's canopy */
	shadow: COLORS.shadow,
	tree: COLORS.treeLeaf,
	/** what worldView paints on a lot besides the grass: a parking lot, a gas station's forecourt, a school yard, bare earth */
	parking: COLORS.road.Lerp(COLORS.sidewalk, 0.14),
	apron: COLORS.sidewalk.Lerp(COLORS.road, 0.3),
	playground: COLORS.dirtPath.Lerp(COLORS.white, 0.25),
	waste: COLORS.dirtPath.Lerp(COLORS.sidewalk, 0.35),
	/** a house, a shop, a civic building seen with no roof colour (a solid without one): the fallbacks */
	house: Color3.fromRGB(226, 218, 200),
	shop: Color3.fromRGB(236, 206, 150),
	civic: Color3.fromRGB(232, 232, 236),
	/** the chips of the landmarks, one tone for each */
	chipHospital: Color3.fromRGB(196, 58, 54),
	chipSchool: Color3.fromRGB(64, 112, 188),
	chipBank: Color3.fromRGB(214, 170, 52),
	chipTownhall: Color3.fromRGB(96, 104, 120),
	chipFire: Color3.fromRGB(222, 112, 40),
	chipPolice: Color3.fromRGB(40, 64, 124),
	chipCollege: Color3.fromRGB(116, 80, 164),
	chipGas: Color3.fromRGB(64, 68, 76),
	you: Color3.fromRGB(70, 150, 255),
	/** a friend (MP-32): bright pink with a dark rim (white vanished in the snow; green is the trees) */
	ally: Color3.fromRGB(240, 72, 170),
	camp: Color3.fromRGB(240, 170, 40),
} as const;

/** the snow of the town at Christmas, the same tones as the lawn art (client/view/seasonArt.ts SNOW, SNOW_LIT, SNOW_SHADE) */
const SNOW = Color3.fromRGB(226, 232, 238);
const SNOW_LIT = Color3.fromRGB(244, 247, 250);
const SNOW_SHADE = Color3.fromRGB(190, 202, 216);
/** how far a roof goes toward the snow on the map: from above most of a roof is snow, its colour shows at the eaves (TEM-03) */
export const MAP_ROOF_SNOW = 0.5;

/**
 * The maps at Christmas (TEM-06): the same town under snow, as worldView draws it -- the lawns, the parks, the medians and
 * the border forest snowed on, the sidewalks dusted, the roofs mostly white with their own hue kept, the crowns frosted.
 * The streets stay their asphalt (ploughed), so the street grid reads as well as in summer; the chips and the markers
 * keep their colours.
 */
export const MAP_WINTER: typeof MAP = {
	...MAP,
	forest: COLORS.borderForest.Lerp(SNOW_SHADE, 0.45),
	forestEdge: COLORS.borderForest.Lerp(SNOW_SHADE, 0.45).Lerp(SNOW, 0.35),
	sidewalk: COLORS.sidewalk.Lerp(SNOW, 0.3),
	blockResidential: SNOW,
	// a park a shade bluer than a yard: the one big snowfield still reads as the park
	park: SNOW.Lerp(SNOW_SHADE, 0.45),
	// the pond freezes over
	water: Color3.fromRGB(170, 206, 224),
	lawn: SNOW_LIT,
	plaza: COLORS.sidewalk.Lerp(SNOW, 0.45),
	blockCommercial: COLORS.sidewalk.Lerp(SNOW, 0.45),
	blockCivic: COLORS.sidewalk.Lerp(SNOW, 0.45),
	median: SNOW,
	tree: COLORS.treeLeaf.Lerp(Color3.fromRGB(214, 226, 230), 0.34),
	playground: COLORS.dirtPath.Lerp(SNOW, 0.6),
	waste: COLORS.dirtPath.Lerp(SNOW, 0.5),
	house: Color3.fromRGB(226, 218, 200).Lerp(SNOW_LIT, MAP_ROOF_SNOW),
	shop: Color3.fromRGB(236, 206, 150).Lerp(SNOW_LIT, MAP_ROOF_SNOW),
	civic: Color3.fromRGB(232, 232, 236).Lerp(SNOW_LIT, MAP_ROOF_SNOW),
};

/** the maps' palette in the season drawn (TEM-06): MAP, or MAP_WINTER at Christmas */
export function mapPalette(): typeof MAP {
	return isChristmas() ? MAP_WINTER : MAP;
}

/** a building's own roof colour as the maps draw it: at Christmas most of it white, its hue kept (TEM-06) */
export function mapRoof(c: Color3): Color3 {
	return isChristmas() ? c.Lerp(SNOW_LIT, MAP_ROOF_SNOW) : c;
}
