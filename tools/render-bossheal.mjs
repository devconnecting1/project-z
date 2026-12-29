#!/usr/bin/env node
/*
 * A boss's health over a fight (docs/DESIGN_RULES.md IA-12), in PNG: the REAL bossBrain.ts runs the Giant through ten
 * pistol shots and then a while with nobody shooting, and the REAL hud.ts / hudBoss.ts draws its bar at three moments.
 * The previews draw it with the base's src and with the change's, so the two stack: what came back before, what does not
 * now.
 *
 *   node tools/render-bossheal.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-bossheal.mjs --out <dir>
 *
 * Writes bossheal-phone.png. The captions are in Portuguese without accents (tools/pixel-font.mjs has none): the picture
 * is for the owner. Nothing is checked here: test:server-sim (n) measures the rule.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList, rectOf } from "./ui-layout.mjs";
import { rasterPaint, upscale, vstack } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";
import { drawText, textWidth } from "./pixel-font.mjs";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const OUT = outAt >= 0 ? args[outAt + 1] : undefined;
if (OUT === undefined) {
	console.error("usage: node tools/render-bossheal.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [844, 390] });
const { SRC, ROOT, require, flush, service, setViewport, setClock, getClock } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { Hud } = require(join(SRC, "client/ui/hud.ts"));
const { updateBosses } = require(join(SRC, "shared/sim/ai/bossBrain.ts"));
const { createBoss } = require(join(SRC, "shared/game/entities.ts"));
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
const uis = service("UserInputService");
uis.TouchEnabled = true;
uis.MouseEnabled = false;
uis.GetLastInputType = () => Enum.UserInputType.Touch;
setViewport(844, 390, 36, 104);

// ---------------------------------------------------------------- the fight, by the game's own boss brain

const HZ = 30;
/** the Giant: the one that gave itself back the most */
const TYPE = 3;
/** the pistol: ten shots at its own pace, each at its own damage */
const PISTOL = WEAPONS[10];
const SHOT_EVERY = Math.round(PISTOL.cooldown * HZ);
const SHOTS = 10;
const LAST_SHOT = (SHOTS - 1) * SHOT_EVERY;
/** the moments drawn, in ticks, and their captions */
const MOMENTS = [
	{ tick: LAST_SHOT, caption: `DEPOIS DE ${SHOTS} TIROS DE PISTOLA` },
	{ tick: LAST_SHOT + 6 * HZ, caption: "6 S DEPOIS, SEM ATIRAR" },
	{ tick: LAST_SHOT + 12 * HZ, caption: "12 S DEPOIS, SEM ATIRAR" },
];

const world = W.createWorld(4000, 4000);
const boss = createBoss(TYPE, 2600, 2000);
const survivor = { x: 1400, y: 2000, hp: 100, hpMax: 100, dead: false, attacked: false };
const refs = {
	world,
	players: [survivor],
	bosses: [boss],
	zombies: [],
	bullets: [],
	fx: [],
	saveOf: () => undefined,
	onExp: () => {},
	damagePlayer: () => false,
};

const shares = [];
for (let tick = 0; tick <= MOMENTS[MOMENTS.length - 1].tick; tick++) {
	if (tick <= LAST_SHOT && tick % SHOT_EVERY === 0) boss.hp -= PISTOL.dmg;
	updateBosses(refs, 1 / HZ);
	if (MOMENTS.some(m => m.tick === tick)) shares.push(boss.hp / boss.hpMax);
}

// ---------------------------------------------------------------- the bar the player reads, at each moment

const state = {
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
	weaponId: PISTOL.id,
	weaponName: PISTOL.name,
	mag: 7,
	magSize: PISTOL.mag,
	reloading: false,
	reloadRatio: 0,
	ammoPool: 41,
	hitFlash: 0,
};

/** the HUD's boss bar showing `share` of the Giant's health, cropped out of a phone's HUD */
function barAt(share) {
	const hud = new Hud(ctx);
	hud.onBackpack = () => {};
	hud.onPause = () => {};
	hud.mount();
	hud.update(state);
	// as the client's mirror holds it (client/view/actorsView.ts): hp a fraction of its own maximum
	const mirror = { id: 1, type: TYPE, x: 600, y: 300, hp: share, hpMax: 1, angle: Math.PI, dead: false };
	setClock(getClock() + 0.1);
	hud.updateBosses([mirror], 400, 300);
	for (let i = 0; i < 4; i++) {
		layoutGame(ui, ctx);
		setClock(getClock() + 0.05);
		hud.update(state);
		hud.updateBosses([mirror], 400, 300);
	}
	const card = ctx.hudLayer.GetDescendants().find(n => n.Name === "BossBarCard");
	if (card === undefined) throw new Error("the boss bar was not built");
	const r = rectOf(card);
	const view = { x: Math.floor(r.x), y: Math.floor(r.y), w: Math.ceil(r.w), h: Math.ceil(r.h) };
	const img = rasterPaint(paintList(ctx.hudLayer), view, [38, 38, 38], resolveImage);
	hud.unmount();
	flush();
	return upscale(img, 2);
}

/** a caption over its bar, on the picture's dark ground */
function row(caption, bar) {
	const px = 3;
	const w = Math.max(bar.w, textWidth(caption, px)) + 24;
	const head = { w, h: 7 * px + 20, data: Buffer.alloc(w * (7 * px + 20) * 4) };
	const body = { w, h: bar.h + 12, data: Buffer.alloc(w * (bar.h + 12) * 4) };
	for (const img of [head, body]) {
		for (let i = 0; i < img.w * img.h; i++) img.data.set([20, 20, 20, 255], i * 4);
	}
	drawText(head, caption, 12, 12, px, [235, 235, 235]);
	for (let y = 0; y < bar.h; y++) bar.data.copy(body.data, (y * w + 12) * 4, y * bar.w * 4, (y + 1) * bar.w * 4);
	return vstack([head, body], 0, [20, 20, 20]);
}

const picture = vstack(
	MOMENTS.map((m, i) => row(m.caption, barAt(shares[i]))),
	8,
	[20, 20, 20],
);
const file = join(OUT, "bossheal-phone.png");
writeFileSync(file, encodePNG(picture, true));
console.log(file);
