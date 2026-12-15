/*
 * What a hand, a mouse, a keyboard or a pad can say to the full-screen map (docs/DESIGN_RULES.md UI-15), in four
 * words: drag, zoom a step, centre, and a view size. It owns no Instance and draws nothing: worldMap.ts hands it the
 * surface the fingers land on and the four things it may call.
 *
 *   touch     one finger drags; two fingers pinch -- the pinch is DISCRETE too (a zoom step each time the fingers
 *             have spread or closed by `PINCH_STEP`, about their midpoint), so a pinch never asks for a fresh layout
 *             of the town every frame; the midpoint's own movement drags
 *   mouse     the left button drags; the wheel zooms a step about the cursor (at most one step every `WHEEL_GAP` s,
 *             so a smooth-scrolling wheel does not run through the four levels at once)
 *   keyboard  W A S D / the arrows move the view, + / - (and the keypad's) zoom about the middle of the screen
 *   pad       the right stick moves the view, R2 / L2 zoom a step, Y centres (the left stick and the D-pad are the
 *             engine's, walking the buttons)
 *
 * Positions are read in the SAFE AREA's coordinates (client/ui/device.ts touchOffset, the HUD's own), which is the
 * space the screen is laid out in; a drag only needs the difference between two reads, a zoom the point itself.
 */
import { safeOrigin, touchOffset } from "./device";

const UserInputService = game.GetService("UserInputService");

/** a pinch that has spread (or closed) by this factor takes one zoom step */
export const PINCH_STEP = 1.3;
/** the least time between two wheel steps (s) */
export const WHEEL_GAP = 0.12;
/** the right stick's dead zone */
const STICK_DEAD = 0.2;
/** the keys' and the stick's speed, in screens per second */
const PAN_SPEED = 0.7;

export interface MapGestureSink {
	/** the content follows a drag by (dx, dy) px */
	drag(dx: number, dy: number): void;
	/** one zoom step (+1 in, -1 out) about the screen point (ax, ay) px */
	zoom(dir: number, ax: number, ay: number): void;
	/** back to the survivor */
	center(): void;
	/** the screen the map is laid out on, px */
	view(): [number, number];
}

export interface MapGestures {
	/** the keys' and the stick's movement, once a frame */
	step(dt: number): void;
	destroy(): void;
}

interface Pt {
	x: number;
	y: number;
}

function isGamepad(input: InputObject): boolean {
	return input.UserInputType.Name.sub(1, 7) === "Gamepad";
}

/** the four directions a key can mean: [x, y] of the VIEW's movement, or undefined */
function keyDir(k: Enum.KeyCode): [number, number] | undefined {
	if (k === Enum.KeyCode.W || k === Enum.KeyCode.Up) return [0, -1];
	if (k === Enum.KeyCode.S || k === Enum.KeyCode.Down) return [0, 1];
	if (k === Enum.KeyCode.A || k === Enum.KeyCode.Left) return [-1, 0];
	if (k === Enum.KeyCode.D || k === Enum.KeyCode.Right) return [1, 0];
	return undefined;
}

function zoomKey(k: Enum.KeyCode): number {
	if (k === Enum.KeyCode.Equals || k === Enum.KeyCode.Plus || k === Enum.KeyCode.KeypadPlus) return 1;
	if (k === Enum.KeyCode.Minus || k === Enum.KeyCode.KeypadMinus) return -1;
	return 0;
}

/** wires `surface` (the transparent button under the town) and the global input to `sink`; `destroy` lets go of all of it */
export function attachMapGestures(surface: GuiObject, sink: MapGestureSink): MapGestures {
	const conns = new Array<RBXScriptConnection>();
	// the fingers that landed on the surface: where each one is now (raw InputObject.Position)
	const touches = new Map<InputObject, Pt>();
	let mouseLast: Pt | undefined;
	// the pinch: the fingers' distance when the current zoom step began, and their midpoint a moment ago
	let pinchBase = 0;
	let lastMid: Pt | undefined;
	let wheelAt = -1;
	const keys = new Set<Enum.KeyCode>();
	let stickX = 0;
	let stickY = 0;

	const at = (p: Vector3): Pt => ({ x: p.X, y: p.Y });
	const centre = (): [number, number] => {
		const [vw, vh] = sink.view();
		return [vw / 2, vh / 2];
	};
	/** the two fingers' distance and midpoint, or undefined unless exactly two are down */
	const pair = (): [number, Pt] | undefined => {
		if (touches.size() !== 2) return undefined;
		const pts = new Array<Pt>();
		for (const [, p] of touches) pts.push(p);
		const dx = pts[0].x - pts[1].x;
		const dy = pts[0].y - pts[1].y;
		return [math.sqrt(dx * dx + dy * dy), { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }];
	};
	const restartPinch = (): void => {
		const p = pair();
		pinchBase = p !== undefined ? p[0] : 0;
		lastMid = p !== undefined ? p[1] : undefined;
	};

	conns.push(
		surface.InputBegan.Connect((input: InputObject): void => {
			if (input.UserInputType === Enum.UserInputType.MouseButton1) {
				mouseLast = at(input.Position);
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				touches.set(input, at(input.Position));
				restartPinch();
			}
		}),
	);

	conns.push(
		UserInputService.InputChanged.Connect((input: InputObject, gpe: boolean): void => {
			const kind = input.UserInputType;
			if (kind === Enum.UserInputType.MouseMovement) {
				if (mouseLast === undefined) return;
				const now = at(input.Position);
				sink.drag(now.x - mouseLast.x, now.y - mouseLast.y);
				mouseLast = now;
			} else if (kind === Enum.UserInputType.Touch) {
				const was = touches.get(input);
				if (was === undefined) return;
				const now = at(input.Position);
				touches.set(input, now);
				if (touches.size() === 1) {
					sink.drag(now.x - was.x, now.y - was.y);
					return;
				}
				const p = pair();
				if (p === undefined) return;
				const [dist, mid] = p;
				if (lastMid !== undefined) sink.drag(mid.x - lastMid.x, mid.y - lastMid.y);
				lastMid = mid;
				if (pinchBase > 0) {
					const ratio = dist / pinchBase;
					const off = touchOffset();
					if (ratio >= PINCH_STEP) {
						sink.zoom(1, mid.x + off.X, mid.y + off.Y);
						pinchBase = dist;
					} else if (ratio <= 1 / PINCH_STEP) {
						sink.zoom(-1, mid.x + off.X, mid.y + off.Y);
						pinchBase = dist;
					}
				}
			} else if (kind === Enum.UserInputType.MouseWheel) {
				if (gpe) return;
				const t = os.clock();
				if (wheelAt >= 0 && t - wheelAt < WHEEL_GAP) return;
				wheelAt = t;
				const m = UserInputService.GetMouseLocation();
				const o = safeOrigin();
				sink.zoom(input.Position.Z > 0 ? 1 : -1, m.X - o.X, m.Y - o.Y);
			} else if (isGamepad(input) && input.KeyCode === Enum.KeyCode.Thumbstick2) {
				stickX = math.abs(input.Position.X) > STICK_DEAD ? input.Position.X : 0;
				stickY = math.abs(input.Position.Y) > STICK_DEAD ? input.Position.Y : 0;
			}
		}),
	);

	conns.push(
		UserInputService.InputEnded.Connect((input: InputObject): void => {
			if (input.UserInputType === Enum.UserInputType.MouseButton1) {
				mouseLast = undefined;
			} else if (input.UserInputType === Enum.UserInputType.Touch) {
				if (touches.delete(input)) restartPinch();
			} else if (input.UserInputType === Enum.UserInputType.Keyboard) {
				keys.delete(input.KeyCode);
			}
		}),
	);

	conns.push(
		UserInputService.InputBegan.Connect((input: InputObject, gpe: boolean): void => {
			if (gpe) return;
			const k = input.KeyCode;
			if (input.UserInputType === Enum.UserInputType.Keyboard) {
				const dir = zoomKey(k);
				if (dir !== 0) {
					const [cx, cy] = centre();
					sink.zoom(dir, cx, cy);
				} else if (keyDir(k) !== undefined) {
					keys.add(k);
				}
			} else if (isGamepad(input)) {
				const [cx, cy] = centre();
				if (k === Enum.KeyCode.ButtonR2) sink.zoom(1, cx, cy);
				else if (k === Enum.KeyCode.ButtonL2) sink.zoom(-1, cx, cy);
				else if (k === Enum.KeyCode.ButtonY) sink.center();
			}
		}),
	);

	return {
		step(dt: number): void {
			let vx = stickX;
			let vy = -stickY;
			for (const k of keys) {
				const d = keyDir(k);
				if (d !== undefined) {
					vx += d[0];
					vy += d[1];
				}
			}
			if (vx === 0 && vy === 0) return;
			const [w, h] = sink.view();
			const px = math.max(w, h) * PAN_SPEED * dt;
			// the view goes where the key points: the content goes the other way
			sink.drag(-vx * px, -vy * px);
		},
		destroy(): void {
			for (const c of conns) c.Disconnect();
			conns.clear();
			touches.clear();
			keys.clear();
			mouseLast = undefined;
		},
	};
}
