#!/usr/bin/env node
/*
 * The map against the town (docs/DESIGN_RULES.md UI-15): the same piece of one real town drawn twice -- on the left by the
 * game's own renderer (tools/render-map.mjs: worldView, the art, the trees and the cars of the street), on the right by the
 * world map's drawing (client/ui/worldMap.ts drawTown, the very code of the window) -- at the same scale, side by side, so
 * what the map keeps of the town and what it leaves out can be SEEN. test:worldmap §6 measures the same fidelity in numbers.
 *
 *   node tools/compare-worldmap.mjs --out <dir>                       # downtown of the default seed, 3 scales
 *   node tools/compare-worldmap.mjs --out <dir> --seed 42 --x 9000 --y 7000 --scale 0.25
 *
 * Writes compare-<seed>-<x>-<y>-<scale>.png. The map side is laid out by the real UI kit (tools/ui-layout.mjs) and
 * painted by tools/ui-raster.mjs; the left side needs no actors (--no-actors): a map shows no zombie.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList, withUIScale } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";
import { drawText, textWidth } from "./pixel-font.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : fallback;
};
const OUT = arg("--out");
if (OUT === undefined) {
	console.error("usage: node tools/compare-worldmap.mjs --out <dir> [--seed N] [--x N --y N] [--scale S]");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const SEED = Number(arg("--seed", 7331));

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
withUIScale(true);
const { SRC, ROOT, require, flush, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { drawTown } = require(join(SRC, "client/ui/worldMap.ts"));
const { buildMapModel } = require(join(SRC, "shared/game/mapModel.ts"));
flush();
const ctx = boot.getCtx();
ctx.phase = "playing";
const world = generateTown(SEED);
const model = buildMapModel(world);
const av = world.roads.filter(r => r.avenue);
const cx = av.find(r => r.vertical).x + av.find(r => r.vertical).w / 2;
const cy = av.find(r => !r.vertical).y + av.find(r => !r.vertical).h / 2;

const PW = 1120;
const PH = 630;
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

function shot(scale, x0, y0) {
	const w = PW / scale;
	const h = PH / scale;
	// ---- the game's own picture of the piece (no actors: the map shows none)
	const realFile = join(OUT, `real-${SEED}-${x0}-${y0}-${scale}.png`);
	const r = spawnSync(
		process.execPath,
		[
			join(HERE, "render-map.mjs"),
			"--seed",
			String(SEED),
			"--x",
			String(x0),
			"--y",
			String(y0),
			"--w",
			String(w),
			"--h",
			String(h),
			"--scale",
			String(scale),
			"--hour",
			"day",
			"--no-actors",
			"--out",
			realFile,
		],
		{ encoding: "utf8", cwd: ROOT },
	);
	if (r.status !== 0) {
		console.error(r.stderr || r.stdout);
		process.exit(1);
	}
	const real = decodePNG(readFileSync(realFile));
	// ---- the map's picture of the same piece: the whole town drawn at this scale into a host that is slid under a window
	setViewport(PW, PH, 0, 0);
	const mapW = world.width * scale;
	const mapH = world.height * scale;
	const win = new Instance("Frame");
	win.Name = "Window";
	win.Size = UDim2.fromScale(1, 1);
	win.BackgroundTransparency = 1;
	win.ClipsDescendants = true;
	win.SetAttribute("DesignW", PW);
	win.SetAttribute("DesignH", PH);
	win.Parent = ctx.uiLayer;
	const host = new Instance("Frame");
	host.Name = "Town";
	host.BackgroundTransparency = 1;
	host.Size = UDim2.fromScale(mapW / PW, mapH / PH);
	host.Position = UDim2.fromScale(-(x0 * scale) / PW, -(y0 * scale) / PH);
	host.SetAttribute("DesignW", mapW);
	host.SetAttribute("DesignH", mapH);
	host.Parent = win;
	drawTown(host, world, model, mapW, mapH, 1, true);
	flush();
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const map = rasterPaint(
		[...paintList(ctx.screen), ...paintList(ctx.uiGui)],
		{ x: 0, y: 0, w: PW, h: PH },
		[20, 20, 20],
		resolve,
	);
	win.Destroy();
	flush();
	// ---- side by side, with a title bar
	const bar = 22;
	const gap = 8;
	const out = {
		w: real.w + map.w + gap,
		h: Math.max(real.h, map.h) + bar,
		data: new Uint8ClampedArray((real.w + map.w + gap) * (Math.max(real.h, map.h) + bar) * 4),
	};
	for (let i = 0; i < out.data.length; i += 4) {
		out.data[i] = 20;
		out.data[i + 1] = 20;
		out.data[i + 2] = 20;
		out.data[i + 3] = 255;
	}
	const blit = (img, ox) => {
		for (let y = 0; y < img.h; y++) {
			for (let x = 0; x < img.w; x++) {
				const s = (y * img.w + x) * 4;
				const d = ((y + bar) * out.w + x + ox) * 4;
				out.data[d] = img.data[s];
				out.data[d + 1] = img.data[s + 1];
				out.data[d + 2] = img.data[s + 2];
				out.data[d + 3] = 255;
			}
		}
	};
	blit(real, 0);
	blit(map, real.w + gap);
	drawText(out, "THE GAME (WORLDVIEW)", 6, 7, 1, [235, 235, 235]);
	drawText(out, "THE MAP (DRAWTOWN)", real.w + gap + 6, 7, 1, [235, 235, 235]);
	const label = `${(1 / scale).toFixed(0)} U PER PIXEL  X ${x0} Y ${y0}`;
	drawText(out, label, out.w - textWidth(label, 1) - 6, 7, 1, [170, 170, 170]);
	const file = join(OUT, `compare-${SEED}-${x0}-${y0}-${scale}.png`);
	writeFileSync(file, encodePNG(out, true));
	console.log(file);
}

const x = arg("--x");
const y = arg("--y");
const scale = arg("--scale");
if (x !== undefined && y !== undefined && scale !== undefined) shot(Number(scale), Number(x), Number(y));
else {
	// downtown at the game's own zoom (1 px = 4 u would be too wide: 0.25 px/u shows ~3 x 2 blocks), then wider, then the town
	shot(0.25, Math.round(cx - PW / 0.25 / 2), Math.round(cy - PH / 0.25 / 2));
	shot(0.1, Math.round(cx - PW / 0.1 / 2), Math.round(cy - PH / 0.1 / 2));
}
