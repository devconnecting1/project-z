/*
 * A house of one's own (docs/DESIGN_RULES.md EDI-34): the rules both sides share. The owner's ask (2026-12-20):
 * "se o jogador investigar uma construção específica, será totalmente dele (removendo todos os imóveis dentro) e
 * permitir ele construir o que quiser dele por dentro", one per player, houses only.
 *
 *   - which buildings can be claimed: a House or a Large house (shops and civic buildings are too big to fill, and
 *     they are where the town's best loot lives);
 *   - when: searched (nothing left to take: the town's loot is not handed over with the keys), no live zombie
 *     inside, nobody's yet, and the survivor has no other;
 *   - how: E held CLAIM_HOLD_S inside it (the house's doorways are open gaps, not doors: there is nothing to hold E
 *     at on the threshold, so the claim is made standing in the hall);
 *   - what it does: the furniture is taken apart into wood (CLAIM_WOOD_PER_PIECE each, up to the backpack's room),
 *     the walls stay, and from then on only the owner builds inside (`claimBlocks`). The horde still comes in: no
 *     hideout (EDI-11), and nothing here makes a wall harder to break.
 *
 * Pure: no Instances, no services. The server decides (server/sim/claims.ts); the client asks the same to draw the
 * pill and the red ghost before the server says so.
 */
import { BuildingType } from "shared/data/buildings";
import type { ZombieState } from "shared/game/entities";
import { buildingAt, insideBuilding, Solid, WorldData } from "shared/game/world";

/** seconds of E held inside the house to make it yours */
export const CLAIM_HOLD_S = 5;
/** wood a piece of furniture comes apart into */
export const CLAIM_WOOD_PER_PIECE = 2;
/** the ETC index of wood */
export const CLAIM_WOOD_INDEX = 23;

/**
 * The owner a house shows while its survivor is out of the world (MP-24's grace): still theirs, nobody else's to claim
 * or build in, and given back to the town after BUILD_ABANDON_GRACE_S (server/sim/claims.ts). Not a slot (0..5) and
 * not SLOT_NONE, so it travels in the BuildingOwner's byte as it is.
 */
export const CLAIM_AWAY = 254;

/** why a house cannot be claimed now (the pill says it; the server refuses with it) */
export type ClaimRefusal = "notHouse" | "taken" | "mine" | "loot" | "zombies" | "already";

/** a house or a large house: the buildings a survivor can make theirs */
export function isClaimableKind(b: Solid): boolean {
	return (
		b.kind === "building" && (b.buildingType === BuildingType.House || b.buildingType === BuildingType.LargeHouse)
	);
}

/** is a live zombie inside this building? */
export function zombieInside(b: Solid, zombies: ReadonlyArray<ZombieState>): boolean {
	for (const z of zombies) {
		if (z.hp <= 0) continue;
		if (insideBuilding(b, z.x, z.y)) return true;
	}
	return false;
}

/**
 * Why `slot` cannot claim `b` now, or undefined when it can. `owns`: the house this survivor already has, if any
 * (one each). Loot: the town's loot is not handed over with the keys, so the house is searched first.
 */
export function claimRefusal(
	b: Solid,
	slot: number,
	owns: Solid | undefined,
	zombies: ReadonlyArray<ZombieState>,
): ClaimRefusal | undefined {
	if (!isClaimableKind(b)) return "notHouse";
	if (b.claimOwner !== undefined) return b.claimOwner === slot ? "mine" : "taken";
	if (owns !== undefined) return "already";
	if ((b.lootItems?.size() ?? 0) > 0) return "loot";
	if (zombieInside(b, zombies)) return "zombies";
	return undefined;
}

/** what the pill says when a house cannot be claimed (lang.ts holds each); undefined: say nothing */
export function claimRefusalText(r: ClaimRefusal): string | undefined {
	if (r === "taken") return "This house is someone else's";
	if (r === "already") return "You already have a house";
	if (r === "zombies") return "Clear the zombies out to claim it";
	return undefined;
}

/** the furniture of a building (its own pieces, `parentId`, kind furniture): what a claim takes apart */
export function furnitureOf(world: WorldData, b: Solid, out: Array<Solid>): Array<Solid> {
	out.clear();
	for (const s of world.solids) {
		if (s.parentId === b.id && s.kind === "furniture" && s.removed !== true) out.push(s);
	}
	return out;
}

/**
 * The house E would claim from (x, y): a House or Large house the survivor stands inside, with nothing left to search
 * (its loot is taken first, `buildingToSearch` wins), and not already theirs. Undefined: E does something else, or
 * nothing. Whether the claim is allowed is `claimRefusal`'s (the hint says why not).
 */
export function claimHouseAt(world: WorldData, x: number, y: number, slot: number): Solid | undefined {
	const b = buildingAt(world, x, y);
	if (b === undefined || !isClaimableKind(b) || b.claimOwner === slot) return undefined;
	if ((b.lootItems?.size() ?? 0) > 0) return undefined;
	return b;
}

/** what stays drawn on a claimed house's floor: the rugs, the mats, the curtains, a stain (the house, not its contents) */
const DECOR_KEPT: Partial<Record<string, true>> = { rug: true, mat: true, curtain: true, blood: true };

/**
 * A claimed house's loose things go with its furniture: the chairs, the papers, the broken glass, a board (they are not
 * solids, so no SolidRemove names them). Idempotent; run by the server's claim and by every client that hears a
 * BuildingOwner for the house (client/net/worldMirror.ts), so all of them draw the same empty rooms.
 */
export function clearLooseDecor(b: Solid): void {
	const list = b.decor;
	if (list === undefined) return;
	for (let i = list.size() - 1; i >= 0; i--) {
		if (DECOR_KEPT[list[i].kind] !== true) list.remove(i);
	}
}

/** the house `slot` owns in this world, if any */
export function houseOf(world: WorldData, slot: number): Solid | undefined {
	for (const s of world.solids) {
		if (s.kind === "building" && s.claimOwner === slot) return s;
	}
	return undefined;
}

/**
 * Is a construction on `r` refused because it stands in somebody else's house? Its centre decides: a piece in the
 * owner's house is the owner's to place, anybody's outside it. Undefined `slot` (a test, an admin): never.
 */
export function claimBlocks(
	world: WorldData,
	r: { x: number; y: number; w: number; h: number },
	slot: number | undefined,
): boolean {
	if (slot === undefined) return false;
	const b = buildingAt(world, r.x + r.w / 2, r.y + r.h / 2);
	return b !== undefined && b.claimOwner !== undefined && b.claimOwner !== slot;
}
