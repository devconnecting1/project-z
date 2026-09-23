// Scratch measurement (not part of the repo): which properties the pooled renderer writes, and what a
// one-sprite insertion early in the draw order costs everything drawn after it.
import { join } from "node:path";
import { installShims } from "/home/user/project-z/tools/luau-shim.mjs";
import { installFakeGui } from "/home/user/project-z/tools/fake-gui.mjs";

const { SRC, require } = installShims({ seed: 7 });
const gui = installFakeGui();
// wrap Instance so every changed write is counted per property name
const byProp = {};
const baseInstance = globalThis.Instance;
globalThis.Instance = function (cls) {
	const inner = baseInstance(cls);
	return new Proxy(inner, {
		get(t, k) { return t[k]; },
		set(t, k, v) {
			const before = gui.stats.writes;
			t[k] = v;
			if (gui.stats.writes !== before) byProp[`${cls}.${String(k)}`] = (byProp[`${cls}.${String(k)}`] ?? 0) + 1;
			return true;
		},
	});
};
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer } = require(join(SRC, "shared/engine/renderer.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const { COLORS, Z } = require(join(SRC, "shared/engine/colors.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { WorldView } = require(join(SRC, "client/view/worldView.ts"));
const WA = require(join(SRC, "client/view/worldArt.ts"));
import { readFileSync } from "node:fs";
const manifest = JSON.parse(readFileSync("/home/user/project-z/design/world-art/manifest.json", "utf8"));
const ids = {};
manifest.textures.forEach((t, i) => (ids[t.name] = `rbxassetid://${900000 + i}`));
if (process.argv.includes("--art")) WA.overrideWorldArt(ids);

const world = generateTown(DESIGN.TOWN_SEED);
const root = gui.make("Frame");
const r = new Renderer(root, "Sprites");
const cam = new Camera();
cam.setView(1280, 720);
r.setView(1280, 720);
const s = { x: 0, y: 0 };
const view = new WorldView((x, y, len) => ((s.x = 0.2588 * len), (s.y = 0.9659 * len), s));
function frame(cx, cy, extra) {
	cam.x = cx; cam.y = cy;
	const v = cam.viewRect(32);
	r.beginFrame();
	view.drawGround(r, cam, v, world);
	// stand-in for a blood decal / ground item that appears or disappears (drawn right after the ground)
	for (let i = 0; i < extra; i++) r.drawCircle(cam, cx, cy, 30, { color: COLORS.blood, alpha: 0.5, zIndex: Z.decal });
	view.drawSolids(r, cam, v, world);
	// stand-in for 30 zombies drawn after the town, 8 sprites each
	for (let z = 0; z < 30; z++) for (let k = 0; k < 8; k++)
		r.drawRect(cam, cx - 400 + z * 27, cy + k * 3, { w: 20, h: 20, color: COLORS.zombie ?? COLORS.white, cornerRadius: 4, zIndex: Z.zombie + k, stroke: k === 0 ? COLORS.shadow : undefined });
	r.endFrame();
	return r.drawCount();
}
function run(label, fn, frames) {
	for (const k of Object.keys(byProp)) delete byProp[k];
	const w0 = gui.stats.writes;
	let n = 0;
	for (let f = 0; f < frames; f++) n = fn(f);
	const per = (gui.stats.writes - w0) / frames;
	const top = Object.entries(byProp).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, c]) => `${k} ${(c / frames).toFixed(1)}`);
	console.log(`${label}: ${n} sprites, ${per.toFixed(0)} writes/frame\n   ${top.join(", ")}`);
}
const at = { x: 8400, y: 10250 };
frame(at.x, at.y, 0); frame(at.x, at.y, 1);
run("still camera, nothing changes", () => frame(at.x, at.y, 0), 60);
run("still camera, ONE decal appears/disappears every frame", f => frame(at.x, at.y, f % 2), 60);
run("still camera, one decal toggles every 10 frames", f => frame(at.x, at.y, Math.floor(f / 10) % 2), 600);
run("panning (2.5 px/frame), no decal change", f => frame(at.x + f * 2.5, at.y, 0), 600);
