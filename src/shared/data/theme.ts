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
