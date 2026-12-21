import { selfSlot } from "../net/selfSlot";
import { COLORS, Z } from "shared/engine/colors";
import { Camera } from "shared/engine/camera";
import { Renderer } from "shared/engine/renderer";
import { InputState } from "shared/engine/input";
import { addSolid } from "shared/game/world";
import {
	placeGhost,
	PLACEABLES,
	PlaceBlock,
	placeBlockText,
	placedSolid,
	placementBlocker,
} from "shared/sim/placement";
import { langGet } from "shared/data/lang";
import { ItemKind } from "shared/data/kinds";
import { countItem, removeItem } from "shared/sim/inventory";
import { buildUnconfirmed, noteBuildEdge, serverOwnsWorld } from "../net/authority";
import { notePlaced, noteRefused } from "./buildCues";
import { MachinesView } from "../view/machinesView";
import { fxMessage, GameRefs } from "./types";

/*
 * Build mode of the local survivor: the ghost, its rotation, confirm / cancel and drawing. WHAT can be placed and
 * WHERE is pure and shared (shared/sim/placement.ts, docs/MULTIPLAYER.md §11.2); this is the client's input and view.
 *
 * From WORLD_SERVER_PHASE (client/net/authority.ts) the construction is the server's (server/sim/build.ts): the click,
 * the E and the R already ride the input command's edges, the server places (and spends the kit, ITM-09) or takes it
 * off from ITS position and aim, and the wall comes back to every client as a SolidAdd (client/net/worldMirror.ts), the
 * kit's count in the bag. Here the construction only leaves the cursor at once (a build edge, so an older bag does not
 * put it back). A cursor the server has not confirmed yet (the Place or the craft still unanswered) takes no click and no
 * E at all: one the server refused would have turned them into a shot and a pickup (client/net/authority.ts
 * `buildUnconfirmed`).
 */

export { PLACEABLES } from "shared/sim/placement";
export type { PlaceableDef } from "shared/sim/placement";

export interface Ghost {
	x: number;
	y: number;
	w: number;
	h: number;
	valid: boolean;
}

/** the ghost's drawing: the build's own sprite (no shadow: a ghost casts none) */
const GHOST_ART = new MachinesView(() => ({ x: 0, y: 0 }));

export class BuildSystem {
	/** the ghost's cell on the placement grid (the sticky deadband's memory), before any snap into an opening */
	private gridX = 0;
	private gridY = 0;
	private ghostX = 0;
	private ghostY = 0;
	private ghostW = 0;
	private ghostH = 0;
	private ghostValid = false;
	/** what the ghost is (its tag) and whether it stands turned a quarter (a rotated or snapped barricade or door) */
	private ghostTag = "";
	private ghostTurned = false;
	/** why the ghost is red (ITM-11), said on a refused click */
	private ghostBlock?: PlaceBlock;
	/** false until the first frame of build mode, so the ghost does not stick to a stale cell */
	private hasGhost = false;
	private rot = 0;
	private active = false;

	rotate(): void {
		this.rot = (this.rot + 1) % 4;
	}

	handleInput(refs: GameRefs, input: InputState): boolean {
		if (refs.pendingPlace < 0) {
			this.active = false;
			return false;
		}
		if (!this.active) {
			this.active = true;
			this.rot = 0;
		}
		if (input.reloadPressed) {
			this.rotate();
		}
		// (the security review of 0a7561e, 6) a construction the SERVER has not confirmed yet -- the Place or the craft
		// that put it on this cursor is still unanswered -- may be one it refused: there it has no cursor, and the click
		// would be a shot, E a pickup. Until the bag answers, the click and E do nothing, here or on the wire (client/net/
		// netClient.ts reads these very flags after this frame's systems); the first press after the answer is the build's
		if ((input.attackPressed || input.actionPressed) && buildUnconfirmed()) {
			if (input.attackPressed) input.attackBlocked = true;
			input.attackPressed = false;
			input.actionPressed = false;
			return true;
		}
		if (input.actionPressed) {
			this.cancel(refs);
			input.attackBlocked = true;
			return true;
		}
		if (input.attackPressed) {
			this.confirm(refs);
			input.attackBlocked = true;
			return true;
		}
		return true;
	}

	update(refs: GameRefs): void {
		if (refs.pendingPlace < 0) {
			this.active = false;
			return;
		}
		const def = PLACEABLES[refs.pendingPlace];
		if (def === undefined) {
			this.clearCursor(refs);
			return;
		}
		const p = refs.player;
		// the server's own rule (shared/sim/placement.ts `placeGhost`): aimed with a deadband -- the drawn position
		// carries the server's per-frame correction -- filling a doorway or a window (EDI-13), else slid to fit (ITM-13)
		const placed = placeGhost(
			refs.world,
			def,
			p.x,
			p.y,
			p.angle,
			this.rot,
			this.hasGhost ? this.gridX : undefined,
			this.hasGhost ? this.gridY : undefined,
		);
		this.gridX = placed.aimed.x;
		this.gridY = placed.aimed.y;
		const g = placed.rect;
		this.ghostX = g.x;
		this.ghostY = g.y;
		this.ghostW = g.w;
		this.ghostH = g.h;
		this.ghostTag = def.tag;
		this.ghostTurned = def.rotatable && g.w !== def.w;
		this.hasGhost = true;
		// EDI-34: someone else's house is theirs to build in (the slot the server gave us; -1 offline: no houses)
		const me = selfSlot();
		this.ghostBlock = placementBlocker(refs.world, g, refs.players, refs.zombies, def, p, me >= 0 ? me : undefined);
		this.ghostValid = this.ghostBlock === undefined;
	}

	private confirm(refs: GameRefs): void {
		if (!this.ghostValid) {
			// heard, not only seen: the ghost is red (./buildCues.ts -> the build-deny sound), and told why (ITM-11)
			noteRefused();
			if (this.ghostBlock !== undefined) {
				fxMessage(refs, langGet(placeBlockText(this.ghostBlock), refs.save.settings.langType), refs.player);
			}
			return;
		}
		const def = PLACEABLES[refs.pendingPlace];
		if (def === undefined) return;
		notePlaced();
		if (serverOwnsWorld()) {
			this.leaveCursor(refs);
			return;
		}
		// offline, the kit (ITM-09) is spent here, as the server spends it where it places it -- right after the wall
		// goes up, like the server; gone from the backpack meanwhile, it comes off the cursor and nothing is built
		const kit = refs.pendingKit === true;
		if (kit && countItem(refs.save, ItemKind.Etc, refs.pendingPlace) < 1) {
			this.clearCursor(refs);
			return;
		}
		const r = { x: this.ghostX, y: this.ghostY, w: this.ghostW, h: this.ghostH };
		addSolid(refs.world, placedSolid(def, r, this.rot, refs.world));
		if (kit) removeItem(refs.save, ItemKind.Etc, refs.pendingPlace, 1);
		this.clearCursor(refs);
	}

	private clearCursor(refs: GameRefs): void {
		refs.pendingPlace = -1;
		refs.pendingKit = undefined;
		this.active = false;
	}

	/** F3: the server places it or takes it off; the cursor frees at once and the bag says what really happened */
	private leaveCursor(refs: GameRefs): void {
		this.clearCursor(refs);
		noteBuildEdge();
	}

	/** ITM-09: the kit never left the backpack -- nothing to give back, and never a recipe's ingredients */
	private cancel(refs: GameRefs): void {
		if (serverOwnsWorld()) {
			this.leaveCursor(refs);
			return;
		}
		this.clearCursor(refs);
	}

	draw(renderer: Renderer, cam: Camera): void {
		if (!this.active || this.ghostW <= 0) return;
		const color = this.ghostValid ? COLORS.uiGreen : COLORS.uiRed;
		const cx = this.ghostX + this.ghostW / 2;
		const cy = this.ghostY + this.ghostH / 2;
		// the piece itself, see-through (the owner, 2026-12-19: it was the same flat box for every build), in a box of
		// the verdict's colour: green where it can stand, red where it cannot
		const art = GHOST_ART.ghost(renderer, cam, this.ghostTag, cx, cy, this.ghostTurned, 0.55, Z.outline);
		renderer.drawRect(cam, cx, cy, {
			w: this.ghostW,
			h: this.ghostH,
			color,
			alpha: art ? (this.ghostValid ? 0.2 : 0.4) : 0.45,
			stroke: color,
			strokeThickness: 2,
			zIndex: Z.outline + 6,
		});
	}

	getGhost(): Ghost | undefined {
		if (!this.active || this.ghostW <= 0) return undefined;
		return { x: this.ghostX, y: this.ghostY, w: this.ghostW, h: this.ghostH, valid: this.ghostValid };
	}
}
