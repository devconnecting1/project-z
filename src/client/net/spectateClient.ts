/*
 * The spectator, on this client (DESIGN_RULES MP-28). The death card's Spectate, the bar's arrows and the camera read
 * this; the server decides everything that matters (server/net/mpHost.ts, server/net/replication.ts): who may watch (a
 * survivor it holds dead), whom (the next one standing, in slot order) and what reaches the screen (that ally's
 * interest, nothing more). Here is only the player's choice -- "I am watching" -- and the server's word on whom.
 *
 *   start()       Spectate on the card: the bar goes up at once, and the server is asked for the first ally
 *   step(dir)     the bar's arrows and ← →: the one before / after in slot order
 *   frame()       once a frame: the slot the camera follows (-1: your own body); the mode ends by itself when the
 *                 server answers that nobody is standing, or that this survivor is up again
 *   stop()        the card closed (daybreak, a Rebirth, Leave, a new town): back to the body, the server told
 *
 * Nothing here pauses anything (UI-06) and nothing is drawn here (client/onboarding/gameOver.ts draws the card and the
 * bar, client/gameLoop.ts moves the camera).
 */
import { SLOT_NONE } from "shared/net/mpConfig";
import { SpectateOp } from "shared/net/spectateWire";
import {
	RosterView,
	netActive,
	netRoster,
	netSpectate,
	netSpectateReady,
	netSpectateTarget,
	netSpectateTold,
} from "./netClient";

/** the player chose Spectate and has not gone back: the bar is up instead of the card */
let watching = false;
/** how many answers the server had given when Spectate was pressed: an answer to it is one told after */
let askedAt = 0;
/** when the press was sent (os.clock): an answer that does not come is asked for again (a dropped press must not leave the bar up on the body) */
let askedClock = 0;
const ANSWER_WAIT = 2;
const roster = new Array<RosterView>();

/** can this client spectate at all: a live session on a server that runs the spectator */
export function available(): boolean {
	return netActive() && netSpectateReady();
}

/** is the bar up (the player chose Spectate and the server has not ended it)? */
export function spectating(): boolean {
	return watching;
}

/** Spectate: the bar at once, and the server asked for the first ally standing after this survivor's slot */
export function start(): void {
	if (watching || !available()) return;
	askedAt = netSpectateTold();
	askedClock = os.clock();
	if (netSpectate(SpectateOp.Next)) watching = true;
}

/** the arrows: -1 the survivor before in slot order, +1 the one after (the server picks; a press past its rate waits) */
export function step(dir: number): void {
	if (!watching) return;
	netSpectate(dir < 0 ? SpectateOp.Previous : SpectateOp.Next);
}

/** back to the body: the card closed (stood up, Leave, a new town). The server is told, so its interest comes home too */
export function stop(): void {
	if (!watching) return;
	watching = false;
	if (available()) netSpectate(SpectateOp.Stop);
}

/**
 * Once a frame while the card or the bar is up: the slot the camera follows, or -1 (the body). Before the server has
 * answered the press, -1 (the camera waits on the body for ~one round trip); an answer naming nobody -- nobody else
 * standing, this survivor up again, a new town -- ends the mode, and the card comes back.
 */
export function frame(): number {
	if (!watching) return -1;
	if (netSpectateTold() === askedAt) {
		if (os.clock() - askedClock > ANSWER_WAIT) {
			askedClock = os.clock();
			netSpectate(SpectateOp.Next);
		}
		return -1;
	}
	const target = netSpectateTarget();
	if (target === SLOT_NONE) {
		watching = false;
		return -1;
	}
	return target;
}

/** the name of the ally being watched, from the reliable roster ("" until the server has named one) */
export function watchedName(): string {
	if (!watching || netSpectateTold() === askedAt) return "";
	const target = netSpectateTarget();
	if (target === SLOT_NONE) return "";
	for (const v of netRoster(roster)) if (v.slot === target) return v.displayName;
	return "";
}
