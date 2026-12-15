/*
 * The full-screen map's camera (docs/DESIGN_RULES.md UI-15): which part of the town the screen shows, and at what
 * zoom. Pure numbers -- no Instance -- so the screen (worldMap.ts), the gestures (mapGestures.ts) and
 * `npm run test:worldmap` all read the same arithmetic.
 *
 * ZOOM IS DISCRETE: 1x shows the whole world inside the screen, 2x, 3x and 4x show a half, a third and a quarter of
 * each side. A step is one write of the world container's Size (the whole drawing lives in it as Scale, so the engine
 * re-lays it out on its own), never a tween of ~3,500 Frames every frame; a drag is one write of its Position.
 *
 * The camera is a FOCUS (the world point in the middle of the screen) and a level. Everything else follows:
 *   scale  = fit * ZOOMS[level]            screen px per world unit
 *   world  = (vw / 2 - x * scale, vh / 2 - y * scale)  the top-left of the world container, in screen px
 * The focus is kept where the screen still shows town: at 1x the world fits inside the screen and sits in the middle;
 * zoomed in, the screen's edges stop at the world's edges (the sea beyond the fence is not worth scrolling to).
 */

/** the zoom steps: 1x = the whole world on the screen */
export const ZOOMS: ReadonlyArray<number> = [1, 2, 3, 4];
export const MAX_LEVEL = ZOOMS.size() - 1;
/** 1x leaves a sliver of sea round the world (the screen's own edge is never the town's) */
const FIT = 0.97;

/** the world (units) and the screen it is drawn on (px) */
export interface MapSpace {
	ww: number;
	wh: number;
	vw: number;
	vh: number;
}

/** where the screen looks: a zoom level (an index of ZOOMS) and the world point at the centre of the screen */
export interface MapCam {
	level: number;
	x: number;
	y: number;
}

/** screen px per world unit at 1x: the whole world inside the screen */
export function fitScale(sp: MapSpace): number {
	return math.min(sp.vw / sp.ww, sp.vh / sp.wh) * FIT;
}

/** screen px per world unit at `level` */
export function scaleAt(sp: MapSpace, level: number): number {
	return fitScale(sp) * ZOOMS[math.clamp(level, 0, MAX_LEVEL)];
}

/** keeps the camera on the town: a level that exists, and a focus the screen's edges do not leave the world with */
export function clampCam(cam: MapCam, sp: MapSpace): void {
	cam.level = math.clamp(math.floor(cam.level), 0, MAX_LEVEL);
	const k = scaleAt(sp, cam.level);
	const hx = sp.vw / k / 2;
	const hy = sp.vh / k / 2;
	cam.x = hx * 2 >= sp.ww ? sp.ww / 2 : math.clamp(cam.x, hx, sp.ww - hx);
	cam.y = hy * 2 >= sp.wh ? sp.wh / 2 : math.clamp(cam.y, hy, sp.wh - hy);
}

/** the world container's rect in screen px: [x, y, w, h] */
export function worldRect(cam: MapCam, sp: MapSpace): [number, number, number, number] {
	const k = scaleAt(sp, cam.level);
	return [sp.vw / 2 - cam.x * k, sp.vh / 2 - cam.y * k, sp.ww * k, sp.wh * k];
}

/** a world point on the screen, px */
export function worldToView(cam: MapCam, sp: MapSpace, wx: number, wy: number): [number, number] {
	const k = scaleAt(sp, cam.level);
	return [sp.vw / 2 + (wx - cam.x) * k, sp.vh / 2 + (wy - cam.y) * k];
}

/** the world point under a screen point (px) */
export function viewToWorld(cam: MapCam, sp: MapSpace, px: number, py: number): [number, number] {
	const k = scaleAt(sp, cam.level);
	return [cam.x + (px - sp.vw / 2) / k, cam.y + (py - sp.vh / 2) / k];
}

/** the content follows a drag by (dx, dy) screen px */
export function dragBy(cam: MapCam, sp: MapSpace, dx: number, dy: number): void {
	const k = scaleAt(sp, cam.level);
	cam.x -= dx / k;
	cam.y -= dy / k;
	clampCam(cam, sp);
}

/** the camera on a world point (the player: the Center button) */
export function focusOn(cam: MapCam, sp: MapSpace, wx: number, wy: number): void {
	cam.x = wx;
	cam.y = wy;
	clampCam(cam, sp);
}

/** goes to `level`, the world point under the screen point (ax, ay) staying under it: the zoom of a finger, a cursor */
export function zoomAbout(cam: MapCam, sp: MapSpace, level: number, ax: number, ay: number): void {
	const [wx, wy] = viewToWorld(cam, sp, ax, ay);
	cam.level = math.clamp(math.floor(level), 0, MAX_LEVEL);
	const k = scaleAt(sp, cam.level);
	cam.x = wx - (ax - sp.vw / 2) / k;
	cam.y = wy - (ay - sp.vh / 2) / k;
	clampCam(cam, sp);
}
