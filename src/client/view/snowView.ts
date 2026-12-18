/*
 * The snow that lies on the town at Christmas (DESIGN_RULES TEM-07, owner 2026-12-16: "telhados com a cor original na
 * beirada e na cumeeira, ruas limpas no meio e neve no meio-fio, calçadas finas e falhadas"). Flat sprites over the
 * town's own art, drawn only while `isChristmas()`, so the normal town is untouched (TEM-01):
 *
 * - a roof: a blanket of snow on each slope of a gable, stopping short of the eaves and of the ridge, so the roof's
 *   own colour (EDI-03: what tells a house from a shop) still shows as a band at the eaves and on both sides of the
 *   ridge cap; on a flat roof, a blanket inside the parapet. The lit slope is whiter, the shaded one bluer (LUZ-01);
 * - a street: ploughed -- the asphalt clear down the middle, where the lane marks stay, and the snow the plough pushed
 *   aside piled along each kerb, stopping before the crossings (the plough turns there);
 * - a sidewalk: shovelled -- thin, broken patches of snow, never a white band (LEG-01: the trails and the items read).
 *
 * Nothing here collides or lights anything (TEM-02); it is all low contrast against the snow of the lawns (TEM-04).
 */
import { Z } from "shared/engine/colors";
import { Camera, ViewRect } from "shared/engine/camera";
import { Renderer } from "shared/engine/renderer";
import { hash01 } from "shared/game/world";
import { overlaps } from "./drawKit";
import { SNOW, SNOW_LIT, SNOW_SHADE } from "./seasonArt";

/** the snow on a slope that faces the light, the one across it, and one lit side-on (the order of a roof's shades) */
export const ROOF_SNOW_TONES: ReadonlyArray<Color3> = [
	SNOW_LIT.Lerp(SNOW, 0.4),
	SNOW.Lerp(SNOW_SHADE, 0.25),
	SNOW_SHADE,
];
/** the band of a roof's own colour left at the eaves of a gable, and at its gable ends (units) */
export const EAVE_BARE = 14;
const GABLE_END_BARE = 8;
/** the shingles left bare on each side of the ridge cap (12 wide): its own colour reads as a line down the roof */
export const RIDGE_BARE = 12;
/** a flat roof keeps its colour this far inside its rim */
export const FLAT_BARE = 22;
/** a snow blanket's opacity: the texture of the shingles / the membrane barely shows through */
const BLANKET = 0.8;

/** the snow pushed along a kerb by the plough: its packed core, the loose edge toward the road, and the pitch of its lumps */
export const BANK_CORE = 16;
const BANK_EDGE = 8;
const BANK_LUMP_PITCH = 120;

/** the drifts left at a shovelled sidewalk's two edges: one stretch every SIDEWALK_PITCH units, about half of them snowed */
export const SIDEWALK_PITCH = 64;
const SIDEWALK_SHARE = 0.55;
const SIDEWALK_ALPHA = 0.8;

function rect(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	w: number,
	h: number,
	color: Color3,
	alpha: number,
	z: number,
	corner?: number,
): void {
	if (w <= 0 || h <= 0) return;
	r.drawRect(cam, x + w / 2, y + h / 2, { w, h, color, alpha, zIndex: z, cornerRadius: corner });
}

/**
 * The snow on one slope of a gable (x, y, w, h: the slope's half of the roof part). `alongX`: the ridge runs along x;
 * `ridgeLow`: the ridge is on the slope's low side (y or x), the eaves on the high side. Drawn at Z.roof, after the
 * shingles (the same ZIndex draws in order), under the ridge cap and the eaves' rim.
 */
export function drawSlopeSnow(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	w: number,
	h: number,
	alongX: boolean,
	ridgeLow: boolean,
	tone: number,
	a: number,
): void {
	const color = ROOF_SNOW_TONES[math.clamp(tone, 0, 2)];
	if (alongX) {
		const y0 = ridgeLow ? y + RIDGE_BARE : y + EAVE_BARE;
		const y1 = ridgeLow ? y + h - EAVE_BARE : y + h - RIDGE_BARE;
		rect(r, cam, x + GABLE_END_BARE, y0, w - GABLE_END_BARE * 2, y1 - y0, color, BLANKET * a, Z.roof);
		// the soft lip at the eaves, where the snow thins before it overhangs
		const lip = ridgeLow ? y1 : y0 - 4;
		rect(r, cam, x + GABLE_END_BARE + 4, lip, w - GABLE_END_BARE * 2 - 8, 4, color, 0.45 * a, Z.roof);
	} else {
		const x0 = ridgeLow ? x + RIDGE_BARE : x + EAVE_BARE;
		const x1 = ridgeLow ? x + w - EAVE_BARE : x + w - RIDGE_BARE;
		rect(r, cam, x0, y + GABLE_END_BARE, x1 - x0, h - GABLE_END_BARE * 2, color, BLANKET * a, Z.roof);
		const lip = ridgeLow ? x1 : x0 - 4;
		rect(r, cam, lip, y + GABLE_END_BARE + 4, 4, h - GABLE_END_BARE * 2 - 8, color, 0.45 * a, Z.roof);
	}
}

/** the snow on a flat roof part, inside its parapet, at `z` (after the membrane or gravel drawn at the same z) */
export function drawFlatRoofSnow(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	w: number,
	h: number,
	a: number,
	z: number,
	bare = FLAT_BARE,
): void {
	rect(r, cam, x + bare, y + bare, w - bare * 2, h - bare * 2, ROOF_SNOW_TONES[1], 0.74 * a, z, 6);
}

/**
 * The plough's banks along both kerbs of a street stretch from `a` to `b` (along its axis), `base` / `size` across it,
 * inside the kerbs (`kerb` units of stone). Two strips a side and a lump now and then; at Z.roadLine, after the kerbs.
 */
export function drawStreetBanks(
	r: Renderer,
	cam: Camera,
	v: ViewRect,
	vertical: boolean,
	base: number,
	size: number,
	a: number,
	b: number,
	kerb: number,
): void {
	const lo = math.max(a, vertical ? v.minY : v.minX);
	const hi = math.min(b, vertical ? v.maxY : v.maxX);
	if (hi <= lo) return;
	const len = hi - lo;
	for (const low of [true, false]) {
		const core = low ? base + kerb : base + size - kerb - BANK_CORE;
		const edge = low ? core + BANK_CORE : core - BANK_EDGE;
		if (vertical) {
			if (!overlaps(core - BANK_EDGE, lo, BANK_CORE + BANK_EDGE * 2, len, v)) continue;
			rect(r, cam, core, lo, BANK_CORE, len, SNOW, 0.92, Z.roadLine);
			rect(r, cam, edge, lo, BANK_EDGE, len, SNOW_SHADE, 0.45, Z.roadLine);
		} else {
			if (!overlaps(lo, core - BANK_EDGE, len, BANK_CORE + BANK_EDGE * 2, v)) continue;
			rect(r, cam, lo, core, len, BANK_CORE, SNOW, 0.92, Z.roadLine);
			rect(r, cam, lo, edge, len, BANK_EDGE, SNOW_SHADE, 0.45, Z.roadLine);
		}
		// a heap where the plough paused: a rounded lump into the road, now and then (world-anchored, so it never swims)
		const salt = low ? 91 : 92;
		for (let t = math.ceil(lo / BANK_LUMP_PITCH) * BANK_LUMP_PITCH; t < hi; t += BANK_LUMP_PITCH) {
			const h = hash01(t, base, salt);
			if (h >= 0.5) continue;
			const along = 32 + 40 * hash01(t, base, salt + 2);
			const depth = 8 + 8 * hash01(t, base, salt + 4);
			const at = math.clamp(
				t + (hash01(t, base, salt + 6) - 0.5) * BANK_LUMP_PITCH * 0.5,
				a,
				math.max(a, b - along),
			);
			const out = low ? core + BANK_CORE - 2 : core - depth + 2;
			if (vertical) rect(r, cam, out, at, depth, along, SNOW, 0.85, Z.roadLine, 4);
			else rect(r, cam, at, out, along, depth, SNOW, 0.85, Z.roadLine, 4);
		}
	}
}

/**
 * A shovelled sidewalk on a lot's band (the lot `lx, ly, lw, lh` around its yard `yx, yy, yw, yh`): the middle clear, the
 * snow thrown to both edges in broken drifts -- a thin line here, a gap there, never a white band (LEG-01: the trails and
 * the items read); on a paved downtown block, only along the street. At Z.ground, after the concrete; the yard (Z.ground + 1) covers what falls inside it, and a driveway or
 * a walk (Z.ground + 2) is shovelled clean over it.
 */
export function drawSidewalkSnow(
	r: Renderer,
	cam: Camera,
	v: ViewRect,
	lx: number,
	ly: number,
	lw: number,
	lh: number,
	yx: number,
	yy: number,
	yw: number,
	yh: number,
	paved: boolean,
): void {
	// the four bands: [start along, end along, across start, depth, along x?, which edge faces the street (0: c0)]
	const bands: Array<[number, number, number, number, boolean, number]> = [];
	if (yy > ly) bands.push([lx, lx + lw, ly, yy - ly, true, 0]);
	if (yy + yh < ly + lh) bands.push([lx, lx + lw, yy + yh, ly + lh - (yy + yh), true, 1]);
	if (yx > lx) bands.push([ly, ly + lh, lx, yx - lx, false, 0]);
	if (yx + yw < lx + lw) bands.push([ly, ly + lh, yx + yw, lx + lw - (yx + yw), false, 1]);
	for (const [s0, s1, c0, depth, alongX, street] of bands) {
		if (depth < 16) continue;
		const lo = math.max(s0, alongX ? v.minX : v.minY);
		const hi = math.min(s1, alongX ? v.maxX : v.maxY);
		if (hi <= lo) continue;
		if (alongX ? c0 + depth < v.minY || c0 > v.maxY : c0 + depth < v.minX || c0 > v.maxX) continue;
		for (const edge of [0, 1]) {
			// on a paved downtown block the sidewalk runs on into the paving: only its street edge has a drift
			if (paved && edge !== street) continue;
			const salt = 95 + edge * 10;
			for (let t = math.floor(lo / SIDEWALK_PITCH) * SIDEWALK_PITCH; t < hi; t += SIDEWALK_PITCH) {
				if (hash01(t, c0, salt) >= SIDEWALK_SHARE) continue;
				const along = SIDEWALK_PITCH * (0.5 + 0.9 * hash01(t, c0, salt + 1));
				const across = 4 + 6 * hash01(t, c0, salt + 2);
				const at = math.clamp(t, s0, math.max(s0, s1 - along));
				const len = math.min(along, s1 - at);
				const off = edge === 0 ? 0 : depth - across;
				if (alongX) rect(r, cam, at, c0 + off, len, across, SNOW, SIDEWALK_ALPHA, Z.ground, 3);
				else rect(r, cam, c0 + off, at, across, len, SNOW, SIDEWALK_ALPHA, Z.ground, 3);
			}
		}
	}
}
