#!/usr/bin/env node
/*
 * The lobby (DESIGN_RULES HUB-01) to PNG with the REAL drawing code, under Node: client/view/hubView.ts draws through
 * shared/engine/renderer.ts onto the fake GUI tree (tools/fake-gui.mjs) and tools/gui-raster.mjs paints it, sampling
 * the local art (design/world-art). The signs are written over it where the screen puts them, with the game's fonts
 * (tools/font-atlas.mjs); the players in the picture are example bodies.
 *
 *   node tools/render-hub.mjs --out <dir>                  # the whole square and two game views, normal and Christmas
 *   node tools/render-hub.mjs --out <dir> --theme christmas
 *   node tools/render-hub.mjs --out <dir> --no-art         # the flat fallback (ART-01)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG, encodePNG } from "./png-lite.mjs";
import { rasterise } from "./gui-raster.mjs";
import { drawLine, faceOf, lineWidth } from "./font-atlas.mjs";
import { installShims } from "./luau-shim.mjs";
import { installFakeGui } from "./fake-gui.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const arg = name => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : undefined;
};
const OUT = resolve(arg("out") ?? join(ROOT, "docs", "art", "lobby"));
const NO_ART = args.includes("--no-art");
const ART_DIR = join(ROOT, "design", "world-art");

const { SRC, require } = installShims({ seed: 1 });
globalThis.game ??= { GetService: () => ({ IsStudio: () => false }) };
const gui = installFakeGui();

const { COLORS } = require(join(SRC, "shared/engine/colors.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer } = require(join(SRC, "shared/engine/renderer.ts"));
const theme = require(join(SRC, "shared/data/theme.ts"));
const HUB = require(join(SRC, "shared/hub/hubMap.ts"));
const worldArt = require(join(SRC, "client/view/worldArt.ts"));
const { HubView } = require(join(SRC, "client/view/hubView.ts"));

if (!NO_ART) {
	const manifest = JSON.parse(readFileSync(join(ART_DIR, "manifest.json"), "utf8"));
	worldArt.overrideWorldArt(Object.fromEntries(manifest.textures.map(t => [t.name, `local:${t.name}`])));
} else worldArt.overrideWorldArt({});

const images = new Map();
function localImage(id) {
	if (!images.has(id)) {
		const file = join(ART_DIR, `${id.slice("local:".length)}.png`);
		images.set(id, existsSync(file) ? decodePNG(readFileSync(file)) : undefined);
	}
	return images.get(id);
}

// ---------------------------------------------------------------- the signs, as the screen writes them

function blend(img, x, y, rgb, a) {
	if (a <= 0 || x < 0 || y < 0 || x >= img.w || y >= img.h) return;
	const k = (y * img.w + x) * 4;
	for (let c = 0; c < 3; c++) img.data[k + c] = Math.round(img.data[k + c] + (rgb[c] - img.data[k + c]) * a);
	img.data[k + 3] = 255;
}

/** a small dark plate centred at (cx, cy) with a bold title and, under it, a line of status */
function sign(img, cx, cy, title, sub, subColor = [190, 196, 208]) {
	const big = faceOf(16, { bold: true });
	const small = faceOf(13, {});
	const w = Math.max(lineWidth(big, title), sub ? lineWidth(small, sub) : 0) + 20;
	const h = sub ? 42 : 26;
	const x0 = Math.round(cx - w / 2);
	const y0 = Math.round(cy - h / 2);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			// rounded corners
			const dx = Math.max(6 - x, 0, x - (w - 7));
			const dy = Math.max(6 - y, 0, y - (h - 7));
			if (dx * dx + dy * dy <= 40) blend(img, x0 + x, y0 + y, [16, 16, 22], 0.82);
		}
	}
	const line = (face, text, top, color) =>
		drawLine(face, text, Math.round(cx - lineWidth(face, text) / 2), top, (x, y, a) => blend(img, x, y, color, a));
	line(big, title, y0 + 5, [255, 255, 255]);
	if (sub) line(small, sub, y0 + 23, subColor);
}

// ---------------------------------------------------------------- the picture

/** example bodies: a group gathering on the first portal, two more in the square */
const PLAYERS = [
	{ key: "a", x: 876, y: 626, angle: 1.2, outfit: 0, pet: 4 },
	{ key: "b", x: 990, y: 596, angle: 2.2, outfit: 5, pet: 0 },
	{ key: "you", x: 1280, y: 1520, angle: -1.57, outfit: 3, pet: 0 },
	{ key: "c", x: 1010, y: 1300, angle: 0.3, outfit: 9, pet: 5 },
];

function render(name, view, scale) {
	const vw = Math.round(view.w * scale);
	const vh = Math.round(view.h * scale);
	const root = gui.make("Frame");
	root.Size = UDim2.fromOffset(vw, vh);
	const renderer = new Renderer(root, "Hub");
	const cam = new Camera();
	cam.setView(vw, vh);
	renderer.setView(vw, vh);
	cam.zoom = scale;
	cam.x = view.x + view.w / 2;
	cam.y = view.y + view.h / 2;
	const hub = new HubView(renderer);
	const frame = {
		clock: 2,
		dt: 1,
		actors: PLAYERS.map(p => ({ ...p, feetPhase: 0, feetAmp: 0 })),
		padLit: [true, false, false, false],
		snowfall: true,
		still: false,
	};
	// two frames: pets settle behind their owners
	for (let i = 0; i < 2; i++) {
		renderer.beginFrame();
		hub.draw(cam, frame);
		renderer.endFrame();
	}
	const img = rasterise({ layer: renderer.layer, vw, vh }, COLORS.bg, localImage);
	const at = (x, y) => [(x - view.x) * scale, (y - view.y) * scale];
	for (const s of HUB.HUB_STATIONS) {
		const [x, y] = at(s.signX, s.signY);
		sign(img, x, y, s.name, s.soon ? "Coming soon" : undefined, [240, 190, 90]);
	}
	for (const pad of HUB.HUB_PADS) {
		const [x, y] = at(pad.x + pad.w / 2, pad.y - 8);
		const busy = pad.id === 1;
		sign(
			img,
			x,
			y,
			busy ? "Group Portal  2/4" : "Group Portal  0/4",
			busy ? "Starting in 24s" : "Waiting for players",
			busy ? [120, 220, 140] : [190, 196, 208],
		);
	}
	mkdirSync(OUT, { recursive: true });
	writeFileSync(join(OUT, `${name}.png`), encodePNG(img, true));
	console.log(`  ${name}.png ${img.w}x${img.h}`);
}

const only = arg("theme");
for (const t of ["normal", "christmas"]) {
	if (only !== undefined && only !== t) continue;
	theme.setMapTheme(t);
	render(`lobby-${t}`, { x: 0, y: 0, w: HUB.HUB_W, h: HUB.HUB_H }, 0.5);
	// a phone held sideways, on the plaza and on the portals
	render(`lobby-${t}-phone-plaza`, { x: 1280 - 675, y: 1360 - 312, w: 1350, h: 624 }, 0.625);
	render(`lobby-${t}-phone-portals`, { x: 1100 - 675, y: 640 - 312, w: 1350, h: 624 }, 0.625);
}
