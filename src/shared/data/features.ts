/*
 * Which parts of the game are open to everyone and which are still being built (owner, 2026-12-10): the Shop, the
 * Wardrobe, the Achievements and the earned titles are in development, so a player sees a plain "In development" where
 * they would be, and the developer (the admin list, shared/admin/config.ts) sees all of them as they are, to check the
 * work as it goes. Opening one to the public is one word: `true` below, and a line in the update notes.
 *
 * The Leaderboard (owner, 2026-12-10: "disponível apenas pra mim"; DESIGN_RULES MON-08) is the same: the developer
 * opens its window, everyone else reads "In development" on the lobby's plate. Only the WINDOW is gated: the server
 * keeps the boards for every survivor already (server/board/leaderboard.ts), so the day the window opens to everyone
 * it opens on real, honest numbers.
 *
 * The Statistics window (DESIGN_RULES UI-23) is the same: the developer opens it, everyone else reads "In development" on
 * the lobby's plate. The server counts the numbers for every survivor already (save v9, server/save/stats.ts), so the day
 * it opens it shows the life so far. Its Collection section only lists what is open on its own (a number of the Shop, the
 * Wardrobe, the Achievements or the titles is not shown while that feature is closed).
 */
export type FeatureId =
	"shop" | "wardrobe" | "achievements" | "titles" | "rooms" | "leaderboard" | "stats" | "creatures";

export const PUBLIC_FEATURES: Record<FeatureId, boolean> = {
	shop: false,
	wardrobe: false,
	achievements: false,
	titles: false,
	/** the rooms (UI-18, MP-27): a group gathers in the lobby and travels together; the developer plays them first */
	rooms: false,
	leaderboard: false,
	/** the Statistics window (UI-23): the numbers the server counts of a survivor's life; the developer reads them first */
	stats: false,
	/**
	 * The five non-zombies of docs/ENEMIES.md (the dog, the crow, the rats, the raider, the spider). Unlike the windows
	 * above, a body in the world is seen by EVERYONE, so this is the SERVER's switch, not a player's: the natural spawn
	 * is on only where this says true or on a developer's server (Studio, server/net/mpHost.ts); an admin's spawn works
	 * anywhere, to test. Opening it is the last slice (F8): this word, a line in the update notes, the questionnaire.
	 */
	creatures: false,
};

/** is the feature open to this player: to everyone when the table says so, always to an admin */
export function featureOpenFor(id: FeatureId, isAdmin: boolean): boolean {
	return isAdmin || PUBLIC_FEATURES[id];
}
