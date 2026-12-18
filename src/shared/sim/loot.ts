/*
 * What a container gives, decided in ONE place for both sides (docs/MULTIPLAYER.md §8.1): the client's MP_PHASE 2
 * path (client/systems/interaction.ts) and the server's (server/sim/items.ts) both roll here, from the same tables
 * (shared/data/spawns.ts BUILDING_SPAWNS and MAP_ITEM_LOOT). Before this each side had its own copy of the map-item
 * tables and its own roll, and they had drifted (QA L1).
 *
 *   rollBuildingLoot   a building's slots, rolled once and shared by whoever searches first (MP-05), and on top of
 *                      them the chance of a basic construction kit where one belongs (ITM-09, spawns.ts BUILDING_KITS)
 *   rollPumpLoot       a gas station's pump island: the same, from its own table (EDI-16)
 *   rollYardLoot       any container out in the open: a pump island, a market stall, a pile, a shed (EDI-21..MOB-06)
 *   isContainer        what the two sides' lazy sweeps roll: a building or a container out in the open
 *   thiefFind          the Thief skill's extra: one more slot of the building's table, for the searcher alone
 *   rollMapItemDrop    one hit (or E) on a tree, a car or a bin, out of the finite stock it holds (ITM-10); with
 *                      `mapItemStock` / `mapItemSpent` / `touchMapItem` / `refillMapItem`, the state of those fixtures
 *
 * Pure: no Instances, no services; every roll goes through the shared rng (a test seeds it and replays it).
 */
import {
	PREPPER_LOOT,
	PREPPER_SLOTS,
	BUILDING_KITS,
	BUILDING_SPAWNS,
	CHOP_WOOD,
	MAP_ITEM_LOOT,
	MAP_ITEM_STOCK,
	MapItemStock,
	MapLootEntry,
	PUMP_LOOT,
	PUMP_LOOT_SLOTS,
	SpawnEntry,
	spawnRows,
	VAULT_LOOT,
	YARD_KITS,
	YARD_LOOT,
	YARD_TAGS,
	yardLootKey,
} from "shared/data/spawns";
import { DESIGN } from "shared/engine/constants";
import { chance, choose, rndInt } from "shared/engine/rng";
import type { PlayerSaveData } from "shared/game/save";
import { Solid, treeHash } from "shared/game/world";
import { TREE_SPECIES, treeSpecies } from "shared/data/trees";
import { isMapItem, isYardContainer } from "./interactQuery";

/** one thing a roll produced (the shape a building's `lootItems` holds) */
export interface LootDrop {
	kind: number;
	id: number;
	count: number;
}

/** skill id of Thief ("Find more items") */
export const SKILL_THIEF = 10;

/** the table a building of type `bt` rolls from (the general table for a type that has none) */
export function buildingLootRows(bt: number): Array<SpawnEntry> {
	return spawnRows(bt) ?? BUILDING_SPAWNS[0];
}

/** one slot: a line of the table, then its chance (min = max < 1) or its range (min..max); undefined = empty */
function rollSlot(rows: Array<SpawnEntry>): LootDrop | undefined {
	const e = choose(rows);
	if (e.max < 1) return chance(e.max * 100) ? { kind: e.kind, id: e.index, count: 1 } : undefined;
	return { kind: e.kind, id: e.index, count: rndInt(e.min, e.max) };
}

/** `slots` rolls of `rows` (an empty roll is an empty slot) */
function rollSlots(rows: Array<SpawnEntry>, slots: number): Array<LootDrop> {
	const out = new Array<LootDrop>();
	for (let i = 0; i < slots; i++) {
		const d = rollSlot(rows);
		if (d !== undefined) out.push(d);
	}
	return out;
}

/**
 * (ITM-09) The basic construction kits a container holds ON TOP of its slots (spawns.ts BUILDING_KITS, YARD_KITS): each
 * line its own chance of one, once per fill -- never a slot's line, so the container's own loot is exactly what its
 * table gives and the chance written in the table is the real odds.
 */
function rollKits(rows: Array<SpawnEntry> | undefined, out: Array<LootDrop>): Array<LootDrop> {
	if (rows === undefined) return out;
	for (const e of rows) {
		if (chance(e.max * 100)) out.push({ kind: e.kind, id: e.index, count: 1 });
	}
	return out;
}

/** the original's lazy loot: `slots` rolls of the building's table (an empty roll is an empty slot), then its kits */
export function rollBuildingLoot(bt: number, slots: number, special?: string): Array<LootDrop> {
	const out = rollKits(BUILDING_KITS[bt], rollSlots(buildingLootRows(bt), slots));
	// the prepper's house (EDI-29): its shelves of cans on top of the house's own slots
	if (special === "prepper") for (const d of rollSlots(PREPPER_LOOT, PREPPER_SLOTS)) out.push(d);
	return out;
}

/** a pump island's fuel (shared/data/spawns.ts PUMP_LOOT): one slot, rolled like a building's (EDI-16) */
export function rollPumpLoot(): Array<LootDrop> {
	return rollSlots(PUMP_LOOT, PUMP_LOOT_SLOTS);
}

/**
 * The table of a searchable fixture out in the open (shared/data/spawns.ts YARD_LOOT, EDI-21, EDI-22, MOB-06): a
 * market stall's by what it displays, a pile's by what it is; undefined for anything else.
 */
export function yardLootRows(s: Solid): Array<SpawnEntry> | undefined {
	if (!YARD_TAGS.includes(s.tags)) return undefined;
	if (s.tags === "vault") return VAULT_LOOT;
	return YARD_LOOT[yardLootKey(s.tags, s.variant)];
}

/**
 * The bank vault's deposit boxes (EDI-24, spawns.ts VAULT_LOOT): every line once -- a chance line comes or not, a
 * range line gives its amount -- not a slot's random line: the vault is the best of the bank, whatever the dice.
 */
export function rollVaultLoot(): Array<LootDrop> {
	const out = new Array<LootDrop>();
	for (const e of VAULT_LOOT) {
		if (e.max < 1) {
			if (chance(e.max * 100)) out.push({ kind: e.kind, id: e.index, count: 1 });
		} else {
			out.push({ kind: e.kind, id: e.index, count: rndInt(e.min, e.max) });
		}
	}
	return out;
}

/**
 * What a container out in the open holds: a pump island its fuel (`rollPumpLoot`), a market stall, the food truck, a
 * pile of material or a shed its own table, one slot a time (`lootSlots`), rolled like a building's, with its kits on
 * top (the lumber pile's barricade, the shed's campfire and lamp: `rollKits`); the bank's vault every box it has
 * (`rollVaultLoot`).
 */
export function rollYardLoot(s: Solid): Array<LootDrop> {
	if (s.tags === "pump") return rollPumpLoot();
	if (s.tags === "vault") return rollVaultLoot();
	const rows = yardLootRows(s);
	if (rows === undefined) return [];
	return rollKits(YARD_KITS[yardLootKey(s.tags, s.variant)], rollSlots(rows, s.lootSlots ?? 1));
}

/**
 * Game hours until an emptied container fills again (MP-05): ITEM_RESPAWN_HOURS for a building, a pump island, a
 * stall; never for the bank's vault (EDI-24: once a town -- a new town, MP-22, has a new vault).
 */
export function lootRespawnHours(s: Solid): number {
	return s.tags === "vault" && s.kind === "prop" ? math.huge : DESIGN.ITEM_RESPAWN_HOURS;
}

/**
 * Is this solid a container the lazy sweeps roll (the client's MP_PHASE 2 one and the server's): a building, a gas
 * station's pump island, or one of the everyday town's searchable fixtures (`rollYardLoot`), as opposed to anything
 * else in reach?
 */
export function isContainer(s: Solid): boolean {
	return (s.kind === "building" || isYardContainer(s)) && s.lootItems !== undefined;
}

/**
 * Thief ("Find more items"): a survivor with the skill who searches a building finds one more slot of that
 * building's table, rolled for them alone at the moment of the search -- the building's own loot is shared (MP-05)
 * and stays exactly what everyone else would have found. The original's Thief put one extra parcel on the map per
 * level; this is the same "more to find" where this game keeps its loot. Undefined: no skill, or the slot was empty.
 */
export function thiefFind(save: PlayerSaveData, bt: number): LootDrop | undefined {
	if ((save.skillLevels[SKILL_THIEF] ?? 0) <= 0) return undefined;
	return rollSlot(buildingLootRows(bt));
}

/** the table of a tree, a car or a bin; undefined for anything else */
export function mapItemLoot(s: Solid): Array<MapLootEntry> | undefined {
	if (s.kind === "tree") return MAP_ITEM_LOOT.tree;
	if (s.tags === "car") return MAP_ITEM_LOOT.car;
	if (s.tags === "trash") return MAP_ITEM_LOOT.trash;
	return undefined;
}

// ---------------------------------------------------------------- trees, cars and bins are not endless (ITM-10)

/** which stock a fixture draws from: a tree, a low shrub, a car or a bin; undefined for anything else */
export function mapItemStockOf(s: Solid): MapItemStock | undefined {
	if (s.kind === "tree") {
		const low = TREE_SPECIES[math.clamp(treeSpecies(s.variant ?? 0), 0, TREE_SPECIES.size() - 1)].low;
		return low ? MAP_ITEM_STOCK.shrub : MAP_ITEM_STOCK.tree;
	}
	if (s.tags === "car") return MAP_ITEM_STOCK.car;
	if (s.tags === "trash") return MAP_ITEM_STOCK.trash;
	return undefined;
}

/** game hours until an emptied tree, car or bin fills again (spawns.ts MAP_ITEM_STOCK) */
export function mapItemRefillHours(s: Solid): number {
	return mapItemStockOf(s)?.refillHours ?? DESIGN.ITEM_RESPAWN_HOURS;
}

/**
 * An exact 0..1 draw for one fixture: its place and the town's seed and which draw it is, through the trees' integer hash
 * (shared/game/world.ts `treeHash`: two squares and three multiplies modulo a prime, every step under 2^53). The server and
 * every client compute the same number, whatever their libm, so the first fill of a fixture needs no word on the wire.
 */
function stockDraw(s: Solid, seed: number, cycle: number, which: number): number {
	const mixed = math.floor(math.abs(seed)) % 2147483647;
	return treeHash(s.x + (mixed % 9973), s.y + (math.floor(mixed / 9973) % 9973), 31 + which + cycle * 4);
}

/**
 * What a fixture holds when it fills: wood pieces for a tree, searches for a car or a bin (0: empty). Fill 0 is the town as it
 * was found, and `emptyPercent` of those are already empty; every later fill (`cycle` >= 1: it was emptied and its clock ran
 * out) holds at least one -- only the first fill was ever picked over by somebody else. A pure function of (fixture, seed, cycle).
 */
export function mapItemStock(s: Solid, seed: number, cycle: number): number {
	const def = mapItemStockOf(s);
	if (def === undefined) return 0;
	if (cycle === 0 && def.emptyPercent > 0 && stockDraw(s, seed, 0, 1) * 100 < def.emptyPercent) return 0;
	const span = def.max - def.min + 1;
	return def.min + math.min(span - 1, math.floor(stockDraw(s, seed, cycle, 2) * span));
}

/**
 * Is this tree, car or bin empty, as far as THIS side knows? The server's word once it has spoken (`Solid.spent`: the mirror
 * lays it there); before that, the town as it was found: empty from the start or not, drawn from the seed. PURE -- the
 * drawing asks every frame and must never change the town it draws (test:cache) -- so a hash of a few multiplies, per tree
 * in view, is what it costs.
 */
export function mapItemSpent(s: Solid, seed: number): boolean {
	// a tree is never empty from the start (min 3, emptyPercent 0): no hash for the many trees in view, every frame
	if (s.spent === undefined && s.kind === "tree") return false;
	return s.spent ?? mapItemStock(s, seed, 0) === 0;
}

/** E's test for "ran out" (interactQuery `nearestUsableSolid`): a tree, car or bin of this town that holds nothing now */
export function spentSolidTest(world: { townSeed?: number }): (s: Solid) => boolean {
	const seed = world.townSeed ?? 0;
	let test = spentTests.get(seed);
	if (test === undefined) {
		test = (s: Solid): boolean => isMapItem(s) && mapItemSpent(s, seed);
		spentTests.set(seed, test);
	}
	return test;
}

/** one test per town seed: E asks every frame, and a closure each time would be garbage each time */
const spentTests = new Map<number, (s: Solid) => boolean>();

/**
 * The first time anybody touches a fixture (the SERVER's, or the offline client's): its stock is set from the seed, and one that
 * was empty from the start starts its refill clock now. Idempotent.
 */
export function touchMapItem(s: Solid, seed: number, hours: number): void {
	if (s.stock !== undefined) return;
	const n = mapItemStock(s, seed, 0);
	s.stockCycle = 0;
	s.stock = n;
	s.fresh = true;
	s.spent = n <= 0;
	if (n <= 0) s.refillAt = hours + mapItemRefillHours(s);
}

/**
 * Fills an emptied fixture again once its clock has run out (`refillAt`, game hours): a new stock from the next cycle's draw,
 * its fruit to come again. True when it did (the server tells the clients: `DoorSet` Open cleared). An untouched fixture has
 * no clock and a full one nothing to refill.
 */
export function refillMapItem(s: Solid, seed: number, hours: number): boolean {
	if (s.spent !== true || s.stock === undefined || hours < (s.refillAt ?? 0)) return false;
	const cycle = (s.stockCycle ?? 0) + 1;
	s.stockCycle = cycle;
	s.stock = math.max(1, mapItemStock(s, seed, cycle));
	s.fresh = true;
	s.spent = false;
	return true;
}

/** one thing a hit or a search on a map item put out */
export interface MapDrop {
	kind: number;
	index: number;
	count: number;
}

/**
 * What one blow (or one E) on a tree, a car or a bin takes out of it (the hit cooldown is the caller's), and the stock that
 * pays for it (ITM-10): nothing at all from an empty one -- `s.spent` -- and the fixture is marked empty by the take that
 * emptied it, its refill clock started at `hours`.
 *
 *   tree / shrub   one piece of wood from its stock (a chopping tool takes CHOP_WOOD, and one more half the time), never more
 *                  than is left; on the FIRST take of a fill, each fruit the table lists by its own chance
 *   car / bin      the one search: EVERY line of the table once -- a count is guaranteed, a chance line comes or not
 *
 * The roll goes through the shared rng (a test seeds it and replays it). `seed`: the town's (`WorldData.townSeed`).
 */
export function rollMapItemDrop(s: Solid, choppingTool: boolean, seed: number, hours: number): Array<MapDrop> {
	const rows = mapItemLoot(s);
	const out = new Array<MapDrop>();
	if (rows === undefined) return out;
	touchMapItem(s, seed, hours);
	refillMapItem(s, seed, hours);
	if (s.spent === true) return out;
	let left = s.stock ?? 0;
	if (s.kind === "tree") {
		const wood = rows[0];
		const want = choppingTool ? CHOP_WOOD + (chance(50) ? 1 : 0) : wood.amount;
		const take = math.max(1, math.min(want, left));
		out.push({ kind: wood.kind, index: wood.index, count: take });
		left -= take;
		// the fruit hangs on the tree until the first harvest of a fill (a wood piece or two later, it is gone)
		if (s.fresh === true) {
			for (let i = 1; i < rows.size(); i++) {
				const e = rows[i];
				if (chance(e.amount * 100)) out.push({ kind: e.kind, index: e.index, count: 1 });
			}
		}
	} else {
		for (const e of rows) {
			if (e.amount >= 1) out.push({ kind: e.kind, index: e.index, count: math.floor(e.amount) });
			else if (chance(e.amount * 100)) out.push({ kind: e.kind, index: e.index, count: 1 });
		}
		left -= 1;
	}
	s.fresh = false;
	s.stock = math.max(0, left);
	if (left <= 0) {
		s.spent = true;
		s.refillAt = hours + mapItemRefillHours(s);
	}
	return out;
}
