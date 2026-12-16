/*
 * The thin health bar over a boss in the world (docs/DESIGN_RULES.md UI-24): the big bar at the top of the HUD says how the
 * fight stands, this one says WHICH body it is -- the one you are looking at, in the dark, in a crowd.
 *
 * It is the ally's bar (allyPlate.ts), nothing new: the same track (`popover` at TRANSPARENCY.nameplate, ringed in `border`,
 * corners at RADIUS.sm), a fill in the boss colour (GAME.rare, as the big bar's) instead of the survivors' red. It is drawn
 * over the night's light map (the plates' layer: a boss stays readable at night, as an ally does) and under the HUD; it
 * hangs from the boss's top (`bossHitRadius`, its head for the centipede), a little wider than an ally's bar. No text, so
 * no word to translate and no contour to avoid; it never takes input; nothing moves with Reduce Motion that did not
 * already -- the bar is where the boss is, and only its fill changes.
 *
 * One pooled plate per boss, built the first frame a boss is in view and kept while it stays in the snapshot; a plate
 * whose boss has been out of the list for RETIRE_S is destroyed (the boss died, or went out of the server's range). Every
 * frame after the build writes only what changed and creates nothing (test:hud).
 */
import { Camera, ViewRect } from "shared/engine/camera";
import { BossState, bossHitRadius } from "shared/game/entities";
import { bossRatio } from "../ui/hudBoss";
import { GAME, RADIUS, THEME, TRANSPARENCY } from "../ui/theme";
import { addStroke, onLayoutChange, uiScale } from "../ui/widgets";
import { circleInView } from "./drawKit";

/** a plate whose boss has been out of the list this long is destroyed (the server's despawn, with slack) */
const RETIRE_S = 3;
/** world units from the boss's top to the bar's bottom edge */
const PLATE_GAP = 10;
/** margin around the body when culling: the bar hangs above it */
const CULL_MARGIN = 60;
/** design sizes (screen px before the UI scale): a little wider than an ally's 48 x 5 */
const BAR_W = 72;
const BAR_H = 6;
/** the fill is written in steps of this */
const RATIO_STEP = 1 / 64;

/** one boss's bar: its host (full-screen, hidden when the boss is not in view), the track and the fill */
class BossPlate {
	/** os.clock of the last frame its boss was in the list */
	seen = 0;
	private readonly host: Frame;
	private readonly track: Frame;
	private readonly fill: Frame;
	private scale = 1;
	private shown = false;
	private lastX = math.huge;
	private lastY = math.huge;
	private lastRatio = -1;
	/** the bar has to be sized again: the UI scale changed */
	private barDirty = true;

	constructor(parent: GuiObject, zIndex: number, id: number) {
		const host = new Instance("Frame");
		host.Name = `Boss_${id}`;
		host.Size = UDim2.fromScale(1, 1);
		host.BackgroundTransparency = 1;
		host.BorderSizePixel = 0;
		host.ZIndex = zIndex;
		host.Active = false;
		host.Visible = false;
		host.Parent = parent;

		const track = new Instance("Frame");
		track.Name = "Health";
		track.AnchorPoint = new Vector2(0.5, 1);
		track.BackgroundColor3 = THEME.popover;
		track.BackgroundTransparency = TRANSPARENCY.nameplate;
		track.BorderSizePixel = 0;
		track.ClipsDescendants = true;
		track.ZIndex = 3;
		const trackCorner = new Instance("UICorner");
		trackCorner.Parent = track;
		addStroke(track, THEME.border);

		const fill = new Instance("Frame");
		fill.Name = "Fill";
		fill.AnchorPoint = new Vector2(0, 0.5);
		fill.Position = UDim2.fromScale(0, 0.5);
		fill.BackgroundColor3 = GAME.rare;
		fill.BorderSizePixel = 0;
		fill.ZIndex = 4;
		const fillCorner = new Instance("UICorner");
		fillCorner.Parent = fill;
		fill.Parent = track;
		track.Parent = host;

		onLayoutChange(host, () => {
			const s = uiScale();
			this.scale = s;
			const px = (v: number): number => math.max(1, math.round(v * s));
			trackCorner.CornerRadius = new UDim(0, px(RADIUS.sm));
			fillCorner.CornerRadius = new UDim(0, px(RADIUS.sm));
			this.barDirty = true;
		});

		this.host = host;
		this.track = track;
		this.fill = fill;
	}

	/** position and fill for this frame; only changed properties reach the engine */
	update(cam: Camera, b: BossState, clock: number): void {
		this.seen = clock;
		if (!this.shown) {
			this.shown = true;
			this.host.Visible = true;
		}
		if (this.barDirty) {
			this.barDirty = false;
			const s = this.scale;
			this.track.Size = UDim2.fromOffset(math.max(1, math.round(BAR_W * s)), math.max(1, math.round(BAR_H * s)));
			this.lastX = math.huge;
		}
		const at = cam.worldToScreen(b.x, b.y - bossHitRadius(b) - PLATE_GAP);
		const x = math.round(at.x);
		const y = math.round(at.y);
		if (x !== this.lastX || y !== this.lastY) {
			this.lastX = x;
			this.lastY = y;
			this.track.Position = UDim2.fromOffset(x, y);
		}
		const ratio = math.round(bossRatio(b) / RATIO_STEP) * RATIO_STEP;
		if (ratio !== this.lastRatio) {
			this.lastRatio = ratio;
			this.fill.Size = new UDim2(ratio, 0, 1, 0);
			this.fill.Visible = ratio > 0.001;
		}
	}

	/** its boss is off screen: the instances stay, nothing shows */
	hide(): void {
		if (!this.shown) return;
		this.shown = false;
		this.host.Visible = false;
	}

	destroy(): void {
		this.host.Destroy();
	}
}

/** the pool of bars over the bosses in view (client/gameLoop.ts `drawBossPlates`) */
export class BossPlates {
	private readonly pool = new Map<number, BossPlate>();
	private readonly gone = new Array<number>();
	private pooled = 0;

	/**
	 * Every frame: a bar over each boss in `bosses` that is in view (`v`), hidden for one that is not, a plate built the
	 * first frame a boss is seen and retired RETIRE_S after it left the list. `parent` and `zIndex` are the layer and the
	 * level the survivors' plates use.
	 */
	update(
		parent: GuiObject,
		zIndex: number,
		cam: Camera,
		v: ViewRect,
		bosses: ReadonlyArray<BossState>,
		clock: number,
	): void {
		for (const b of bosses) {
			if (b.dead) continue;
			let plate = this.pool.get(b.id);
			if (plate === undefined) {
				plate = new BossPlate(parent, zIndex, b.id);
				plate.seen = clock;
				this.pool.set(b.id, plate);
				this.pooled += 1;
			}
			if (circleInView(b.x, b.y, bossHitRadius(b) + CULL_MARGIN, v)) {
				plate.update(cam, b, clock);
			} else {
				plate.seen = clock;
				plate.hide();
			}
		}
		if (this.pooled === 0) return;
		const gone = this.gone;
		gone.clear();
		for (const [id, plate] of this.pool) {
			if (clock - plate.seen > RETIRE_S) gone.push(id);
		}
		for (const id of gone) {
			this.pool.get(id)?.destroy();
			this.pool.delete(id);
			this.pooled -= 1;
		}
	}

	/** leaving the game screen: every bar off, the pool kept */
	hide(): void {
		for (const [, plate] of this.pool) plate.hide();
	}

	/** a new world: the old town's bosses are gone, and so are their bars */
	destroy(): void {
		for (const [, plate] of this.pool) plate.destroy();
		this.pool.clear();
		this.pooled = 0;
	}

	/** how many bars are pooled (tests) */
	count(): number {
		return this.pooled;
	}
}
