// Scratch: the same frames as shift.mjs, drawn once through the single pooled Renderer (today) and once through a
// Renderer per ZIndex value (each bucket a container Frame at that ZIndex, its sprites at ZIndex 1).
import { join } from "node:path";
import { installShims } from "/home/user/project-z/tools/luau-shim.mjs";
import { installFakeGui } from "/home/user/project-z/tools/fake-gui.mjs";
const { SRC, require } = installShims({ seed: 7 });
const gui = installFakeGui();
const byProp = {};
const baseInstance = globalThis.Instance;
globalThis.Instance = function (cls) {
	const inner = baseInstance(cls);
	return new Proxy(inner, { get: (t, k) => t[k], set(t, k, v) { const b = gui.stats.writes; t[k] = v; if (gui.stats.writes !== b) byProp[`${cls}.${String(k)}`] = (byProp[`${cls}.${String(k)}`] ?? 0) + 1; return true; } });
};
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer } = require(join(SRC, "shared/engine/renderer.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const { COLORS, Z } = require(join(SRC, "shared/engine/colors.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { WorldView } = require(join(SRC, "client/view/worldView.ts"));

class BucketRenderer {
	constructor(root) { this.root = root; this.b = new Map(); this.used = new Set(); }
	pool(z) { let r = this.b.get(z); if (!r) { r = new Renderer(this.root, `Z${z}`); r.layer.ZIndex = z; this.b.set(z, r); r.beginFrame(); } this.used.add(r); return r; }
	beginFrame() { for (const r of this.b.values()) r.beginFrame(); }
	endFrame() { for (const r of this.b.values()) r.endFrame(); }
	drawCount() { let n = 0; for (const r of this.b.values()) n += r.drawCount(); return n; }
	drawRect(cam, x, y, o) { const z = o.zIndex ?? 1; o.zIndex = 1; const f = this.pool(z).drawRect(cam, x, y, o); o.zIndex = z; return f; }
	drawCircle(cam, x, y, d, o) { o.w = d; o.h = d; o.circle = true; return this.drawRect(cam, x, y, o); }
	drawSegment(cam, x1, y1, x2, y2, o) { const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy); if (len < 0.5) return; o.w = len; o.h = o.h ?? 3; o.rotation = Math.atan2(dy, dx); return this.drawRect(cam, (x1 + x2) / 2, (y1 + y2) / 2, o); }
}

const world = generateTown(DESIGN.TOWN_SEED);
function scenario(r) {
	const cam = new Camera(); cam.setView(1280, 720);
	const s = { x: 0, y: 0 };
	const view = new WorldView((x, y, len) => ((s.x = 0.2588 * len), (s.y = 0.9659 * len), s));
	return (cx, cy, extra) => {
		cam.x = cx; cam.y = cy; const v = cam.viewRect(32);
		r.beginFrame();
		view.drawGround(r, cam, v, world);
		for (let i = 0; i < extra; i++) r.drawCircle(cam, cx, cy, 30, { color: COLORS.blood, alpha: 0.5, zIndex: Z.decal });
		view.drawSolids(r, cam, v, world);
		for (let z = 0; z < 30; z++) for (let k = 0; k < 8; k++)
			r.drawRect(cam, cx - 400 + z * 27, cy + k * 3, { w: 20, h: 20, color: COLORS.white, cornerRadius: 4, zIndex: Z.zombie + (k % 4), stroke: k === 0 ? COLORS.shadow : undefined });
		r.endFrame();
		return r.drawCount();
	};
}
function run(label, frame, fn, frames) {
	for (const k of Object.keys(byProp)) delete byProp[k];
	const w0 = gui.stats.writes; let n = 0;
	for (let f = 0; f < frames; f++) n = fn(frame, f);
	const top = Object.entries(byProp).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, c]) => `${k} ${(c / frames).toFixed(1)}`);
	console.log(`  ${label}: ${n} sprites, ${((gui.stats.writes - w0) / frames).toFixed(0)} writes/frame  [${top.join(", ")}]`);
}
const at = { x: 8400, y: 10250 };
for (const [name, mk] of [["single pool (today)", root => new Renderer(root, "Sprites")], ["one pool per ZIndex", root => new BucketRenderer(root)]]) {
	console.log(name);
	const root = gui.make("Frame");
	const frame = scenario(mk(root));
	frame(at.x, at.y, 0); frame(at.x, at.y, 1); frame(at.x, at.y, 0);
	run("one decal appears/disappears every frame (still camera)", frame, (fr, f) => fr(at.x, at.y, f % 2), 60);
	run("panning 2.5 px/frame", frame, (fr, f) => fr(at.x + f * 2.5, at.y, 0), 600);
	run("panning + a decal toggling every 10 frames", frame, (fr, f) => fr(at.x + f * 2.5, at.y, Math.floor(f / 10) % 2), 600);
	console.log(`  Instances: ${gui.stats.created}`);
}
