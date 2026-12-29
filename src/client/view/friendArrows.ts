/*
 * The way to a friend you cannot see (docs/DESIGN_RULES.md MP-32). The owner's ask (2026-12-28): "faz ter uma seta na
 * tela localizando aonde está o jogador (friend) quando o amigo não está sendo visto na tela do jogador".
 *
 * One arrow per living survivor who is off this screen: the pink chevron of the maps' friend mark (`MAP.ally`, over a
 * dark rim), pinned to the edge of the screen on the straight line towards them, with their name and how far they are
 * behind it. The same list the minimap draws (client/net/netClient.ts `allyMarks`): near or past the interest ring, at
 * most three (MP-01). A fallen friend has none: there is nothing to walk to until they wake.
 *
 * It stands in the plates' layer (over the night, so it reads in the dark; under the HUD) and keeps off what the HUD
 * covers: the arrow slides in along its own line until it is clear (`arrowReach`). Where that line has no room left --
 * it would stand on your own survivor or on another arrow -- it steps to the side, a few degrees at a time, and keeps
 * pointing at the friend.
 *
 * Nothing is built inside a frame once warm: one arrow per slot, written only where something changed.
 */
import { Camera } from "shared/engine/camera";
import { MAP } from "shared/engine/mapColors";
import { RADIUS, TEXT, THEME, TRANSPARENCY, fontOf } from "../ui/theme";
import { addStroke, uiScale } from "../ui/widgets";
import { metres } from "../ui/hudNav";
import type { PxRect } from "../ui/hudConsole";
import { MAX_PLAYERS } from "shared/net/mpConfig";

/** a friend to point at: where they stand in the world, and their name */
export interface ArrowFriend {
	slot: number;
	x: number;
	y: number;
	name: string;
}

/** design sizes (screen px before the UI scale) */
const ARM = 18;
const ARM_W = 7;
/** a phone's UI scale (about 0.6) would make a mark nobody sees and a name nobody reads: the arrow stops shrinking here */
const MIN_SCALE = 0.85;
/** the dark rim round the chevron */
const RIM = 2;
/** the chevron's two strokes, each this far back from the tip's heading (the beacon's arrow, machinesView.ts) */
const CHEVRON = (145 * math.pi) / 180;
/** between the back of the chevron and the name */
const TAG_GAP = 4;
const TAG_TEXT = TEXT.sm - 1;
/** a generous width of one character of the plate's type, in text sizes */
const CHAR_W = 0.6;
const PAD_X = 6;
const PAD_Y = 2;
/** a longer display name is cut: the arrow is a pointer, not a roster */
const MAX_CHARS = 14;
/** this far inside the screen a friend counts as seen again (they are only lost past its edge): no flicker on the line */
const SEEN_MARGIN = 14;
/** between an arrow and the edge of the area it may use */
export const ARROW_EDGE = 6;
/** between an arrow and what it keeps off (the HUD, another arrow): more than the pixels its parts are rounded by */
const CLEAR = 4;
/** round the middle of the screen, where your survivor and name are: no arrow stands there (half width, up, down) */
export const SELF_HALF_W = 28;
export const SELF_UP = 28;
export const SELF_DOWN = 34;
/** an arrow with no room on its own line tries these steps to either side (radians), nearest first */
const SIDE_STEP = (6 * math.pi) / 180;
const SIDE_STEPS = 30;
const RAD_TO_DEG = 180 / math.pi;

/**
 * How far from (`cx`, `cy`) along the unit vector (`ux`, `uy`) an arrow's tip can go: the farthest point at which its
 * whole box (`box`, relative to the tip) is still inside `area` and has not yet run into any rect of `cover`. A rect that
 * already covers the middle is ignored: nothing could keep off it.
 */
export function arrowReach(
	cx: number,
	cy: number,
	ux: number,
	uy: number,
	box: PxRect,
	area: PxRect,
	cover: ReadonlyArray<PxRect>,
): number {
	// the tip may stand in `area` shrunk by the box: the ray leaves that at
	let t = math.huge;
	if (ux > 1e-6) t = math.min(t, (area[2] - box[2] - cx) / ux);
	if (ux < -1e-6) t = math.min(t, (area[0] - box[0] - cx) / ux);
	if (uy > 1e-6) t = math.min(t, (area[3] - box[3] - cy) / uy);
	if (uy < -1e-6) t = math.min(t, (area[1] - box[1] - cy) / uy);
	t = math.max(t, 0);
	for (const r of cover) {
		// the tips at which the box would come within CLEAR of `r`: `r` grown by the box and by that
		const l = r[0] - box[2] - CLEAR;
		const top = r[1] - box[3] - CLEAR;
		const right = r[2] - box[0] + CLEAR;
		const bottom = r[3] - box[1] + CLEAR;
		if (cx > l && cx < right && cy > top && cy < bottom) continue;
		let inAt = 0;
		let outAt = math.huge;
		if (math.abs(ux) > 1e-6) {
			const a = (l - cx) / ux;
			const b = (right - cx) / ux;
			inAt = math.max(inAt, math.min(a, b));
			outAt = math.min(outAt, math.max(a, b));
		} else if (cx <= l || cx >= right) {
			continue;
		}
		if (math.abs(uy) > 1e-6) {
			const a = (top - cy) / uy;
			const b = (bottom - cy) / uy;
			inAt = math.max(inAt, math.min(a, b));
			outAt = math.min(outAt, math.max(a, b));
		} else if (cy <= top || cy >= bottom) {
			continue;
		}
		if (inAt < outAt && inAt < t) t = inAt;
	}
	return t;
}

/** one stroke of the chevron: a bar turned to its heading */
function makeBar(parent: GuiObject, name: string, color: Color3, zIndex: number): Frame {
	const f = new Instance("Frame");
	f.Name = name;
	f.AnchorPoint = new Vector2(0.5, 0.5);
	f.BackgroundColor3 = color;
	f.BorderSizePixel = 0;
	f.ZIndex = zIndex;
	f.Parent = parent;
	return f;
}

/** `box` (relative to a tip) at (`x`, `y`) touches none of `cover` and not your own survivor at (`cx`, `cy`) */
function clearAt(x: number, y: number, box: PxRect, cx: number, cy: number, cover: ReadonlyArray<PxRect>): boolean {
	const l = x + box[0];
	const top = y + box[1];
	const right = x + box[2];
	const bottom = y + box[3];
	if (l < cx + SELF_HALF_W && right > cx - SELF_HALF_W && top < cy + SELF_DOWN && bottom > cy - SELF_UP) return false;
	for (const r of cover) {
		if (l < r[2] && right > r[0] && top < r[3] && bottom > r[1]) return false;
	}
	return true;
}

/** a long name cut on a character boundary, never inside a "ç" or an emoji */
function clip(name: string): string {
	const [n] = utf8.len(name);
	if (!typeIs(n, "number") || n <= MAX_CHARS) return name;
	const cut = utf8.offset(name, MAX_CHARS);
	return cut !== undefined ? `${name.sub(1, cut - 1)}…` : name;
}

/** one bar at (x, y), turned to `heading` (radians) */
function placeBar(f: Frame, x: number, y: number, heading: number): void {
	f.Position = UDim2.fromOffset(math.round(x), math.round(y));
	f.Rotation = heading * RAD_TO_DEG;
}

class Arrow {
	/** off the screen last frame (the hysteresis of SEEN_MARGIN) */
	lost = false;
	/** the last update that wanted this arrow on the screen */
	stamp = 0;
	private readonly host: Frame;
	private readonly rims: [Frame, Frame];
	private readonly bars: [Frame, Frame];
	private readonly plate: Frame;
	private readonly label: TextLabel;
	private readonly corner: UICorner;
	private shown = false;
	private name = "";
	private short = "";
	private text = "";
	private metresShown = "";
	private scale = 0;
	private lastX = math.huge;
	private lastY = math.huge;
	private lastAngle = math.huge;
	private tagW = 0;
	private tagH = 0;
	/** the step to the side it took last (radians): tried again before looking further, so it does not hop about */
	private side = 0;

	constructor(parent: GuiObject, zIndex: number, slot: number) {
		const host = new Instance("Frame");
		host.Name = `FriendArrow_${slot}`;
		host.BackgroundTransparency = 1;
		host.BorderSizePixel = 0;
		host.Size = UDim2.fromScale(1, 1);
		host.ZIndex = zIndex;
		host.Active = false;
		host.Visible = false;
		// the rims first and under the bars, so no rim crosses the other stroke at the tip
		this.rims = [makeBar(host, "Rim1", THEME.background, zIndex), makeBar(host, "Rim2", THEME.background, zIndex)];
		this.bars = [makeBar(host, "Bar1", MAP.ally, zIndex + 1), makeBar(host, "Bar2", MAP.ally, zIndex + 1)];
		const plate = new Instance("Frame");
		plate.Name = "Tag";
		plate.BackgroundColor3 = THEME.popover;
		plate.BackgroundTransparency = TRANSPARENCY.nameplate;
		plate.BorderSizePixel = 0;
		plate.ZIndex = zIndex + 1;
		const corner = new Instance("UICorner");
		corner.Parent = plate;
		addStroke(plate, THEME.border);
		const label = new Instance("TextLabel");
		label.Name = "Name";
		label.BackgroundTransparency = 1;
		label.BorderSizePixel = 0;
		label.Size = UDim2.fromScale(1, 1);
		label.TextColor3 = THEME.popoverForeground;
		label.FontFace = fontOf("sans", Enum.FontWeight.SemiBold);
		label.RichText = false;
		// a player's name is never translated, and the distance is digits and "m"
		label.AutoLocalize = false;
		label.Text = "";
		label.ZIndex = zIndex + 2;
		label.Parent = plate;
		plate.Parent = host;
		host.Parent = parent;
		this.host = host;
		this.plate = plate;
		this.label = label;
		this.corner = corner;
	}

	/** the sizes at the UI scale, written when it changes */
	private resize(): void {
		const s = math.max(uiScale(), MIN_SCALE);
		if (s === this.scale) return;
		this.scale = s;
		const px = (v: number): number => math.max(1, math.round(v * s));
		for (const f of this.rims) f.Size = UDim2.fromOffset(px(ARM + RIM * 2), px(ARM_W + RIM * 2));
		for (const f of this.bars) f.Size = UDim2.fromOffset(px(ARM), px(ARM_W));
		this.label.TextSize = px(TAG_TEXT);
		this.corner.CornerRadius = new UDim(0, px(RADIUS.sm));
		this.text = "";
		this.lastX = math.huge;
	}

	/** the name and the distance on the plate, and the plate's size with them */
	private setText(name: string, away: string): void {
		if (name !== this.name) {
			this.name = name;
			this.short = clip(name);
			this.text = "";
		}
		if (away === this.metresShown && this.text !== "") return;
		this.metresShown = away;
		const text = this.short === "" ? away : `${this.short} · ${away}`;
		if (text === this.text) return;
		this.text = text;
		this.label.Text = text;
		const s = this.scale;
		const [chars] = utf8.len(text);
		this.tagW = math.ceil(((typeIs(chars, "number") ? chars : text.size()) * TAG_TEXT * CHAR_W + PAD_X * 2) * s);
		this.tagH = math.ceil((TAG_TEXT * 1.2 + PAD_Y * 2) * s);
		this.plate.Size = UDim2.fromOffset(this.tagW, this.tagH);
		this.lastX = math.huge;
	}

	/**
	 * Where the tip goes: on the line at `angle` when there is room on it, else the nearest step to the side that has
	 * (the chevron still points along `angle`). With no room anywhere, the line after all.
	 */
	private spot(
		cx: number,
		cy: number,
		angle: number,
		box: PxRect,
		area: PxRect,
		cover: ReadonlyArray<PxRect>,
	): [number, number] {
		let lineX = cx;
		let lineY = cy;
		// the line, then the step taken last time, then further and further to either side
		for (let i = 0; i <= SIDE_STEPS * 2 + 1; i++) {
			const step = i === 0 ? 0 : i === 1 ? this.side : (i % 2 === 0 ? 1 : -1) * math.floor(i / 2) * SIDE_STEP;
			const ux = math.cos(angle + step);
			const uy = math.sin(angle + step);
			const t = arrowReach(cx, cy, ux, uy, box, area, cover);
			const x = math.round(cx + ux * t);
			const y = math.round(cy + uy * t);
			if (i === 0) {
				lineX = x;
				lineY = y;
			}
			if (clearAt(x, y, box, cx, cy, cover)) {
				this.side = step;
				return [x, y];
			}
		}
		return [lineX, lineY];
	}

	/**
	 * Stands the arrow on the line from (`cx`, `cy`) along (`ux`, `uy`), as far out as `area` and `cover` let it (see
	 * `spot`), and adds what it took to `cover`, so the next arrow keeps off it.
	 */
	show(
		cx: number,
		cy: number,
		ux: number,
		uy: number,
		name: string,
		away: string,
		area: PxRect,
		cover: Array<PxRect>,
	): void {
		this.resize();
		this.setText(name, away);
		const s = this.scale;
		const angle = math.atan2(uy, ux);
		// the chevron, relative to its tip: each stroke's centre half an arm back along its heading
		const arm = ARM * s;
		const a1 = angle + CHEVRON;
		const a2 = angle - CHEVRON;
		const m1x = math.cos(a1) * arm * 0.5;
		const m1y = math.sin(a1) * arm * 0.5;
		const m2x = math.cos(a2) * arm * 0.5;
		const m2y = math.sin(a2) * arm * 0.5;
		// the plate behind the chevron, hung by the point of its edge that faces the tip
		const back = arm * math.cos(math.pi - CHEVRON) + (TAG_GAP + ARM_W) * s;
		const ax = 0.5 + 0.5 * ux;
		const ay = 0.5 + 0.5 * uy;
		const left = -ux * back - ax * this.tagW;
		const top = -uy * back - ay * this.tagH;
		// what the whole arrow takes, round its tip: the strokes' ends, their width and rim, and the plate
		const pad = (ARM_W * 0.5 + RIM) * s;
		const box: PxRect = [
			math.min(math.min(0, m1x * 2, m2x * 2) - pad, left),
			math.min(math.min(0, m1y * 2, m2y * 2) - pad, top),
			math.max(math.max(0, m1x * 2, m2x * 2) + pad, left + this.tagW),
			math.max(math.max(0, m1y * 2, m2y * 2) + pad, top + this.tagH),
		];
		const [x, y] = this.spot(cx, cy, angle, box, area, cover);
		cover.push([x + box[0], y + box[1], x + box[2], y + box[3]]);
		const deg = math.round(angle * RAD_TO_DEG);
		if (x !== this.lastX || y !== this.lastY || deg !== this.lastAngle) {
			this.lastX = x;
			this.lastY = y;
			this.lastAngle = deg;
			placeBar(this.rims[0], x + m1x, y + m1y, a1);
			placeBar(this.rims[1], x + m2x, y + m2y, a2);
			placeBar(this.bars[0], x + m1x, y + m1y, a1);
			placeBar(this.bars[1], x + m2x, y + m2y, a2);
			this.plate.Position = UDim2.fromOffset(math.round(x + left), math.round(y + top));
		}
		if (!this.shown) {
			this.shown = true;
			this.host.Visible = true;
		}
	}

	hide(): void {
		if (!this.shown) return;
		this.shown = false;
		this.host.Visible = false;
	}

	destroy(): void {
		this.host.Destroy();
	}
}

/** the arrows to the friends off this screen (client/gameLoop.ts `drawFriendArrows`) */
export class FriendArrows {
	private readonly pool = new Map<number, Arrow>();
	/** pool.size(), kept by hand: the frame loop asks for it every frame */
	private pooled = 0;
	private stamp = 0;

	/**
	 * Every frame. `friends`: the living survivors (one per slot), near or far; `fromX`, `fromY`: where this screen looks
	 * from (your survivor, or the friend you watch, MP-28), for the distance; `area`: the screen the arrows may use;
	 * `cover`: what the HUD covers of it -- the arrows' own boxes are appended to it.
	 */
	update(
		parent: GuiObject,
		zIndex: number,
		cam: Camera,
		fromX: number,
		fromY: number,
		friends: ReadonlyArray<ArrowFriend>,
		area: PxRect,
		cover: Array<PxRect>,
	): void {
		this.stamp += 1;
		const cx = cam.viewW * 0.5;
		const cy = cam.viewH * 0.5;
		// the middle of the view as it is drawn: a friend's place is measured from it, so the camera's shake drops out
		const mid = cam.worldToScreen(cam.x, cam.y);
		// in slot order, so two arrows the same way keep their places (the list's order changes with near / far)
		for (let slot = 0; slot < MAX_PLAYERS; slot++) {
			let friend: ArrowFriend | undefined;
			for (const f of friends) if (f.slot === slot) friend = f;
			if (friend === undefined) continue;
			const at = cam.worldToScreen(friend.x, friend.y);
			const dx = at.x - mid.x;
			const dy = at.y - mid.y;
			const sx = cx + dx;
			const sy = cy + dy;
			let arrow = this.pool.get(slot);
			const margin = arrow !== undefined && arrow.lost ? SEEN_MARGIN : 0;
			if (sx >= margin && sy >= margin && sx <= cam.viewW - margin && sy <= cam.viewH - margin) {
				if (arrow !== undefined) arrow.lost = false;
				continue;
			}
			const d = math.sqrt(dx * dx + dy * dy);
			if (d < 1) continue;
			if (arrow === undefined) {
				arrow = new Arrow(parent, zIndex, slot);
				this.pool.set(slot, arrow);
				this.pooled += 1;
			}
			arrow.lost = true;
			arrow.stamp = this.stamp;
			const wx = friend.x - fromX;
			const wy = friend.y - fromY;
			arrow.show(cx, cy, dx / d, dy / d, friend.name, metres(math.sqrt(wx * wx + wy * wy)), area, cover);
		}
		// back on the screen, fallen or gone: the arrow goes
		for (const [, arrow] of this.pool) if (arrow.stamp !== this.stamp) arrow.hide();
	}

	/** nothing to point at (the lobby, a menu's town, the death screen): every arrow off, the pool kept */
	hide(): void {
		for (const [, arrow] of this.pool) arrow.hide();
	}

	destroy(): void {
		for (const [, arrow] of this.pool) arrow.destroy();
		this.pool.clear();
		this.pooled = 0;
	}

	/** how many arrows are pooled (tests) */
	count(): number {
		return this.pooled;
	}
}
