/*
 * The level under every zombie and, once it takes damage, its health bar (docs/DESIGN_RULES.md IA-11). The owner,
 * 29 Dec 2026: "Tem que mostrar o nível dos inimigos pro baixo e a saúde ao causar dano".
 *
 *              (zombie)
 *             ▬▬▬▬▬▬▬▬       <- only for HURT_SHOW_S after it takes damage
 *               LV 3         <- always, while the body is seen
 *
 * UNDER the body, so it never fights the awareness mark over the head (IA-05). Text straight on the ground, with the
 * kit's pixel shadow and no contour (UI-04), like the survivors' nameplates; white, and the danger orange from
 * DANGER_LEVEL up, so a strong one is picked out of a crowd (the number says it too: colour is never the only cue).
 * The bar is the ally's (allyPlate.ts), smaller: `popover` track ringed in `border`, the HP red.
 *
 * A horde on a phone must stay readable: two levels that would land on each other are not both written (a hurt body's
 * first, then the ones already written, so nothing flickers); the bars always are. A tag never covers a survivor (it
 * slides aside, as the marks do), shows only as much as the zombie does (its `alpha`, and at night this screen's light
 * on its ground), and not at all under a closed roof (EDI-04): nothing the game hides is told by a number.
 *
 * Pooled: a tag is built the first time the screen needs one more, then moved and reused; a frame like the last one
 * writes nothing (test:hud).
 */
import { Camera, ViewRect } from "shared/engine/camera";
import { lightAt } from "shared/engine/renderer";
import { ZombieState, zombieRadius } from "shared/game/entities";
import { WorldData } from "shared/game/world";
import { langGet } from "shared/data/lang";
import { fixedTextPx, textShadow } from "../ui/skin";
import { GAME, OVER_WORLD, RADIUS, TEXT, THEME, TRANSPARENCY, fontOf } from "../ui/theme";
import { addStroke, onLayoutChange, uiScale } from "../ui/widgets";
import { MarkAvoid, MarkNight, NIGHT_FROM, NIGHT_FULL, NIGHT_MIN, underRoof } from "./zombieAwareness";

/** how long the bar stays after the last damage (s): the boss bar's own linger (UI-24) */
export const HURT_SHOW_S = 3;
/** from this level the number is written in the danger colour: zone 4 is where the feed says "dangerous dead ahead" */
export const DANGER_LEVEL = 4;
/** design sizes (screen px before the UI scale) */
export const TAG_TEXT = TEXT.xs - 2;
export const BAR_W = 28;
export const BAR_H = 4;
/** the room a level takes: two nearer than this would be one smear, so the second is not written */
export const LABEL_W = 30;
export const LABEL_H = 11;
/** between the body and the bar, and the bar and the level */
const GAP = 1;
/** the whole tag, bar + gap + level: the parts are placed as shares of it, so only the holder is ever resized */
const TAG_H = BAR_H + GAP + LABEL_H;
/** world units around a survivor's centre that a tag never covers */
export const TAG_CLEAR = 24;
/** transparency and bar fill are written in these steps */
const ALPHA_STEP = 1 / 8;
const RATIO_STEP = 1 / 32;

/** one tag's Instances: handed from a zombie that left to one that arrived, never destroyed with the run */
class Tag {
	readonly holder: Frame;
	private readonly track: Frame;
	private readonly stroke: UIStroke;
	private readonly fill: Frame;
	private readonly label: TextLabel;
	private readonly trackCorner: UICorner;
	private readonly fillCorner: UICorner;
	private lastX = math.huge;
	private lastY = math.huge;
	private lastScale = 0;
	private lastLevel = -1;
	private lastRatio = -1;
	private lastAlpha = -1;
	private barOn = false;
	private textOn = false;
	private shown = false;

	constructor(
		parent: GuiObject,
		private readonly word: string,
	) {
		const holder = new Instance("Frame");
		holder.Name = "Tag";
		holder.AnchorPoint = new Vector2(0.5, 0);
		holder.BackgroundTransparency = 1;
		holder.BorderSizePixel = 0;
		holder.Active = false;
		holder.Visible = false;
		holder.ZIndex = 1;

		const track = new Instance("Frame");
		track.Name = "Health";
		track.AnchorPoint = new Vector2(0.5, 0);
		track.BackgroundColor3 = THEME.popover;
		track.BorderSizePixel = 0;
		track.ClipsDescendants = true;
		track.Visible = false;
		track.ZIndex = 2;
		const trackCorner = new Instance("UICorner");
		trackCorner.Parent = track;
		const stroke = addStroke(track, THEME.border);

		const fill = new Instance("Frame");
		fill.Name = "Fill";
		fill.BackgroundColor3 = GAME.hp;
		fill.BorderSizePixel = 0;
		fill.ZIndex = 3;
		const fillCorner = new Instance("UICorner");
		fillCorner.Parent = fill;
		fill.Parent = track;
		track.Parent = holder;

		const label = new Instance("TextLabel");
		label.Name = "Level";
		label.AnchorPoint = new Vector2(0.5, 0);
		label.BackgroundTransparency = 1;
		label.BorderSizePixel = 0;
		label.Active = false;
		// set once, before textShadow: its copy takes the size and the anchor when it is made and keeps them
		label.Position = UDim2.fromScale(0.5, (BAR_H + GAP) / TAG_H);
		label.Size = UDim2.fromScale(1, LABEL_H / TAG_H);
		label.FontFace = fontOf("sans", Enum.FontWeight.Bold);
		label.TextColor3 = OVER_WORLD.name;
		label.TextStrokeTransparency = 1;
		label.AutoLocalize = false;
		label.Text = "";
		label.Visible = false;
		label.ZIndex = 3;
		label.Parent = holder;
		textShadow(label);
		holder.Parent = parent;

		this.holder = holder;
		this.track = track;
		this.stroke = stroke;
		this.fill = fill;
		this.label = label;
		this.trackCorner = trackCorner;
		this.fillCorner = fillCorner;
	}

	private resize(s: number): void {
		const px = (v: number): number => math.max(1, math.round(v * s));
		this.holder.Size = UDim2.fromOffset(px(LABEL_W), px(TAG_H));
		this.track.Position = UDim2.fromScale(0.5, 0);
		this.track.Size = UDim2.fromOffset(px(BAR_W), px(BAR_H));
		this.label.TextSize = fixedTextPx(TAG_TEXT);
		this.trackCorner.CornerRadius = new UDim(0, px(RADIUS.sm));
		this.fillCorner.CornerRadius = new UDim(0, px(RADIUS.sm));
	}

	/** (x, y) = screen px of the tag's top-centre; only what changed reaches the engine */
	show(
		x: number,
		y: number,
		scale: number,
		level: number,
		health: number,
		bar: boolean,
		text: boolean,
		alpha: number,
	): void {
		if (scale !== this.lastScale) {
			this.lastScale = scale;
			this.resize(scale);
		}
		if (x !== this.lastX || y !== this.lastY) {
			this.lastX = x;
			this.lastY = y;
			this.holder.Position = UDim2.fromOffset(x, y);
		}
		if (level !== this.lastLevel) {
			this.lastLevel = level;
			this.label.Text = `${this.word} ${level}`;
			this.label.TextColor3 = level >= DANGER_LEVEL ? OVER_WORLD.danger : OVER_WORLD.name;
		}
		if (bar !== this.barOn) {
			this.barOn = bar;
			this.track.Visible = bar;
		}
		if (bar) {
			const ratio = math.clamp(math.ceil(health / RATIO_STEP) * RATIO_STEP, 0, 1);
			if (ratio !== this.lastRatio) {
				this.lastRatio = ratio;
				this.fill.Size = UDim2.fromScale(ratio, 1);
			}
		}
		if (text !== this.textOn) {
			this.textOn = text;
			this.label.Visible = text;
		}
		if (alpha !== this.lastAlpha) {
			this.lastAlpha = alpha;
			this.label.TextTransparency = 1 - alpha;
			this.track.BackgroundTransparency = 1 - alpha * (1 - TRANSPARENCY.nameplate);
			this.stroke.Transparency = 1 - alpha;
			this.fill.BackgroundTransparency = 1 - alpha;
		}
		if (!this.shown) {
			this.shown = true;
			this.holder.Visible = true;
		}
	}

	hide(): void {
		if (!this.shown) return;
		this.shown = false;
		this.holder.Visible = false;
	}
}

/** what this screen remembers about one body */
interface Body {
	/** 0..1, as last seen: a fall from it is damage */
	health: number;
	/** seconds since it last took damage */
	hurtT: number;
	seen: number;
	level: number;
	/** screen px of this frame's tag, its opacity, and whether its level is written */
	x: number;
	y: number;
	alpha: number;
	labelled: boolean;
	wasLabelled: boolean;
	tag?: Tag;
}

export class ZombieTags {
	private layer?: Frame;
	private scale = 1;
	private readonly bodies = new Map<number, Body>();
	private readonly free = new Array<Tag>();
	/** the bodies with a tag this frame, in the horde's order (reused) */
	private readonly inView = new Array<Body>();
	/** where this frame's levels are written (reused): two never land on each other */
	private readonly takenX = new Array<number>();
	private readonly takenY = new Array<number>();
	/** this frame's survivors on screen (reused) */
	private readonly avoidX = new Array<number>();
	private readonly avoidY = new Array<number>();
	private readonly gone = new Array<number>();
	private frame = 0;
	private built = 0;
	private readonly word = langGet("LV", 0);

	constructor(
		private readonly parent: GuiObject,
		private readonly zIndex: number,
	) {}

	/** how many tags have been built (tests: the pool) */
	count(): number {
		return this.built;
	}

	private root(): Frame {
		let layer = this.layer;
		if (layer === undefined) {
			const f = new Instance("Frame");
			f.Name = "ZombieTags";
			f.Size = UDim2.fromScale(1, 1);
			f.BackgroundTransparency = 1;
			f.BorderSizePixel = 0;
			f.Active = false;
			f.ZIndex = this.zIndex;
			f.Parent = this.parent;
			onLayoutChange(f, () => {
				this.scale = uiScale();
			});
			this.layer = f;
			layer = f;
		}
		return layer;
	}

	private release(b: Body): void {
		const tag = b.tag;
		if (tag === undefined) return;
		tag.hide();
		this.free.push(tag);
		b.tag = undefined;
	}

	/** nothing shows and nothing is remembered: leaving the game screen */
	hide(): void {
		for (const [, b] of this.bodies) this.release(b);
		this.bodies.clear();
	}

	destroy(): void {
		this.layer?.Destroy();
		this.layer = undefined;
		this.bodies.clear();
		this.free.clear();
		this.built = 0;
	}

	/**
	 * One frame. `avoid` are the survivors a tag must never cover, `world` lets a roof hide what is under it
	 * (undefined: nothing is hidden) and `night` dims a tag to the light on the ground under its zombie, as the
	 * awareness marks do (client/view/zombieAwareness.ts).
	 */
	draw(
		cam: Camera,
		v: ViewRect,
		zombies: ReadonlyArray<ZombieState>,
		avoid: ReadonlyArray<MarkAvoid>,
		dt: number,
		world?: WorldData,
		night?: MarkNight,
	): void {
		this.root();
		this.frame += 1;
		const nightK =
			night !== undefined ? math.clamp((night.dark - NIGHT_FROM) / (NIGHT_FULL - NIGHT_FROM), 0, 1) : 0;
		const s = this.scale;
		const inView = this.inView;
		inView.clear();
		const avoidX = this.avoidX;
		const avoidY = this.avoidY;
		avoidX.clear();
		avoidY.clear();
		for (const a of avoid) {
			cam.project(a.x, a.y);
			avoidX.push(cam.screenX);
			avoidY.push(cam.screenY);
		}
		// half a tag's width plus the survivor's clearance, and the tag's own height
		const clear = TAG_CLEAR * cam.zoom;
		const halfW = (LABEL_W * s) / 2;
		const tagH = TAG_H * s;
		for (const z of zombies) {
			const health = math.clamp(z.health ?? (z.hpMax > 0 ? z.hp / z.hpMax : 1), 0, 1);
			let b = this.bodies.get(z.id);
			if (b === undefined) {
				// first sight of this body: however hurt it already is, nobody was seen hitting it
				b = {
					health,
					hurtT: HURT_SHOW_S,
					seen: 0,
					level: 1,
					x: 0,
					y: 0,
					alpha: 0,
					labelled: false,
					wasLabelled: false,
				};
				this.bodies.set(z.id, b);
			} else {
				b.hurtT = health < b.health ? 0 : b.hurtT + dt;
				b.health = health;
			}
			b.seen = this.frame;
			b.level = z.level ?? 1;
			b.wasLabelled = b.labelled;
			b.labelled = false;
			let alpha = math.clamp(z.alpha, 0, 1);
			const rad = zombieRadius(z);
			// hp is 0 only for a body that is down (the lit exploder, drawn walking for its fuse)
			let visible =
				z.hp > 0 &&
				alpha > 0.02 &&
				z.x + rad >= v.minX &&
				z.x - rad <= v.maxX &&
				z.y + rad >= v.minY - 40 &&
				z.y - rad <= v.maxY;
			if (visible && world !== undefined && underRoof(world, z.x, z.y)) visible = false;
			if (visible && night !== undefined && nightK > 0) {
				const lit = 1 - nightK * (1 - lightAt(night.lights, z.x, z.y));
				if (lit < NIGHT_MIN) visible = false;
				alpha *= lit;
			}
			alpha = math.round(alpha / ALPHA_STEP) * ALPHA_STEP;
			if (!visible || alpha <= 0) {
				this.release(b);
				continue;
			}
			b.alpha = alpha;
			cam.project(z.x, z.y);
			let x = cam.screenX;
			const y = cam.screenY + rad * cam.zoom + GAP * s;
			// never over a survivor: slide sideways, away from them (IA-05's rule)
			for (let i = 0; i < avoidX.size(); i++) {
				const reach = halfW + clear;
				if (math.abs(x - avoidX[i]) >= reach) continue;
				if (y >= avoidY[i] + clear || y + tagH <= avoidY[i] - clear) continue;
				x = avoidX[i] + (x >= avoidX[i] ? reach : -reach);
			}
			b.x = math.round(x);
			b.y = math.round(y);
			inView.push(b);
		}

		// which levels are written: the hurt bodies' first, then the ones already written, then the rest
		this.takenX.clear();
		this.takenY.clear();
		const w = LABEL_W * s;
		const h = LABEL_H * s;
		for (const b of inView) if (b.hurtT < HURT_SHOW_S) this.claim(b, w, h);
		for (const b of inView) if (b.hurtT >= HURT_SHOW_S && b.wasLabelled) this.claim(b, w, h);
		for (const b of inView) if (b.hurtT >= HURT_SHOW_S && !b.wasLabelled) this.claim(b, w, h);

		// the bodies that are gone give their tags back before new ones are asked for
		const gone = this.gone;
		gone.clear();
		for (const [id, b] of this.bodies) {
			if (b.seen !== this.frame) gone.push(id);
		}
		for (const id of gone) {
			const b = this.bodies.get(id);
			if (b !== undefined) this.release(b);
			this.bodies.delete(id);
		}

		for (const b of inView) {
			const bar = b.hurtT < HURT_SHOW_S;
			if (!bar && !b.labelled) {
				this.release(b);
				continue;
			}
			let tag = b.tag;
			if (tag === undefined) {
				tag = this.free.pop();
				if (tag === undefined) {
					tag = new Tag(this.root(), this.word);
					this.built += 1;
				}
				b.tag = tag;
			}
			tag.show(b.x, b.y, s, b.level, b.health, bar, b.labelled, b.alpha);
		}
	}

	/** writes `b`'s level unless one already written is in the way */
	private claim(b: Body, w: number, h: number): void {
		const takenX = this.takenX;
		const takenY = this.takenY;
		for (let i = 0; i < takenX.size(); i++) {
			if (math.abs(takenX[i] - b.x) < w && math.abs(takenY[i] - b.y) < h) return;
		}
		takenX.push(b.x);
		takenY.push(b.y);
		b.labelled = true;
	}
}
