#!/usr/bin/env node
/*
 * The world map (client/ui/worldMap.ts, DESIGN_RULES UI-15) and the HUD's minimap (client/ui/hudNav.ts) as a player sees
 * them, in PNG: the REAL window and widgets on the counted fake tree (tools/ui-shim.mjs), laid out at a screen size
 * (tools/ui-layout.mjs) and painted (tools/ui-raster.mjs) -- over the town of a seed, with the survivor in the street
 * and two allies. The text is the 5 x 7 pixel font of tools/pixel-font.mjs (where a legend sits, not the engine's font).
 *
 *   node tools/render-worldmap.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-worldmap.mjs --out <dir>/before
 *   node tools/render-worldmap.mjs --out <dir> --seed 7331 --sizes 1030x560
 *
 * Writes worldmap-<w>x<h>.png and minimap-<w>x<h>.png. Nothing is checked here: test:worldmap measures the same pictures.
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

const SIZES =
	(arg("--sizes") ?? "1030x560,1920x1080").split("x").length > 0
		? (arg("--sizes") ?? "1030x560,1920x1080").split(",")
		: [];
for (const sz of SIZES) {
	const [w, h] = sz.split("x").map(Number);
	setViewport(w, h, 58, 160);
	// ---- the world map window
	const close = showWorldMap(ctx, world, feed);
	flush();
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const view = { x: 0, y: 0, w, h };
	let img = rasterPaint([...paintList(ctx.screen), ...paintList(ctx.uiGui)], view, [20, 20, 20], resolve);
	let file = join(OUT, `worldmap-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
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
	img = rasterPaint([...paintList(ctx.screen), ...paintList(ctx.hudGui)], view, [20, 20, 20], resolve);
	file = join(OUT, `minimap-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	ctx.hudLayer.ClearAllChildren();
	flush();
}
