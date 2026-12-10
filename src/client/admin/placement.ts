import type { GameContext } from "shared/game/context";
import type { ItemGroup } from "shared/admin/ops";
import { TEXT, THEME, TRANSPARENCY, space } from "../ui/theme";
import { Button, Card, makeAnchored, makeLabel } from "../ui/widgets";
import { inputDevice, touchOffset } from "../ui/device";
import { toast } from "../ui/popup";
import type { PlacementPreview } from "./overlay";
import type { ActionResult, AdminWorld, SpawnKind, StructureKind, WorldPoint } from "./world";
import { logLocal } from "./net";

/*
 * "Click to place" mode of the admin panel: a ghost with the real footprint follows the cursor (snapped to the
 * nearest free point, never inside a solid), left click places, Shift+click keeps the mode for more, right click or
 * the panel key (F2 / `) cancels. Everything goes through AdminWorld -- on a server-owned world, a request the server
 * validates and runs, whose answer is the toast (success only on its OK) and which it logs itself.
 */

const UserInputService = game.GetService("UserInputService");

/** the preview searches a smaller area than a real spawn (it runs every frame) */
const PREVIEW_SEARCH = 160;

export type PlacementSpec =
	| { kind: "zombie"; spawn: SpawnKind; count: number; chase: boolean; label: string }
	| { kind: "item"; group: ItemGroup; index: number; count: number; label: string }
	| { kind: "structure"; structure: StructureKind; label: string }
	/** takes down the construction nearest to the click, whoever built it */
	| { kind: "remove"; label: string }
	| { kind: "teleport"; label: string };

function fmtPoint(p: WorldPoint): string {
	return `(${math.floor(p.x)}, ${math.floor(p.y)})`;
}

export class Placement {
	private spec?: PlacementSpec;
	private pill?: Frame;
	/** on a phone: the point of the last tap on the map, where the ghost stands until PLACE confirms it */
	private target?: WorldPoint;
	private touchMode = false;
	private keepPlacing = false;
	private tapConn?: RBXScriptConnection;
	/** the next game-side action press (right click) belongs to the placement, not to the survivor */
	swallowAction = false;

	constructor(
		private readonly ctx: GameContext,
		private readonly world: AdminWorld,
		private readonly gui: ScreenGui,
	) {}

	active(): boolean {
		return this.spec !== undefined;
	}

	begin(spec: PlacementSpec): void {
		if (!this.world.ready()) {
			toast(this.ctx, "Start a run first: world tools need your survivor in the town", "error");
			return;
		}
		this.spec = spec;
		this.touchMode = inputDevice() === "touch";
		this.target = undefined;
		this.keepPlacing = false;
		if (this.touchMode) {
			// a phone has no cursor: a tap on the map picks the point, the PLACE plate confirms it, and the sticks
			// stand aside (a thumb on a floating stick would drive the survivor instead)
			this.ctx.input.sticksLocked = true;
			this.tapConn?.Disconnect();
			this.tapConn = UserInputService.InputBegan.Connect((obj, gpe) => {
				if (gpe || this.spec === undefined || obj.UserInputType !== Enum.UserInputType.Touch) return;
				const off = touchOffset();
				this.target = this.world.screenToWorld(obj.Position.X + off.X, obj.Position.Y + off.Y);
			});
		}
		this.showPill(spec);
	}

	cancel(): void {
		this.spec = undefined;
		this.world.setPreview(undefined);
		this.pill?.Destroy();
		this.pill = undefined;
		this.tapConn?.Disconnect();
		this.tapConn = undefined;
		this.target = undefined;
		this.ctx.input.sticksLocked = false;
	}

	private showPill(spec: PlacementSpec): void {
		this.pill?.Destroy();
		const w = 620;
		const h = this.touchMode ? 108 : 52;
		const box = makeAnchored(this.gui, "PlacementPill", 0.5, 0, w, h, 0, 84, true);
		box.ZIndex = 50;
		const card = Card(box, "Card", {
			x: 0,
			y: 0,
			w,
			h,
			variant: "popover",
			transparency: TRANSPARENCY.hud,
			border: THEME.ring,
			zIndex: 50,
		});
		makeLabel(
			card,
			"Title",
			`Placing: ${spec.label}`,
			space(4),
			4,
			w - space(8),
			24,
			TEXT.sm,
			THEME.popoverForeground,
			{
				font: "label",
				align: "left",
				zIndex: 51,
			},
		);
		makeLabel(
			card,
			"Hint",
			this.touchMode
				? "Tap the map to choose the spot · PLACE puts it there · KEEP stays armed"
				: "Click the map · Shift+click keeps placing · right-click or F2 cancels",
			space(4),
			26,
			w - space(8),
			20,
			TEXT.xs,
			THEME.mutedForeground,
			{ align: "left", zIndex: 51 },
		);
		if (this.touchMode) {
			// thumb-sized plates: nothing else on a phone can place, keep or cancel
			const bw = (w - space(4) * 2 - 16) / 3;
			const by = 52;
			Button(card, "Place", "PLACE", {
				x: space(4),
				y: by,
				w: bw,
				h: 48,
				variant: "default",
				zIndex: 52,
				onClick: () => this.place(this.keepPlacing),
			});
			const keep = Button(card, "Keep", "KEEP: OFF", {
				x: space(4) + bw + 8,
				y: by,
				w: bw,
				h: 48,
				variant: "secondary",
				zIndex: 52,
				onClick: () => {
					this.keepPlacing = !this.keepPlacing;
					const text = this.keepPlacing ? "KEEP: ON" : "KEEP: OFF";
					const label = keep.FindFirstChild("Label");
					if (label !== undefined && label.IsA("TextLabel")) label.Text = text;
					else keep.Text = text;
				},
			});
			Button(card, "Cancel", "CANCEL", {
				x: space(4) + (bw + 8) * 2,
				y: by,
				w: bw,
				h: 48,
				variant: "destructive",
				zIndex: 52,
				onClick: () => this.cancel(),
			});
		}
		this.pill = box;
	}

	/** where the cursor points (a phone: the last tap, or nothing until one lands) */
	private cursorWorld(): WorldPoint | undefined {
		if (this.touchMode) return this.target;
		const m = UserInputService.GetMouseLocation();
		return this.world.screenToWorld(m.X, m.Y);
	}

	/** where the current spec would go for the cursor at `c`, and whether it can */
	private resolve(c: WorldPoint): PlacementPreview | undefined {
		const spec = this.spec;
		if (spec === undefined) return undefined;
		const player = this.world.playerPosition();
		const inRange = (p: WorldPoint, range: number): boolean =>
			math.abs(p.x - player.x) <= range && math.abs(p.y - player.y) <= range;
		if (spec.kind === "structure") {
			const [w, h] = this.world.structureSize(spec.structure);
			return {
				shape: "rect",
				x: c.x,
				y: c.y,
				cursorX: c.x,
				cursorY: c.y,
				r: 0,
				w,
				h,
				count: 1,
				valid: this.world.canPlaceStructure(spec.structure, c.x, c.y),
			};
		}
		if (spec.kind === "remove") {
			// the footprint that would come down (red: nothing within reach of the cursor)
			const s = this.world.structureNear(c.x, c.y);
			return {
				shape: s !== undefined ? "rect" : "circle",
				x: s !== undefined ? s.x + s.w / 2 : c.x,
				y: s !== undefined ? s.y + s.h / 2 : c.y,
				cursorX: c.x,
				cursorY: c.y,
				r: 18,
				w: s?.w ?? 0,
				h: s?.h ?? 0,
				count: 1,
				valid: s !== undefined,
			};
		}
		let r = 18;
		let count = 1;
		let range = math.huge;
		if (spec.kind === "zombie") {
			r = this.world.spawnRadius(spec.spawn);
			count = spec.count;
			// bosses are not recycled by the spawner; zombies too far from the survivor are
			if (spec.spawn.sub(1, 4) !== "boss") range = this.world.spawnRange("zombie");
		} else if (spec.kind === "item") {
			r = 10;
			range = this.world.spawnRange("item");
		}
		const at = this.world.freePoint(c.x, c.y, r + 2, PREVIEW_SEARCH);
		const p = at ?? c;
		return {
			shape: "circle",
			x: p.x,
			y: p.y,
			cursorX: c.x,
			cursorY: c.y,
			r,
			w: 0,
			h: 0,
			count,
			valid: at !== undefined && inRange(p, range),
		};
	}

	/** every frame while the admin panel exists */
	frame(): void {
		if (this.spec === undefined) return;
		if (!this.world.ready()) {
			this.cancel();
			return;
		}
		const c = this.cursorWorld();
		this.world.setPreview(c === undefined ? undefined : this.resolve(c));
	}

	/** left click on the map (not on a GUI) while placing */
	place(shift: boolean): void {
		const spec = this.spec;
		if (spec === undefined) return;
		const c = this.cursorWorld();
		if (c === undefined) {
			toast(this.ctx, "Tap the map first: that is where it goes", "error");
			return;
		}
		let res: ActionResult;
		let what: string;
		if (spec.kind === "zombie") {
			res = this.world.spawnZombies(spec.spawn, spec.count, c.x, c.y, spec.chase);
			what = `spawn ${spec.label} ×${spec.count} ${spec.chase ? "chasing" : "wandering"} at ${fmtPoint(c)}`;
		} else if (spec.kind === "item") {
			res = this.world.spawnItem(spec.group, spec.index, spec.count, c.x, c.y);
			what = `item ${spec.label} ×${spec.count} at ${fmtPoint(c)}`;
		} else if (spec.kind === "structure") {
			res = this.world.spawnStructure(spec.structure, c.x, c.y);
			what = `structure ${spec.label} at ${fmtPoint(c)}`;
		} else if (spec.kind === "remove") {
			res = this.world.removeStructure(c.x, c.y);
			what = `remove the construction near ${fmtPoint(c)}`;
		} else {
			res = this.world.teleport(c.x, c.y);
			what = `teleport to ${fmtPoint(c)}`;
		}
		// a server tool is logged by the server; only a tool of this client's own world is logged from here
		if (res.ok && res.audited !== true) logLocal(spec.kind === "teleport" ? "teleport" : "spawn", what);
		toast(this.ctx, res.message, res.ok ? "success" : "error");
		// a teleport is one-shot; spawns stay armed with Shift
		if (!shift || spec.kind === "teleport") {
			if (res.ok) this.cancel();
		}
	}
}
