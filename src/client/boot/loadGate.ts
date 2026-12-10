/*
 * What the title screen waits for (DESIGN_RULES UI-17). The splash used to fade in and go after a fixed second and a
 * half, whatever the game had loaded by then, and the lobby opened on a town that was still being drawn. Now it stays
 * until the game is ready to be played:
 *
 *   1. the art and the sounds     client/boot/preloadPlan.ts's ordered preload (skin, town art, characters, sounds)
 *   2. the survivor's save        the server's LoadAck, adopted (client/systems/saveClient.ts sessionReady)
 *   3. the town the lobby shows   the server's town, generated a slice per frame (client/boot/townCache.ts)
 *
 * `loadState` is polled by the splash; nothing here yields or creates an Instance. A step that never finishes is the
 * splash's problem (it gives up after its own cap and opens the lobby anyway: a slow network is not a locked game).
 */
import { sessionReady } from "../systems/saveClient";
import { preloadReport } from "./preloadPlan";
import { knownTownSeed } from "./serverTown";
import { readyTown } from "./townCache";

export interface LoadState {
	/** 0..1 across the three steps, weighted by how long each usually takes */
	fraction: number;
	/** what it is waiting for now (a key of lang.ts), or "Ready" */
	label: string;
	done: boolean;
}

/** the share of the bar each step fills: the preload is the long one */
const W_PRELOAD = 0.55;
const W_SAVE = 0.2;
const W_TOWN = 0.25;

export function loadState(): LoadState {
	const pre = preloadReport();
	const steps = (pre.seconds[0] > 0 ? 1 : 0) + (pre.seconds[1] > 0 ? 1 : 0) + (pre.seconds[2] > 0 ? 1 : 0);
	const preDone = pre.done;
	const saveDone = sessionReady();
	const seed = knownTownSeed();
	const townDone = seed !== undefined && readyTown(seed) !== undefined;
	let fraction = (preDone ? 1 : steps / 3) * W_PRELOAD + (saveDone ? W_SAVE : 0) + (townDone ? W_TOWN : 0);
	if (fraction > 1) fraction = 1;
	const label = !preDone
		? "Loading art and sounds"
		: !saveDone
			? "Loading your save"
			: !townDone
				? "Building the town"
				: "Ready";
	return { fraction, label, done: preDone && saveDone && townDone };
}
