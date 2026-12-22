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
import { townProgress } from "./townCache";

export interface LoadState {
	/** 0..1 across the three steps, weighted by how long each usually takes */
	fraction: number;
	/** what it is waiting for now (a key of lang.ts), or "Ready" */
	label: string;
	done: boolean;
}

/**
 * the share of the bar each step fills: the preload is the long one. Each share fills as its step really goes
 * (2026-12-22, the owner: "Faz o Loading carregar de forma real"):
 *   art and sounds  asset by asset, as PreloadAsync answers (preloadReport's arrived / total)
 *   save            all at once: it is one message from the server, nothing to count inside it
 *   town            step by step as the town is generated (townProgress: interiors passed / the usual count)
 */
const W_PRELOAD = 0.55;
const W_SAVE = 0.2;
const W_TOWN = 0.25;

export function loadState(): LoadState {
	const pre = preloadReport();
	const preDone = pre.done;
	const preShare = preDone ? 1 : pre.total > 0 ? math.min(0.99, pre.arrived / pre.total) : 0;
	const saveDone = sessionReady();
	const seed = knownTownSeed();
	const town = seed === undefined ? 0 : townProgress(seed);
	const townDone = town >= 1;
	let fraction = preShare * W_PRELOAD + (saveDone ? W_SAVE : 0) + town * W_TOWN;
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
