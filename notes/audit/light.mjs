// Scratch: the night LightMap while the survivor walks (camera follows) past two lamps and a campfire, firing now and then
import { join } from "node:path";
import { installShims } from "/home/user/project-z/tools/luau-shim.mjs";
import { installFakeGui } from "/home/user/project-z/tools/fake-gui.mjs";
const { SRC, require } = installShims({ seed: 7 });
const gui = installFakeGui();
let keypoints = 0, sequences = 0;
const KP = globalThis.NumberSequenceKeypoint, NS = globalThis.NumberSequence;
globalThis.NumberSequenceKeypoint = function (...a) { keypoints++; return new KP(...a); };
globalThis.NumberSequence = function (...a) { sequences++; return new NS(...a); };
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { LightMap } = require(join(SRC, "shared/engine/renderer.ts"));
const { COLORS } = require(join(SRC, "shared/engine/colors.ts"));
for (const [W, H] of [[1280, 720], [1920, 1080], [844, 390]]) {
	const root = gui.make("Frame");
	const created0 = gui.stats.created;
	const lm = new LightMap(root, COLORS.overlayNight);
	const cam = new Camera(); cam.setView(W, H);
	const lights = [];
	function frame(f, walk, shoot) {
		const px = 1000 + (walk ? f * 2.5 : 0), py = 1000;
		cam.x = px; cam.y = py;
		lights.length = 0;
		lights.push({ x: px, y: py, r: 250, inner: 0.4 });
		lights.push({ x: 1300, y: 900, r: 400, inner: 0.5 });
		lights.push({ x: 1900, y: 1150, r: 400, inner: 0.5 });
		lights.push({ x: 1600, y: 1100, r: 300 * (0.92 + Math.sin(f / 60 * 11) * 0.05), inner: 0.5 });
		if (shoot && f % 6 < 2) lights.push({ x: px + 20, y: py, r: 150, k: 0.85, inner: 0.2 });
		lm.update(cam, 0.85, lights);
	}
	for (let f = 0; f < 5; f++) frame(f, false, false);
	const strips = gui.stats.created - created0;
	for (const [label, walk, shoot] of [["standing, campfire flickering", false, false], ["walking past lamps", true, false], ["walking and firing", true, true]]) {
		const w0 = gui.stats.writes; keypoints = 0; sequences = 0;
		const t0 = process.hrtime.bigint();
		for (let f = 0; f < 600; f++) frame(f, walk, shoot);
		const us = Number(process.hrtime.bigint() - t0) / 1000 / 600;
		console.log(`${W}x${H} (${strips} Instances): ${label}: ${((gui.stats.writes - w0) / 600).toFixed(1)} gradient writes/frame, ${(keypoints / 600).toFixed(0)} keypoints + ${(sequences / 600).toFixed(1)} NumberSequences allocated/frame, ${us.toFixed(0)} µs/frame (Node)`);
	}
}
