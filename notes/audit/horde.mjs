// Scratch: a walking horde through the real drawHumanoid (7 sprites a zombie with its shadow), and what one death in
// the middle of the list costs the zombies drawn after it.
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
const { COLORS, Z } = require(join(SRC, "shared/engine/colors.ts"));
const { drawHumanoid, zombieColor } = require(join(SRC, "client/view/humanoidView.ts"));
const root = gui.make("Frame");
const r = new Renderer(root, "Sprites");
const cam = new Camera(); cam.setView(1280, 720); r.setView(1280, 720);
const N = +(process.argv[2] ?? 40);
let horde = [];
for (let i = 0; i < N; i++) horde.push({ x: (i % 10) * 90 - 450, y: Math.floor(i / 10) * 90 - 200, a: i, t: 1 + (i % 3), ph: i });
let tables = 0;
function frame(dt, moving) {
	r.beginFrame();
	for (const z of horde) {
		if (moving) { z.x += Math.cos(z.a) * 30 * dt; z.y += Math.sin(z.a) * 30 * dt; z.a += 0.3 * dt; z.ph += 5.2 * dt; }
		r.drawCircle(cam, z.x + 3, z.y + 9, 38, { color: COLORS.shadow, alpha: 0.3, zIndex: Z.actorShadow });
		drawHumanoid(r, cam, z.x, z.y, z.a, 1, zombieColor(z.t), 0, 1, z.ph, Z.zombie);
		tables += 7;
	}
	r.endFrame();
}
function run(label, fn, frames) {
	for (const k of Object.keys(byProp)) delete byProp[k];
	const w0 = gui.stats.writes; tables = 0;
	for (let f = 0; f < frames; f++) fn(f);
	const top = Object.entries(byProp).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, c]) => `${k} ${(c / frames).toFixed(0)}`);
	console.log(`${label}: ${r.drawCount()} sprites, ${((gui.stats.writes - w0) / frames).toFixed(0)} writes/frame, ~${(tables / frames).toFixed(0)} opts tables/frame\n   ${top.join(", ")}`);
}
frame(1 / 60, false);
run(`${N} zombies walking`, () => frame(1 / 60, true), 300);
run(`${N} zombies standing still`, () => frame(1 / 60, false), 60);
// one death at index 3 (every zombie after it moves 7 slots down), standing horde so only the shift is counted
frame(1 / 60, false);
const w0 = gui.stats.writes;
horde.splice(3, 1);
frame(1 / 60, false);
console.log(`one zombie removed from index 3 of a still horde: ${gui.stats.writes - w0} writes in that frame`);
