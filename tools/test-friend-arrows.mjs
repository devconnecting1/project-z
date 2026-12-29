#!/usr/bin/env node
/*
 * The arrows to the friends off the screen (docs/DESIGN_RULES.md MP-32): client/view/friendArrows.ts, the REAL one, over
 * the counted fake Instance tree of tools/ui-shim.mjs, round the REAL HUD (client/ui/hud.ts) on a desktop and on a phone
 * with the thumbs.
 *
 *   npm run test:arrows
 *   PZ_SRC=<another checkout>/src node tools/test-friend-arrows.mjs    (measures that version)
 *
 *  1. a friend on the screen has no arrow, and nothing is built for them;
 *  2. a friend off it has one, all round: on the screen, on the line to them (a little to the side only where the
 *     line has no room), saying their name and how far;
 *  3. no part of an arrow covers anything of the HUD (the console, the minimap, the thumbs, Bag, Menu, the sky);
 *  4. three friends the same way do not cover each other, nor your own survivor;
 *  5. a friend on the edge does not make it flicker, and one who is gone takes it with them;
 *  6. once warm, 600 frames create nothing, and a still frame writes nothing;
 *  7. a long name is cut, and the game wires it all (main.client.ts, gameLoop.ts).
 *
 * Pure Node (>= 18) plus the project's TypeScript.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1365, 567] });
const { SRC, require, flush, service, measure, setViewport, setClock, getClock } = ui;

const boot = require(join(SRC, "client/bootstrap.ts"));
const { Hud } = require(join(SRC, "client/ui/hud.ts"));
const { FriendArrows, ARROW_EDGE, SELF_HALF_W, SELF_UP, SELF_DOWN } = require(join(SRC, "client/view/friendArrows.ts"));
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { safeOrigin, safeSize, topInset } = require(join(SRC, "client/ui/device.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const W = require(join(SRC, "shared/game/world.ts"));
flush();

let failures = 0;
function check(name, ok, detail) {
	const tail = detail === undefined ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${name}${tail}`);
	else {
		console.error(`  FALHA ${name}${tail}`);
		failures++;
	}
}

const ctx = boot.getCtx();
ctx.phase = "playing";
ctx.save.settings.minimap = true;
const world = W.generateTown(DESIGN.TOWN_SEED);
const root = ctx.darkLayer.Parent;
const uis = service("UserInputService");

function useDevice(touch) {
	uis.TouchEnabled = touch;
	uis.MouseEnabled = !touch;
	uis.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
}

const HUD_STATE = {
	hp: 71,
	hpMax: 100,
	hunger: 52,
	hungerMax: 100,
	level: 9,
	exp: 70,
	expMax: 180,
	day: 8,
	lifeDay: 8,
	dayTime: 14.5,
	isNight: false,
	showClock: false,
	weaponId: 0,
	weaponName: "Dagger",
	mag: 0,
	magSize: 0,
	reloading: false,
	reloadRatio: 0,
	ammoPool: 0,
	hitFlash: 0,
};

const BOSS = {
	id: 1,
	type: 3,
	x: 9000,
	y: 7000,
	hp: 0.6,
	hpMax: 1,
	hpRecover: 0,
	damage: 0,
	exp: 0,
	moveSpeed: 0,
	angle: 0,
	attackCd: 0,
	dead: false,
	hitFlash: 0,
};

const CAM_X = 9000;
const CAM_Y = 7000;
function camera(w, h) {
	const cam = new Camera();
	cam.setView(w, h);
	cam.zoom = 1;
	cam.x = CAM_X;
	cam.y = CAM_Y;
	return cam;
}
/** a friend `d` units from the middle of the view, `deg` degrees clockwise from east */
const friend = (slot, deg, d, name = "Ana") => ({
	slot,
	name,
	x: CAM_X + Math.cos((deg * Math.PI) / 180) * d,
	y: CAM_Y + Math.sin((deg * Math.PI) / 180) * d,
});

const areaNow = () => {
	const o = safeOrigin();
	const size = safeSize();
	return [o.X + ARROW_EDGE, o.Y + topInset() + ARROW_EDGE, o.X + size.X - ARROW_EDGE, o.Y + size.Y - ARROW_EDGE];
};

const hostOf = slot => root.FindFirstChild(`FriendArrow_${slot}`);
const visible = slot => hostOf(slot)?.Visible === true;
/** the box of a bar (anchored at its middle, turned) or of the plate (anchored at its corner), in screen px */
function boxOf(f) {
	const x = f.Position.X.Offset;
	const y = f.Position.Y.Offset;
	const w = f.Size.X.Offset;
	const h = f.Size.Y.Offset;
	if (f.Name === "Tag") return [x, y, x + w, y + h];
	const a = ((f.Rotation ?? 0) * Math.PI) / 180;
	const hw = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
	const hh = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2;
	return [x - hw, y - hh, x + hw, y + hh];
}
const parts = slot => ["Rim1", "Rim2", "Bar1", "Bar2", "Tag"].map(n => hostOf(slot).FindFirstChild(n));
/** one pixel of give: the parts are rounded to whole pixels */
const meets = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
const textOf = slot => hostOf(slot).FindFirstChild("Tag").FindFirstChild("Name").Text;
/** the middle of the two strokes: it lies on the line from the middle of the screen through the tip */
function headOf(slot) {
	const [, , a, b] = parts(slot);
	return [(a.Position.X.Offset + b.Position.X.Offset) / 2, (a.Position.Y.Offset + b.Position.Y.Offset) / 2];
}
const angleGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

const SCREENS = [
	{ name: "desktop 1365 x 567", w: 1365, h: 567, bar: 58, buttons: 160, touch: false },
	{ name: "celular 844 x 390", w: 844, h: 390, bar: 36, buttons: 104, touch: true },
	{ name: "celular 1120 x 630", w: 1120, h: 630, bar: 58, buttons: 160, touch: true },
];

console.log(`Setas dos amigos: fonte ${SRC}\n`);

for (const s of SCREENS) {
	console.log(`\n${s.name}\n`);
	useDevice(s.touch);
	setViewport(s.w, s.h, s.bar, s.buttons);
	const hud = new Hud(ctx);
	hud.onBackpack = () => {};
	hud.onPause = () => {};
	hud.mount();
	for (let i = 0; i < 4; i++) {
		setClock(getClock() + 0.05);
		hud.update(HUD_STATE);
		hud.updateNav(world, world.width / 2, world.height / 2, ctx.save);
		// a boss awake close by: its bar at the top centre is one more thing to keep off (UI-24)
		hud.updateBosses([BOSS], BOSS.x, BOSS.y);
		layoutGame(ui, ctx);
	}
	const cover = () => {
		const out = [];
		hud.covered(out, root.AbsolutePosition);
		return out;
	};
	const hudRects = cover();
	check(
		"a HUD diz o que cobre (console, minimapa, barra do chefe; no toque também os polegares, Bag e Menu)",
		hudRects.length >= (s.touch ? 9 : 3),
		`${hudRects.length} áreas`,
	);

	const cam = camera(s.w, s.h);
	const arrows = new FriendArrows();
	const update = list => arrows.update(root, 85, cam, CAM_X, CAM_Y, list, areaNow(), cover());

	// 1. on the screen
	update([friend(1, 0, 100), friend(2, 90, 80)]);
	check("um amigo na tela não tem seta, e nada é criado para ele", arrows.count() === 0);

	// 2 + 3. all round
	const off = [];
	const lost = [];
	const covering = [];
	const outside = [];
	const onSelf = [];
	const self = [s.w / 2 - SELF_HALF_W, s.h / 2 - SELF_UP, s.w / 2 + SELF_HALF_W, s.h / 2 + SELF_DOWN];
	let worstAngle = 0;
	let onLine = 0;
	let tried = 0;
	for (let deg = 0; deg < 360; deg += 3) {
		update([friend(1, deg, 1600)]);
		if (!visible(1)) {
			lost.push(deg);
			continue;
		}
		const [hx, hy] = headOf(1);
		const seen = (Math.atan2(hy - s.h / 2, hx - s.w / 2) * 180) / Math.PI;
		worstAngle = Math.max(worstAngle, angleGap(seen, deg));
		tried++;
		if (angleGap(seen, deg) <= 1) onLine++;
		const heading = parts(1)[2].Rotation;
		if (Math.abs(angleGap(heading, deg) - 145) > 1.5) off.push(deg);
		const area = areaNow();
		for (const p of parts(1)) {
			const b = boxOf(p);
			if (b[0] < area[0] - 3 || b[1] < area[1] - 3 || b[2] > area[2] + 3 || b[3] > area[3] + 3) {
				outside.push(`${deg}°/${p.Name}`);
			}
			if (hudRects.some(r => meets(b, r))) covering.push(`${deg}°/${p.Name}`);
			if (meets(b, self)) onSelf.push(`${deg}°/${p.Name}`);
		}
	}
	check("um amigo fora da tela tem seta em toda direção", lost.length === 0, lost.slice(0, 6).join(" "));
	check(
		"ela fica na linha reta até ele (só sai para o lado onde a linha não tem lugar)",
		onLine >= tried * 0.9 && worstAngle <= 30,
		`${onLine} / ${tried} na linha, pior desvio ${worstAngle.toFixed(2)}°`,
	);
	check("os traços apontam para fora, para ele", off.length === 0, off.slice(0, 6).join(" "));
	check(
		"inteira dentro da área segura, abaixo da barra do Roblox",
		outside.length === 0,
		outside.slice(0, 5).join(" "),
	);
	check("não cobre nada da HUD", covering.length === 0, `${covering.length}: ${covering.slice(0, 5).join(" ")}`);
	check("não cobre o seu próprio sobrevivente", onSelf.length === 0, onSelf.slice(0, 5).join(" "));
	update([friend(1, 0, 2750)]);
	check("diz o nome e a distância (55 u = 1 m)", textOf(1) === "Ana · 50 m", textOf(1));

	// 4. three the same way
	const piled = [];
	for (let deg = 0; deg < 360; deg += 15) {
		update([friend(1, deg, 1600, "Ana"), friend(2, deg + 1, 2400, "Bruno"), friend(3, deg - 1, 3000, "Caio")]);
		for (const [a, b] of [
			[1, 2],
			[1, 3],
			[2, 3],
		]) {
			if (!visible(a) || !visible(b)) {
				piled.push(`${deg}° sumiu`);
				continue;
			}
			if (parts(a).some(p => parts(b).some(q => meets(boxOf(p), boxOf(q))))) piled.push(`${deg}° ${a}x${b}`);
		}
		for (const a of [1, 2, 3]) {
			if (!visible(a)) continue;
			if (parts(a).some(p => meets(boxOf(p), self))) piled.push(`${deg}° ${a} em você`);
			if (parts(a).some(p => hudRects.some(r => meets(boxOf(p), r)))) piled.push(`${deg}° ${a} na HUD`);
		}
	}
	check(
		"três amigos na mesma direção não se sobrepõem, nem a você nem à HUD",
		piled.length === 0,
		piled.slice(0, 5).join(" "),
	);

	// 5. the edge, and gone
	update([friend(1, 0, s.w / 2 + 6)]);
	const past = visible(1);
	update([friend(1, 0, s.w / 2 - 6)]);
	const held = visible(1);
	update([friend(1, 0, s.w / 2 - 40)]);
	const back = !visible(1);
	check("na beirada não pisca: aparece ao sair, só some depois de entrar de vez", past && held && back);
	update([friend(1, 0, 1600)]);
	update([]);
	check("um amigo que caiu ou saiu leva a seta junto", !visible(1) && !visible(2) && !visible(3));
	update([friend(1, 0, 1600)]);
	arrows.hide();
	check("hide() esconde todas", !visible(1));

	// 6. churn
	const frame = i => update([friend(1, i * 1.7, 1600 + i), friend(2, 180 + i, 2000), friend(3, 90, 900 + i * 3)]);
	for (let i = 0; i < 4; i++) frame(i);
	const warm = measure(() => {
		for (let i = 0; i < 600; i++) frame(i);
	});
	check(
		"600 quadros não criam nem destroem nada",
		warm.created === 0 && warm.destroyed === 0,
		`${warm.created} / ${warm.destroyed}`,
	);
	frame(0);
	const still = measure(() => frame(0));
	check("um quadro parado não escreve nada", still.writes === 0, `${still.writes} escritas`);

	// 7. a long name (plain letters: this shim's `sub` counts characters where Luau's counts bytes)
	update([friend(1, 0, 1600, "Cacador Noturno do Bairro Novo")]);
	const long = textOf(1).split(" · ")[0];
	check("um nome comprido é cortado", Array.from(long).length <= 14 && long.endsWith("…"), long);

	arrows.destroy();
	hud.unmount();
	flush();
}

const main = readFileSync(join(SRC, "client/main.client.ts"), "utf8");
const loop = readFileSync(join(SRC, "client/gameLoop.ts"), "utf8");
check("main.client.ts liga a área da HUD às setas", main.includes("loop.hudCover = "));
check(
	"gameLoop.ts desenha as setas na partida e ao espiar, nunca no lobby nem na tela de morte",
	loop.includes("this.drawFriendArrows(cam)") &&
		loop.includes('ctx.phase !== "playing" && !this.watchingNow') &&
		loop.includes("this.friendArrows?.hide()"),
);

console.log(failures === 0 ? "\nsetas dos amigos: tudo certo" : `\nsetas dos amigos: ${failures} falha(s)`);
process.exit(failures === 0 ? 0 : 1);
