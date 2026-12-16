/*
 * The Christmas look of the horde and the bosses (docs/DESIGN_RULES.md TEM-03): a Santa cap on some walkers and on
 * three of the four bosses, a red bow on the rafflesia. Drawn over the sprite while the map theme is Christmas
 * (shared/data/theme.ts), and nowhere else; with the Normal theme none of this is called.
 *
 * What it must not do (TEM-02, LEG-03): change what anything IS or how it reads. So the cap is small and on the head
 * only -- the body keeps its type's colour, the thing a player reads at a glance -- and only the WALKERS wear one (a
 * share of them, picked from the zombie's id like its look, ART-18): the spitter, exploder, charger and jumper keep
 * their silhouettes bare, because those are the ones a player must tell apart in a crowd. The cap's red is a dark,
 * dirty crimson, never the exploder's red-orange, the UI's red or the survivor's Santa coat (a survivor's cap is a
 * cosmetic and stays brighter). No light, no sound, no hitbox: a cap is paint.
 *
 * Nothing here allocates per frame: one scratch SpriteOpts, colours built once (the renderer's write cache keys on
 * Color3 identity).
 */
import { Camera } from "shared/engine/camera";
import { Renderer, SpriteOpts } from "shared/engine/renderer";
import { part } from "./drawKit";

/** a walker's cap: dark crimson, dirtied; the fur gone grey; the pom-pom too */
const CAP_RED = Color3.fromRGB(146, 34, 44);
const CAP_RED_DARK = Color3.fromRGB(104, 22, 32);
const CAP_FUR = Color3.fromRGB(214, 210, 200);
const CAP_FUR_EDGE = Color3.fromRGB(150, 146, 138);
/** the rafflesia's bow: the same crimson, with a darker knot */
const BOW_KNOT = Color3.fromRGB(96, 18, 28);
const HOLLY = Color3.fromRGB(40, 92, 52);

/** the share of walkers that wear a cap (the rest stay as they were: a horde of caps is a costume party) */
export const XMAS_CAP_SHARE = 0.25;

const O: SpriteOpts = {};

function spec(
	w: number,
	h: number,
	color: Color3,
	z: number,
	alpha: number,
	round: boolean,
	edge?: Color3,
): SpriteOpts {
	O.w = w;
	O.h = h;
	O.color = color;
	O.zIndex = z;
	O.alpha = alpha;
	O.circle = round ? true : undefined;
	O.cornerRadius = round ? undefined : math.min(w, h) / 2;
	O.stroke = edge;
	O.strokeThickness = edge !== undefined ? 1 : undefined;
	O.strokeAlpha = edge !== undefined ? alpha : undefined;
	O.rotation = undefined;
	O.image = undefined;
	O.imageTint = undefined;
	return O;
}

/**
 * A Santa cap on a head of radius `rad` (world units) at (x, y), the face toward angle `a`, seen from above: the
 * crimson crown on the head, its tip drooping out behind into the pom-pom, and the white fur band across the
 * forehead. A cone, not a disc: from above a round red cap with a white ring is a target, a cap with a tail is a cap.
 * Four sprites, z .. z + 1.
 */
export function drawXmasCap(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	a: number,
	rad: number,
	z: number,
	alpha: number,
): void {
	part(r, cam, x, y, a, -rad * 0.1, 0, spec(rad * 1.6, rad * 1.6, CAP_RED, z, alpha, true, CAP_RED_DARK));
	// the tip: out behind the head and a little to one side, as Santa's own (cosmeticsView) droops
	part(r, cam, x, y, a + 0.3, -rad * 1.05, 0, spec(rad * 1.3, rad * 0.75, CAP_RED, z, alpha, false, CAP_RED_DARK));
	part(r, cam, x, y, a + 0.38, -rad * 1.8, 0, spec(rad * 0.7, rad * 0.7, CAP_FUR, z + 1, alpha, true, CAP_FUR_EDGE));
	part(r, cam, x, y, a, rad * 0.62, 0, spec(rad * 0.5, rad * 1.75, CAP_FUR, z + 1, alpha, false, CAP_FUR_EDGE));
}

/**
 * A red bow with two holly leaves on a body of radius `rad` at (x, y) (the rafflesia: a flower wears a bow, not a
 * cap), on its top-left, toward the light. Five sprites, z .. z + 1.
 */
export function drawXmasBow(
	r: Renderer,
	cam: Camera,
	x: number,
	y: number,
	rad: number,
	z: number,
	alpha: number,
): void {
	const bx = x - rad * 0.42;
	const by = y - rad * 0.42;
	const s = rad * 0.22;
	part(r, cam, bx, by, -0.6, -s * 0.9, s * 0.5, spec(s * 1.3, s * 0.7, HOLLY, z, alpha, false));
	part(r, cam, bx, by, 0.9, -s * 0.9, -s * 0.5, spec(s * 1.3, s * 0.7, HOLLY, z, alpha, false));
	part(r, cam, bx, by, 0.5, -s * 0.7, 0, spec(s * 1.4, s * 0.9, CAP_RED, z + 1, alpha, false, CAP_RED_DARK));
	part(r, cam, bx, by, -0.5, s * 0.7, 0, spec(s * 1.4, s * 0.9, CAP_RED, z + 1, alpha, false, CAP_RED_DARK));
	part(r, cam, bx, by, 0, 0, 0, spec(s * 0.6, s * 0.6, BOW_KNOT, z + 1, alpha, true));
}
