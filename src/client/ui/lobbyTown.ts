/*
 * What both title screens read about the town (client/ui/lobbyHome.ts, the minimal one in use, and
 * client/ui/lobbyTiles.ts, the tiles before it; docs/DESIGN_RULES.md UI-10): the numbers the server publishes, the
 * kind of server, the word for the hour, and what client/ui/lobby.ts asks of either screen.
 */
import { SERVER_KIND_ATTRIBUTE, ServerKind, readServerKind } from "shared/match/matchWire";
import type { LobbyStatus } from "./lobby";

/**
 * What the server publishes about its town, once a second, as Workspace attributes (server/net/mpHost.ts, the
 * §12.2 metrics): the world's day, its hour and how many survivors stand in it. A client in the lobby has no
 * other window on the town (no snapshot, no Clock), and these replicate on their own. test:lobby pins the names.
 */
export const WORLD_DAY_ATTR = "pz_world_day";
export const DAY_TIME_ATTR = "pz_day_time";
export const IN_WORLD_ATTR = "pz_sim_players";

export function numberAttr(name: string): number | undefined {
	const v = game.GetService("Workspace").GetAttribute(name);
	return typeIs(v, "number") ? v : undefined;
}

/** the server's kind (server/match/matchHost.ts publishes it at boot): a solo town, a public one... or unknown */
export function serverKind(): ServerKind | undefined {
	return readServerKind(game.GetService("Workspace").GetAttribute(SERVER_KIND_ATTRIBUTE));
}

/** the HUD's words for the hour (hud.ts phaseName) */
export function phaseOf(t: number): string {
	if (t >= 19 || t < 6) return "Night";
	if (t < 11) return "Morning";
	if (t < 16) return "Afternoon";
	return "Evening";
}

/** a title screen, as client/ui/lobby.ts drives it */
export interface MenuView {
	/** shows or hides the whole page (the Survivor screen takes its place) */
	setShown(shown: boolean): void;
	/** puts a gamepad on the screen's first control */
	focus(): void;
	refresh(status: LobbyStatus): void;
	refreshTown(status: LobbyStatus): void;
	/** MP-30: the whole game's players changed */
	refreshOnline(): void;
	/** the notes under the entries and the red squares (an update was read, say) */
	writeSubs(): void;
	/** once a frame while on screen; `clock` in seconds since the lobby opened */
	draw(clock: number): void;
	destroy(): void;
}
