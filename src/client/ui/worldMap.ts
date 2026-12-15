/*
 * The world map (docs/DESIGN_RULES.md UI-15): the whole town from above, drawn like an atlas -- relief shading, the
 * forest of the border, the streets and the avenues, the blocks tinted by what they are, every building with the short
 * shadow it throws to the lower right, the civic buildings as lettered chips, the districts' names -- and where you
 * stand. Opened with M, or by a click on the minimap (hudNav.ts), over the run: NOTHING pauses (UI-06), the town goes on
 * behind it and the survivor stands still as with any screen.
 *
 *   ┌──────────────────────────────── Map ───────────────────────────────── X ┐
 *   │ ┌───────────────────────────────────────────┐  Legend                   │
 *   │ │   forest border, then the town:            │  [H] Hospital  [S] School │
 *   │ │   MAPLE HEIGHTS   OAK PARK   RIVERSIDE     │  [B] Bank      [T] Hall   │
 *   │ │        [H] ▒▒▒ DOWNTOWN ▒▒▒ [B]            │  ...                      │
 *   │ │   ◆ you  ○ allies  ■ camp                  │  You · Allies · Camp      │
 *   │ └───────────────────────────────────────────┘  [ Minimap: On ]          │
 *   └──────────────────────────────────────────────────────────────────────────┘
 *
 * What it shows is what a survivor already knows (MP-07, the GPS machine's rule): the streets, the buildings, the civic
 * buildings a roof sign names (ART-07) and the camp they built, and the allies of the co-op (no PvP, so no secret). Never
 * a zombie, never what a building holds. The picture is built ONCE when the window opens (~1,100 Frames, a few
 * milliseconds, the way any window is) and only the four markers move, ten times a second; it is destroyed with the window.
 * The minimap's own on / off (`settings.minimap`) is the one control in the side panel.
 */
import { GameContext } from "shared/game/context";
import { MAP } from "shared/engine/mapColors";
import { TOWN } from "shared/engine/constants";
import { MapBuilding, MapLandmarkKind, MapModel, MapRect, buildMapModel, isCivicType } from "shared/game/mapModel";
import { WorldData } from "shared/game/world";
import { langGet } from "shared/data/lang";
import { registerBack } from "./backStack";
import { inputDevice } from "./device";
import { TEXT, THEME, TRANSPARENCY } from "./theme";
import { Button, autoFocus, badgeWidth, centredRect, makeFrame, makeLabel, makeScreen } from "./widgets";
import * as Kit from "./window";

/** where the player, the allies and the camp are, read every tenth of a second (the map never holds the world's own lists) */
export interface MapFeed {
	player: () => [number, number];
	allies: () => Array<[number, number]>;
	camp: () => [number, number] | undefined;
	/** the window closed itself (its X, B / Back): the owner must forget it, or it holds the survivor still for good */
	closed?: () => void;
}

const WIN_W = 880;
const WIN_H = 560;
const PAD = 24;
const MAP_W = 580;
const GAP = 16;
/** the markers' size in map pixels */
const YOU = 10;
const ALLY = 6;
const CAMP = 8;
const MAX_ALLIES = 5;
/** the crown of a tree on the map, in world units: the middle of the 84 to 200 the tree kinds span (VEG-05, shared/data/trees.ts) */
const TREE_CROWN = 130;
const MARKER_EVERY = 0.1;
const CHIP = 14;

/** the chips: the letter on it, its tone, the lettering's tone, the word in the legend (a lang.ts entry) */
export const CHIPS: ReadonlyArray<{ kind: MapLandmarkKind; letter: string; fill: Color3; ink: Color3; label: string }> =
	[
		{
			kind: "hospital",
			letter: "H",
			fill: MAP.chipHospital,
			ink: Color3.fromRGB(255, 255, 255),
			label: "Hospital",
		},
		{ kind: "school", letter: "S", fill: MAP.chipSchool, ink: Color3.fromRGB(255, 255, 255), label: "School" },
		{ kind: "bank", letter: "B", fill: MAP.chipBank, ink: Color3.fromRGB(32, 24, 4), label: "Bank" },
		{
			kind: "townhall",
			letter: "T",
			fill: MAP.chipTownhall,
			ink: Color3.fromRGB(255, 255, 255),
			label: "Town hall",
		},
		{ kind: "fire", letter: "F", fill: MAP.chipFire, ink: Color3.fromRGB(32, 12, 2), label: "Fire station" },
		{ kind: "police", letter: "P", fill: MAP.chipPolice, ink: Color3.fromRGB(255, 255, 255), label: "Police" },
		{ kind: "college", letter: "C", fill: MAP.chipCollege, ink: Color3.fromRGB(255, 255, 255), label: "College" },
		{ kind: "gas", letter: "G", fill: MAP.chipGas, ink: Color3.fromRGB(255, 255, 255), label: "Gas station" },
	];

/** the map's height for its width: the town's own proportions */
export function mapHeightFor(world: { width: number; height: number }, mapW: number): number {
	return math.floor((mapW * world.height) / world.width + 0.5);
}

/** the colour a building's roof takes on the map: its own (what the player sees from the street), else the map's tone for its kind */
function roofTone(b: MapBuilding): Color3 {
	if (b.roof !== undefined) return b.roof;
	if (isCivicType(b.type)) return MAP.civic;
	return b.type <= 2 ? MAP.house : MAP.shop;
}

/** a frame over the world rect (x, y, w, h) at `s` map pixels per world unit, at least one pixel on each side */
function worldRect(
	parent: Frame,
	name: string,
	s: number,
	r: MapRect,
	color: Color3,
	z: number,
	transparency?: number,
	shift = 0,
): Frame {
	return makeFrame(
		parent,
		name,
		r.x * s + shift,
		r.y * s + shift,
		math.max(1, r.w * s),
		math.max(1, r.h * s),
		color,
		{
			zIndex: z,
			transparency,
		},
	);
}

/** the shadow a building throws on the map, in map pixels: a rank of its height, short -- a relief cue, not a measurement */
function shadowPx(lift: number): number {
	return lift >= 64 ? 3 : 2;
}

/** the colour of a lot's yard, the way worldView paints it: a downtown block paved, a park its own grass, the rest grass */
function yardTone(kind: string, zone: string): Color3 {
	if (kind === "plaza") return MAP.plaza;
	if (zone === "commercial") return MAP.blockCommercial;
	if (kind === "park") return MAP.park;
	if (zone === "civic") return MAP.blockCivic;
	return MAP.blockResidential;
}

function specialTone(kind: string): Color3 {
	if (kind === "parking") return MAP.parking;
	if (kind === "apron") return MAP.apron;
	if (kind === "playground") return MAP.playground;
	// a pocket park's planted bed: grass in the paving, and the map says so (owner, 2026-12-10: "no minimapa não é gramado")
	if (kind === "bed") return MAP.park;
	return MAP.waste;
}

/**
 * Draws the town into `into` (a frame of `mapW` x `mapH` design units), back to front, from the SAME data the game draws it
 * from: the forest of the border, the blocks (sidewalk, then the yard in the colour worldView paints it), the parking lots,
 * forecourts, school yards and bare earth of the lots, the streets and the avenues' medians, then every building FOOTPRINT
 * (an L stays an L) in its own roof colour over the short shadow it throws to the lower right, and last every tree.
 * `detail` false (the Graphics setting on Low) leaves out the trees and the shadows: a third of the Frames. Exported for
 * the Node render (tools/render-worldmap.mjs) and `npm run test:worldmap`; the window is its only other caller.
 */
export function drawTown(
	into: Frame,
	world: WorldData,
	model: MapModel,
	mapW: number,
	mapH: number,
	z0: number,
	detail = true,
): number {
	const s = mapW / world.width;
	let z = z0;
	let drawn = 0;
	makeFrame(into, "Sea", 0, 0, mapW, mapH, MAP.sea, { zIndex: z });
	makeFrame(into, "Forest", 0, 0, mapW, mapH, MAP.forest, { zIndex: z + 1 });
	const b = TOWN.BORDER * s;
	makeFrame(into, "ForestEdge", b - 2, b - 2, mapW - b * 2 + 4, mapH - b * 2 + 4, MAP.forestEdge, { zIndex: z + 1 });
	makeFrame(into, "Land", b, b, mapW - b * 2, mapH - b * 2, MAP.blockResidential, { zIndex: z + 2 });
	z += 3;
	drawn += 4;
	for (const lot of world.lots) {
		worldRect(into, "Lot", s, lot, MAP.sidewalk, z);
		worldRect(into, "Yard", s, lot.yard, yardTone(lot.kind, lot.zone), z + 1);
		drawn += 2;
	}
	z += 2;
	for (const sp of model.specials) {
		worldRect(into, "Ground", s, sp, specialTone(sp.kind), z);
		drawn++;
	}
	z += 1;
	for (const road of world.roads) {
		worldRect(into, road.avenue ? "Avenue" : "Street", s, road, road.avenue ? MAP.avenue : MAP.road, z);
		drawn++;
		for (const m of road.medians) {
			worldRect(into, "Median", s, m, MAP.median, z + 1);
			drawn++;
		}
	}
	z += 2;
	if (detail) {
		for (const bld of model.buildings) {
			const d = shadowPx(bld.lift);
			for (const p of bld.parts) {
				worldRect(into, "Shadow", s, p, MAP.shadow, z, 0.55, d);
				drawn++;
			}
		}
	}
	z += 1;
	for (const bld of model.buildings) {
		const tone = roofTone(bld);
		for (const p of bld.parts) {
			worldRect(into, "Roof", s, p, tone, z);
			drawn++;
		}
	}
	z += 1;
	if (detail) {
		for (const tr of model.trees) {
			// a crown is 84 to 200 world units across (shared/data/trees.ts): its own size on the map, never under 2 px
			const d = math.max(2, TREE_CROWN * s);
			makeFrame(into, "Tree", tr.x * s - d / 2, tr.y * s - d / 2, d, d, MAP.tree, { zIndex: z });
			drawn++;
		}
	}
	return drawn;
}

/** the chips of the landmarks and the districts' names over the town; returns what was drawn */
export function drawLabels(
	into: Frame,
	world: WorldData,
	model: MapModel,
	mapW: number,
	z0: number,
	tr: (key: string) => string,
): number {
	const s = mapW / world.width;
	let n = 0;
	// the districts: a dark pill with the name (text never has a contour, UI-04, so a plate carries the contrast)
	for (const d of model.districts) {
		const text = tr(d.name);
		const w = badgeWidth(text, TEXT.xs, 16);
		// a name never sits under a lettered chip (Downtown's bank and town hall stood on it): the first free height of
		// the centre, a little above, a little below, higher still
		let py = d.y * s - 8;
		for (const dy of [0, -22, 22, -44, 44]) {
			const y0 = d.y * s - 8 + dy;
			let free = true;
			for (const lm of model.landmarks) {
				const cx = lm.x * s;
				const cy = lm.y * s;
				if (
					cx + CHIP / 2 > d.x * s - w / 2 &&
					cx - CHIP / 2 < d.x * s + w / 2 &&
					cy + CHIP / 2 > y0 &&
					cy - CHIP / 2 < y0 + 16
				) {
					free = false;
					break;
				}
			}
			if (free) {
				py = y0;
				break;
			}
		}
		const pill = makeFrame(into, "District", d.x * s - w / 2, py, w, 16, THEME.background, {
			zIndex: z0,
			transparency: 0.35,
			radius: 8,
		});
		makeLabel(pill, "Name", text, 0, 0, w, 16, TEXT.xs, THEME.foreground, { font: "label", zIndex: z0 + 1 });
		n++;
	}
	// the landmarks: a chip with the letter, centred on the building
	for (const lm of model.landmarks) {
		const chip = CHIPS.find(c => c.kind === lm.kind);
		if (chip === undefined) continue;
		const f = makeFrame(into, "Chip", lm.x * s - CHIP / 2, lm.y * s - CHIP / 2, CHIP, CHIP, chip.fill, {
			zIndex: z0 + 2,
			radius: 3,
			stroke: THEME.background,
		});
		makeLabel(f, "Letter", chip.letter, 0, 0, CHIP, CHIP, TEXT.xs, chip.ink, { font: "label", zIndex: z0 + 3 });
		n++;
	}
	return n;
}

/** the world map window over the run; returns what closes it */
export function showWorldMap(ctx: GameContext, world: WorldData, feed: MapFeed): () => void {
	const tr = (k: string): string => langGet(k, ctx.save.settings.langType);
	const model = buildMapModel(world);
	const mapH = mapHeightFor(world, MAP_W);
	const rect = centredRect(WIN_W, WIN_H);
	// over the run: the street shows round the window (UI-06: the town goes on behind it)
	const { root, body } = makeScreen(ctx.uiLayer, "WorldMap", {
		color: THEME.background,
		transparency: TRANSPARENCY.overWorld,
		zIndex: 260,
		content: rect,
	});
	let closed = false;
	let conn: RBXScriptConnection | undefined;
	const close = (): void => {
		if (closed) return;
		closed = true;
		conn?.Disconnect();
		root.Destroy();
		feed.closed?.();
	};
	const win = Kit.Window(body, "Window", {
		x: rect.x,
		y: rect.y,
		w: WIN_W,
		h: WIN_H,
		title: tr("Map"),
		onClose: close,
	});
	const top = win.contentY;
	// the atlas: the town in a framed well, centred in the room the window leaves it
	const room = WIN_H - top - PAD;
	const my = top + math.max(0, math.floor((room - mapH) / 2));
	const well = makeFrame(win.frame, "Atlas", PAD, my, MAP_W, mapH, MAP.sea, {
		zIndex: win.frame.ZIndex + 1,
		clips: true,
		stroke: THEME.border,
	});
	const z0 = well.ZIndex + 1;
	// the Graphics setting on Low keeps the map light: no trees, no shadows (a third of the Frames)
	// the window is up at once and the town (thousands of Frames) is drawn the frame after: a tap on the minimap answers
	// on the spot instead of stalling a phone (owner, 2026-12-10: "demora pra abrir"); a phone also skips the trees and
	// the shadows (a third of the Frames), like the Low setting. Everything it draws carries its own ZIndex, so the later
	// frame lands in the right order
	const detail = ctx.save.settings.graphics !== 2 && inputDevice() !== "touch";
	task.defer(() => {
		if (closed) return;
		drawTown(well, world, model, MAP_W, mapH, z0, detail);
		drawLabels(well, world, model, MAP_W, z0 + 12, tr);
	});
	const z = z0 + 17;
	const s = MAP_W / world.width;
	// the markers: the camp, the allies, you (a diamond: it points nowhere, the camera never turns)
	const campMark = makeFrame(well, "Camp", 0, 0, CAMP, CAMP, MAP.camp, { zIndex: z, stroke: THEME.background });
	campMark.Visible = false;
	const allyMarks: Array<Frame> = [];
	for (let i = 0; i < MAX_ALLIES; i++) {
		const m = makeFrame(well, "Ally", 0, 0, ALLY, ALLY, MAP.ally, {
			zIndex: z + 1,
			radius: ALLY / 2,
			stroke: THEME.background,
		});
		m.Visible = false;
		allyMarks.push(m);
	}
	const you = makeFrame(well, "You", 0, 0, YOU, YOU, MAP.you, {
		zIndex: z + 2,
		stroke: THEME.foreground,
		strokeThickness: 2,
	});
	you.Rotation = 45;
	// north is up, always
	makeLabel(well, "North", tr("N"), MAP_W - 26, 6, 20, 16, TEXT.sm, THEME.foreground, {
		font: "label",
		zIndex: z + 3,
	});
	const place = (f: Frame, wx: number, wy: number, size: number): void => {
		f.Position = UDim2.fromScale((wx * s - size / 2) / MAP_W, (wy * s - size / 2) / mapH);
	};
	const markers = (): void => {
		const [px, py] = feed.player();
		place(you, px, py, YOU);
		const camp = feed.camp();
		campMark.Visible = camp !== undefined;
		if (camp !== undefined) place(campMark, camp[0], camp[1], CAMP);
		const allies = feed.allies();
		for (let i = 0; i < MAX_ALLIES; i++) {
			const a = allies[i];
			allyMarks[i].Visible = a !== undefined;
			if (a !== undefined) place(allyMarks[i], a[0], a[1], ALLY);
		}
	};
	markers();
	let wait = 0;
	conn = game.GetService("RunService").RenderStepped.Connect((dt: number): void => {
		wait -= dt;
		if (wait > 0) return;
		wait = MARKER_EVERY;
		markers();
	});

	// the side panel: the legend, the markers' key and the minimap's switch
	const sx = PAD + MAP_W + GAP;
	const sw = WIN_W - sx - PAD;
	makeLabel(win.frame, "LegendTitle", tr("Legend"), sx, my, sw, 22, TEXT.lg, THEME.foreground, {
		font: "label",
		align: "left",
	});
	let ly = my + 30;
	for (const c of CHIPS) {
		const f = makeFrame(win.frame, "LegendChip", sx, ly, CHIP, CHIP, c.fill, {
			zIndex: win.frame.ZIndex + 1,
			radius: 3,
			stroke: THEME.background,
		});
		makeLabel(f, "Letter", c.letter, 0, 0, CHIP, CHIP, TEXT.xs, c.ink, { font: "label", zIndex: f.ZIndex + 1 });
		makeLabel(
			win.frame,
			"LegendName",
			tr(c.label),
			sx + CHIP + 8,
			ly - 2,
			sw - CHIP - 8,
			18,
			TEXT.sm,
			THEME.foreground,
			{ align: "left" },
		);
		ly += 22;
	}
	ly += 6;
	const key: Array<[Color3, string]> = [
		[MAP.you, "You"],
		[MAP.ally, "Allies"],
		[MAP.camp, "Camp"],
	];
	for (const [color, label] of key) {
		makeFrame(win.frame, "KeyDot", sx + 2, ly + 3, 10, 10, color, {
			zIndex: win.frame.ZIndex + 1,
			radius: 5,
			stroke: THEME.background,
		});
		makeLabel(
			win.frame,
			"KeyName",
			tr(label),
			sx + CHIP + 8,
			ly - 2,
			sw - CHIP - 8,
			18,
			TEXT.sm,
			THEME.foreground,
			{ align: "left" },
		);
		ly += 22;
	}
	// the minimap's own switch: the one setting of this window
	const settings = ctx.save.settings;
	const mini = Button(win.frame, "MinimapToggle", "", {
		x: sx,
		y: WIN_H - PAD - 44,
		w: sw,
		h: 44,
		variant: "secondary",
		onClick: (): void => {
			settings.minimap = !settings.minimap;
			refreshToggle();
		},
	});
	const refreshToggle = (): void => {
		const label = mini.FindFirstChild("Label");
		const text = settings.minimap ? tr("Minimap: on") : tr("Minimap: off");
		if (label !== undefined && label.IsA("TextLabel")) label.Text = text;
		else mini.Text = text;
	};
	refreshToggle();
	makeLabel(
		win.frame,
		"North",
		tr("North is up"),
		sx,
		WIN_H - PAD - 44 - 26,
		sw,
		20,
		TEXT.xs,
		THEME.mutedForeground,
		{ align: "left" },
	);
	if (win.close !== undefined) {
		registerBack(win.close, close);
		autoFocus(win.close);
	}
	return close;
}
