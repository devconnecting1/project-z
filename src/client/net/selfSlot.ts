/*
 * This client's own slot on the server (§4.4), for the pure systems that need it without the network module: whose
 * house is whose (EDI-34, shared/sim/claim.ts), the build ghost's "someone else's house". -1: none (offline, between
 * worlds). Set by client/net/netClient.ts whenever the server says which slot is ours.
 */
let slot = -1;

export function setSelfSlot(s: number): void {
	slot = s;
}

export function selfSlot(): number {
	return slot;
}
