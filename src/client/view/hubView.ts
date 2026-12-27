/*
 * Draws the lobby (docs/DESIGN_RULES.md HUB-01..HUB-05): the town square of a public server, laid out by
 * shared/hub/hubMap.ts, in the town's pixel art (tools/hub-art.mjs, the `hub` atlas and the hubCobble / hubCliff
 * tiles). ART-01 holds here as everywhere: without an asset id a piece is drawn as a flat shape, so the square works
 * before its first upload.
 *
 * Everything is drawn with the run's own Renderer (pooled Frames: no Instance after the first frames) and the
 * survivors with the very `drawSurvivor` / `drawPet` the city uses (MON-04: what was bought shows here too). What
 * stands in the square is sorted by its foot (a survivor walks behind the tree's trunk and in front of its planter).
 * The season (TEM-01) swaps looks only: the snow, the Christmas tree, gifts and canes.
 */
import { Camera, ViewRect } from "shared/engine/camera";
import { COLORS } from "shared/engine/colors";
import { Renderer, SpriteOpts } from "shared/engine/renderer";
import { PetLook } from "shared/data/cosmetics";
import { isChristmas } from "shared/data/theme";
import { WEAPONS } from "shared/data/weapons";
import {
	HUB_H,
	HUB_NPCS,
	HUB_PADS,
	HUB_PROPS,
	HUB_ROADS,
	HUB_TOP,
	HUB_W,
	HUB_WALL,
	HubPiece,
	HubProp,
	PLAZA_R,
	PLAZA_X,
	PLAZA_Y,
} from "shared/hub/hubMap";
import { artId } from "./worldArt";
import { WORLD_TEXEL } from "./worldArtAssets";
import { HUB_ATLAS, HUB_CELLS, HubCell } from "./hubAtlas";
import { createLook, createSwingTrail, drawSurvivor, SurvivorLook, SwingTrail } from "./survivorView";
import { drawPet } from "./cosmeticsView";
import { createPetFollower, PetFollower, stepPetFollower } from "./petFollow";

const T = WORLD_TEXEL;

/** one survivor or townsperson to draw this frame */
export interface HubActor {
	/** stable for as long as they are on screen (their trail and pet follow it) */
	key: string;
	x: number;
	y: number;
	angle: number;
	outfit: number;
	pet: number;
	/** walk cycle phase (rad) and 0..1 how much they are walking */
	feetPhase: number;
	feetAmp: number;
}

/** what a frame needs beside the layout */
export interface HubFrame {
	clock: number;
	dt: number;
	actors: ReadonlyArray<HubActor>;
	/** per pad id (1..4): somebody stands on it or its group is gathering: drawn lit */
	padLit: ReadonlyArray<boolean>;
	/** snow falling (Christmas, effects on) */
	snowfall: boolean;
	/** Reduce Motion: no flicker, no falling snow */
	still: boolean;
}

/** the layer of a thing whose foot is at y: what stands lower on the screen covers what stands higher */
export function hubZ(y: number): number {
	return 20 + math.floor(math.clamp(y, 0, HUB_H) / 32) * 5;
}
const Z_BG = 1;
const Z_GROUND = 2;
const Z_ROAD = 4;
const Z_PLAZA = 6;
const Z_SNOW_PLAZA = 8;
const Z_PAD = 10;
const Z_CLIFF = 12;
const Z_CLIFF_RIM = 14;
const Z_SHADOW = 16;
/** the dusk over the square, the lights in it, the falling snow */
const Z_DUSK = 380;
const Z_GLOW = 390;
const Z_FLAKES = 400;

const WINTER_GROUND = Color3.fromRGB(214, 222, 232);
const CLIFF_FLAT = Color3.fromRGB(76, 62, 56);
const COBBLE_FLAT = Color3.fromRGB(146, 128, 104);
const STONE_FLAT = Color3.fromRGB(150, 140, 122);
const PAD_FLAT = Color3.fromRGB(112, 114, 122);
const PAD_LIT = Color3.fromRGB(214, 170, 84);
const DUSK = Color3.fromRGB(24, 20, 44);
const WARM = Color3.fromRGB(255, 184, 100);
const COOL = Color3.fromRGB(120, 200, 230);
const RED_LIGHT = Color3.fromRGB(255, 130, 90);

/** flat colour of a piece without the art (ART-01) */
const FLAT: Record<HubPiece, Color3> = {
	greatGate: Color3.fromRGB(150, 140, 128),
	gateSewer: Color3.fromRGB(142, 82, 64),
	gateMine: Color3.fromRGB(150, 112, 74),
	stall: Color3.fromRGB(178, 54, 48),
	tailor: Color3.fromRGB(112, 74, 138),
	board: Color3.fromRGB(138, 94, 58),
	trophy: Color3.fromRGB(226, 184, 70),
	forge: Color3.fromRGB(142, 82, 64),
	dummy: Color3.fromRGB(196, 164, 92),
	news: Color3.fromRGB(58, 140, 140),
	trunkA: Color3.fromRGB(106, 76, 54),
	trunkB: Color3.fromRGB(106, 76, 54),
	barrel: Color3.fromRGB(138, 94, 58),
	crates: Color3.fromRGB(150, 110, 72),
	lantern: Color3.fromRGB(72, 76, 86),
	banner: Color3.fromRGB(178, 54, 48),
	fountain: Color3.fromRGB(96, 140, 170),
	xmasTree: Color3.fromRGB(56, 104, 58),
	gifts: Color3.fromRGB(178, 54, 48),
	candyCane: Color3.fromRGB(230, 222, 200),
	snowPile: Color3.fromRGB(226, 232, 238),
	flowers: Color3.fromRGB(88, 138, 70),
	bench: Color3.fromRGB(150, 110, 72),
	exitArch: Color3.fromRGB(92, 62, 42),
};

/** where a piece glows, relative to its foot: [dx, dy, size, colour, alpha] */
const GLOWS: Partial<Record<HubPiece, ReadonlyArray<[number, number, number, Color3, number]>>> = {
	greatGate: [
		[-202, -356, 220, WARM, 0.75],
		[202, -356, 220, WARM, 0.75],
		[0, -90, 260, COOL, 0.55],
		[0, -344, 120, WARM, 0.7],
	],
	lantern: [
		[0, -112, 240, WARM, 0.75],
		[0, -10, 120, WARM, 0.35],
	],
	stall: [[0, -90, 260, WARM, 0.45]],
	tailor: [[0, -70, 220, WARM, 0.35]],
	forge: [[-48, -64, 210, RED_LIGHT, 0.85]],
	news: [[0, -60, 160, WARM, 0.35]],
	fountain: [[0, -186, 200, WARM, 0.55]],
	xmasTree: [
		[0, -420, 180, WARM, 0.85],
		[0, -230, 420, WARM, 0.3],
	],
	exitArch: [
		[-96, -110, 130, WARM, 0.6],
		[96, -110, 130, WARM, 0.6],
	],
};

/** props by their foot, the ones further up first (drawn once, never changes) */
const PROPS_BY_Y: Array<HubProp> = [];
for (const p of HUB_PROPS) PROPS_BY_Y.push(p);
PROPS_BY_Y.sort((a, b) => a.y < b.y);

const O: SpriteOpts = {};

/** the scratch options, reset */
function opts(w: number, h: number, z: number): SpriteOpts {
	O.w = w;
	O.h = h;
	O.zIndex = z;
	O.color = undefined;
	O.image = undefined;
	O.imageTint = undefined;
	O.alpha = undefined;
	O.cornerRadius = undefined;
	O.circle = undefined;
	O.anchorX = 0.5;
	O.anchorY = 0.5;
	O.scaleType = undefined;
	O.tileW = undefined;
	O.tileH = undefined;
	O.rectX = undefined;
	O.rectY = undefined;
	O.rectW = undefined;
	O.rectH = undefined;
	O.rotation = undefined;
	return O;
}

interface ActorState {
	look: SurvivorLook;
	trail: SwingTrail;
	pet: PetFollower;
	seen: number;
}

/** one falling flake: position in a view-sized box (0..1), speed, drift phase */
interface Flake {
	x: number;
	y: number;
	s: number;
	p: number;
	size: number;
}
const FLAKES = 90;

export class HubView {
	private readonly states = new Map<string, ActorState>();
	private readonly flakes: Array<Flake> = [];
	private readonly sunPoint = { x: 0, y: 0 };
	private readonly sun = (_x: number, _y: number, len: number): { x: number; y: number } => {
		this.sunPoint.x = 0.5 * len;
		this.sunPoint.y = 0.7 * len;
		return this.sunPoint;
	};
	private frame = 0;

	constructor(private readonly r: Renderer) {
		for (let i = 0; i < FLAKES; i++) {
			this.flakes.push({
				x: (i * 0.618034) % 1,
				y: (i * 0.414214) % 1,
				s: 40 + ((i * 37) % 50),
				p: (i * 1.7) % 6.283,
				size: i % 5 === 0 ? 8 : 4,
			});
		}
	}

	/** one piece of the atlas, its foot (bottom centre) at (x, y); false without the art */
	private cell(cam: Camera, cell: HubCell, x: number, y: number, z: number, anchorY = 1, alpha?: number): boolean {
		const id = artId(HUB_ATLAS);
		if (id === undefined) return false;
		const c = HUB_CELLS[cell];
		const o = opts(c[2] * T, c[3] * T, z);
		o.image = id;
		o.rectX = c[0];
		o.rectY = c[1];
		o.rectW = c[2];
		o.rectH = c[3];
		o.anchorY = anchorY;
		o.alpha = alpha;
		this.r.drawRect(cam, x, y, o);
		return true;
	}

	private flat(cam: Camera, x: number, y: number, w: number, h: number, z: number, color: Color3): void {
		const o = opts(w, h, z);
		o.color = color;
		o.anchorX = 0;
		o.anchorY = 0;
		this.r.drawRect(cam, x, y, o);
	}

	/** a rect of a repeating texture (world units per texel as everywhere), flat without it */
	private tile(
		cam: Camera,
		name: "grass" | "snow" | "hubCobble" | "hubCliff",
		texels: number,
		x: number,
		y: number,
		w: number,
		h: number,
		z: number,
		color: Color3,
	): void {
		const id = artId(name);
		if (id === undefined) {
			this.flat(cam, x, y, w, h, z, color);
			return;
		}
		const o = opts(w, h, z);
		o.image = id;
		o.scaleType = "tile";
		o.tileW = texels * T;
		o.tileH = texels * T;
		o.anchorX = 0;
		o.anchorY = 0;
		this.r.drawRect(cam, x, y, o);
	}

	private ground(cam: Camera, v: ViewRect, winter: boolean): void {
		// past the square's edges (a very wide screen): the same rock as its cliffs
		this.flat(cam, v.minX - 64, v.minY - 64, v.maxX - v.minX + 128, v.maxY - v.minY + 128, Z_BG, CLIFF_FLAT);
		if (winter) this.tile(cam, "snow", 64, 0, 0, HUB_W, HUB_H, Z_GROUND, WINTER_GROUND);
		else this.tile(cam, "grass", 64, 0, 0, HUB_W, HUB_H, Z_GROUND, COLORS.grass);
		for (const road of HUB_ROADS) {
			this.tile(cam, "hubCobble", 32, road.x, road.y, road.w, road.h, Z_ROAD, COBBLE_FLAT);
			// a darker kerb along its sides
			this.flat(cam, road.x, road.y, 8, road.h, Z_ROAD + 1, CLIFF_FLAT);
			this.flat(cam, road.x + road.w - 8, road.y, 8, road.h, Z_ROAD + 1, CLIFF_FLAT);
		}
		const d = PLAZA_R * 2;
		if (!this.cell(cam, "medallion", PLAZA_X, PLAZA_Y, Z_PLAZA, 0.5)) {
			const o = opts(d, d, Z_PLAZA);
			o.color = STONE_FLAT;
			o.circle = true;
			this.r.drawRect(cam, PLAZA_X, PLAZA_Y, o);
		}
		if (winter) this.cell(cam, "medallionSnow", PLAZA_X, PLAZA_Y, Z_SNOW_PLAZA, 0.5);
	}

	private cliffs(cam: Camera, winter: boolean): void {
		const rim = winter ? WINTER_GROUND : COLORS.grassDark;
		const sides: Array<[number, number, number, number]> = [
			[0, 0, HUB_W, HUB_TOP],
			[0, HUB_TOP, HUB_WALL, HUB_H - HUB_TOP],
			[HUB_W - HUB_WALL, HUB_TOP, HUB_WALL, HUB_H - HUB_TOP],
			[HUB_WALL, HUB_H - HUB_WALL, HUB_W - HUB_WALL * 2, HUB_WALL],
		];
		for (const [x, y, w, h] of sides) this.tile(cam, "hubCliff", 32, x, y, w, h, Z_CLIFF, CLIFF_FLAT);
		// the lip of each cliff: grass (or snow) hanging over it, and its shadow on the ground
		this.flat(cam, 0, HUB_TOP - 12, HUB_W, 12, Z_CLIFF_RIM, rim);
		this.flat(cam, HUB_WALL - 12, HUB_TOP, 12, HUB_H - HUB_TOP - HUB_WALL, Z_CLIFF_RIM, rim);
		this.flat(cam, HUB_W - HUB_WALL, HUB_TOP, 12, HUB_H - HUB_TOP - HUB_WALL, Z_CLIFF_RIM, rim);
		this.flat(cam, HUB_WALL - 12, HUB_H - HUB_WALL, HUB_W - HUB_WALL * 2 + 24, 16, Z_CLIFF_RIM, rim);
		this.shade(cam, HUB_WALL, HUB_TOP, HUB_W - HUB_WALL * 2, 24, 0.28);
		this.shade(cam, HUB_WALL, HUB_TOP + 24, 24, HUB_H - HUB_TOP - HUB_WALL - 24, 0.22);
	}

	private shade(cam: Camera, x: number, y: number, w: number, h: number, alpha: number): void {
		const o = opts(w, h, Z_SHADOW);
		o.color = COLORS.shadow;
		o.alpha = alpha;
		o.anchorX = 0;
		o.anchorY = 0;
		this.r.drawRect(cam, x, y, o);
	}

	private pads(cam: Camera, lit: ReadonlyArray<boolean>): void {
		for (const pad of HUB_PADS) {
			const on = lit[pad.id - 1] === true;
			const cx = pad.x + pad.w / 2;
			const cy = pad.y + pad.h / 2;
			if (!this.cell(cam, on ? "padActive" : "pad", cx, cy, Z_PAD, 0.5)) {
				const o = opts(pad.w, pad.h, Z_PAD);
				o.color = on ? PAD_LIT : PAD_FLAT;
				o.cornerRadius = 24;
				this.r.drawRect(cam, cx, cy, o);
			}
			if (on) this.glow(cam, cx, cy, pad.w * 1.4, WARM, 0.45);
		}
	}

	private props(cam: Camera, v: ViewRect, winter: boolean): void {
		const season = winter ? "christmas" : "normal";
		for (const p of PROPS_BY_Y) {
			if (p.season !== undefined && p.season !== season) continue;
			// nothing taller than 460 u: cull by the foot
			if (p.x < v.minX - 320 || p.x > v.maxX + 320 || p.y < v.minY - 32 || p.y > v.maxY + 480) continue;
			const z = hubZ(p.y);
			if (!this.cell(cam, p.piece as HubCell, p.x, p.y, z)) {
				const w = p.solidW ?? (p.piece === "greatGate" ? 512 : p.piece === "fountain" ? 256 : 64);
				const h = p.solidH ?? (p.piece === "greatGate" ? 384 : p.piece === "fountain" ? 144 : 64);
				this.flat(cam, p.x - w / 2, p.y - h, w, h, z, FLAT[p.piece]);
			}
			if (p.piece === "greatGate" && winter) this.cell(cam, "garland", p.x, p.y - 344, z + 1, 0.5);
		}
	}

	private glow(cam: Camera, x: number, y: number, size: number, color: Color3, alpha: number): void {
		const id = artId(HUB_ATLAS);
		if (id === undefined) return;
		const c = HUB_CELLS.glow;
		const o = opts(size, size, Z_GLOW);
		o.image = id;
		o.imageTint = color;
		o.rectX = c[0];
		o.rectY = c[1];
		o.rectW = c[2];
		o.rectH = c[3];
		o.alpha = alpha;
		this.r.drawRect(cam, x, y, o);
	}

	/** the dusk and the lights of the square: warm lamps, the braziers, the gates, the forge */
	private lights(cam: Camera, v: ViewRect, frame: HubFrame, winter: boolean): void {
		const o = opts(v.maxX - v.minX + 128, v.maxY - v.minY + 128, Z_DUSK);
		o.color = DUSK;
		o.alpha = winter ? 0.2 : 0.24;
		o.anchorX = 0;
		o.anchorY = 0;
		this.r.drawRect(cam, v.minX - 64, v.minY - 64, o);
		const season = winter ? "christmas" : "normal";
		let i = 0;
		for (const p of PROPS_BY_Y) {
			if (p.season !== undefined && p.season !== season) continue;
			const list = GLOWS[p.piece];
			if (list === undefined) continue;
			for (const [dx, dy, size, color, alpha] of list) {
				i++;
				const x = p.x + dx;
				const y = p.y + dy;
				if (x < v.minX - size || x > v.maxX + size || y < v.minY - size || y > v.maxY + size) continue;
				const flicker = frame.still ? 0 : math.sin(frame.clock * 5 + i * 2.3) * 0.05;
				this.glow(cam, x, y, size, color, alpha + flicker);
			}
		}
	}

	private snow(cam: Camera, v: ViewRect, frame: HubFrame): void {
		for (const f of this.flakes) {
			const fy = (f.y + (frame.clock * f.s) / 900) % 1;
			const fx = (f.x + math.sin(frame.clock * 0.6 + f.p) * 0.012 + 1) % 1;
			const o = opts(f.size, f.size, Z_FLAKES);
			o.color = COLORS.white;
			o.alpha = 0.8;
			this.r.drawRect(cam, v.minX + fx * (v.maxX - v.minX), v.minY + fy * (v.maxY - v.minY), o);
		}
	}

	private actor(cam: Camera, a: HubActor, frame: HubFrame): void {
		let s = this.states.get(a.key);
		if (s === undefined) {
			s = { look: createLook(), trail: createSwingTrail(), pet: createPetFollower(), seen: 0 };
			this.states.set(a.key, s);
		}
		s.seen = this.frame;
		const z = hubZ(a.y);
		if (a.pet !== PetLook.None) {
			stepPetFollower(s.pet, a.x, a.y, a.angle, frame.dt, a.pet <= PetLook.Eagle);
			drawPet(this.r, cam, s.pet, a.pet, frame.clock, this.sun);
		}
		const look = s.look;
		look.x = a.x;
		look.y = a.y;
		look.angle = a.angle;
		look.outfit = a.outfit;
		look.weapon = WEAPONS[0];
		look.holstered = true;
		look.feetPhase = a.feetPhase;
		look.feetAmp = a.feetAmp;
		look.z = z;
		look.clock = frame.clock;
		const so = this.sun(a.x, a.y, 10);
		look.shadowX = so.x;
		look.shadowY = so.y;
		drawSurvivor(this.r, cam, look, s.trail);
	}

	/** one frame of the square; the caller owns beginFrame / endFrame and the camera */
	draw(cam: Camera, frame: HubFrame): void {
		this.frame++;
		const v = cam.viewRect();
		const winter = isChristmas();
		this.ground(cam, v, winter);
		this.cliffs(cam, winter);
		this.pads(cam, frame.padLit);
		this.props(cam, v, winter);
		for (const npc of HUB_NPCS) {
			this.actor(
				cam,
				{
					key: npc.name,
					x: npc.x,
					y: npc.y,
					angle: npc.angle,
					outfit: winter ? npc.xmasOutfit : npc.outfit,
					pet: PetLook.None,
					feetPhase: 0,
					feetAmp: 0,
				},
				frame,
			);
		}
		for (const a of frame.actors) this.actor(cam, a, frame);
		this.lights(cam, v, frame, winter);
		if (winter && frame.snowfall && !frame.still) this.snow(cam, v, frame);
		// forget those who left (their trail and pet)
		if (this.frame % 120 === 0) {
			const gone: Array<string> = [];
			for (const [key, s] of this.states) if (this.frame - s.seen > 120) gone.push(key);
			for (const key of gone) this.states.delete(key);
		}
	}
}
