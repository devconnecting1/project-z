#!/usr/bin/env node
/*
 * The director of the Last Town trailer: it PLAYS the game and writes down what the camera saw.
 *
 *   node tools/trailer/director.mjs --seed 7331 --out /tmp/film [--w 1920 --h 1080 --fps 24]
 *
 * It generates the real town of the seed (shared/game/world.ts, the same code the server runs), puts a survivor on one of
 * its streets and plays five scenes -- a dawn patrol, a chase and a gunfight in daylight, melee at dusk, the horde at
 * night under rain with a flashlight, and the town waking up -- with a small simulation of its own: the survivor runs,
 * turns, shoots and swings, the walkers chase, take hits, flash, fall and leave a pool of blood. A virtual camera follows
 * with lag, lead and zoom. It writes:
 *
 *   film.json    one frame per entry (the camera's window, the hour, the weather, the lights, the bodies with their
 *                animation phases and the shots' effects), which `tools/render-map.mjs --film` draws with the game's own
 *                renderer, views, art and light map -- no Roblox needed, so the whole trailer is made by GitHub Actions;
 *   events.json  the shots, hits, kills and swings with their times, so the sound is laid exactly on the picture.
 *
 * Everything is deterministic (the seed, a fixed stream): the same inputs make the same film. The motion is the
 * director's, the pictures are the game's: that is the point of the sequence being a recording of a world, not slides.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = {};
for (let i = 2; i < process.argv.length; i++) {
	const a = process.argv[i];
	if (a.startsWith("--")) args[a.slice(2)] = process.argv[++i];
}
const SEED = Number(args.seed ?? 7331);
const W = Number(args.w ?? 1920);
const H = Number(args.h ?? 1080);
const FPS = Number(args.fps ?? 24);
const OUT = resolve(args.out ?? "film");
const DT = 1 / FPS;

const { installShims } = await import("../luau-shim.mjs");
const { SRC, require } = installShims({ seed: 1 });
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { WEAPONS } = require(join(SRC, "shared/data/weapons.ts"));
const weaponId = name => {
	const w = WEAPONS.find(x => x.name === name);
	return w === undefined ? 0 : w.id;
};
const PISTOL = weaponId("Pistol");
const MACHETE = weaponId("Machete");
const RIFLE = weaponId("AK-40");

const world = generateTown(SEED);

// ---------------------------------------------------------------- a deterministic stream
let rs = (SEED ^ 0x9e3779b9) >>> 0;
const rnd = () => {
	rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
	return rs / 4294967296;
};
const between = (a, b) => a + (b - a) * rnd();

// ---------------------------------------------------------------- the streets: long, straight, near the middle
const roads = world.roads
	.filter(r => !r.vertical && !r.avenue && r.y > 2500 && r.y + r.h < world.height - 2500)
	.sort((a, b) => Math.abs(a.y - world.height / 2) - Math.abs(b.y - world.height / 2));
if (roads.length < 3) throw new Error("the town has no three long streets for the trailer");
/** the n-th street near the middle of the town, and the stretch of it the scene plays on (the streets run the whole map) */
const streetOf = n => {
	const r = roads[Math.min(n, roads.length - 1)];
	const x0 = world.width * 0.32 + n * 1800;
	return { x0, x1: x0 + 4200, y: r.y + r.h / 2 };
};

// ---------------------------------------------------------------- bodies
const frames = [];
const events = [];
const survivor = { x: 0, y: 0, angle: 0, feetPhase: 0, flash: 0, swing: -1, since: 0 };
let zombies = [];
let blood = [];
let tracers = [];
let t = 0;
const cam = { x: 0, y: 0, scale: 1.5, shake: 0 };

function newZombie(x, y, type = 1) {
	return {
		x,
		y,
		type,
		angle: Math.PI,
		phase: rnd() * 6,
		hp: 3,
		flash: 0,
		dying: -1,
		alpha: 1,
		speed: between(55, 85),
	};
}

/** every scene sets itself up through `scene.setup()` and moves bodies each frame through `scene.step(dt, local)` */
function emit(opts) {
	const aliveZ = zombies.map(z => ({
		x: Math.round(z.x * 10) / 10,
		y: Math.round(z.y * 10) / 10,
		type: z.type,
		angle: Math.round(z.angle * 100) / 100,
		phase: Math.round(z.phase * 100) / 100,
		flash: z.flash,
		alpha: Math.round(z.alpha * 100) / 100,
	}));
	const fx = [];
	for (const b of blood) fx.push({ kind: "blood", x: b.x, y: b.y, d: b.d, alpha: b.alpha });
	for (const tr of tracers)
		fx.push({ kind: "tracer", x1: tr.x1, y1: tr.y1, x2: tr.x2, y2: tr.y2, alpha: tr.life / 0.1 });
	if (survivor.flash > 0.02) {
		fx.push({
			kind: "muzzle",
			x: survivor.x + Math.cos(survivor.angle) * 36,
			y: survivor.y + Math.sin(survivor.angle) * 36,
			d: 22 + survivor.flash * 18,
			alpha: survivor.flash * 0.8,
		});
	}
	const sc = cam.scale;
	const shakeX = cam.shake > 0.01 ? Math.sin(t * 90) * cam.shake * 5 : 0;
	const shakeY = cam.shake > 0.01 ? Math.cos(t * 77) * cam.shake * 5 : 0;
	frames.push({
		rect: { x: cam.x + shakeX - W / sc / 2, y: cam.y + shakeY - H / sc / 2, w: W / sc, h: H / sc },
		scale: sc,
		hour: opts.hour,
		weather: opts.weather,
		hand: opts.hand,
		cast: {
			survivor: {
				x: survivor.x,
				y: survivor.y,
				angle: survivor.angle,
				weaponId: opts.weapon,
				look: {
					feetPhase: survivor.feetPhase,
					feetAmp: survivor.moving ? 1 : 0,
					flash: survivor.flash,
					swinging: survivor.swing >= 0,
					swingAngle: survivor.angle + (survivor.swing - 0.5) * 2.4,
				},
			},
			zombies: aliveZ,
			fx,
		},
	});
}

/** one tick of the bodies shared by every scene */
function tick(opts) {
	for (const z of zombies) {
		z.flash = Math.max(0, z.flash - DT * 8);
		if (z.dying >= 0) {
			z.dying += DT;
			z.alpha = Math.max(0, 1 - z.dying / 1.4);
			continue;
		}
		const dx = survivor.x - z.x;
		const dy = survivor.y - z.y;
		const d = Math.hypot(dx, dy) || 1;
		const stop = opts.zombieStop ?? 54;
		if (d > stop) {
			z.x += (dx / d) * z.speed * DT * (opts.zombieGo ?? 1);
			z.y += (dy / d) * z.speed * DT * (opts.zombieGo ?? 1) + Math.sin(t * 2 + z.phase) * 6 * DT;
			z.phase += DT * z.speed * 0.06;
		}
		z.angle = Math.atan2(dy, dx);
	}
	// walkers shoulder one another apart
	for (let i = 0; i < zombies.length; i++) {
		for (let j = i + 1; j < zombies.length; j++) {
			const a = zombies[i];
			const b = zombies[j];
			if (a.dying >= 0 || b.dying >= 0) continue;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const d = Math.hypot(dx, dy) || 1;
			if (d < 34) {
				const push = (34 - d) * 0.5;
				a.x -= (dx / d) * push;
				a.y -= (dy / d) * push;
				b.x += (dx / d) * push;
				b.y += (dy / d) * push;
			}
		}
	}
	zombies = zombies.filter(z => z.dying < 1.4);
	survivor.flash = Math.max(0, survivor.flash - DT * 14);
	if (survivor.swing >= 0) {
		survivor.swing += DT / 0.28;
		if (survivor.swing > 1) survivor.swing = -1;
	}
	for (const tr of tracers) tr.life -= DT;
	tracers = tracers.filter(tr => tr.life > 0);
	for (const b of blood) b.d = Math.min(b.max, b.d + DT * 60);
	cam.shake = Math.max(0, cam.shake - DT * 5);
}

function nearest(maxD) {
	let best;
	let bd = maxD;
	for (const z of zombies) {
		if (z.dying >= 0) continue;
		const d = Math.hypot(z.x - survivor.x, z.y - survivor.y);
		if (d < bd) {
			bd = d;
			best = z;
		}
	}
	return best;
}

function hurt(z, dmg, kindEvent) {
	z.hp -= dmg;
	z.flash = 1;
	events.push({ t: Math.round(t * 1000) / 1000, kind: kindEvent === "melee" ? "meleeHit" : "hit" });
	if (z.hp <= 0 && z.dying < 0) {
		z.dying = 0;
		events.push({ t: Math.round(t * 1000) / 1000, kind: "kill" });
		blood.push({ x: z.x, y: z.y, d: 8, max: between(34, 52), alpha: 0.55 });
		cam.shake = Math.max(cam.shake, 0.5);
	}
}

/** the survivor turns to the nearest walker, fires when the gun is ready; returns whether a shot left */
function shoot(opts, cooldown, dmg, range) {
	const target = nearest(range);
	if (target === undefined) return false;
	const want = Math.atan2(target.y - survivor.y, target.x - survivor.x);
	let da = want - survivor.angle;
	while (da > Math.PI) da -= 2 * Math.PI;
	while (da < -Math.PI) da += 2 * Math.PI;
	survivor.angle += da * Math.min(1, DT * 14);
	if (opts.gun > t || Math.abs(da) > 0.35) return false;
	opts.gun = t + cooldown;
	survivor.flash = 1;
	const mx = survivor.x + Math.cos(survivor.angle) * 34;
	const my = survivor.y + Math.sin(survivor.angle) * 34;
	tracers.push({ x1: mx, y1: my, x2: target.x, y2: target.y, life: 0.1 });
	events.push({ t: Math.round(t * 1000) / 1000, kind: "shot", rifle: opts.weapon === RIFLE });
	hurt(target, dmg, "shot");
	cam.shake = Math.max(cam.shake, 0.18);
	return true;
}

function swing(opts, reach, dmg) {
	const target = nearest(reach);
	if (target === undefined) return false;
	const want = Math.atan2(target.y - survivor.y, target.x - survivor.x);
	let da = want - survivor.angle;
	while (da > Math.PI) da -= 2 * Math.PI;
	while (da < -Math.PI) da += 2 * Math.PI;
	survivor.angle += da * Math.min(1, DT * 16);
	if (opts.gun > t || survivor.swing >= 0) return false;
	opts.gun = t + 0.55;
	survivor.swing = 0.01;
	events.push({ t: Math.round(t * 1000) / 1000, kind: "swing" });
	// the blade lands a moment after it leaves
	opts.pending.push({ at: t + 0.12, z: target, dmg });
	return true;
}

function followCamera(lead, scale, speed = 2.6) {
	const tx = survivor.x + Math.cos(survivor.angle) * lead;
	const ty = survivor.y + Math.sin(survivor.angle) * lead * 0.6;
	const k = 1 - Math.exp(-DT * speed);
	cam.x += (tx - cam.x) * k;
	cam.y += (ty - cam.y) * k;
	cam.scale += (scale - cam.scale) * (1 - Math.exp(-DT * 1.6));
}

function runScene(seconds, opts, scene) {
	const n = Math.round(seconds * FPS);
	opts.pending = [];
	opts.gun = 0;
	for (let i = 0; i < n; i++) {
		const local = i / FPS;
		survivor.moving = false;
		scene(local, i / n);
		for (const p of opts.pending) {
			if (p.at <= t && p.z.dying < 0) {
				hurt(p.z, p.dmg, "melee");
				p.done = true;
			}
		}
		opts.pending = opts.pending.filter(p => !p.done);
		tick(opts);
		emit(opts);
		t += DT;
	}
}

function startAt(street, x, face) {
	survivor.x = x;
	survivor.y = street.y;
	survivor.angle = face;
	survivor.feetPhase = 0;
	survivor.flash = 0;
	survivor.swing = -1;
	cam.x = x + Math.cos(face) * 120;
	cam.y = street.y;
	zombies = [];
	blood = [];
	tracers = [];
}

function walk(dir, speed) {
	survivor.x += Math.cos(dir) * speed * DT;
	survivor.y += Math.sin(dir) * speed * DT;
	survivor.feetPhase += DT * speed * 0.055;
	survivor.moving = true;
}

// ================================================================ the film
// ---- 1. the dawn patrol (4 s): fog, a flashlight, a street that is not empty
{
	const st = streetOf(0);
	startAt(st, st.x0 + 400, 0);
	cam.scale = 2.3;
	const opts = { hour: 6.3, weather: { kind: "dawnfog" }, hand: 13, weapon: PISTOL, zombieGo: 0.5, zombieStop: 120 };
	for (let k = 0; k < 4; k++) zombies.push(newZombie(survivor.x + 560 + k * 120, st.y + between(-60, 60)));
	runScene(4, opts, (_l, p) => {
		opts.hour = 6.3 + p * 0.3;
		walk(0, 120);
		followCamera(200, 2.3);
	});
}
// ---- 2. the chase and the gunfight in daylight (6 s)
{
	const st = streetOf(1);
	startAt(st, st.x0 + 500, 0);
	cam.scale = 2.2;
	const opts = { hour: 10, weather: { kind: "clear" }, hand: -1, weapon: PISTOL, zombieStop: 50 };
	for (let k = 0; k < 8; k++)
		zombies.push(newZombie(survivor.x - 250 - k * 70, st.y + between(-70, 70), 1, between(115, 135)));
	runScene(6, opts, (l, _p) => {
		if (l < 2.4) {
			walk(0, 150);
			followCamera(-90, 2.0);
		} else {
			// he turns and stands his ground
			shoot(opts, 0.32, 1.2, 520);
			if (!nearest(520)) walk(0, 80);
			followCamera(110, 2.5);
		}
	});
}
// ---- 3. melee at dusk (5 s)
{
	const st = streetOf(2);
	startAt(st, st.x0 + 700, 0.4);
	cam.scale = 2.4;
	const opts = { hour: 19.3, weather: { kind: "clear" }, hand: 13, weapon: MACHETE, zombieStop: 58 };
	for (let k = 0; k < 4; k++) zombies.push(newZombie(survivor.x + 260 + k * 190, st.y + between(-70, 70)));
	runScene(5, opts, (_l, p) => {
		opts.hour = 19.3 + p * 0.6;
		swing(opts, 82, 2);
		followCamera(70, 2.5);
	});
}
// ---- 4. the horde at night, in the rain (7 s)
{
	const st = streetOf(0);
	startAt(st, st.x1 - 500, Math.PI);
	cam.scale = 2.0;
	const opts = { hour: 22, weather: { kind: "rain" }, hand: 13, weapon: RIFLE, zombieStop: 50 };
	for (let k = 0; k < 18; k++)
		zombies.push(newZombie(survivor.x - 420 - k * 60, st.y + between(-110, 110), 1, between(70, 95)));
	runScene(7, opts, (l, p) => {
		shoot(opts, 0.12, 1.1, 620);
		// he gives ground, a step at a time, and the camera lets the horde into the frame
		if (Math.floor(l * 2) % 2 === 0) walk(0, 55);
		followCamera(170, 2.0 - p * 0.8);
	});
}
// ---- 5. the town wakes up (5 s): the camera rises over the street at first light
{
	const st = streetOf(1);
	startAt(st, (st.x0 + st.x1) / 2, 0);
	cam.scale = 0.9;
	const opts = { hour: 5.6, weather: { kind: "clear" }, hand: -1, weapon: PISTOL, zombieGo: 0, zombieStop: 9999 };
	for (let k = 0; k < 5; k++) zombies.push(newZombie(survivor.x + between(-300, 300), st.y + between(-200, 200)));
	runScene(5, opts, (_l, p) => {
		opts.hour = 5.6 + p * 1.0;
		cam.scale += (0.42 - cam.scale) * (1 - Math.exp(-DT * 0.9));
		cam.x += DT * 40;
	});
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "film.json"), JSON.stringify({ seed: SEED, fps: FPS, w: W, h: H, frames }));
writeFileSync(join(OUT, "events.json"), JSON.stringify({ fps: FPS, seconds: frames.length / FPS, events }));
console.log(
	`director: ${frames.length} frames (${(frames.length / FPS).toFixed(1)} s), ${events.length} events -> ${OUT}`,
);
