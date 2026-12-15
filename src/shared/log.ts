/*
 * The game's informational console lines (viewport sizes, "bootstrap OK", the preload timings, the network stats every 5 s,
 * the town cache...): useful to the developer, noise to everyone else (owner, 2026-12-15: "os erros e warnings têm que
 * continuar aparecendo, exceto essas informações"). `info` prints them only in Studio, or while an admin has the Debug stats
 * card open (client/admin: `setVerbose`); `warn` and `error` are never gated: they keep showing, always.
 *
 * Studio is looked up on the first line, not when the module loads: shared code is also imported by the Node harnesses
 * (tools/test-*.mjs), where `game` does not exist yet at import time.
 */
let verbose = false;
let studio: boolean | undefined;

function inStudio(): boolean {
	if (studio === undefined) {
		const [ok, value] = pcall(() => game.GetService("RunService").IsStudio());
		studio = ok && value === true;
	}
	return studio;
}

/** turns the informational lines on (the admin's Debug stats card) or back off; Studio always prints them */
export function setVerbose(on: boolean): void {
	verbose = on;
}

export function verboseLogs(): boolean {
	return verbose || inStudio();
}

/** an informational console line: Studio and the admin's debug card only */
export function info(...args: Array<unknown>): void {
	if (verbose || inStudio()) print(...args);
}
