/*
 * The five non-zombies on the wire (shared/net/protocol.ts note 28; docs/ENEMIES.md §6.1). No message and no byte of
 * their own: a dog is a zombie record of type 6, and the bits the zombie record already had mean something else on it.
 * Both directions live HERE, one file, for the reason shared/net/fxWire.ts gives: the server packing bit 4 as "aiming"
 * and the client reading it as "diving" is a bug no test of either side alone can see.
 *
 *   field         zombies (1..5)     dog (6)   crow (7)    rats (8)    raider (9)      spider (10)
 *   meta bit 3    big                alpha     -           -           pistol          -
 *   flags bit 3   jumping            lunge     flying      -           sack full       lunge
 *   flags bit 4   charging           -         diving      -           aiming          reared
 *   flags bit 5   fuse lit           routed    routed      scatter     routed          -
 *   flags bit 6   spit wind-up       howling   cawing      -           reloading       -
 *   extra (+1 B)  height / head      -         height      count       aim progress    wind-up
 *
 * Bits 0-2 (detect, stunned, hit flash) and the awareness (meta bits 5-6) mean the same for every type. The F1
 * skeleton raises only the surrender (bit 5) and the rats' count; the slices' brains (F2..F6) raise the rest through
 * `ZombieState.cbits` / `cextra`, with the names below. Pure module: both sides import it, tools/ tests it in Node.
 */
import type { ZombieState } from "shared/game/entities";
import { CreatureType, isCreature, surrenders } from "shared/data/creatures";

/** the flag bits a non-zombie's own state may use (3, 4 and 6); bit 5 is the surrender, raised from hp alone */
export const CREATURE_STATE_BITS = 8 + 16 + 64;
/** flags bit 5 on a non-zombie: it surrendered (dog, crow, raider) or the swarm scatters (rats) */
export const CREATURE_ROUTED_BIT = 32;

/** per type, the names of the bits (ENEMIES §6.1); the slices raise them in `cbits` */
export const DogBit = { Lunge: 8, Howl: 64 } as const;
export const CrowBit = { Flying: 8, Diving: 16, Caw: 64 } as const;
export const RaiderBit = { SackFull: 8, Aiming: 16, Reloading: 64 } as const;
export const SpiderBit = { Lunge: 8, Reared: 16 } as const;

/** how many hp a rat is worth while the F1 skeleton keeps a swarm as one body of hp (F4 counts rats instead) */
export const RAT_HP = 10;

/** the rats a swarm shows: its own count when the brain keeps one (F4), its hp in rats otherwise */
export function ratCount(z: ZombieState): number {
	const n = z.count ?? 0;
	if (n > 0) return math.clamp(math.floor(n), 0, 255);
	return math.clamp(math.ceil(math.max(0, z.hp) / RAT_HP), 0, 255);
}

/** the flags bits 3-6 of a non-zombie's record (`fillZombieBlock` adds them to bits 0-2) */
export function creatureFlags(z: ZombieState): number {
	let bits = (z.cbits ?? 0) % 128;
	// only the bits a type may use: anything else a brain left behind never reaches the wire
	bits -= bits % 8;
	if (bits % 64 >= 32) bits -= 32;
	if (surrenders(z.type) && (z.hp <= 0 || z.routed === true)) bits += CREATURE_ROUTED_BIT;
	return bits;
}

/** the optional byte of a non-zombie's record, or undefined when it sends none */
export function creatureExtra(z: ZombieState): number | undefined {
	if (z.type === CreatureType.Rats) return ratCount(z);
	const e = z.cextra;
	if (e === undefined) return undefined;
	return math.clamp(math.floor(e), 0, 255);
}

/** `big` of a non-zombie's record: the second look of its kind (the alpha, the pistol) */
export function creatureBig(z: ZombieState): boolean {
	return z.variant === true;
}

/**
 * The client's mirror of one record (client/view/actorsView.ts): what the drawing and the marks read. A non-zombie is
 * never a jumper, a charger, a lit fuse nor a spitter on the client, whatever bits 3-6 say.
 */
export function mirrorCreature(z: ZombieState, flags: number, extra: number, big: boolean): void {
	if (!isCreature(z.type)) return;
	const routed = flags % 64 >= 32;
	z.routed = routed;
	z.cbits = (flags % 128) - (flags % 8) - (routed ? CREATURE_ROUTED_BIT : 0);
	z.cextra = extra;
	z.count = z.type === CreatureType.Rats ? extra : 0;
	z.variant = big;
	z.jumping = false;
	z.jumpHeight = 0;
	z.rush = false;
	z.headX = 0;
	z.fuse = -1;
	// standing: the drawing's "down" layer is for a dead zombie, and a surrendered body is up and running
	z.hp = 1;
	// a surrendered body is no threat any more: no mark over it (IA-05)
	if (routed) z.aware = 0;
}
