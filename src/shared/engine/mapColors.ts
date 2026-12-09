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
	ally: Color3.fromRGB(240, 240, 240),
	camp: Color3.fromRGB(240, 170, 40),
} as const;
