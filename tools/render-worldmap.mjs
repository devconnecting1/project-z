#!/usr/bin/env node
/*
 * The full-screen world map (client/ui/worldMap.ts, DESIGN_RULES UI-15) and the HUD's minimap (client/ui/hudNav.ts) as a
 * player sees them, in PNG: the REAL screen and widgets on the counted fake tree (tools/ui-shim.mjs), laid out at a screen
 * size (tools/ui-layout.mjs) and painted (tools/ui-raster.mjs) -- over the town of a seed, with the survivor in the street,
 * two allies and the camp. The text is the 5 x 7 pixel font of tools/pixel-font.mjs (where a label sits, not the engine's font).
 *
 *   node tools/render-worldmap.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-worldmap.mjs --out <dir>/before
 *   node tools/render-worldmap.mjs --out <dir> --seed 7331 --sizes 1920x1080,844x390
 *
 * Writes, for each size, the four states of the map the way a player reaches them -- through the same buttons and the
 * same touches the tests drive:
 *   worldmap-open-<w>x<h>.png      as it opens: 2x on the survivor
 *   worldmap-zoom-<w>x<h>.png      4x on the survivor (the + button, twice)
 *   worldmap-drag-<w>x<h>.png      3x, dragged by a finger (or the mouse) to the next district over
 *   worldmap-whole-<w>x<h>.png     1x: the whole town, the legend open
 * and minimap-<w>x<h>.png. A size narrower than 1000 px is a phone: touch (no trees, no shadows) and the legend folded.
 * Nothing is checked here: test:worldmap measures the same pictures.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList, withUIScale } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";

const args = process.argv.slice(2);
const arg = name => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const OUT = arg("--out");
if (OUT === undefined) {
	console.error("usage: node tools/render-worldmap.mjs --out <dir> [--seed N] [--sizes WxH,...]");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const SEED = Number(arg("--seed") ?? 7331);

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
withUIScale(true);
const { SRC, ROOT, require, flush, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { showWorldMap } = require(join(SRC, "client/ui/worldMap.ts"));
const { HudNav } = require(join(SRC, "client/ui/hudNav.ts"));
flush();

const files = new Map();
for (const dir of ["ui-skin", "world-art"]) {
	const table = JSON.parse(readFileSync(join(ROOT, "design", dir, "assets.json"), "utf8"));
	for (const [name, id] of Object.entries(table.ids ?? {})) {
		if (typeof id === "string" && id !== "") files.set(id, join(ROOT, "design", dir, `${name}.png`));
	}
}
const decoded = new Map();
const resolve = id => {
	if (decoded.has(id)) return decoded.get(id);
	const file = files.get(id);
	let img;
	try {
		img = file === undefined ? undefined : decodePNG(readFileSync(file));
	} catch {
		img = undefined;
	}
	decoded.set(id, img);
	return img;
};

const ctx = boot.getCtx();
ctx.phase = "playing";
const world = generateTown(SEED);
// the survivor stands on the avenues' crossing (downtown), two allies a street or two away
const av = world.roads.filter(r => r.avenue);
const vx = av.find(r => r.vertical);
const hy = av.find(r => !r.vertical);
const px = vx.x + vx.w / 2;
const py = hy.y + hy.h / 2;
const feed = {
	player: () => [px, py],
	allies: () => [
		[px + 1900, py - 800],
		[px - 5200, py + 3300],
	],
	camp: () => [px + 700, py + 500],
};

const SIZES = (arg("--sizes") ?? "1920x1080,844x390").split(",");
const UIS = ui.service("UserInputService");
const press = name =>
	ctx.uiGui
		.GetDescendants()
		.find(d => d.Name === name)
		?.Activated.Fire();
const goLevel = (find, n) => {
	let guard = 0;
	while (guard++ < 8) {
		const w = find("World");
		const lvl = Math.round((w.Size.X.Scale * viewW) / (fit * world.width)) - 1;
		if (lvl === n) return;
		press(lvl < n ? "ZoomIn" : "ZoomOut");
	}
};
let viewW = 0;
let fit = 0;
const shoot = (w, h, name) => {
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const img = rasterPaint(
		[...paintList(ctx.screen), ...paintList(ctx.uiGui)],
		{ x: 0, y: 0, w, h },
		[20, 20, 20],
		resolve,
	);
	const file = join(OUT, `${name}-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
};
for (const sz of SIZES) {
	const [w, h] = sz.split("x").map(Number);
	const phone = w < 1000;
	UIS.TouchEnabled = phone;
	UIS.MouseEnabled = !phone;
	setViewport(w, h, phone ? 36 : 58, phone ? 104 : 160);
	viewW = w;
	fit = Math.min(w / world.width, h / world.height) * 0.97;
	// ---- the full-screen map: as it opens, then zoomed, then dragged, then the whole town
	const close = showWorldMap(ctx, world, feed);
	flush();
	const find = n => ctx.uiGui.GetDescendants().find(d => d.Name === n);
	shoot(w, h, "worldmap-open");
	goLevel(find, 3);
	shoot(w, h, "worldmap-zoom");
	goLevel(find, 2);
	// one drag of a finger (a touch) or the mouse: the town goes up and to the left, the next district over into view
	const surface = find("Surface");
	const t = {
		UserInputType: phone ? Enum.UserInputType.Touch : Enum.UserInputType.MouseButton1,
		KeyCode: Enum.KeyCode.Unknown,
		Position: new Vector3(w * 0.7, h * 0.7, 0),
	};
	surface.InputBegan.Fire(t);
	for (let i = 1; i <= 6; i++) {
		const m = phone
			? t
			: { UserInputType: Enum.UserInputType.MouseMovement, KeyCode: Enum.KeyCode.Unknown, Position: t.Position };
		m.Position = new Vector3(w * (0.7 - 0.07 * i), h * (0.7 - 0.06 * i), 0);
		UIS.InputChanged.Fire(m, false);
	}
	UIS.InputEnded.Fire(t, false);
	shoot(w, h, "worldmap-drag");
	goLevel(find, 0);
	// the legend folded on a phone: this shot opens it
	const legend = find("Legend");
	if (!legend.Visible) press("LegendButton");
	shoot(w, h, "worldmap-whole");
	// leave the screen as a first opening finds it (it remembers its level and its legend for the session)
	goLevel(find, 1);
	if (legend.Visible === phone) press("LegendButton");
	close();
	flush();
	// ---- the minimap in the HUD corner, with nothing in hand (the setting) and then with the survivor over a camp
	const nav = new HudNav(ctx.hudLayer, k => k, 1);
	flush();
	const save = ctx.save;
	save.settings.minimap = true;
	save.equipHand = -1;
	nav.update(world, px, py, save, 100);
	flush();
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const img = rasterPaint(
		[...paintList(ctx.screen), ...paintList(ctx.hudGui)],
		{ x: 0, y: 0, w, h },
		[20, 20, 20],
		resolve,
	);
	const file = join(OUT, `minimap-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	ctx.hudLayer.ClearAllChildren();
	flush();
}
