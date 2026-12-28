/*
 * The full-screen map's stage (docs/DESIGN_RULES.md UI-15): the world container the camera moves, and what stands on it.
 *
 *   view          clips; holds the gesture surface and the world
 *   world         ONE Frame the size of the whole town at the current zoom, placed by the camera: a drag writes its Position,
 *                 a zoom step its Size (and the position). Everything inside is placed as a Scale of it, so the engine
 *                 re-lays the whole drawing out natively -- nothing is rewritten per Frame, and nothing is created
 *                 after the town is drawn
 *     Ground / ShadowShort / ShadowTall / Roofs / Trees    the drawing (mapDraw.ts); the trees are drawn only from 2x up
 *                 (one write of Visible), the shadows are the layers' offset, not each Frame's
 *     Labels      the districts' names and the landmarks' chips: a CONSTANT size on the screen at every zoom, so they sit
 *                 in the world by their centre (AnchorPoint 0.5, Scale position) with a size in px, and a district's name
 *                 steps off any chip it would sit under whenever the zoom changes
 *     Markers     the camp, the allies and you, constant size too
 *
 * `layout` runs when the screen's size changes: label and marker sizes come from the UI scale, so they are rebuilt (about
 * fifty Instances, once per resize); a zoom or a drag creates nothing (tools/test-worldmap.mjs).
 *
 * With the city going on round the town (MP-33) the map is a window of the town's size round the survivor (`MapModel`'s
 * x0, y0): the camera and everything it places are in the window's own units, and the feed's world points are moved into
 * it. The city's blocks are drawn over the first frames, nearest first (`grow`).
 */
import { MAP } from "shared/engine/mapColors";
import { MapLandmark, MapModel, addCityBlock } from "shared/game/mapModel";
import { blockAt, cityCells, cityStreets } from "shared/game/sprawl";
import { MAX_PLAYERS } from "shared/net/mpConfig";
import { WorldData } from "shared/game/world";
import { MAX_LEVEL, MapCam, MapSpace, clampCam, dragBy, focusOn, scaleAt, worldRect, zoomAbout } from "./mapCamera";
import { CHIPS, TownLayers, drawCityBlock, drawTown, makeTownLayers } from "./mapDraw";
import { THEME } from "./theme";
import { badgeWidth, makeFrame, makeLabel, setDesign, uiScale } from "./widgets";

/** the design space the town is drawn in: its width; a unit is then ~1/40 of a world's width of the 1x screen, so a hairline is a fraction of a pixel at 1x */
const DRAW_W = 1200;
/** how long a frame may spend laying and drawing city blocks, s (at least one block a frame) */
const GROW_BUDGET = 0.008;
/** the trees are drawn from this level up (2x): at 1x they are 6 px specks of a thousand Frames */
export const TREES_FROM = 1;
/** the districts' names are not drawn on the map (UI-15, owner 2026-12-16) */
export const SHOW_DISTRICT_NAMES = false;

interface Pill {
	frame: Frame;
	name: string;
	/** where the name is anchored, in world units, and how big it is on the screen (px) */
	x: number;
	y: number;
	w: number;
	h: number;
	/** the step off the anchor that clears the chips, px: what the frame says now */
	off: number;
}

interface Marks {
	you: Frame;
	camp: Frame;
	allies: Array<Frame>;
}

export const MAX_ALLIES = MAX_PLAYERS - 1;

function clampPx(v: number, lo: number, hi: number): number {
	return math.clamp(math.round(v), lo, hi);
}

/** the view's world and the pieces on it */
export class MapStage {
	readonly cam: MapCam;
	readonly world: Frame;
	readonly layers: TownLayers;
	readonly sp: MapSpace;
	private readonly wd: WorldData;
	private readonly model: MapModel;
	private readonly tr: (k: string) => string;
	private readonly detail: boolean;
	private readonly drawH: number;
	private labels: Frame | undefined;
	private markers: Frame | undefined;
	private marks: Marks | undefined;
	private pills = new Array<Pill>();
	private chipPx = 22;
	private shownLevel = -1;
	private shownX = math.huge;
	private shownY = math.huge;
	private markerPos = new Map<Frame, string>();
	/** where the names last stepped clear of you (a name under the survivor's diamond reads as a smudge) */
	private youAt: [number, number] | undefined;
	private youClearedAt: [number, number] | undefined;
	/** city blocks in the window still to be drawn, one cell of each, the nearest last (taken from the end) */
	private pending = new Array<[number, number]>();

	constructor(
		view: Frame,
		wd: WorldData,
		model: MapModel,
		tr: (k: string) => string,
		detail: boolean,
		vw: number,
		vh: number,
		level: number,
	) {
		this.wd = wd;
		this.model = model;
		this.tr = tr;
		this.detail = detail;
		this.drawH = math.floor((DRAW_W * model.height) / model.width + 0.5);
		this.sp = { ww: model.width, wh: model.height, vw, vh };
		this.cam = { level, x: model.width / 2, y: model.height / 2 };
		const world = new Instance("Frame");
		world.Name = "World";
		world.BackgroundTransparency = 1;
		world.BorderSizePixel = 0;
		world.ZIndex = 2;
		setDesign(world, DRAW_W, this.drawH);
		world.Parent = view;
		this.world = world;
		this.layers = makeTownLayers(world, DRAW_W, this.drawH);
		this.layers.trees.Visible = false;
		this.layout(vw, vh);
	}

	/** the town's Frames: thousands, so the caller defers it a frame (a tap on the minimap answers on the spot) */
	draw(): number {
		const f = this.wd.sprawl;
		const m = this.model;
		const window = { x: m.x0, y: m.y0, w: m.width, h: m.height };
		const streets = f === undefined ? [] : cityStreets(f.plan, window);
		const drawn = drawTown(this.world, this.wd, m, DRAW_W, this.drawH, 1, this.detail, this.layers, streets);
		if (f !== undefined) {
			const cells = cityCells(f.plan, window, m.x0 + m.width / 2, m.y0 + m.height / 2);
			for (let i = cells.size() - 1; i >= 0; i--) this.pending.push(cells[i]);
		}
		return drawn;
	}

	/** (MP-33) lays and draws a few of the city's blocks still missing from the window; answers how many are left */
	grow(): number {
		if (this.pending.size() === 0) return 0;
		const t0 = os.clock();
		const before = this.model.landmarks.size();
		do {
			const cell = this.pending.pop() as [number, number];
			const data = blockAt(this.wd, cell[0], cell[1]);
			if (data === undefined) continue;
			const added = addCityBlock(this.model, data.lot, data.solids);
			drawCityBlock(this.world, data.lot, added, DRAW_W, 1, this.detail, this.layers);
		} while (this.pending.size() > 0 && os.clock() - t0 < GROW_BUDGET);
		for (let i = before; i < this.model.landmarks.size(); i++) this.addChip(this.model.landmarks[i]);
		return this.pending.size();
	}

	level(): number {
		return this.cam.level;
	}

	/** the screen changed size (or this is the first look): rebuild what is sized in px and put the camera back on the town */
	layout(vw: number, vh: number): void {
		this.sp.vw = vw;
		this.sp.vh = vh;
		this.buildLabels();
		this.buildMarkers();
		const s = uiScale();
		this.layers.shadowShort.Position = UDim2.fromOffset(clampPx(2 * s, 2, 5), clampPx(2 * s, 2, 5));
		this.layers.shadowTall.Position = UDim2.fromOffset(clampPx(3 * s, 3, 7), clampPx(3 * s, 3, 7));
		// the container's place is written as a fraction of the screen: a new screen writes it again
		this.shownLevel = -1;
		this.shownX = math.huge;
		this.shownY = math.huge;
		this.apply();
	}

	/** puts the world container where the camera says: a drag costs one write, a zoom step the size, the trees and the names */
	apply(): void {
		clampCam(this.cam, this.sp);
		const [x, y, w, h] = worldRect(this.cam, this.sp);
		const rx = math.round(x);
		const ry = math.round(y);
		if (rx !== this.shownX || ry !== this.shownY) {
			this.shownX = rx;
			this.shownY = ry;
			this.world.Position = UDim2.fromScale(rx / this.sp.vw, ry / this.sp.vh);
		}
		if (this.cam.level !== this.shownLevel) {
			this.shownLevel = this.cam.level;
			this.world.Size = UDim2.fromScale(w / this.sp.vw, h / this.sp.vh);
			const trees = this.detail && this.cam.level >= TREES_FROM;
			if (this.layers.trees.Visible !== trees) this.layers.trees.Visible = trees;
			this.placePills();
		}
	}

	/** the content follows a drag by (dx, dy) px */
	drag(dx: number, dy: number): void {
		dragBy(this.cam, this.sp, dx, dy);
		this.apply();
	}

	/** one zoom step about the screen point (ax, ay) px; false when already at the last step */
	zoom(dir: number, ax: number, ay: number): boolean {
		const to = math.clamp(this.cam.level + (dir > 0 ? 1 : -1), 0, MAX_LEVEL);
		if (to === this.cam.level) return false;
		zoomAbout(this.cam, this.sp, to, ax, ay);
		this.apply();
		return true;
	}

	/** the camera on a world point, at the level it has */
	focus(wx: number, wy: number): void {
		focusOn(this.cam, this.sp, wx - this.model.x0, wy - this.model.y0);
		this.apply();
	}

	// ---------------------------------------------------------------- the names and the chips

	private buildLabels(): void {
		this.labels?.Destroy();
		this.pills = [];
		const s = uiScale();
		const labels = new Instance("Frame");
		labels.Name = "Labels";
		labels.BackgroundTransparency = 1;
		labels.BorderSizePixel = 0;
		labels.Size = UDim2.fromScale(1, 1);
		labels.ZIndex = 6;
		setDesign(labels, DRAW_W, this.drawH);
		labels.Parent = this.world;
		this.labels = labels;
		const W = this.model.width;
		const H = this.model.height;
		const x0 = this.model.x0;
		const y0 = this.model.y0;
		// the sizes are px, whatever the zoom: a chip a thumb can see, a name that reads on a phone
		const chip = clampPx(18 * s, 22, 36);
		const pillH = clampPx(15 * s, 20, 30);
		const pillText = clampPx(11 * s, 11, 18);
		this.chipPx = chip;
		// no district names on the map (owner, 2026-12-16: "nao quero que mostre os nomes dos locais... pra nao atrapalhar
		// visualmente"): the chips of the landmarks stay, the names do not draw
		for (const d of SHOW_DISTRICT_NAMES ? this.model.districts : []) {
			const text = this.tr(d.name);
			const wDesign = badgeWidth(text, pillText / s, pillH / s);
			const w = math.ceil(wDesign * s);
			const pill = makeFrame(labels, "District", 0, 0, w, pillH, THEME.background, {
				zIndex: 1,
				transparency: 0.35,
				radius: pillH / 2,
			});
			pill.AnchorPoint = new Vector2(0.5, 0.5);
			pill.Size = UDim2.fromOffset(w, pillH);
			pill.Position = new UDim2((d.x - x0) / W, 0, (d.y - y0) / H, 0);
			makeLabel(pill, "Name", text, 0, 0, w, pillH, pillText / s, THEME.foreground, { font: "label", zIndex: 2 });
			this.pills.push({ frame: pill, name: d.name, x: d.x, y: d.y, w, h: pillH, off: 0 });
		}
		for (const lm of this.model.landmarks) this.addChip(lm);
	}

	/** a landmark's chip, at its building */
	private addChip(lm: MapLandmark): void {
		const labels = this.labels;
		const c = CHIPS.find(k => k.kind === lm.kind);
		if (labels === undefined || c === undefined) return;
		const s = uiScale();
		const chip = this.chipPx;
		const f = makeFrame(labels, "Chip", 0, 0, chip, chip, c.fill, {
			zIndex: 3,
			radius: 3,
			stroke: THEME.background,
		});
		f.AnchorPoint = new Vector2(0.5, 0.5);
		f.Size = UDim2.fromOffset(chip, chip);
		f.Position = UDim2.fromScale(
			(lm.x - this.model.x0) / this.model.width,
			(lm.y - this.model.y0) / this.model.height,
		);
		makeLabel(f, "Letter", c.letter, 0, 0, chip, chip, (chip * 0.58) / s, c.ink, { font: "label", zIndex: 4 });
	}

	/** each name sits on its district, or the first step (up, down, higher, lower) where no chip is under it */
	private placePills(): void {
		const k = scaleAt(this.sp, this.cam.level);
		const half = this.chipPx / 2;
		for (const p of this.pills) {
			const step = p.h + 4;
			let off = 0;
			for (const m of [0, -1, 1, -2, 2]) {
				const y0 = m * step;
				let free = true;
				for (const lm of this.model.landmarks) {
					const cx = (lm.x - p.x) * k;
					const cy = (lm.y - p.y) * k;
					if (math.abs(cx) < p.w / 2 + half && math.abs(cy - y0) < p.h / 2 + half) {
						free = false;
						break;
					}
				}
				// ...nor under the survivor's own marker
				const you = this.youAt;
				if (free && you !== undefined) {
					const cx = (you[0] - p.x) * k;
					const cy = (you[1] - p.y) * k;
					if (math.abs(cx) < p.w / 2 + half && math.abs(cy - y0) < p.h / 2 + half) free = false;
				}
				if (free) {
					off = y0;
					break;
				}
			}
			if (off !== p.off) {
				p.off = off;
				const u = (p.x - this.model.x0) / this.model.width;
				p.frame.Position = new UDim2(u, 0, (p.y - this.model.y0) / this.model.height, off);
			}
		}
	}

	// ---------------------------------------------------------------- the markers

	private buildMarkers(): void {
		this.markers?.Destroy();
		this.markerPos.clear();
		const s = uiScale();
		const markers = new Instance("Frame");
		markers.Name = "Markers";
		markers.BackgroundTransparency = 1;
		markers.BorderSizePixel = 0;
		markers.Size = UDim2.fromScale(1, 1);
		markers.ZIndex = 7;
		setDesign(markers, DRAW_W, this.drawH);
		markers.Parent = this.world;
		this.markers = markers;
		const mark = (name: string, px: number, color: Color3, z: number, stroke: Color3, round: boolean): Frame => {
			const f = makeFrame(markers, name, 0, 0, px, px, color, {
				zIndex: z,
				stroke,
				radius: round ? px / 2 : undefined,
				strokeThickness: name === "You" ? 2 : undefined,
			});
			f.AnchorPoint = new Vector2(0.5, 0.5);
			f.Size = UDim2.fromOffset(px, px);
			f.Visible = false;
			return f;
		};
		const camp = mark("Camp", clampPx(8 * s, 11, 20), MAP.camp, 1, THEME.background, false);
		const allies = new Array<Frame>();
		for (let i = 0; i < MAX_ALLIES; i++) {
			allies.push(mark("Ally", clampPx(8 * s, 11, 18), MAP.ally, 2, THEME.background, true));
		}
		// a diamond: it points nowhere, the camera never turns
		const you = mark("You", clampPx(10 * s, 14, 24), MAP.you, 3, THEME.foreground, false);
		you.Rotation = 45;
		you.Visible = true;
		this.marks = { you, camp, allies };
	}

	/** the camp, the allies and you, where the feed says (read every frame; writes only what moved) */
	updateMarkers(player: [number, number], allies: Array<[number, number]>, camp: [number, number] | undefined): void {
		const m = this.marks;
		if (m === undefined) return;
		this.youAt = player;
		// the names step off the survivor again once it has moved a street's width from where they last did
		const was = this.youClearedAt;
		if (was === undefined || math.abs(was[0] - player[0]) + math.abs(was[1] - player[1]) > 300) {
			this.youClearedAt = player;
			this.placePills();
		}
		this.putMark(m.you, player);
		this.putMark(m.camp, camp);
		for (let i = 0; i < MAX_ALLIES; i++) this.putMark(m.allies[i], allies[i]);
	}

	private putMark(f: Frame, at: [number, number] | undefined): void {
		if (at === undefined) {
			if (f.Visible) f.Visible = false;
			this.markerPos.delete(f);
			return;
		}
		const key = `${math.floor(at[0])},${math.floor(at[1])}`;
		if (!f.Visible) f.Visible = true;
		if (this.markerPos.get(f) === key) return;
		this.markerPos.set(f, key);
		// a mark outside the map's window (MP-33) waits on its edge, on the side it went
		const u = math.clamp((at[0] - this.model.x0) / this.model.width, 0, 1);
		f.Position = UDim2.fromScale(u, math.clamp((at[1] - this.model.y0) / this.model.height, 0, 1));
	}

	destroy(): void {
		this.world.Destroy();
	}
}
