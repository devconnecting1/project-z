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
 */
export type FeatureId = "shop" | "wardrobe" | "achievements" | "titles" | "rooms" | "leaderboard";

export const PUBLIC_FEATURES: Record<FeatureId, boolean> = {
	shop: false,
	wardrobe: false,
	achievements: false,
	titles: false,
	/** the rooms (UI-18, MP-27): a group gathers in the lobby and travels together; the developer plays them first */
	rooms: false,
	leaderboard: false,
};

/** is the feature open to this player: to everyone when the table says so, always to an admin */
export function featureOpenFor(id: FeatureId, isAdmin: boolean): boolean {
	return isAdmin || PUBLIC_FEATURES[id];
}
