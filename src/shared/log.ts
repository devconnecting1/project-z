/*
 * The game's informational console lines (viewport sizes, "bootstrap OK", the preload timings, the network stats every 5 s,
 * the town cache...): useful to the developer, noise to everyone else (owner, 2026-12-15: "os erros e warnings têm que
 * continuar aparecendo, exceto essas informações"). `info` prints them only in Studio, or while an admin has the Debug stats
 * card open (client/admin: `setVerbose`); `warn` and `error` are never gated: they keep showing, always.
 */
const RunService = game.GetService("RunService");

let verbose = RunService.IsStudio();

/** turns the informational lines on (the admin's Debug stats card) or back off; Studio always prints them */
export function setVerbose(on: boolean): void {
	verbose = on || RunService.IsStudio();
}

export function verboseLogs(): boolean {
	return verbose;
}

/** an informational console line: Studio and the admin's debug card only */
export function info(...args: Array<unknown>): void {
	if (verbose) print(...args);
}
