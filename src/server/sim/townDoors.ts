/*
 * The town's locked doors, on the SERVER (docs/DESIGN_RULES.md EDI-35; the numbers: shared/game/townDoors.ts).
 *
 * Who is forcing which door and how far they have got, and the doors that are gone. Driven by
 * server/sim/interaction.ts: an E press at a town door (`press`, after its reach check), the held E of every command
 * (`hold`) and the world's upkeep (`step`). A door that gives way -- forced here, or bashed down by the horde
 * (zombieBrain's `damageStructure`) -- leaves the world: `noteRemoved` (the world's hook, through server/sim/build.ts
 * `onSolid`) sends its SolidRemove to everybody, and a newcomer's WorldInit carries the SolidRemove of every door gone
 * (`initAll`): the doors are the generated map's, so the mirror has them until it is told.
 *
 * Pure module: no Instances, no services, no os.clock.
 */
import type { PlayerState } from "shared/game/player";
import type { PlayerSaveData } from "shared/game/save";
import { removeSolid, Solid, WorldData } from "shared/game/world";
import * as TD from "shared/game/townDoors";
import { wireSoundId } from "shared/net/fxWire";
import { FxEvent, FxType, WorldEv, WorldEvent } from "shared/net/protocol";
import { countItem } from "shared/sim/inventory";
import type { WorldOut } from "./worldOut";

/** what an E press at a town door did: the work started or goes on, `progress` of `needs` seconds */
export interface ForcePress {
	door: Solid;
	progress: number;
	needs: number;
	tool: boolean;
}

export interface ServerTownDoorOptions {
	world: WorldData;
	out: WorldOut;
	fx?: (event: FxEvent) => void;
	/** a ring of noise the horde hears (zombieBrain's emitSound) */
	noise?: (x: number, y: number, radius: number, shot: boolean) => void;
	/** may this body still work this door (the E press's own reach and line) */
	reach: (body: PlayerState, door: Solid) => boolean;
	/** (MON-05 Locksmith) the door gave way: once for each survivor working it at that moment */
	onForced?: (slot: number) => void;
}

interface Forcer {
	door: Solid;
	tool: boolean;
	grace: number;
}

/** does this backpack hold the crowbar? */
export function hasForceTool(save: PlayerSaveData): boolean {
	return countItem(save, TD.FORCE_TOOL_KIND, TD.FORCE_TOOL_INDEX) > 0;
}

export class ServerTownDoors {
	private readonly world: WorldData;
	private readonly out: WorldOut;
	private readonly fx?: (event: FxEvent) => void;
	private readonly noise?: (x: number, y: number, radius: number, shot: boolean) => void;
	private readonly reach: (body: PlayerState, door: Solid) => boolean;
	private readonly onForced?: (slot: number) => void;
	private readonly forcers = new Map<number, Forcer>();
	/** seconds of work on each door, and to its next kick or creak */
	private readonly progress = new Map<Solid, number>();
	private readonly beat = new Map<Solid, number>();
	/** scratch: the doors worked this tick, and whether a crowbar is among the hands */
	private readonly worked = new Map<Solid, boolean>();
	/** the ids of the town doors that are gone (a newcomer's mirror still has them) */
	private readonly gone = new Array<number>();

	constructor(options: ServerTownDoorOptions) {
		this.world = options.world;
		this.out = options.out;
		this.fx = options.fx;
		this.noise = options.noise;
		this.reach = options.reach;
		this.onForced = options.onForced;
	}

	/** E at a town door (its reach already checked): the work starts, or goes on */
	press(slot: number, save: PlayerSaveData, door: Solid): ForcePress {
		const tool = hasForceTool(save);
		const f = this.forcers.get(slot);
		if (f !== undefined && f.door === door) {
			f.grace = TD.FORCE_GRACE_S;
			f.tool = tool;
		} else {
			this.forcers.set(slot, { door, tool, grace: TD.FORCE_GRACE_S });
		}
		return {
			door,
			progress: this.progress.get(door) ?? 0,
			needs: tool ? TD.FORCE_TOOL_S : TD.FORCE_HAND_S,
			tool,
		};
	}

	/** one command: E held keeps the work going, while the survivor stays at the door, alive */
	hold(slot: number, body: PlayerState, save: PlayerSaveData, held: boolean): void {
		const f = this.forcers.get(slot);
		if (f === undefined) return;
		if (body.dead || f.door.removed === true || !this.reach(body, f.door)) {
			this.forcers.delete(slot);
			return;
		}
		f.tool = hasForceTool(save);
		if (held) f.grace = TD.FORCE_GRACE_S;
	}

	/** is the survivor in `slot` forcing a door? (the tests) */
	forcing(slot: number): boolean {
		return this.forcers.has(slot);
	}

	/** seconds of work on this door so far */
	progressOf(door: Solid): number {
		return this.progress.get(door) ?? 0;
	}

	/** the survivor left (§4.4): their work stops */
	remove(slot: number): void {
		this.forcers.delete(slot);
	}

	/**
	 * A solid left the world (the world's hook, via server/sim/build.ts `onSolid`): a town door that gave way, forced or
	 * bashed down, is gone for everybody, now and for whoever joins later
	 */
	noteRemoved(s: Solid): void {
		if (!TD.isTownDoor(s) || s.placeable !== undefined) return;
		this.progress.delete(s);
		this.beat.delete(s);
		this.gone.push(s.id);
		// GLOBAL, like a door (§4.5): whoever walks through that doorway has to know it is open
		this.out.queue({ t: WorldEv.SolidRemove, id: s.id });
	}

	/** a newcomer's WorldInit: the town doors that are gone */
	initAll(out: Array<WorldEvent>): Array<WorldEvent> {
		for (const id of this.gone) out.push({ t: WorldEv.SolidRemove, id });
		return out;
	}

	/** every tick: the work goes on (or stops), a door gives way */
	step(dt: number): void {
		const worked = this.worked;
		worked.clear();
		for (const [slot, f] of this.forcers) {
			f.grace -= dt;
			if (f.grace <= 0 || f.door.removed === true) {
				this.forcers.delete(slot);
				continue;
			}
			// two at one door force it no faster than the best of them: the door is the limit, not the hands
			worked.set(f.door, (worked.get(f.door) ?? false) || f.tool);
		}
		// a door nobody works any more starts over (the hinges settle)
		for (const [door] of this.progress) {
			if (!worked.has(door)) {
				this.progress.delete(door);
				this.beat.delete(door);
			}
		}
		for (const [door, tool] of worked) {
			const t = (this.progress.get(door) ?? 0) + dt;
			this.progress.set(door, t);
			const due = (this.beat.get(door) ?? 0) - dt;
			if (due <= 0) {
				this.beat.set(door, due + (tool ? TD.FORCE_TOOL_PERIOD : TD.FORCE_HAND_PERIOD));
				this.thud(door, tool);
			} else {
				this.beat.set(door, due);
			}
			if (t >= (tool ? TD.FORCE_TOOL_S : TD.FORCE_HAND_S)) this.giveWay(door);
		}
	}

	// ---------------------------------------------------------------- internals

	/** a kick (loud) or the crowbar's creak (quiet): heard by the street and the horde */
	private thud(door: Solid, tool: boolean): void {
		const x = door.x + door.w / 2;
		const y = door.y + door.h / 2;
		this.noise?.(x, y, tool ? TD.FORCE_TOOL_NOISE : TD.FORCE_HAND_NOISE, !tool);
		this.fx?.({ t: FxType.Sound, sound: wireSoundId("doorClose"), x, y, volume: tool ? 0.4 : 0.9 });
	}

	/** the door gives way: it falls on the step, the doorway open for good */
	private giveWay(door: Solid): void {
		for (const [slot, f] of this.forcers) {
			if (f.door !== door) continue;
			this.forcers.delete(slot);
			this.onForced?.(slot);
		}
		const x = door.x + door.w / 2;
		const y = door.y + door.h / 2;
		this.noise?.(x, y, TD.FORCE_OPEN_NOISE, true);
		this.fx?.({ t: FxType.Sound, sound: wireSoundId("doorOpen"), x, y, volume: 1 });
		// the world's hook announces it (`noteRemoved`) and the flow field reads the open doorway (build.ts)
		removeSolid(this.world, door);
	}
}
