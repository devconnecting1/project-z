#!/usr/bin/env node
/*
 * The boss bar (docs/DESIGN_RULES.md UI-24) as the engine would show it, in PNG: the town and the boss drawn by the game's
 * own code (tools/render-map.mjs, with the boss from client/view/bossView.ts), then the REAL hud.ts / hudBoss.ts and the
 * REAL client/view/bossPlate.ts mounted on the counted fake tree (tools/ui-shim.mjs), laid out at the screen size
 * (tools/ui-layout.mjs), painted (tools/ui-raster.mjs) and put over the town.
 *
 *   node tools/render-bossbar.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-bossbar.mjs --out <dir>
 *
 * Writes bossbar-desktop.png (the owner's 1365 x 567 playtest window: the Giant at 62% on the avenue, the big bar at the
 * top, the thin one over the boss, and the banner for a wave under it) and bossbar-phone.png (844 x 390 with the thumbs:
 * the Hedgehog at 35%, the bar narrowed off the corner as the banner is). The raster's own text is the 5 x 7 pixel font of
 * tools/pixel-font.mjs: where a legend sits, not how it reads. Nothing is checked here: test:hud (section 12) measures the
 * same drawing.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
	console.error("usage: node tools/render-bossbar.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [1365, 567] });
const { SRC, ROOT, require, flush, service, setViewport, setClock, getClock } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { Hud } = require(join(SRC, "client/ui/hud.ts"));
const { BossPlates } = require(join(SRC, "client/view/bossPlate.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const W = require(join(SRC, "shared/game/world.ts"));
const { WEAPONS } = require(join(SRC, "shared/data/weapons.ts"));
const { SKIN_TEXTURES } = require(join(SRC, "client/ui/skinAssets.ts"));
flush();

// the skin's own textures (design/ui-skin): the panel of the bar, the well of its groove
const skinImages = new Map();
for (const [name, t] of Object.entries(SKIN_TEXTURES)) {
	if (!t.id) continue;
	try {
		skinImages.set(t.id, decodePNG(readFileSync(join(ROOT, "design", "ui-skin", `${name}.png`))));
	} catch {
		// a texture that is not in the checkout is left out (the raster skips an image it cannot resolve)
	}
}
const resolveImage = id => skinImages.get(id);

const ctx = boot.getCtx();
ctx.phase = "playing";
const save = ctx.save;
save.invenWeapon[2] = 1;
save.invenWeapon[10] = 1;
save.ammoNormal = 41;
const uis = service("UserInputService");

function state(weaponId) {
	const w = WEAPONS[weaponId];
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
		dayTime: 19.4,
		isNight: false,
		showClock: false,
		weaponId,
		weaponName: w.name,
		mag: w.mag > 0 ? 7 : 0,
		magSize: w.mag,
		reloading: false,
		reloadRatio: 0,
		ammoPool: 41,
		hitFlash: 0,
	};
}

// ---------------------------------------------------------------- the street the fight is on

/** a street of the default town near its middle, and the clear lane down it: the survivor, the boss and a few walkers */
const world = W.generateTown(DESIGN.TOWN_SEED);
const street = world.roads
	.filter(r => !r.vertical && !r.avenue)
	.sort((a, b) => Math.abs(a.y + a.h / 2 - world.height / 2) - Math.abs(b.y + b.h / 2 - world.height / 2))[0];
const laneY = street.y + street.h / 2;
const centreX = Math.round(world.width / 2);

const SCREENS = [
	{
		name: "desktop",
		w: 1365,
		h: 567,
		bar: 58,
		buttons: 160,
		touch: false,
		weapon: 10,
		hour: 19.3,
		// survivor at the left of the view, the Giant 600 u down the street, walkers between and behind
		survivor: [centreX - 380, laneY + 30],
		boss: { type: 3, x: centreX + 220, y: laneY - 20, angle: Math.PI, hp: 0.62 },
		walkers: [
			[-160, 60, 1],
			[-60, -70, 4],
			[-520, -30, 1],
		],
		banner: true,
	},
	{
		name: "phone",
		w: 844,
		h: 390,
		bar: 36,
		buttons: 104,
		touch: true,
		weapon: 2,
		hour: 19.3,
		survivor: [centreX - 230, laneY + 20],
		boss: { type: 4, x: centreX + 120, y: laneY - 10, angle: Math.PI, hp: 0.35 },
		walkers: [
			[-90, 50, 1],
			[-300, -40, 1],
		],
		banner: false,
	},
];

// the world, by the game's own render tool: one scenes file, one run
const work = join(OUT, "work");
mkdirSync(work, { recursive: true });
const scenes = {};
for (const s of SCREENS) {
	scenes[`world-${s.name}`] = {
		title: `boss bar, ${s.name}`,
		rect: { x: Math.round(centreX - s.w / 2), y: Math.round(laneY - s.h / 2), w: s.w, h: s.h },
		hour: s.hour,
		scale: 1,
		actors: {
			survivor: { x: s.survivor[0], y: s.survivor[1] },
			zombies: s.walkers.map(([dx, dy, type]) => ({
				x: centreX + dx - (s.name === "phone" ? 40 : 0),
				y: laneY + dy,
				type,
				angle: 0,
			})),
			bosses: [{ type: s.boss.type, x: s.boss.x, y: s.boss.y, angle: s.boss.angle, clock: 0.9, cycle: 40 }],
		},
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

function useDevice(touch) {
	uis.TouchEnabled = touch;
	uis.MouseEnabled = !touch;
	uis.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
}

const hudRoot = () => ctx.hudLayer.FindFirstChild("HudRoot");

for (const s of SCREENS) {
	const world = decodePNG(readFileSync(join(work, `world-${s.name}.png`)));
	useDevice(s.touch);
	setViewport(s.w, s.h, s.bar, s.buttons);
	const hud = new Hud(ctx);
	hud.onBackpack = () => {};
	hud.onPause = () => {};
	hud.mount();
	hud.update(state(s.weapon));
	// the boss as the client's mirror holds it (client/view/actorsView.ts): hp a fraction of its own maximum
	const boss = {
		id: 1,
		type: s.boss.type,
		x: s.boss.x,
		y: s.boss.y,
		hp: s.boss.hp,
		hpMax: 1,
		hpRecover: 0,
		damage: 0,
		exp: 0,
		moveSpeed: 0,
		angle: s.boss.angle,
		attackCd: 0,
		dead: false,
		hitFlash: 0,
	};
	setClock(getClock() + 0.1);
	hud.updateBosses([boss], s.survivor[0], s.survivor[1]);
	if (s.banner) hud.showMessage("Wave 3");
	// the thin bar over the boss, in the layer the plates live in, placed by the very camera the world was drawn with
	const layer = new Instance("Frame");
	layer.Name = "Plates";
	layer.Size = UDim2.fromScale(1, 1);
	layer.BackgroundTransparency = 1;
	layer.Parent = ctx.hudLayer;
	const cam = new Camera();
	cam.setView(s.w, s.h);
	cam.zoom = 1;
	cam.x = centreX;
	cam.y = laneY;
	const plates = new BossPlates();
	plates.update(layer, 85, cam, cam.viewRect(32), [boss], getClock());
	for (let i = 0; i < 4; i++) {
		layoutGame(ui, ctx);
		setClock(getClock() + 0.05);
		hud.update(state(s.weapon));
		hud.updateBosses([boss], s.survivor[0], s.survivor[1]);
	}
	const list = paintList(ctx.hudLayer);
	const img = composite(world, rasterPaint(list, { x: 0, y: 0, w: s.w, h: s.h }, undefined, resolveImage));
	const file = join(OUT, `bossbar-${s.name}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	plates.destroy();
	layer.Destroy();
	hud.unmount();
	flush();
}
void hudRoot;
