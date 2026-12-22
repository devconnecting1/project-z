/*
 * A house of one's own, on the SERVER (docs/DESIGN_RULES.md EDI-34; the shared rules: shared/sim/claim.ts).
 *
 * Who is claiming which house (E held inside it, CLAIM_HOLD_S), who owns which (one each, by ACCOUNT, so a slot taken
 * by somebody else after the owner left does not inherit the keys), and the house going back to the town when its
 * owner stayed away BUILD_ABANDON_GRACE_S (MP-24's grace for constructions). Driven by server/sim/interaction.ts:
 * a press inside a searched house (`press`), the held E of every command (`hold`) and the world's upkeep (`step`).
 *
 * What it sends: the SolidRemoves of the furniture taken apart (static solids of the generated map, which build.ts
 * never announces) and a BuildingOwner (protocol.ts) each time a house changes hands -- a slot, CLAIM_AWAY while the
 * owner is out of the world, or SLOT_NONE once it is the town's again. A newcomer is told all of it (`initAll`).
 * Nothing is saved: the house lasts as long as this world (MP-22).
 *
 * Pure module: no Instances, no services, no os.clock.
 */
import { ItemKind } from "shared/data/kinds";
import type { ZombieState } from "shared/game/entities";
import type { PlayerState } from "shared/game/player";
import type { PlayerSaveData } from "shared/game/save";
import { buildingAt, removeSolid, Solid, WorldData } from "shared/game/world";
import { wireSoundId } from "shared/net/fxWire";
import { BUILD_ABANDON_GRACE_S, MAX_PLAYERS, SLOT_NONE } from "shared/net/mpConfig";
import { FxEvent, FxType, WorldEv, WorldEvent } from "shared/net/protocol";
import {
	CLAIM_AWAY,
	CLAIM_HOLD_S,
	CLAIM_WOOD_INDEX,
	CLAIM_WOOD_PER_PIECE,
	claimRefusal,
	ClaimRefusal,
	clearLooseDecor,
	furnitureOf,
} from "shared/sim/claim";
import { addItem } from "shared/sim/inventory";
import { lootRespawnHours } from "shared/sim/loot";
import { pickupRoom } from "shared/sim/pickupRule";
import type { WorldOut } from "./worldOut";

/** seconds the claim waits for the next held E before it stops (a hitch, a dropped command) */
export const CLAIM_GRACE_S = 0.4;
/** how often the owners' presence is looked at (seconds): who left, who came back */
const PRESENCE_STEP_S = 1;

/** what an E press inside a house did */
export type ClaimPress =
	/** the claim started, or goes on: `progress` seconds of CLAIM_HOLD_S so far */
	{ kind: "claiming"; house: Solid; progress: number } | { kind: "refused"; why: ClaimRefusal };

export interface ServerClaimOptions {
	world: WorldData;
	out: WorldOut;
	fx?: (event: FxEvent) => void;
	/** the house's furniture went: the horde's flow field reads that patch again (§3.3) */
	onSolidChanged?: (x: number, y: number, w: number, h: number) => void;
	/** the ACCOUNT in `slot` (MP-24); without it (a test) the slot itself stands for the account */
	userOf?: (slot: number) => number | undefined;
	/** the live zombies (a house with one inside is not claimed) */
	zombies?: () => ReadonlyArray<ZombieState>;
	/** the world clock in game hours: a house given back refills its loot on the town's own timer */
	hours?: () => number;
	/** (MON-05 Homeowner) the house became the survivor's in `slot` */
	onClaimed?: (slot: number) => void;
}

interface Claimer {
	house: Solid;
	save: PlayerSaveData;
	held: number;
	grace: number;
}

interface Owner {
	house: Solid;
	/** the slot the owner plays in now; undefined while out of the world */
	slot: number | undefined;
	/** seconds out of the world */
	away: number;
}

const NO_ZOMBIES: ReadonlyArray<ZombieState> = [];

export class ServerClaims {
	private readonly world: WorldData;
	private readonly out: WorldOut;
	private readonly fx?: (event: FxEvent) => void;
	private readonly onSolidChanged?: (x: number, y: number, w: number, h: number) => void;
	private readonly userOf?: (slot: number) => number | undefined;
	private readonly zombies?: () => ReadonlyArray<ZombieState>;
	private readonly hours?: () => number;
	private readonly onClaimed?: (slot: number) => void;
	private readonly claimers = new Map<number, Claimer>();
	/** owner account → their house */
	private readonly owners = new Map<number, Owner>();
	/** the ids of the generated furniture taken apart (a newcomer's mirror still has them: `initAll`) */
	private readonly gone = new Array<number>();
	/** the houses given back to the town: empty, the town's (a newcomer hears a BuildingOwner of nobody for each) */
	private readonly released = new Array<Solid>();
	private presenceTick = 0;
	private readonly scratch = new Array<Solid>();

	constructor(options: ServerClaimOptions) {
		this.world = options.world;
		this.out = options.out;
		this.fx = options.fx;
		this.onSolidChanged = options.onSolidChanged;
		this.userOf = options.userOf;
		this.zombies = options.zombies;
		this.hours = options.hours;
		this.onClaimed = options.onClaimed;
	}

	private account(slot: number): number {
		return this.userOf?.(slot) ?? -1 - slot;
	}

	/** the house the account in `slot` owns, if any */
	houseOfSlot(slot: number): Solid | undefined {
		return this.owners.get(this.account(slot))?.house;
	}

	/** why `slot` cannot claim `house` now (the server's own rule: the shared one, and searched for real) */
	refusal(slot: number, house: Solid, zombies: ReadonlyArray<ZombieState>): ClaimRefusal | undefined {
		const r = claimRefusal(house, slot, this.houseOfSlot(slot), zombies);
		if (r !== undefined) return r;
		// searched: the town's roll was taken (a lootTimer), not merely not rolled yet -- the client cannot tell the two
		// apart, the server can
		if ((house.lootTimer ?? 0) <= 0) return "loot";
		return undefined;
	}

	/** E inside `house` (the caller found the survivor inside it, nothing else at hand) */
	press(slot: number, save: PlayerSaveData, house: Solid, zombies: ReadonlyArray<ZombieState>): ClaimPress {
		const why = this.refusal(slot, house, zombies);
		if (why !== undefined) return { kind: "refused", why };
		const c = this.claimers.get(slot);
		if (c !== undefined && c.house === house) {
			c.grace = CLAIM_GRACE_S;
			c.save = save;
			return { kind: "claiming", house, progress: c.held };
		}
		this.claimers.set(slot, { house, save, held: 0, grace: CLAIM_GRACE_S });
		return { kind: "claiming", house, progress: 0 };
	}

	/** one command: E held keeps the claim going, while the survivor stays in the house, alive */
	hold(slot: number, body: PlayerState, held: boolean): void {
		const c = this.claimers.get(slot);
		if (c === undefined) return;
		if (body.dead || body.hp <= 0 || buildingAt(this.world, body.x, body.y) !== c.house) {
			this.claimers.delete(slot);
			return;
		}
		if (held) c.grace = CLAIM_GRACE_S;
	}

	/** is the survivor in `slot` claiming a house? (the tests) */
	claiming(slot: number): boolean {
		return this.claimers.has(slot);
	}

	/** the survivor left (§4.4): the claim in progress stops; the house they own waits for them (`step`) */
	remove(slot: number): void {
		this.claimers.delete(slot);
	}

	/** every tick: claims go on or stop, owners come and go, an abandoned house goes back to the town */
	step(dt: number): void {
		for (const [slot, c] of this.claimers) {
			c.grace -= dt;
			if (c.grace <= 0) {
				this.claimers.delete(slot);
				continue;
			}
			c.held += dt;
			if (c.held < CLAIM_HOLD_S) continue;
			this.claimers.delete(slot);
			// the last look: a zombie walked in, somebody else got there first
			if (this.refusal(slot, c.house, this.zombies?.() ?? NO_ZOMBIES) !== undefined) continue;
			this.claim(slot, c.house, c.save);
		}
		this.presenceTick += dt;
		if (this.presenceTick < PRESENCE_STEP_S) return;
		const step = this.presenceTick;
		this.presenceTick = 0;
		for (const [user, o] of this.owners) {
			const slot = this.slotOfUser(user);
			if (slot !== undefined) {
				o.away = 0;
				if (o.slot !== slot || o.house.claimOwner !== slot) {
					o.slot = slot;
					this.setOwner(o.house, slot);
				}
				continue;
			}
			if (o.slot !== undefined || o.house.claimOwner !== CLAIM_AWAY) {
				o.slot = undefined;
				this.setOwner(o.house, CLAIM_AWAY);
			}
			o.away += step;
			if (o.away >= BUILD_ABANDON_GRACE_S) {
				this.owners.delete(user);
				this.setOwner(o.house, SLOT_NONE);
				if (!this.released.includes(o.house)) this.released.push(o.house);
				// the town's again: its loot comes back on the town's own timer, from now
				const h = this.hours?.();
				o.house.lootTimer = h !== undefined ? h + lootRespawnHours(o.house) : 0;
			}
		}
	}

	/** a newcomer's WorldInit: the furniture taken apart, then who owns which house */
	initAll(out: Array<WorldEvent>): Array<WorldEvent> {
		for (const id of this.gone) out.push({ t: WorldEv.SolidRemove, id });
		for (const [, o] of this.owners) {
			out.push({ t: WorldEv.BuildingOwner, id: o.house.id, owner: o.house.claimOwner ?? SLOT_NONE });
		}
		// a house claimed once and given back: nobody's, and as empty as its owner left it
		for (const h of this.released) {
			if (h.claimOwner === undefined) out.push({ t: WorldEv.BuildingOwner, id: h.id, owner: SLOT_NONE });
		}
		return out;
	}

	// ---------------------------------------------------------------- internals

	/** the slot the account plays in now; without accounts (a test) a slot is its own account, always present */
	private slotOfUser(user: number): number | undefined {
		for (let slot = 0; slot < MAX_PLAYERS; slot++) {
			if (this.userOf === undefined ? -1 - slot === user : this.userOf(slot) === user) return slot;
		}
		return undefined;
	}

	private setOwner(house: Solid, owner: number): void {
		house.claimOwner = owner === SLOT_NONE ? undefined : owner;
		// GLOBAL, like a door (§4.5): who may build in there is every client's ghost's business
		this.out.queue({ t: WorldEv.BuildingOwner, id: house.id, owner });
	}

	/** the house becomes the survivor's: its furniture comes apart into wood, the town's loot stops refilling it */
	private claim(slot: number, house: Solid, save: PlayerSaveData): void {
		this.owners.set(this.account(slot), { house, slot, away: 0 });
		const back = this.released.indexOf(house);
		if (back >= 0) this.released.remove(back);
		// nothing of the town's grows back in a house somebody lives in
		house.lootItems = [];
		house.lootTimer = math.huge;
		const pieces = furnitureOf(this.world, house, this.scratch);
		let wood = 0;
		for (const s of pieces) {
			removeSolid(this.world, s);
			this.gone.push(s.id);
			// the generated map's solids are not constructions: build.ts announces none of them, so this does
			this.out.queue({ t: WorldEv.SolidRemove, id: s.id });
			wood += CLAIM_WOOD_PER_PIECE;
		}
		this.scratch.clear();
		clearLooseDecor(house);
		const room = pickupRoom(save, ItemKind.Etc, CLAIM_WOOD_INDEX);
		const got = math.min(wood, room);
		if (got > 0) addItem(save, ItemKind.Etc, CLAIM_WOOD_INDEX, got);
		this.setOwner(house, slot);
		this.onClaimed?.(slot);
		this.onSolidChanged?.(house.x, house.y, house.w, house.h);
		const x = house.x + house.w / 2;
		const y = house.y + house.h / 2;
		this.fx?.({ t: FxType.Sound, sound: wireSoundId("doorOpen"), x, y, volume: 1 });
	}
}
