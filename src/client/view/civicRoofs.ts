/*
 * What stands on the roofs of the town's civic buildings (DESIGN_RULES EDI-27; owner 2026-12-17: "verifica o design das
 * construções como o banco ... por fora"). From above a building is its roof, and the roof of the bank, the town hall,
 * the fire station and the police station was a plain flat colour with an air conditioner, like a shop's. Each now
 * carries the one thing that building has on top in a real town, so it reads at a glance before its sign:
 *
 * - the bank and the town hall: a dressed-stone cornice round the roof's edge (limestone, as their windows, EDI-26);
 * - the town hall: the clock tower over the middle of its roof, its slate cap and a gold finial;
 * - the fire station: the hose-drying tower at the back, red brick with a concrete cap;
 * - the police station: the radio mast at the back, its base and the dish.
 *
 * Flat sprites at Z.roof + 1..3 with a short shadow away from the light (LUZ-01), drawn with the roof and fading with it
 * (`a`), never over the sign or the entrances. Nothing here is a solid (TEM-02's spirit: a look, not a rule).
 */
import { Z } from "shared/engine/colors";
import { Camera } from "shared/engine/camera";
import { Renderer } from "shared/engine/renderer";
import type { DoorSide } from "shared/game/world";
import { SNOW, SNOW_LIT } from "./seasonArt";

interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

const BLACK = Color3.fromRGB(0, 0, 0);
/** the bank's and the town hall's dressed stone (the same as their windows' surrounds, windowStyles.ts LIMESTONE) */
export const CORNICE = Color3.fromRGB(214, 204, 178);
const CORNICE_W = 10;
/** the clock tower: its stone shaft, its slate cap, the gold finial */
const SLATE = Color3.fromRGB(70, 78, 92);
const GOLD = Color3.fromRGB(214, 170, 52);
export const CLOCK_TOWER = 120;
/** the fire station's hose tower: red brick, a concrete cap */
const BRICK = Color3.fromRGB(150, 70, 52);
const CONCRETE = Color3.fromRGB(176, 176, 170);
export const HOSE_TOWER = 84;
/** the police radio mast: a steel base and a dish */
const STEEL = Color3.fromRGB(150, 156, 164);

function sq(
	r: Renderer,
	cam: Camera,
	cx: number,
	cy: number,
	w: number,
	h: number,
	c: Color3,
	a: number,
	z: number,
	corner?: number,
): void {
	r.drawRect(cam, cx, cy, { w, h, color: c, alpha: a, zIndex: z, cornerRadius: corner });
}

/** does building type `bt` have a stone cornice round its roof */
export function hasCornice(bt: number): boolean {
	return bt === 22 || bt === 23;
}

/** the cornice over one roof part (x, y, w, h): a stone band along each edge, at Z.roof + 2 after the parapet */
export function drawCornice(r: Renderer, cam: Camera, p: Rect, a: number, snow: boolean): void {
	const c = snow ? CORNICE.Lerp(SNOW, 0.55) : CORNICE;
	const k = CORNICE_W;
	const z = Z.roof + 2;
	sq(r, cam, p.x + p.w / 2, p.y + k / 2, p.w, k, c, a, z);
	sq(r, cam, p.x + p.w / 2, p.y + p.h - k / 2, p.w, k, c, a, z);
	sq(r, cam, p.x + k / 2, p.y + p.h / 2, k, p.h - 2 * k, c, a, z);
	sq(r, cam, p.x + p.w - k / 2, p.y + p.h / 2, k, p.h - 2 * k, c, a, z);
	// the inner edge in shade: the cornice stands proud of the roof
	sq(r, cam, p.x + p.w / 2, p.y + k + 1, p.w - 2 * k, 2, BLACK, 0.18 * a, z);
	sq(r, cam, p.x + k + 1, p.y + p.h / 2, 2, p.h - 2 * k, BLACK, 0.18 * a, z);
}

/**
 * The tower or mast of a civic building over its main wing `wing`, whose entrance faces `side`: the clock tower in the
 * middle of the town hall, the hose tower and the radio mast at the back, on the side away from the air conditioner
 * (`flip`, worldView drawRoofUnits). `sunX`, `sunY`: where the shadow falls. Answers whether it drew one.
 */
export function drawCivicTower(
	r: Renderer,
	cam: Camera,
	bt: number,
	wing: Rect,
	side: DoorSide | undefined,
	flip: number,
	sunX: number,
	sunY: number,
	a: number,
	snow: boolean,
): boolean {
	const cx = wing.x + wing.w / 2;
	const cy = wing.y + wing.h / 2;
	const nx = side === "left" ? -1 : side === "right" ? 1 : 0;
	const ny = nx !== 0 ? 0 : side === "top" ? -1 : 1;
	const alongX = ny !== 0;
	// the back of the roof, toward the vent's corner (the air conditioner takes the other one)
	const back = (u: number, k: number): [number, number] => {
		const along = flip * (alongX ? wing.w : wing.h) * k;
		const depth = (alongX ? wing.h : wing.w) * u;
		return alongX ? [cx + along, cy - ny * depth] : [cx - nx * depth, cy + along];
	};
	const sx = 10 * sunX;
	const sy = 10 * sunY;
	if (bt === 23) {
		const d = CLOCK_TOWER;
		sq(r, cam, cx + sx * 1.6, cy + sy * 1.6, d, d, BLACK, 0.3 * a, Z.roof + 1);
		sq(r, cam, cx, cy, d, d, snow ? CORNICE.Lerp(SNOW, 0.3) : CORNICE, a, Z.roof + 2);
		// the slate cap, a hipped roof: its four faces, the lit ones lighter
		const cap = d - 24;
		sq(r, cam, cx, cy, cap, cap, snow ? SLATE.Lerp(SNOW_LIT, 0.55) : SLATE, a, Z.roof + 3);
		// the two faces toward the light, lighter (LUZ-01: the light from the top left), and the hip lines
		sq(r, cam, cx - cap / 4, cy, cap / 2, cap, SNOW_LIT, 0.1 * a, Z.roof + 3);
		sq(r, cam, cx, cy - cap / 4, cap, cap / 2, SNOW_LIT, 0.1 * a, Z.roof + 3);
		// the clock's face on the side facing the street: a pale disc on the shaft's front
		const fx = cx + nx * (d / 2 - 3);
		const fy = cy + ny * (d / 2 - 3);
		sq(r, cam, fx, fy, alongX ? 40 : 10, alongX ? 10 : 40, Color3.fromRGB(240, 236, 220), a, Z.roof + 3, 3);
		sq(r, cam, fx, fy, alongX ? 4 : 10, alongX ? 10 : 4, BLACK, 0.6 * a, Z.roof + 3);
		sq(r, cam, cx, cy, 14, 14, GOLD, a, Z.roof + 3, 7);
		return true;
	}
	if (bt === 24) {
		const [tx, ty] = back(0.28, 0.3);
		const d = HOSE_TOWER;
		sq(r, cam, tx + sx * 2, ty + sy * 2, d, d, BLACK, 0.3 * a, Z.roof + 1);
		sq(r, cam, tx, ty, d, d, BRICK, a, Z.roof + 2);
		sq(r, cam, tx, ty, d - 14, d - 14, snow ? CONCRETE.Lerp(SNOW_LIT, 0.6) : CONCRETE, a, Z.roof + 3);
		// the hatch the hoses hang through
		sq(r, cam, tx, ty, 24, 24, BLACK, 0.45 * a, Z.roof + 3);
		return true;
	}
	if (bt === 25) {
		const [tx, ty] = back(0.26, 0.3);
		// the mast's base, its shadow long and thin, and the dish beside it
		sq(r, cam, tx + sx * 3, ty + sy * 3, 6, 6, BLACK, 0.3 * a, Z.roof + 1);
		sq(r, cam, tx, ty, 22, 22, STEEL, a, Z.roof + 2);
		sq(r, cam, tx, ty, 8, 8, BLACK, 0.5 * a, Z.roof + 3);
		const [dx, dy] = back(0.26, 0.3 - 46 / (alongX ? wing.w : wing.h));
		sq(r, cam, dx + sx, dy + sy, 36, 36, BLACK, 0.25 * a, Z.roof + 1, 18);
		sq(r, cam, dx, dy, 36, 36, snow ? STEEL.Lerp(SNOW_LIT, 0.5) : STEEL.Lerp(SNOW_LIT, 0.35), a, Z.roof + 2, 18);
		sq(r, cam, dx, dy, 10, 10, STEEL.Lerp(BLACK, 0.4), a, Z.roof + 3, 5);
		return true;
	}
	return false;
}
