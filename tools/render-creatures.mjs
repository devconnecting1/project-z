#!/usr/bin/env node
/*
 * The five non-zombies as the game draws them (docs/ENEMIES.md §2.7, §10): the REAL client/view/creatureView.ts through
 * the real Renderer, rasterised like tools/render-characters.mjs does -- the town's ground bands under them, the sun of
 * 10:00 (and `--hour 22` for the night, with one lamp). Today that is the reserve drawing in Frames of each kind (the
 * "liso" of ART-01): the pixel art sheets come with each kind's slice (F2..F6), and this tool is where they show up.
 *
 * Rows: the dog, the pack's alpha, the crow, the rat swarm, the raider with a knife, with the pistol, the spider.
 * Columns: the eight facings, then a hit (the flash) and the surrender (INI-02; the spider dies instead).
 *
 * Usage: node tools/render-creatures.mjs [--out docs/art/enemies] [--hour 10] [--name reserve-day]
 *        (writes <out>/<name>.png; make the JPG for a PR with any converter)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { encodePNG } from "./png-lite.mjs";
import { countSprites, rasterise } from "./gui-raster.mjs";
import { drawText } from "./pixel-font.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const argv = process.argv.slice(2);
const argOf = (k, d) => {
	const i = argv.indexOf(`--${k}`);
	return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
const OUT = resolve(argOf("out", join(ROOT, "docs", "art", "enemies")));
const HOUR = Number(argOf("hour", "10"));
const NAME = argOf("name", HOUR > 6 && HOUR < 18 ? "reserve-day" : "reserve-night");

const { installShims } = await import("./luau-shim.mjs");
const { SRC, require } = installShims({ seed: 3 });
const { installFakeGui } = await import("./fake-gui.mjs");
const gui = installFakeGui();

const { COLORS } = require(join(SRC, "shared/engine/colors.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer, LightMap } = require(join(SRC, "shared/engine/renderer.ts"));
const { darkAlphaAt } = require(join(SRC, "shared/sim/clock.ts"));
const { createCreature } = require(join(SRC, "shared/game/entities.ts"));
const CRV = require(join(SRC, "client/view/creatureView.ts"));

const GROUNDS = [COLORS.grass, COLORS.road, COLORS.sidewalk, COLORS.dirtPath];
const FACINGS = [0, 1, 2, 3, 4, 5, 6, 7].map(i => (i * Math.PI) / 4);
const FACING_NAMES = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
const ROWS = [
	["Feral dog", 6, false],
	["Dog: the alpha", 6, true],
	["Crow", 7, false],
	["Rat swarm", 8, false],
	["Raider: knife", 9, false],
	["Raider: pistol", 9, true],
	["Giant spider", 10, false],
];

const zoom = 3;
const gap = 84;
const head = 22;
const left = 150;
const cols = FACINGS.length + 2;
const w = left + gap * cols;
const h = head + gap * ROWS.length;
const X0 = 60000;
const Y0 = 60000;

const root = gui.make("Frame");
root.Size = UDim2.fromOffset(w * zoom, h * zoom);
const r = new Renderer(root, "Sprites");
const dark = gui.make("Frame");
dark.Parent = root;
dark.BackgroundTransparency = 1;
const cam = new Camera();
cam.setView(w * zoom, h * zoom);
r.setView(w * zoom, h * zoom);
cam.zoom = zoom;
cam.x = X0 + w / 2;
cam.y = Y0 + h / 2;

const lamp = { x: X0 + left + gap * 4, y: Y0 + head + (gap * ROWS.length) / 2 };
const sun = { x: 0, y: 0 };
const shadow = (x, y, len) => {
	if (HOUR > 6 && HOUR < 18) {
		const rad = ((HOUR / 24) * 360 - 225) * (Math.PI / 180);
		sun.x = Math.cos(rad) * len;
		sun.y = -Math.sin(rad) * len;
		return sun;
	}
	const dx = x - lamp.x;
	const dy = y - lamp.y;
	const d = Math.hypot(dx, dy);
	sun.x = d < 1 ? 0 : (dx / d) * len;
	sun.y = d < 1 ? len * 0.5 : (dy / d) * len;
	return sun;
};

r.beginFrame();
// the ground: a band of each of the town's grounds down the columns
const bw = (w - left) / GROUNDS.length;
for (let i = 0; i < GROUNDS.length; i++) {
	r.drawRect(cam, X0 + left + bw * i + bw / 2, Y0 + h / 2, { w: bw, h, color: GROUNDS[i], zIndex: 1 });
}
r.drawRect(cam, X0 + left / 2, Y0 + h / 2, { w: left, h, color: COLORS.bg, zIndex: 1 });
const labels = [];
let id = 1;
ROWS.forEach(([name, type, variant], j) => {
	const y = Y0 + head + gap * j + gap / 2;
	labels.push([name, 8, (head + gap * j + gap / 2 - 4) * zoom, 2]);
	for (let i = 0; i < cols; i++) {
		const x = X0 + left + gap * i + gap / 2;
		const z = createCreature(type, x, y, 3, variant);
		z.id = id++;
		z.alpha = 1;
		z.angleSlow = i < FACINGS.length ? FACINGS[i] : Math.PI / 4;
		z.feetCycle = 0.8;
		if (i === FACINGS.length) z.hitFlash = 1;
		if (i === FACINGS.length + 1) {
			if (type === 10) continue; // the spider never surrenders: it dies like the horde
			z.routed = true;
		}
		CRV.drawCreature(r, cam, { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 }, z, 0.35 + i * 0.07, shadow);
	}
});
FACING_NAMES.forEach((n, i) => labels.push([n, (left + gap * i + gap / 2 - 6) * zoom, 6 * zoom, 2]));
labels.push(["hit", (left + gap * FACINGS.length + gap / 2 - 10) * zoom, 6 * zoom, 2]);
labels.push(["gives up", (left + gap * (FACINGS.length + 1) + 8) * zoom, 6 * zoom, 2]);
r.endFrame();
const darkness = darkAlphaAt(HOUR, false, false);
if (darkness > 0.004) {
	const lm = new LightMap(dark, COLORS.overlayNight);
	lm.update(cam, darkness, [{ x: lamp.x, y: lamp.y, r: 420, kind: 1 }]);
}
const img = rasterise({ layer: r.layer, dark, vw: w * zoom, vh: h * zoom }, COLORS.bg, () => undefined);
for (const [text, x, y, px] of labels) {
	drawText(img, text, x + 1, y + 1, px, [16, 16, 16]);
	drawText(img, text, x, y, px, [240, 240, 236]);
}
const file = join(OUT, `${NAME}.png`);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, encodePNG(img, true));
const c = countSprites(r.layer);
console.log(`${file}: ${img.w}x${img.h}, ${c.sprites} sprites (${c.images} images, ${c.strokes} strokes)`);
