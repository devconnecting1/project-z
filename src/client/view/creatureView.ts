/*
 * The five non-zombies on screen (docs/ENEMIES.md §2.7, §3; DESIGN_RULES INI-05): the feral dog, the crow, the rat
 * swarm, the raider and the giant spider -- types 6..10 of the zombie path, mirrored by client/view/actorsView.ts and
 * handed here by its `drawZombies`.
 *
 * What this file draws is the RESERVE drawing of ART-01: each kind in Frames, in the technique of
 * client/view/humanoidView.ts (`drawZombie`'s flat humanoid): world-space pieces around the body's heading, a rim
 * near black so the silhouette holds on every ground (LEG-03), the hit flash towards white, the body's alpha. The pixel
 * art (one sheet per kind with Fill/Rim, `creatureDog`, `creatureCrow`, ...) comes with each kind's slice (F2..F6) and
 * draws INSTEAD of this the moment its id is live, as every sheet does; until then, and for ever without an id, this
 * is the drawing.
 *
 *   dog     the pet's flat oval (client/view/cosmeticsView.ts `drawDog`) in a dusty brown, with the crest of bristles
 *           along the back no pet ever has (P3, INI-05); the alpha bigger and in graphite. Surrendered: tail tucked.
 *   crow    a grey body, black head, wings and tail, two wings beating (the grey is what keeps it off dark asphalt).
 *   rats    three or four small brown bodies with a pink tail each, turning round the swarm's centre with the phase of
 *           its netId (no dice on a client), over one dark shadow that holds the swarm together on the ground.
 *   raider  a person in a patched black leather jacket, a rust-orange scarf over the face and a dark beanie, a canvas
 *           sack on the shoulder, a knife (or, the variant, a pistol) -- never the survivor's backpack and never blue,
 *           so it never reads as an ally (ART-09, INI-05). Surrendered: hands up, nothing in them.
 *   spider  a dark abdomen and a smaller head, eight legs banded in bone, an orange hourglass and amber eyes.
 *
 * Nothing allocates per frame: two scratch option tables, every key written on every call (M4).
 */
import { Camera, ViewRect } from "shared/engine/camera";
import { COLORS, Z } from "shared/engine/colors";
import { Renderer, SpriteOpts } from "shared/engine/renderer";
import { clamp } from "shared/engine/vec2";
import { ZombieState, zombieRadius } from "shared/game/entities";
import { CreatureType } from "shared/data/creatures";
import { ratCount } from "shared/net/creatureWire";
import { circleInView, mix, quantize, SIDES } from "./drawKit";
import { RIM_DARKEN } from "./humanoidView";

const WHITE = COLORS.white;
const BLACK = COLORS.shadow;

/** the palette of the reserve drawings (world colours, not UI: the theme does not reach the town) */
const DOG_COAT = Color3.fromRGB(128, 104, 80);
const DOG_BELLY = Color3.fromRGB(156, 132, 104);
const DOG_ALPHA_COAT = Color3.fromRGB(78, 76, 76);
const DOG_CREST = Color3.fromRGB(62, 50, 40);
const DOG_COLLAR = Color3.fromRGB(110, 62, 36);
const CROW_BODY = Color3.fromRGB(128, 128, 134);
const CROW_BLACK = Color3.fromRGB(30, 30, 34);
const CROW_BEAK = Color3.fromRGB(20, 20, 22);
const RAT_FUR = Color3.fromRGB(116, 100, 88);
const RAT_TAIL = Color3.fromRGB(214, 150, 150);
const RAIDER_LEATHER = Color3.fromRGB(52, 46, 44);
const RAIDER_PATCH = Color3.fromRGB(92, 78, 62);
const RAIDER_SCARF = Color3.fromRGB(196, 94, 40);
const RAIDER_BEANIE = Color3.fromRGB(40, 40, 46);
const RAIDER_SACK = Color3.fromRGB(150, 134, 100);
const RAIDER_SKIN = Color3.fromRGB(196, 150, 118);
const RAIDER_BLADE = Color3.fromRGB(196, 200, 206);
const RAIDER_GUN = Color3.fromRGB(34, 34, 38);
const SPIDER_BODY = Color3.fromRGB(46, 36, 30);
const SPIDER_BAND = Color3.fromRGB(222, 210, 180);
const SPIDER_MARK = Color3.fromRGB(232, 120, 32);
const SPIDER_EYE = Color3.fromRGB(240, 184, 64);

/** scratch option tables (M4): one for rectangles, one for discs -- every key written on every call */
const RECT: SpriteOpts = {};
const DISC: SpriteOpts = {};
const SHADOW: SpriteOpts = { color: BLACK, zIndex: Z.actorShadow };

/** this frame's body: alpha and hit flash, set by `drawCreature` before the pieces are drawn */
let bodyAlpha = 1;
let bodyFlash = 0;

/** a colour as this frame's body shows it: towards white while the hit flashes */
function lit(c: Color3): Color3 {
	return bodyFlash > 0 ? mix(c, WHITE, 0.75 * quantize(bodyFlash)) : c;
}

/** the rim of a colour: near black, so the outline holds on every ground (LEG-03) */
function rimOf(c: Color3): Color3 {
	return bodyFlash > 0 ? WHITE : mix(c, BLACK, RIM_DARKEN);
}

/** a rectangle `fwd` ahead and `lat` aside of (x, y) along heading `a`, turned by `turn` more */
function rect(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	a: number,
	fwd: number,
	lat: number,
	turn: number,
	w: number,
	h: number,
	color: Color3,
	z: number,
	corner: number,
	rim?: Color3,
): void {
	const o = RECT;
	o.w = w;
	o.h = h;
	o.color = lit(color);
	o.alpha = bodyAlpha;
	o.cornerRadius = corner;
	o.circle = false;
	o.stroke = rim;
	o.strokeThickness = rim !== undefined ? (bodyFlash > 0 ? 2 : 1) : 0;
	o.strokeAlpha = bodyAlpha;
	o.zIndex = z;
	const fx = math.cos(a);
	const fy = math.sin(a);
	o.rotation = a + turn;
	r.drawRect(cam, x + fx * fwd - fy * lat, y + fy * fwd + fx * lat, o);
}

/** a disc of diameter `d` at `fwd` / `lat` of (x, y) along heading `a` */
function disc(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	a: number,
	fwd: number,
	lat: number,
	d: number,
	color: Color3,
	z: number,
	rim?: Color3,
): void {
	const o = DISC;
	o.color = lit(color);
	o.alpha = bodyAlpha;
	o.cornerRadius = 0;
	o.stroke = rim;
	o.strokeThickness = rim !== undefined ? (bodyFlash > 0 ? 2 : 1) : 0;
	o.strokeAlpha = bodyAlpha;
	o.zIndex = z;
	o.rotation = 0;
	const fx = math.cos(a);
	const fy = math.sin(a);
	r.drawCircle(cam, x + fx * fwd - fy * lat, y + fy * fwd + fx * lat, d, o);
}

/** the feral dog: the pet's flat oval, wild (crest, torn ear, old collar); `s` = its size against the pet's */
function drawDog(r: Renderer, cam: Camera, z: ZombieState, s: number, clock: number, zi: number): void {
	const x = z.x;
	const y = z.y;
	const a = z.angleSlow;
	const alpha = z.variant === true;
	const coat = alpha ? DOG_ALPHA_COAT : DOG_COAT;
	const rim = rimOf(coat);
	const routed = z.routed === true;
	const swing = math.sin(z.feetCycle ?? 0) * 4 * s;
	for (const side of SIDES) {
		rect(r, cam, x, y, a, 10 * s + swing * side, side * 7.5 * s, 0, 7 * s, 4 * s, rim, zi, 2);
		rect(r, cam, x, y, a, -10 * s - swing * side, side * 7.5 * s, 0, 7 * s, 4 * s, rim, zi, 2);
	}
	// the tail streams behind it while it hunts; tucked away when it gives up (ENEMIES §3.1)
	if (!routed) rect(r, cam, x, y, a, -18 * s, math.sin(clock * 9) * 2, 0.2, 11 * s, 4 * s, coat, zi, 2, rim);
	rect(r, cam, x, y, a, 0, 0, 0, 28 * s, 13 * s, coat, zi + 1, 6 * s, rim);
	rect(r, cam, x, y, a, 1 * s, 0, 0, 18 * s, 5 * s, alpha ? coat : DOG_BELLY, zi + 1, 2 * s);
	// the crest of bristles along the back: the mark of a wild dog no pet ever has (P3, INI-05)
	for (let i = -1; i <= 1; i++) rect(r, cam, x, y, a, i * 6 * s, 0, 0.6, 4 * s, 3 * s, DOG_CREST, zi + 2, 1);
	// ears (flat back when it gives up), the collar, the muzzle and the head
	for (const side of SIDES) {
		const ear = routed ? -0.2 : side * -0.7;
		rect(r, cam, x, y, a, routed ? 10 * s : 15 * s, side * 6 * s, ear, 7 * s, 4 * s, coat, zi + 1, 1, rim);
	}
	rect(r, cam, x, y, a, 10 * s, 0, 0, 3 * s, 12 * s, DOG_COLLAR, zi + 2, 1);
	rect(r, cam, x, y, a, 21 * s, 0, 0, 8 * s, 6 * s, coat, zi + 2, 2, rim);
	disc(r, cam, x, y, a, 15 * s, 0, 12 * s, coat, zi + 3, rim);
	if (alpha) rect(r, cam, x, y, a, 16 * s, 3 * s, 0.5, 6 * s, 1.5 * s, DOG_BELLY, zi + 4, 0);
}

/** the crow: grey body, black head, wings and tail; the wings beat with the clock */
function drawCrow(r: Renderer, cam: Camera, z: ZombieState, s: number, clock: number, zi: number): void {
	const x = z.x;
	const y = z.y;
	const a = z.angleSlow;
	const rim = rimOf(CROW_BLACK);
	const beat = math.sin(clock * 14 + z.id) * 0.55;
	for (const side of SIDES) {
		rect(r, cam, x, y, a, -1 * s, side * 9 * s, side * (0.35 + beat), 16 * s, 6 * s, CROW_BLACK, zi, 2, rim);
	}
	rect(r, cam, x, y, a, -10 * s, 0, 0, 8 * s, 7 * s, CROW_BLACK, zi + 1, 2, rim);
	rect(r, cam, x, y, a, 0, 0, 0, 16 * s, 9 * s, CROW_BODY, zi + 2, 4 * s, rim);
	disc(r, cam, x, y, a, 8 * s, 0, 8 * s, CROW_BLACK, zi + 3, rim);
	rect(r, cam, x, y, a, 13 * s, 0, 0, 5 * s, 3 * s, CROW_BEAK, zi + 3, 1);
	disc(r, cam, x, y, a, 9 * s, 2 * s, 1.6 * s, WHITE, zi + 4);
}

/** the rat swarm: 3-4 small bodies turning round its centre with the phase of its id, over one shadow */
function drawRats(r: Renderer, cam: Camera, z: ZombieState, rad: number, clock: number, zi: number): void {
	const x = z.x;
	const y = z.y;
	const n = ratCount(z);
	// 3 or 4 little bodies (ENEMIES §3.3): a big swarm shows one more, never 12 sprites
	const bodies = n <= 0 ? 0 : n >= 9 ? 4 : 3;
	const phase = (z.id * 2.399) % (math.pi * 2);
	const rim = rimOf(RAT_FUR);
	for (let i = 0; i < bodies; i++) {
		const around = phase + clock * 1.6 + (i * math.pi * 2) / bodies;
		const d = rad * 0.5;
		const bx = x + math.cos(around) * d;
		const by = y + math.sin(around) * d;
		// each runs along the circle it turns on, nose first
		const head = around + math.pi / 2;
		rect(r, cam, bx, by, head, -11, 0, 0.3 * math.sin(clock * 12 + i), 11, 2, RAT_TAIL, zi, 1);
		rect(r, cam, bx, by, head, 0, 0, 0, 15, 8, RAT_FUR, zi + 1, 3, rim);
		disc(r, cam, bx, by, head, 8, 0, 6, RAT_FUR, zi + 2, rim);
	}
}

/** the raider: a person in leather and a rust-orange scarf, a sack on the shoulder; hands up when surrendered */
function drawRaider(r: Renderer, cam: Camera, z: ZombieState, s: number, zi: number): void {
	const x = z.x;
	const y = z.y;
	const a = z.angleSlow;
	const rim = rimOf(RAIDER_LEATHER);
	const routed = z.routed === true;
	const step = math.sin(z.feetCycle ?? 0) * 8 * s;
	for (const side of SIDES) rect(r, cam, x, y, a, step * side, side * 9 * s, 0, 12 * s, 9 * s, BLACK, zi, 3 * s);
	if (routed) {
		// hands up, nothing in them (INI-02): the arms out to the sides, open palms
		for (const side of SIDES) {
			rect(r, cam, x, y, a, 2 * s, side * 20 * s, 0, 8 * s, 14 * s, RAIDER_LEATHER, zi + 1, 3 * s, rim);
			disc(r, cam, x, y, a, 2 * s, side * 28 * s, 8 * s, RAIDER_SKIN, zi + 2, rim);
		}
	} else {
		// one arm forward with the weapon (the pistol: the variant), the other at the side
		rect(r, cam, x, y, a, 16 * s, 8 * s, 0, 20 * s, 7 * s, RAIDER_LEATHER, zi + 1, 3 * s, rim);
		rect(r, cam, x, y, a, 2 * s, -14 * s, 0, 14 * s, 7 * s, RAIDER_LEATHER, zi + 1, 3 * s, rim);
		if (z.variant === true) rect(r, cam, x, y, a, 28 * s, 8 * s, 0, 12 * s, 5 * s, RAIDER_GUN, zi + 2, 1);
		else rect(r, cam, x, y, a, 29 * s, 8 * s, 0, 12 * s, 3 * s, RAIDER_BLADE, zi + 2, 1, rimOf(RAIDER_BLADE));
	}
	rect(r, cam, x, y, a, 0, 0, 0, 26 * s, 36 * s, RAIDER_LEATHER, zi + 2, 9 * s, rim);
	// the patches on the jacket
	rect(r, cam, x, y, a, -4 * s, 8 * s, 0.4, 7 * s, 6 * s, RAIDER_PATCH, zi + 3, 1);
	// the canvas sack over the shoulder (behind it, never the survivor's backpack, ART-09)
	rect(r, cam, x, y, a, -12 * s, -9 * s, 0.3, 12 * s, 14 * s, RAIDER_SACK, zi + 3, 4 * s, rimOf(RAIDER_SACK));
	// the head: a dark beanie, the scarf over the face
	disc(r, cam, x, y, a, 3 * s, 0, 20 * s, RAIDER_BEANIE, zi + 4, rim);
	rect(r, cam, x, y, a, 9 * s, 0, 0, 7 * s, 16 * s, RAIDER_SCARF, zi + 5, 3 * s, rimOf(RAIDER_SCARF));
}

/** the giant spider: abdomen and head, eight banded legs walking, the orange hourglass, amber eyes */
function drawSpider(r: Renderer, cam: Camera, z: ZombieState, s: number, zi: number): void {
	const x = z.x;
	const y = z.y;
	const a = z.angleSlow;
	const rim = rimOf(SPIDER_BODY);
	const gait = z.feetCycle ?? 0;
	// eight legs from the head, fanned from forward-out to backward-out, each with a bone band at the knee
	const len = 30 * s;
	for (const side of SIDES) {
		for (let i = 0; i < 4; i++) {
			const th = side * (0.7 + i * 0.6 + math.sin(gait + i * 1.7 + (side > 0 ? 0 : math.pi)) * 0.15);
			const c = math.cos(th);
			const sn = math.sin(th);
			rect(r, cam, x, y, a, 4 * s + (c * len) / 2, (sn * len) / 2, th, len, 3 * s, SPIDER_BODY, zi, 1, rim);
			rect(r, cam, x, y, a, 4 * s + c * len * 0.62, sn * len * 0.62, th, 5 * s, 3.4 * s, SPIDER_BAND, zi + 1, 1);
		}
	}
	disc(r, cam, x, y, a, -10 * s, 0, 26 * s, SPIDER_BODY, zi + 2, rim);
	rect(r, cam, x, y, a, -12 * s, 0, 0, 6 * s, 4 * s, SPIDER_MARK, zi + 3, 1);
	rect(r, cam, x, y, a, -8 * s, 0, 0, 6 * s, 4 * s, SPIDER_MARK, zi + 3, 1);
	disc(r, cam, x, y, a, 8 * s, 0, 15 * s, SPIDER_BODY, zi + 3, rim);
	for (const side of SIDES) disc(r, cam, x, y, a, 13 * s, side * 2.5 * s, 2.4 * s, SPIDER_EYE, zi + 4);
}

/**
 * One non-zombie, where the mirror says it is. `clock` drives the beats a body has without a wire bit (wings, the
 * swarm's turning, a tail); `shadow` is the loop's sun (LUZ-01). Its pixel art replaces this once each kind's sheet is
 * live (its slice, F2..F6).
 */
export function drawCreature(
	r: Renderer,
	cam: Camera,
	v: ViewRect,
	z: ZombieState,
	clock: number,
	shadow: (x: number, y: number, len: number) => { x: number; y: number },
): void {
	const rad = zombieRadius(z);
	if (!circleInView(z.x, z.y, rad * 3 + 40, v)) return;
	const alpha = clamp(z.alpha, 0, 1);
	if (alpha <= 0.01) return;
	bodyAlpha = alpha;
	bodyFlash = clamp(z.hitFlash ?? 0, 0, 1);
	const so = shadow(z.x, z.y, 8);
	SHADOW.alpha = (z.type === CreatureType.Rats ? 0.3 : 0.25) * alpha;
	r.drawCircle(cam, z.x + so.x, z.y + so.y, rad * 2.1, SHADOW);
	const zi = Z.zombie;
	const t = z.type;
	if (t === CreatureType.Dog) drawDog(r, cam, z, rad / 12, clock, zi);
	else if (t === CreatureType.Crow) drawCrow(r, cam, z, rad / 8, clock, zi);
	else if (t === CreatureType.Rats) drawRats(r, cam, z, rad, clock, zi);
	else if (t === CreatureType.Raider) drawRaider(r, cam, z, rad / 18, zi);
	else if (t === CreatureType.Spider) drawSpider(r, cam, z, rad / 20, zi);
}
