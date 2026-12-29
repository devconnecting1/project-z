#!/usr/bin/env node
/*
 * The arrows to the friends off the screen (docs/DESIGN_RULES.md MP-32) as the engine would show them, in PNG: the town
 * drawn by the game's own code (tools/render-map.mjs), the REAL client/view/friendArrows.ts over it and the REAL hud.ts
 * (minimap included) over that, mounted on the counted fake tree (tools/ui-shim.mjs), laid out at the screen size
 * (tools/ui-layout.mjs) and painted (tools/ui-raster.mjs).
 *
 *   node tools/render-arrows.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-arrows.mjs --out <dir>
 *
 * Writes arrows-desktop.png and arrows-phone.png: three friends off the screen (one behind the console, to show the arrow
 * sliding in above it). A checkout without the arrows draws the same scene without them: the "before". The raster's text
 * is the 5 x 7 pixel font of tools/pixel-font.mjs: where a legend sits, not how it reads. Nothing is checked here:
 * test:arrows measures the same drawing.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const OUT = outAt >= 0 ? args[outAt + 1] : undefined;
if (OUT === undefined) {
	console.error("usage: node tools/render-arrows.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [1365, 567] });
const { SRC, ROOT, require, flush, service, setViewport, setClock, getClock } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { Hud } = require(join(SRC, "client/ui/hud.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const W = require(join(SRC, "shared/game/world.ts"));
const { WEAPONS } = require(join(SRC, "shared/data/weapons.ts"));
const { SKIN_TEXTURES } = require(join(SRC, "client/ui/skinAssets.ts"));
const ARROWS = join(SRC, "client/view/friendArrows.ts");
const arrowsModule = existsSync(ARROWS) ? require(ARROWS) : undefined;
const device = require(join(SRC, "client/ui/device.ts"));
flush();

const skinImages = new Map();
for (const [name, t] of Object.entries(SKIN_TEXTURES)) {
	if (!t.id) continue;
	try {
		skinImages.set(t.id, decodePNG(readFileSync(join(ROOT, "design", "ui-skin", `${name}.png`))));
	} catch {
		// a texture that is not in the checkout is left out
	}
}
const resolveImage = id => skinImages.get(id);

const ctx = boot.getCtx();
ctx.phase = "playing";
const save = ctx.save;
save.invenWeapon[2] = 1;
save.invenWeapon[10] = 1;
save.ammoNormal = 41;
save.settings.minimap = true;
const uis = service("UserInputService");

const HUD_STATE = (() => {
	const w = WEAPONS[10];
	return {
		hp: 71,
		hpMax: 100,
		hunger: 52,
		hungerMax: 100,
		level: 9,
		exp: 70,
		expMax: 180,
		day: 8,
		lifeDay: 8,
		dayTime: 15,
		isNight: false,
		showClock: false,
		weaponId: 10,
		weaponName: w.name,
		mag: 7,
		magSize: w.mag,
		reloading: false,
		reloadRatio: 0,
		ammoPool: 41,
		hitFlash: 0,
	};
})();

const world = W.generateTown(DESIGN.TOWN_SEED);
const street = world.roads
	.filter(r => !r.vertical && !r.avenue)
	.sort((a, b) => Math.abs(a.y + a.h / 2 - world.height / 2) - Math.abs(b.y + b.h / 2 - world.height / 2))[0];
const laneY = Math.round(street.y + street.h / 2);
const centreX = Math.round(world.width / 2);

// three friends off the screen: one down the street, one far north-west, one south behind the console
const FRIENDS = [
	{ slot: 1, name: "Marina", x: centreX + 1500, y: laneY + 120 },
	{ slot: 2, name: "Rafael", x: centreX - 2900, y: laneY - 1900 },
	{ slot: 3, name: "Juliana", x: centreX + 90, y: laneY + 900 },
];

// the minimap reads its friends off the net client: the same three
{
	const net = require(join(SRC, "client/net/netClient.ts"));
	net.netActive = () => true;
	net.allyMarks = () => FRIENDS.map(f => ({ ...f, near: false }));
}

const SCREENS = [
	{ name: "desktop", w: 1365, h: 567, bar: 58, buttons: 160, touch: false, hour: 15 },
	{ name: "phone", w: 844, h: 390, bar: 36, buttons: 104, touch: true, hour: 22 },
];

const work = join(OUT, "work");
mkdirSync(work, { recursive: true });
const scenes = {};
for (const s of SCREENS) {
	scenes[`world-${s.name}`] = {
		title: `friend arrows, ${s.name}`,
		rect: { x: Math.round(centreX - s.w / 2), y: Math.round(laneY - s.h / 2), w: s.w, h: s.h },
		hour: s.hour,
		scale: 1,
		actors: { survivor: { x: centreX, y: laneY }, zombies: [], bosses: [] },
	};
}
writeFileSync(join(work, "scenes.json"), JSON.stringify(scenes, undefined, 1));
const r = spawnSync(
	process.execPath,
	[join(TOOLS, "render-map.mjs"), "--scenes", join(work, "scenes.json"), "--out", work],
	{ env: process.env, encoding: "utf8", timeout: 5 * 60_000 },
);
if (r.status !== 0) {
	console.error(r.stderr || r.stdout);
	process.exit(1);
}

/** `over` (painted over transparent black, i.e. premultiplied) composited onto `under` */
function composite(under, over) {
	const out = { w: under.w, h: under.h, data: Buffer.from(under.data) };
	for (let i = 0; i < out.w * out.h; i++) {
		const a = over.data[i * 4 + 3] / 255;
		for (let c = 0; c < 3; c++) {
			const v = over.data[i * 4 + c] + out.data[i * 4 + c] * (1 - a);
			out.data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(v)));
		}
		out.data[i * 4 + 3] = 255;
	}
	return out;
}

/** a bar turned about its middle (tools/ui-raster.mjs paints no Rotation), with a one-pixel soft edge */
function paintBar(img, f) {
	const cx = f.Position.X.Offset;
	const cy = f.Position.Y.Offset;
	const hw = f.Size.X.Offset / 2;
	const hh = f.Size.Y.Offset / 2;
	const a = (f.Rotation * Math.PI) / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	const reach = Math.hypot(hw, hh) + 1;
	const rgb = [f.BackgroundColor3.R * 255, f.BackgroundColor3.G * 255, f.BackgroundColor3.B * 255];
	for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(img.h - 1, Math.ceil(cy + reach)); y++) {
		for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(img.w - 1, Math.ceil(cx + reach)); x++) {
			const dx = x + 0.5 - cx;
			const dy = y + 0.5 - cy;
			const d = Math.max(Math.abs(dx * c + dy * s) - hw, Math.abs(-dx * s + dy * c) - hh);
			const cov = Math.max(0, Math.min(1, 0.5 - d));
			if (cov <= 0) continue;
			const i = (y * img.w + x) * 4;
			for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(img.data[i + k] * (1 - cov) + rgb[k] * cov);
		}
	}
}

function useDevice(touch) {
	uis.TouchEnabled = touch;
	uis.MouseEnabled = !touch;
	uis.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
}

for (const s of SCREENS) {
	let img = decodePNG(readFileSync(join(work, `world-${s.name}.png`)));
	useDevice(s.touch);
	setViewport(s.w, s.h, s.bar, s.buttons);
	const hud = new Hud(ctx);
	hud.onBackpack = () => {};
	hud.onPause = () => {};
	hud.mount();
	const tick = () => {
		setClock(getClock() + 0.05);
		hud.update(HUD_STATE);
		hud.updateNav(world, centreX, laneY, save);
		layoutGame(ui, ctx);
	};
	for (let i = 0; i < 4; i++) tick();
	if (arrowsModule !== undefined) {
		const root = ctx.darkLayer.Parent;
		const cam = new Camera();
		cam.setView(s.w, s.h);
		cam.zoom = 1;
		cam.x = centreX;
		cam.y = laneY;
		const cover = [];
		hud.covered(cover, root.AbsolutePosition);
		const o = device.safeOrigin();
		const size = device.safeSize();
		const edge = arrowsModule.ARROW_EDGE;
		const area = [o.X + edge, o.Y + device.topInset() + edge, o.X + size.X - edge, o.Y + size.Y - edge];
		const arrows = new arrowsModule.FriendArrows();
		arrows.update(root, 85, cam, centreX, laneY, FRIENDS, area, cover);
		layoutGame(ui, ctx);
		for (const f of FRIENDS) {
			const host = root.FindFirstChild(`FriendArrow_${f.slot}`);
			if (host === undefined || host.Visible !== true) continue;
			for (const name of ["Rim1", "Rim2", "Bar1", "Bar2"]) paintBar(img, host.FindFirstChild(name));
			const tag = paintList(host.FindFirstChild("Tag"));
			img = composite(img, rasterPaint(tag, { x: 0, y: 0, w: s.w, h: s.h }, undefined, resolveImage));
		}
		arrows.destroy();
	}
	const list = paintList(ctx.hudLayer);
	img = composite(img, rasterPaint(list, { x: 0, y: 0, w: s.w, h: s.h }, undefined, resolveImage));
	const file = join(OUT, `arrows-${s.name}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	hud.unmount();
	flush();
}
