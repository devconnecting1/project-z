/*
 * The hand gadgets that show the way (QA E2, 2026-09-23: the Compass and the GPS machine were read by no code).
 *
 *   Compass       a small plate with a needle pointing to your CAMP -- the nearest campfire, brazier or craft desk
 *                 standing in town, the place a survivor builds to spend the night -- and how far it is. With no
 *                 camp it is a plain compass: the needle points north.
 *   GPS machine   a north-up map of the streets and buildings around you (±1600 u, ~58 m each way), with your camp,
 *                 your allies and you on it, and the distance to the camp under it. It is crafted from a compass
 *                 (recipe: compass + parts + chip), and it shows everything the compass does and the town besides.
 *
 * Why these and not the original's: there the compass needle turned with the rotating camera and the GPS printed
 * "X : 312, Y : 88". Our camera never turns (north is always up), so a needle that points north tells nothing, and
 * raw coordinates mean nothing to a player; what a survivor needs at dusk is the way back to where they chose to
 * spend the night, and in a town that is new every world (MP-22), a map of it. Nothing here shows a zombie or a
 * building's loot: only what the survivor already knows (their camp, their allies, the streets) -- MP-07.
 *
 * THE MINIMAP (UI-15, 2026-12-09): the north-up map of the streets and buildings is no longer the GPS machine's alone --
 * `settings.minimap` (on by default; the world map's side panel switches it) shows it with nothing in hand: the same
 * streets and buildings, drawn as an atlas (the forest of the border, the blocks tinted by what they are, every
 * building throwing a short shadow to the lower right), and the survivor in the middle. What stays the GADGETS' is the
 * rest: the camp, the allies and the distance (GPS), the needle (compass): a minimap shows what a survivor already
 * knows, a machine shows what they found. A click or a tap on it opens the world map (worldMap.ts).
 *
 * Which gadget shows what is data (shared/data/equips.ts EQUIP_NAV). Both live in the HAND slot: one at a time, and
 * never together with the flashlight or a watch -- what you hold is a choice.
 *
 * Top left, under the Roblox bar (UI-02), the corner the rest of the HUD leaves free: the console (with the day clock
 * and the survivors chip) at the bottom, the messages at the top centre and the toasts at the top right, and far from
 * the thumbs on touch (UI-09). On touch the clock and the chip sit with Menu and Bag in the top-right corner; only a
 * crowded layout (the largest controls, a squeezed or upright phone) sends them here, the one corner left, and then this
 * plate -- the optional one, shown only with a gadget in hand -- moves down under them (`avoid`). Built once per HUD
 * mount with every frame it can need (the map's pools included): updating it never creates an Instance (test:hud,
 * test:items).
 */
import { EQUIP_NAV, EquipNav } from "shared/data/equips";
import { MAP, mapPalette, mapRoof } from "shared/engine/mapColors";
import { buildingLift, isCivicType } from "shared/game/mapModel";
import { TOWN } from "shared/engine/constants";
import type { PlayerSaveData } from "shared/game/save";
import { querySolids, Solid, WorldData } from "shared/game/world";
import { MAX_PLAYERS } from "shared/net/mpConfig";
import { allyMarks, netActive } from "../net/netClient";
import { GAME, SURFACE, TEXT, THEME } from "./theme";
import * as W from "./widgets";

/** the tags of what makes a camp: a fire to get through the night, or the desk a base is built round */
const CAMP_TAGS: ReadonlyArray<string> = ["campfire", "brazier", "craftdesk", "craftdesk_pro", "gps"];
/** world units in a metre (DESIGN_RULES §1: 1 m ≈ 55 u) */
const UNITS_PER_METRE = 55;
/** the map shows this far from the survivor each way (world units) */
export const MAP_RANGE = 1600;
/**
 * The minimap slides every frame (the owner, 2026-12-17: "movimento ... fluídos ao invés de andarem pulando"): the
 * atlas is drawn on a canvas this much wider than the window on every side, and only the canvas moves under the window
 * each frame (one Position). It is drawn again once the survivor has gone half the margin from where it was drawn, or
 * every MAP_EVERY for what changed in town (a building down, a camp lit). The marks (camp, allies) move every frame.
 */
export const MAP_MARGIN = 400;
/** the canvas reaches this far from where it was drawn, each way (world units) */
export const MAP_DRAW_RANGE = MAP_RANGE + MAP_MARGIN;
const MAP_REDRAW_DRIFT = MAP_MARGIN / 2;
/** how often the camp is looked for, and the atlas drawn again with no step taken (seconds) */
const CAMP_EVERY = 1;
const MAP_EVERY = 0.5;
/** the needle is turned only once it is off by this much (degrees) */
const NEEDLE_EPS = 0.5;

// design units (the HUD's 1120 × 630 space, × the UI size)
const MARGIN_X = 16;
const MARGIN_Y = 10;
const COMPASS_W = 132;
const COMPASS_H = 44;
const DIAL = 36;
const MAP_W = 156;
/** the MAP plate that stands where the minimap would be while it is hidden: the only way to the world map by touch */
const MAPBTN_W = 76;
const MAPBTN_H = 40;
const MAP_PAD = 6;
const MAP_SIDE = MAP_W - MAP_PAD * 2;
/** the card closes under the map with a pad like the other sides: the minimap carries no place names (owner, 2026-12-15) */
const CAPTION_H = MAP_PAD;
/** the GPS's camp line is a strip across the bottom of the map itself */
const CAMP_STRIP_H = 16;
const MAP_H = MAP_PAD + MAP_SIDE + CAPTION_H;
/**
 * the pools of the map, for the canvas (4,000 u a side, the window's 3,200 and its margins): the densest downtown
 * window measured 40 buildings and 9 roads; the canvas is 1.56 times its area
 */
const MAX_ROADS = 24;
/** the parts of the buildings of the densest canvas (a building is 1 to 4 rectangles) and their shadows */
export const MAX_BLOCKS = 150;
const MAX_SPECIALS = 18;
/** the forest's trails (MP-33): one each way out of town */
const MAX_TRAILS = 4;
/** the blocks of the minimap (a sidewalk and a yard each): the densest window holds 9; and the shadows, one a building */
const MAX_LOTS = 24;
/** the relief: a building's shadow is its height x the scale x this, to the lower right (the world map's, UI-15) */

const MAX_ALLIES = MAX_PLAYERS - 1;
const MARK = 7;

/** the nearest camp solid (see CAMP_TAGS) to (x, y) anywhere in town, or undefined */
export function nearestCamp(world: WorldData, x: number, y: number): Solid | undefined {
	let best: Solid | undefined;
	let bestD2 = math.huge;
	for (const s of world.solids) {
		if (s.removed === true || !CAMP_TAGS.includes(s.tags)) continue;
		const dx = s.x + s.w / 2 - x;
		const dy = s.y + s.h / 2 - y;
		const d2 = dx * dx + dy * dy;
		if (d2 < bestD2) {
			bestD2 = d2;
			best = s;
		}
	}
	return best;
}

/** the gadget in the survivor's hand that shows the way, if any */
export function navGadgetOf(save: PlayerSaveData): EquipNav | undefined {
	return save.equipHand >= 0 ? EQUIP_NAV[save.equipHand] : undefined;
}

/**
 * The screen rect the plate can take on a `vw` x `vh` screen with the Roblox bar `inset` px tall, at the HUD size `k`,
 * in px [left, top, right, bottom], before `avoid` moves it: the larger of its two faces, the GPS map, both anchored at
 * the same corner (makeAnchored's recipe, as hud.ts messageReach).
 */
export function navReach(vw: number, vh: number, inset: number, k: number): [number, number, number, number] {
	const s = math.min(vw / W.DESIGN_W, vh / W.DESIGN_H) * k;
	const x = (MARGIN_X / W.DESIGN_W) * vw;
	const y = inset + (MARGIN_Y / W.DESIGN_H) * vh;
	return [x, y, x + MAP_W * s, y + MAP_H * s];
}

/** the needle's turn towards (dx, dy) in the Rotation convention (degrees clockwise from screen-up = world north) */
export function bearingDeg(dx: number, dy: number): number {
	return math.deg(math.atan2(dx, -dy));
}

/** "85 m" */
function metres(d: number): string {
	return `${W.fmtInt(math.floor(d / UNITS_PER_METRE + 0.5))} m`;
}

export class HudNav {
	/** what the plates show now: undefined = nothing in hand that shows the way */
	mode: EquipNav | undefined;
	/** the camp the needle and the map point at (undefined: none standing) */
	camp: Solid | undefined;
	readonly compass: Frame;
	readonly map: Frame;
	/** the MAP plate shown in the minimap's place while the minimap is hidden */
	private readonly mapPlate: Frame;
	private readonly tr: (key: string) => string;
	private readonly needle: Frame;
	private readonly compassTitle: TextLabel;
	private readonly compassValue: TextLabel;
	private readonly well: Frame;
	/** the atlas, drawn round (atX, atY) and slid under the well every frame */
	private readonly canvas: Frame;
	private atX = math.huge;
	private atY = math.huge;
	private readonly caption: TextLabel;
	private readonly campStrip: Frame;
	private readonly roads: Array<Frame> = [];
	private readonly blocks: Array<Frame> = [];
	private readonly shadows: Array<Frame> = [];
	private readonly specials: Array<Frame> = [];
	private readonly lotSidewalks: Array<Frame> = [];
	private readonly lotYards: Array<Frame> = [];
	private forest: Frame | undefined;
	private land: Frame | undefined;
	private readonly trails: Array<Frame> = [];
	/** the compass's own holder: moved under the minimap when both show (see `placeCompass`) */
	private compassHolder: Frame | undefined;
	/** the minimap is showing (the setting, or the GPS in hand) */
	private mapShown = false;
	/** a click on the map: the world map (main.client.ts) */
	onMap: (() => void) | undefined;
	private readonly allies: Array<Frame> = [];
	private readonly campMark: Frame;
	private readonly selfMark: Frame;
	private readonly scratch = new Array<Solid>();
	private nextCamp = 0;
	private nextMap = 0;
	private angle = math.huge;
	private texts = new Map<TextLabel, string>();
	/** both plates, full screen: moved down (never sideways) by `avoid`, so the plates keep makeAnchored's own place */
	private readonly holder: Frame;
	private readonly k: number;

	constructor(root: Frame, tr: (key: string) => string, k: number) {
		this.tr = tr;
		this.k = k;
		const holder = new Instance("Frame");
		holder.Name = "Nav";
		holder.BackgroundTransparency = 1;
		holder.BackgroundColor3 = THEME.background;
		holder.BorderSizePixel = 0;
		holder.Size = UDim2.fromScale(1, 1);
		holder.ZIndex = 2;
		holder.Parent = root;
		this.holder = holder;
		// ---- the compass: a dial with the needle, what it points at and how far
		const compassHolder = new Instance("Frame");
		compassHolder.Name = "CompassHolder";
		compassHolder.BackgroundTransparency = 1;
		compassHolder.BackgroundColor3 = THEME.background;
		compassHolder.BorderSizePixel = 0;
		compassHolder.Size = UDim2.fromScale(1, 1);
		compassHolder.ZIndex = 2;
		compassHolder.Parent = holder;
		this.compassHolder = compassHolder;
		const compass = W.makeAnchored(
			compassHolder,
			"NavCompass",
			0,
			0,
			COMPASS_W,
			COMPASS_H,
			MARGIN_X,
			MARGIN_Y,
			true,
			k,
		);
		compass.ZIndex = 2;
		compass.Visible = false;
		this.compass = compass;
		const body = W.Card(compass, "Body", { x: 0, y: 0, w: COMPASS_W, h: COMPASS_H, fill: SURFACE.window, pad: 6 });
		const z = body.ZIndex + 1;
		const dialAt = (COMPASS_H - DIAL) / 2;
		const dial = W.makeFrame(body, "Dial", dialAt, dialAt, DIAL, DIAL, SURFACE.well, {
			zIndex: z,
			radius: DIAL / 2,
			stroke: SURFACE.line,
		});
		// the needle turns as one piece round the dial's centre (a GuiObject's Rotation turns its children with it)
		this.needle = W.makeFrame(dial, "Needle", 0, 0, DIAL, DIAL, THEME.background, {
			transparency: 1,
			zIndex: z + 1,
		});
		W.makeFrame(this.needle, "Tip", DIAL / 2 - 2, 4, 4, DIAL / 2 - 4, GAME.hp, { zIndex: z + 2 });
		W.makeFrame(this.needle, "Tail", DIAL / 2 - 2, DIAL / 2, 4, DIAL / 2 - 6, THEME.foreground, { zIndex: z + 2 });
		const textX = COMPASS_H + 2;
		const textW = COMPASS_W - textX - 8;
		this.compassTitle = W.makeLabel(body, "Target", "", textX, 5, textW, 18, TEXT.sm, THEME.foreground, {
			font: "label",
			align: "left",
			zIndex: z,
		});
		this.compassValue = W.makeLabel(body, "Distance", "", textX, 23, textW, 15, TEXT.xs, THEME.mutedForeground, {
			mono: true,
			weight: Enum.FontWeight.Regular,
			align: "left",
			zIndex: z,
		});

		// ---- the GPS: the map well, its pools, north, and the distance to the camp under it
		const map = W.makeAnchored(holder, "NavMap", 0, 0, MAP_W, MAP_H, MARGIN_X, MARGIN_Y, true, k);
		map.ZIndex = 2;
		map.Visible = false;
		this.map = map;
		// the minimap hidden (Settings, or the world map's switch): a small MAP plate stands in its corner, so the world map
		// is still one tap away (owner, 2026-12-10: "ao ocultar o minimapa não tem como abrir o mapa nem desocultar")
		const mapPlate = W.makeAnchored(holder, "MapButton", 0, 0, MAPBTN_W, MAPBTN_H, MARGIN_X, MARGIN_Y, true, k);
		mapPlate.ZIndex = 2;
		mapPlate.Visible = false;
		W.Button(mapPlate, "Open", this.tr("MAP"), {
			x: 0,
			y: 0,
			w: MAPBTN_W,
			h: MAPBTN_H,
			variant: "secondary",
			size: "sm",
			onClick: () => this.onMap?.(),
		});
		this.mapPlate = mapPlate;
		const mapBody = W.Card(map, "Body", { x: 0, y: 0, w: MAP_W, h: MAP_H, fill: SURFACE.window, pad: MAP_PAD });
		const mz = mapBody.ZIndex + 1;
		const well = W.makeFrame(mapBody, "MapWell", MAP_PAD, MAP_PAD, MAP_SIDE, MAP_SIDE, MAP.sea, {
			zIndex: mz,
			clips: true,
			stroke: SURFACE.line,
		});
		this.well = well;
		// the canvas the atlas is drawn on: MAP_DRAW_RANGE / MAP_RANGE the well's size, slid under it every frame
		const canvas = new Instance("Frame");
		canvas.Name = "Map";
		canvas.BackgroundTransparency = 1;
		canvas.BorderSizePixel = 0;
		canvas.Size = UDim2.fromScale(MAP_DRAW_RANGE / MAP_RANGE, MAP_DRAW_RANGE / MAP_RANGE);
		canvas.ZIndex = mz;
		canvas.Parent = well;
		this.canvas = canvas;
		// the atlas, back to front: the forest of the border and the land inside it (the hill shade), the blocks (a
		// sidewalk and the yard in it), the streets, the shadows of the buildings, the roofs -- all pooled, on the canvas
		this.forest = this.poolFrame("Forest", MAP.forest, mz + 1);
		for (let i = 0; i < MAX_TRAILS; i++) this.trails.push(this.poolFrame("Trail", MAP.playground, mz + 2));
		this.land = this.poolFrame("Land", MAP.blockResidential, mz + 2);
		for (let i = 0; i < MAX_LOTS; i++) this.lotSidewalks.push(this.poolFrame("LotWalk", MAP.sidewalk, mz + 3));
		for (let i = 0; i < MAX_LOTS; i++) this.lotYards.push(this.poolFrame("LotYard", MAP.blockResidential, mz + 4));
		for (let i = 0; i < MAX_SPECIALS; i++) this.specials.push(this.poolFrame("Ground", MAP.parking, mz + 5));
		for (let i = 0; i < MAX_ROADS; i++) this.roads.push(this.poolFrame("Road", MAP.road, mz + 5));
		for (let i = 0; i < MAX_BLOCKS; i++) {
			const sh = this.poolFrame("Shadow", MAP.shadow, mz + 6);
			sh.BackgroundTransparency = 0.55;
			this.shadows.push(sh);
		}
		for (let i = 0; i < MAX_BLOCKS; i++) this.blocks.push(this.poolFrame("Block", MAP.house, mz + 7));
		// the marks stand on the well itself, not the canvas: they are placed every frame where they are now
		this.campMark = this.poolFrame("Camp", MAP.camp, mz + 8, well);
		// a friend is a pink square with a dark rim (MP-32): it reads on the snow at Christmas, a lawn and a road alike
		for (let i = 0; i < MAX_ALLIES; i++) {
			const f = W.makeFrame(well, "Ally", 0, 0, 1, 1, MAP.ally, { zIndex: mz + 9, stroke: THEME.background });
			f.Visible = false;
			this.allies.push(f);
		}
		this.selfMark = W.makeFrame(well, "You", (MAP_SIDE - MARK) / 2, (MAP_SIDE - MARK) / 2, MARK, MARK, MAP.you, {
			zIndex: mz + 10,
			stroke: THEME.foreground,
		});
		this.selfMark.Rotation = 45;
		W.makeLabel(well, "North", tr("N"), MAP_SIDE / 2 - 8, 1, 16, 14, TEXT.xs, THEME.foreground, {
			font: "label",
			zIndex: mz + 11,
		});
		// a click or a tap anywhere on the minimap opens the world map (worldMap.ts)
		const open = new Instance("TextButton");
		open.Name = "OpenMap";
		open.Text = "";
		open.BackgroundTransparency = 1;
		open.BorderSizePixel = 0;
		open.Size = UDim2.fromScale(1, 1);
		open.ZIndex = mz + 12;
		open.AutoButtonColor = false;
		open.Activated.Connect(() => this.onMap?.());
		open.Parent = well;
		// the GPS's line (the camp and how far): a strip across the bottom of the map, only while there is a GPS in hand
		this.campStrip = W.makeFrame(
			well,
			"CampStrip",
			0,
			MAP_SIDE - CAMP_STRIP_H,
			MAP_SIDE,
			CAMP_STRIP_H,
			SURFACE.window,
			{
				zIndex: mz + 11,
			},
		);
		this.campStrip.BackgroundTransparency = 0.1;
		this.campStrip.Visible = false;
		this.caption = W.makeLabel(
			this.campStrip,
			"Caption",
			"",
			4,
			0,
			MAP_SIDE - 8,
			CAMP_STRIP_H,
			TEXT.xs,
			THEME.foreground,
			{
				font: "caption",
				align: "left",
				zIndex: mz + 12,
			},
		);
	}

	/**
	 * One frame of the HUD: which plate shows (the hand's gadget), the needle, and -- 4 times a second -- the map.
	 * `now` is the HUD's clock (seconds).
	 */
	/**
	 * hud.ts, on touch, whenever the touch geometry changes (never per frame): what of the HUD's corner pieces (the sky's
	 * plate, the survivors chip) a crowded layout put in this plate's column pushes it down under them, a margin clear,
	 * and never off the screen.
	 */
	avoid(rects: ReadonlyArray<[number, number, number, number]>): void {
		const v = W.viewportSize();
		const [x0, y0, x1, y1] = navReach(v.X, v.Y, W.topInset(), this.k);
		const h = y1 - y0;
		const gap = MARGIN_Y * math.min(v.X / W.DESIGN_W, v.Y / W.DESIGN_H);
		let top = y0;
		for (let pass = 0; pass < 4; pass++) {
			let moved = false;
			for (const r of rects) {
				if (r[0] < x1 && x0 < r[2] && r[1] < top + h && top < r[3] + gap) {
					top = r[3] + gap;
					moved = true;
				}
			}
			if (!moved) break;
		}
		top = math.min(top, math.max(y0, v.Y - h));
		const push = math.round(top - y0);
		if (this.holder.Position.Y.Offset !== push) this.holder.Position = UDim2.fromOffset(0, push);
	}

	update(world: WorldData, x: number, y: number, save: PlayerSaveData, now: number): void {
		const mode = navGadgetOf(save);
		const mapShown = mode === "map" || save.settings.minimap;
		if (mode !== this.mode || mapShown !== this.mapShown) {
			this.mode = mode;
			this.mapShown = mapShown;
			this.compass.Visible = mode === "compass";
			this.map.Visible = mapShown;
			this.mapPlate.Visible = !mapShown && mode !== "compass";
			this.placeCompass();
			this.nextCamp = 0;
			this.nextMap = 0;
			this.atX = math.huge;
		}
		if (mode === undefined && !mapShown) return;
		// the camp is the gadgets' (a compass's needle, the GPS's mark): looked for only with one in hand
		if (mode !== undefined && now >= this.nextCamp) {
			this.nextCamp = now + CAMP_EVERY;
			this.camp = nearestCamp(world, x, y);
		}
		const camp =
			mode !== undefined && this.camp !== undefined && this.camp.removed !== true ? this.camp : undefined;
		const dx = camp !== undefined ? camp.x + camp.w / 2 - x : 0;
		const dy = camp !== undefined ? camp.y + camp.h / 2 - y : -1;
		const away = camp !== undefined ? metres(math.sqrt(dx * dx + dy * dy)) : "";
		if (mode === "compass") {
			const angle = bearingDeg(dx, dy);
			if (math.abs(angle - this.angle) >= NEEDLE_EPS) {
				this.angle = angle;
				this.needle.Rotation = angle;
			}
			this.setText(this.compassTitle, this.tr(camp !== undefined ? "Base" : "North"));
			this.setText(this.compassValue, camp !== undefined ? away : this.tr("No base yet"));
		}
		if (!mapShown) return;
		// across the map's foot: the camp and its distance, with the GPS only. No place names on the minimap (owner,
		// 2026-12-15): the districts are written on the world map (M), where there is room for them
		const gps = mode === "map";
		if (this.campStrip.Visible !== gps) {
			this.campStrip.Visible = gps;
		}
		if (gps) {
			this.setText(this.caption, camp !== undefined ? `${this.tr("Base")} · ${away}` : this.tr("No base yet"));
		}
		// the atlas again once the survivor nears the canvas's edge (or for what changed in town); slid every frame
		if (now >= this.nextMap || math.max(math.abs(x - this.atX), math.abs(y - this.atY)) > MAP_REDRAW_DRIFT) {
			this.nextMap = now + MAP_EVERY;
			this.atX = x;
			this.atY = y;
			this.drawMap(world, x, y);
		}
		this.slide(x, y);
		this.drawMarks(x, y, gps ? camp : undefined);
	}

	hide(): void {
		this.mode = undefined;
		this.mapShown = false;
		this.compass.Visible = false;
		this.map.Visible = false;
	}

	/**
	 * The compass plate goes under the minimap when both show (a compass in hand, the minimap on): the holder moves down
	 * the map's height and a margin, at the HUD's scale. Called when what shows changes and when the screen's shape does.
	 */
	private placeCompass(): void {
		const holder = this.compassHolder;
		if (holder === undefined) return;
		const v = W.viewportSize();
		const s = math.min(v.X / W.DESIGN_W, v.Y / W.DESIGN_H) * this.k;
		const push = this.mapShown && this.mode === "compass" ? math.round((MAP_H + 6) * s) : 0;
		if (holder.Position.Y.Offset !== push) holder.Position = UDim2.fromOffset(0, push);
	}

	// ---------------------------------------------------------------- the map

	private poolFrame(name: string, color: Color3, zIndex: number, parent: Frame = this.canvas): Frame {
		const f = W.makeFrame(parent, name, 0, 0, 1, 1, color, { zIndex });
		f.Visible = false;
		return f;
	}

	/** puts pooled frame `f` over the world rect (rx, ry, rw, rh) clipped to the canvas, or hides it */
	private placeRect(f: Frame, x0: number, y0: number, rx: number, ry: number, rw: number, rh: number): boolean {
		const span = MAP_DRAW_RANGE * 2;
		const ax = math.max(rx, x0);
		const ay = math.max(ry, y0);
		const bx = math.min(rx + rw, x0 + span);
		const by = math.min(ry + rh, y0 + span);
		if (bx <= ax || by <= ay) {
			if (f.Visible) f.Visible = false;
			return false;
		}
		f.Position = UDim2.fromScale((ax - x0) / span, (ay - y0) / span);
		f.Size = UDim2.fromScale((bx - ax) / span, (by - ay) / span);
		if (!f.Visible) f.Visible = true;
		return true;
	}

	/** the canvas under the well: where it was drawn (atX, atY), seen from where the survivor is now */
	private slide(x: number, y: number): void {
		const span = MAP_RANGE * 2;
		const u = -(MAP_MARGIN + x - this.atX) / span;
		const v = -(MAP_MARGIN + y - this.atY) / span;
		const p = this.canvas.Position;
		if (p.X.Scale !== u || p.Y.Scale !== v) this.canvas.Position = UDim2.fromScale(u, v);
	}

	/** the camp and the allies, on the well where they are this frame (the survivor in the middle) */
	private drawMarks(x: number, y: number, camp: Solid | undefined): void {
		const x0 = x - MAP_RANGE;
		const y0 = y - MAP_RANGE;
		if (camp !== undefined) {
			this.placeMark(this.campMark, x0, y0, camp.x + camp.w / 2, camp.y + camp.h / 2, MARK + 2);
		} else if (this.campMark.Visible) {
			this.campMark.Visible = false;
		}
		// every friend is on the minimap always, online: a co-op map without your friends on it was the owner's complaint
		// (2026-12-15), and so was a friend far away missing from it (2026-12-21, MP-32). One past the minimap's edge
		// waits on the edge, on the line toward them; only the camp stays the gadgets'
		const allies = netActive() ? allyMarks() : undefined;
		for (let i = 0; i < MAX_ALLIES; i++) {
			const a = allies?.[i];
			if (a !== undefined) this.placeMark(this.allies[i], x0, y0, a.x, a.y, MARK, true);
			else if (this.allies[i].Visible) this.allies[i].Visible = false;
		}
	}

	/**
	 * A marker (camp, ally) centred on a world point. Off the map it is hidden, or, with `edge` (an ally, MP-32), kept
	 * on the map's edge where the line from the middle toward them leaves it.
	 */
	private placeMark(f: Frame, x0: number, y0: number, wx: number, wy: number, size: number, edge = false): void {
		const span = MAP_RANGE * 2;
		const s = size / MAP_SIDE;
		let u = (wx - x0) / span;
		let v = (wy - y0) / span;
		if (u < 0 || u > 1 || v < 0 || v > 1) {
			if (!edge) {
				if (f.Visible) f.Visible = false;
				return;
			}
			// along the line from the middle, to the edge less half the mark
			const du = u - 0.5;
			const dv = v - 0.5;
			const k = (0.5 - s / 2) / math.max(math.abs(du), math.abs(dv));
			u = 0.5 + du * k;
			v = 0.5 + dv * k;
		}
		f.Position = UDim2.fromScale(u - s / 2, v - s / 2);
		f.Size = UDim2.fromScale(s, s);
		if (!f.Visible) f.Visible = true;
	}

	/** the atlas on the canvas, round (x, y) out to MAP_DRAW_RANGE: what the survivor will slide over until the next */
	private drawMap(world: WorldData, x: number, y: number): void {
		const x0 = x - MAP_DRAW_RANGE;
		const y0 = y - MAP_DRAW_RANGE;
		const span = MAP_DRAW_RANGE * 2;
		// the town in the season drawn (TEM-06): under snow at Christmas
		const M = mapPalette();
		// the forest of the border and the land inside it
		const woods = world.forest;
		if (this.forest !== undefined) {
			// with the endless forest (MP-33) everything round the town is forest; without one the map ends with the world
			if (woods !== undefined) this.placeRect(this.forest, x0, y0, x0, y0, span, span);
			else this.placeRect(this.forest, x0, y0, 0, 0, world.width, world.height);
			if (this.forest.BackgroundColor3 !== M.forest) this.forest.BackgroundColor3 = M.forest;
		}
		// the trails the avenues go on as, out of town: the way back
		for (let i = 0; i < this.trails.size(); i++) {
			const t = woods?.trails[i];
			const f = this.trails[i];
			if (t === undefined) {
				if (f.Visible) f.Visible = false;
				continue;
			}
			this.placeRect(f, x0, y0, t.x, t.y, t.w, t.h);
			if (f.BackgroundColor3 !== M.playground) f.BackgroundColor3 = M.playground;
		}
		if (this.land !== undefined) {
			if (this.land.BackgroundColor3 !== M.blockResidential) this.land.BackgroundColor3 = M.blockResidential;
			this.placeRect(
				this.land,
				x0,
				y0,
				TOWN.BORDER,
				TOWN.BORDER,
				world.width - TOWN.BORDER * 2,
				world.height - TOWN.BORDER * 2,
			);
		}
		// the blocks, in the colours worldView paints them: a sidewalk, and the yard in it (grass, a park's, a paved downtown)
		let n = 0;
		let sp = 0;
		for (const lot of world.lots) {
			if (n >= MAX_LOTS) break;
			if (!this.placeRect(this.lotSidewalks[n], x0, y0, lot.x, lot.y, lot.w, lot.h)) continue;
			if (this.lotSidewalks[n].BackgroundColor3 !== M.sidewalk) {
				this.lotSidewalks[n].BackgroundColor3 = M.sidewalk;
			}
			this.placeRect(this.lotYards[n], x0, y0, lot.yard.x, lot.yard.y, lot.yard.w, lot.yard.h);
			let tone = M.blockResidential;
			if (lot.kind === "plaza") tone = M.plaza;
			else if (lot.zone === "commercial") tone = M.blockCommercial;
			else if (lot.kind === "park") tone = M.park;
			else if (lot.zone === "civic") tone = M.blockCivic;
			if (this.lotYards[n].BackgroundColor3 !== tone) this.lotYards[n].BackgroundColor3 = tone;
			n++;
			// what the lot holds besides grass: a parking lot, a forecourt, a school yard, bare earth
			for (const g of lot.ground) {
				if (sp >= MAX_SPECIALS) break;
				if (
					g.kind !== "parking" &&
					g.kind !== "apron" &&
					g.kind !== "playground" &&
					g.kind !== "waste" &&
					g.kind !== "bed"
				) {
					continue;
				}
				if (!this.placeRect(this.specials[sp], x0, y0, g.x, g.y, g.w, g.h)) continue;
				const st =
					g.kind === "parking"
						? M.parking
						: g.kind === "apron"
							? M.apron
							: g.kind === "playground"
								? M.playground
								: g.kind === "bed"
									? M.park
									: M.waste;
				if (this.specials[sp].BackgroundColor3 !== st) this.specials[sp].BackgroundColor3 = st;
				sp++;
			}
		}
		for (let i = n; i < MAX_LOTS; i++) {
			if (this.lotSidewalks[i].Visible) this.lotSidewalks[i].Visible = false;
			if (this.lotYards[i].Visible) this.lotYards[i].Visible = false;
		}
		for (let i = sp; i < MAX_SPECIALS; i++) if (this.specials[i].Visible) this.specials[i].Visible = false;
		let r = 0;
		for (const road of world.roads) {
			if (r >= MAX_ROADS) break;
			if (this.placeRect(this.roads[r], x0, y0, road.x, road.y, road.w, road.h)) r++;
		}
		for (let i = r; i < MAX_ROADS; i++) if (this.roads[i].Visible) this.roads[i].Visible = false;
		const found = this.scratch;
		found.clear();
		querySolids(world, x0, y0, x0 + span, y0 + span, found);
		// every building FOOTPRINT (the rectangles of `parts`: an L stays an L), in its own roof colour, over its short shadow
		// no trees (the owner, 2026-12-16: "não faça as árvores aparecer no minimap"); the full-screen map keeps them
		let b = 0;
		for (const s of found) {
			if (s.removed === true) continue;
			if (s.kind !== "building") continue;
			const btype = s.buildingType ?? 0;
			const lift = buildingLift(btype);
			// 1 or 2 px of the well, whatever the canvas's size
			const shift = ((lift >= 64 ? 2 : 1) / MAP_SIDE) * MAP_RANGE * 2;
			const tone =
				s.roofColor !== undefined
					? mapRoof(s.roofColor)
					: btype <= 2
						? M.house
						: isCivicType(btype)
							? M.civic
							: M.shop;
			const parts = s.parts !== undefined && s.parts.size() > 0 ? s.parts : [s];
			for (const p of parts) {
				if (b >= MAX_BLOCKS) break;
				if (this.placeRect(this.blocks[b], x0, y0, p.x, p.y, p.w, p.h)) {
					this.placeRect(this.shadows[b], x0, y0, p.x + shift, p.y + shift, p.w, p.h);
					if (this.blocks[b].BackgroundColor3 !== tone) this.blocks[b].BackgroundColor3 = tone;
					b++;
				}
			}
		}
		found.clear();
		for (let i = b; i < MAX_BLOCKS; i++) {
			if (this.blocks[i].Visible) this.blocks[i].Visible = false;
			if (this.shadows[i].Visible) this.shadows[i].Visible = false;
		}
	}

	private setText(label: TextLabel, text: string): void {
		if (this.texts.get(label) === text) return;
		this.texts.set(label, text);
		label.Text = text;
	}
}
