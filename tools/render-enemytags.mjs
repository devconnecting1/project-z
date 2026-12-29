#!/usr/bin/env node
/*
 * The level under each zombie and the health bar of a hurt one (docs/DESIGN_RULES.md IA-11) as the engine would show
 * them, in PNG: the town and a horde drawn by the game's own code (tools/render-map.mjs), then the REAL
 * client/view/zombieTags.ts mounted on the counted fake tree (tools/ui-shim.mjs), painted (tools/ui-raster.mjs) and put
 * over the town. A checkout from before the tags draws the same street without them (the Previews' "before").
 *
 *   node tools/render-enemytags.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-enemytags.mjs --out <dir>
 *
 * Writes enemytags-phone.png (844 x 390) and enemytags-desktop.png (1365 x 567): a horde on a street by day, levels 1 to
 * 7, three of them hurt. The raster's own text is the 5 x 7 pixel font of tools/pixel-font.mjs: where a level sits, not
 * how it reads. Nothing is checked here: test:hud (section 13) measures the same drawing.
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
	console.error("usage: node tools/render-enemytags.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [844, 390] });
const { SRC, require, flush, service, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const W = require(join(SRC, "shared/game/world.ts"));
const TAGS = join(SRC, "client/view/zombieTags.ts");
const ZT = existsSync(TAGS) ? require(TAGS) : undefined;
flush();
const ctx = boot.getCtx();
const uis = service("UserInputService");

/** a street of the default town near its middle: the survivor, and the horde around them */
const world = W.generateTown(DESIGN.TOWN_SEED);
const street = world.roads
	.filter(r => !r.vertical && !r.avenue)
	.sort((a, b) => Math.abs(a.y + a.h / 2 - world.height / 2) - Math.abs(b.y + b.h / 2 - world.height / 2))[0];
const laneY = street.y + street.h / 2;
const centreX = Math.round(world.width / 2);

/** [dx, dy, type, level, health, big] from the survivor */
const HORDE = [
	[-110, -30, 1, 1, 1],
	[-140, 45, 1, 2, 0.45],
	[-230, -55, 2, 3, 1],
	[-300, 20, 1, 1, 1],
	[105, 10, 1, 4, 0.7],
	[170, -50, 3, 4, 1],
	[215, 40, 1, 5, 1, true],
	[290, -15, 5, 6, 0.2],
	[355, 55, 4, 7, 1],
	// a knot of three on one spot: not every level is written
	[-240, 62, 1, 1, 1],
	[-222, 66, 1, 1, 1],
	[-206, 60, 1, 2, 1],
];

const SCREENS = [
	{ name: "phone", w: 844, h: 390, bar: 36, buttons: 104, touch: true },
	{ name: "desktop", w: 1365, h: 567, bar: 58, buttons: 160, touch: false },
];

const work = join(OUT, "work");
mkdirSync(work, { recursive: true });
const scenes = {};
for (const s of SCREENS) {
	scenes[`world-${s.name}`] = {
		title: `enemy levels, ${s.name}`,
		rect: { x: Math.round(centreX - s.w / 2), y: Math.round(laneY - s.h / 2), w: s.w, h: s.h },
		hour: 13,
		scale: 1,
		actors: {
			survivor: { x: centreX, y: laneY },
			zombies: HORDE.map(([dx, dy, type, , , big], i) => ({
				id: i + 1,
				x: centreX + dx,
				y: laneY + dy,
				type,
				big: big === true,
				angle: Math.atan2(-dy, -dx),
			})),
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

for (const s of SCREENS) {
	let img = decodePNG(readFileSync(join(work, `world-${s.name}.png`)));
	if (ZT !== undefined) {
		uis.TouchEnabled = s.touch;
		uis.MouseEnabled = !s.touch;
		uis.GetLastInputType = () => (s.touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
		setViewport(s.w, s.h, s.bar, s.buttons);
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
		const view = cam.viewRect(32);
		const zombies = HORDE.map(([dx, dy, type, level, , big], i) => ({
			id: i + 1,
			type,
			x: centreX + dx,
			y: laneY + dy,
			hp: 1,
			hpMax: 1,
			health: 1,
			level,
			alpha: 1,
			scale: big === true ? 1.4 : 1,
		}));
		const me = [{ x: centreX, y: laneY }];
		const tags = new ZT.ZombieTags(layer, 83);
		tags.draw(cam, view, zombies, me, 1 / 60);
		// the hurt ones take their damage now, so their bars are up
		zombies.forEach((z, i) => (z.health = HORDE[i][4]));
		tags.draw(cam, view, zombies, me, 1 / 60);
		layoutGame(ui, ctx);
		img = composite(img, rasterPaint(paintList(ctx.hudLayer), { x: 0, y: 0, w: s.w, h: s.h }));
		tags.destroy();
		layer.Destroy();
		flush();
	}
	const file = join(OUT, `enemytags-${s.name}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
}
