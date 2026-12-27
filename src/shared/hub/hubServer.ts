/*
 * Who is in the lobby (DESIGN_RULES HUB-04). Pure: server/hub/hubHost.ts feeds it what arrives and sends what it
 * says; the tests feed it by hand. Keys are whatever the caller uses for a player.
 */
import { HUB_H, HUB_PADS, HUB_SPAWN_X, HUB_SPAWN_Y, HUB_SPEED, HUB_TOP, HUB_W, HUB_WALL, onPad } from "./hubMap";
import { HUB_MAX, HubBodyWire, HubPadState, HubRosterEntry } from "./hubNet";

/** what a survivor shows of themselves in the square */
export interface HubLooks {
	name: string;
	outfit: number;
	pet: number;
	level: number;
}

export interface HubBody extends HubBodyWire, HubRosterEntry {
	/** when the last move was accepted (s) */
	at: number;
}

/** how much faster than a run a move may be before it is pulled back (jitter, a late packet) */
const SPEED_SLACK = 1.5;
const STEP_SLACK = 64;

export interface HubRoomFacts {
	count: number;
	max: number;
	left: number;
}

export class HubPresence<K extends defined> {
	private readonly members = new Map<K, HubBody>();
	/** moves since the last snapshot? (a still square sends nothing but a keep-alive) */
	dirty = false;

	size(): number {
		return this.members.size();
	}

	has(key: K): boolean {
		return this.members.has(key);
	}

	get(key: K): HubBody | undefined {
		return this.members.get(key);
	}

	private freeSlot(): number | undefined {
		const used = new Set<number>();
		for (const [, b] of this.members) used.add(b.slot);
		for (let i = 0; i < HUB_MAX; i++) if (!used.has(i)) return i;
		return undefined;
	}

	/** the body of `key`, made at the spawn if new; undefined when the square is full */
	enter(key: K, looks: HubLooks, now: number): HubBody | undefined {
		const old = this.members.get(key);
		if (old !== undefined) {
			old.name = looks.name;
			old.outfit = looks.outfit;
			old.pet = looks.pet;
			old.level = looks.level;
			return old;
		}
		const slot = this.freeSlot();
		if (slot === undefined) return undefined;
		const body: HubBody = {
			slot,
			x: HUB_SPAWN_X,
			y: HUB_SPAWN_Y,
			angle: -math.pi / 2,
			moving: false,
			name: looks.name,
			outfit: looks.outfit,
			pet: looks.pet,
			level: looks.level,
			at: now,
		};
		this.members.set(key, body);
		this.dirty = true;
		return body;
	}

	leave(key: K): boolean {
		const had = this.members.delete(key);
		if (had) this.dirty = true;
		return had;
	}

	/** a move from `key`: kept inside the square and no farther than a run could have gone since the last one */
	move(key: K, x: number, y: number, angle: number, moving: boolean, now: number): boolean {
		const b = this.members.get(key);
		if (b === undefined) return false;
		let tx = math.clamp(x, HUB_WALL, HUB_W - HUB_WALL);
		let ty = math.clamp(y, HUB_TOP, HUB_H - HUB_WALL);
		const dt = math.clamp(now - b.at, 0, 1);
		const reach = HUB_SPEED * SPEED_SLACK * dt + STEP_SLACK;
		const dx = tx - b.x;
		const dy = ty - b.y;
		const d = math.sqrt(dx * dx + dy * dy);
		if (d > reach) {
			tx = b.x + (dx / d) * reach;
			ty = b.y + (dy / d) * reach;
		}
		b.x = tx;
		b.y = ty;
		b.angle = angle;
		b.moving = moving;
		b.at = now;
		this.dirty = true;
		return true;
	}

	bodies(): Array<HubBody> {
		const out: Array<HubBody> = [];
		for (const [, b] of this.members) out.push(b);
		out.sort((a, b) => a.slot < b.slot);
		return out;
	}

	roster(): Array<HubRosterEntry> {
		return this.bodies().map(b => ({ slot: b.slot, name: b.name, outfit: b.outfit, pet: b.pet, level: b.level }));
	}

	/**
	 * What gathers on each pad: the room of the first body on it that is in one (by slot, so it does not flicker
	 * between two groups standing on one pad). A pad with nobody in a room is empty.
	 */
	pads(
		roomOf: (key: K) => string | undefined,
		facts: (room: string) => HubRoomFacts | undefined,
	): Array<HubPadState> {
		const bySlot: Array<[K, HubBody]> = [];
		for (const [k, b] of this.members) bySlot.push([k, b]);
		bySlot.sort((a, b) => a[1].slot < b[1].slot);
		return HUB_PADS.map(pad => {
			const state: HubPadState = { id: pad.id, room: "", count: 0, max: 4, left: 0 };
			for (const [key, b] of bySlot) {
				if (!onPad(pad, b.x, b.y)) continue;
				const room = roomOf(key);
				if (room === undefined) continue;
				const f = facts(room);
				if (f === undefined) continue;
				state.room = room;
				state.count = f.count;
				state.max = f.max;
				state.left = f.left;
				break;
			}
			return state;
		});
	}
}
