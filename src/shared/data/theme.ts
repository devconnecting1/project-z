/*
 * The town's season (owner, 2026-12-16: "2 temáticas: Normal (atual) e Natal ... podendo mudar futuramente pra normal
 * sem remover nada"; DESIGN_RULES TEM-01..TEM-05). Two looks of the SAME town: "normal", the town as it has always been
 * drawn, and "christmas", the same streets under snow -- snow on the lawns, the forest and the roofs, frost on the
 * crowns, snow falling, string lights on the houses, decorated pines, and the festive touches on the zombies and the
 * bosses. Nothing of the normal look is removed by the christmas one: every christmas piece sits BESIDE its normal
 * piece and is picked here, so switching back is one word below, and switching to Christmas again next year is the
 * same word.
 *
 * The theme is a look and nothing else (TEM-02): no solid, no light the horde reads, no number of the simulation or
 * the save changes with it. The server reads it for one thing only, which seasonal outfits the wardrobe sells (TEM-05:
 * the Christmas outfits, kept for good once bought); every client of a build reads the same word, so everyone in a
 * town sees the same season.
 */
export type MapTheme = "normal" | "christmas";

/** the season every client draws: "christmas" now (owner, 2026-12-16), "normal" to go back */
export const MAP_THEME: MapTheme = "christmas";

let current: MapTheme = MAP_THEME;

/** the season drawn now: MAP_THEME, unless a render tool or a test asked for the other one (`setMapTheme`) */
export function mapTheme(): MapTheme {
	return current;
}

/** is the town drawn for Christmas */
export function isChristmas(): boolean {
	return current === "christmas";
}

/**
 * Draw the other season: only the render tools (tools/render-map.mjs `--theme`, the before / after of the same code)
 * and the tests call this; the game never does, it draws MAP_THEME.
 */
export function setMapTheme(theme: MapTheme): void {
	current = theme;
}

/**
 * The season of the town's green (owner, 2026-12-16: "cores das árvores como primavera, outono, verão, etc... árvores
 * sem folhas"; DESIGN_RULES VEG-07). At Christmas it is winter everywhere: the broadleaf trees bare with snow on their
 * limbs, the evergreens green under frost. In the normal look every town has ONE of spring, summer and autumn, from its
 * seed: in a real town every tree is in the same season, and a street of autumn beside a street of spring would read as
 * a mistake. Like the theme, it is a look and nothing else (TEM-02): no solid, no light, no number of the simulation.
 */
export type Season = "spring" | "summer" | "autumn" | "winter";

const NORMAL_SEASONS: ReadonlyArray<Season> = ["spring", "summer", "autumn"];

let seasonOverride: Season | undefined;

/** the season a town of `seed` is drawn in: winter at Christmas, else spring, summer or autumn from its seed */
export function townSeason(seed: number): Season {
	if (seasonOverride !== undefined) return seasonOverride;
	if (current === "christmas") return "winter";
	// exact integer arithmetic (every client the same season for the same town); a seed is a whole number
	const s = math.abs(math.floor(seed)) % 1000003;
	return NORMAL_SEASONS[(s * 7919 + 13) % 3];
}

/**
 * Draw one season whatever the seed: only the render tools (tools/render-map.mjs `--season`) and the tests call this;
 * undefined goes back to the town's own.
 */
export function setTownSeason(season: Season | undefined): void {
	seasonOverride = season;
}
