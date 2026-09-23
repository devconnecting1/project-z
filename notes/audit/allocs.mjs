// Scratch: how many distinct option tables and shadow() results one town frame creates (each is a Luau table in-game)
import { join } from "node:path";
import { installShims } from "/home/user/project-z/tools/luau-shim.mjs";
import { installFakeGui } from "/home/user/project-z/tools/fake-gui.mjs";
const { SRC, require } = installShims({ seed: 7 });
const gui = installFakeGui();
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer } = require(join(SRC, "shared/engine/renderer.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { WorldView } = require(join(SRC, "client/view/worldView.ts"));
const world = generateTown(DESIGN.TOWN_SEED);
const root = gui.make("Frame");
const r = new Renderer(root, "Sprites");
const seen = new Set();
const orig = r.drawRect.bind(r);
r.drawRect = (cam, x, y, o) => { seen.add(o); return orig(cam, x, y, o); };
let shadows = 0;
const cam = new Camera();
for (const [w, h, label] of [[1280, 720, "1280x720"], [1920, 1080, "1920x1080"], [844, 390, "phone 844x390"]]) {
	cam.setView(w, h); r.setView(w, h);
	const view = new WorldView((x, y, len) => { shadows++; return { x: 0.2588 * len, y: 0.9659 * len }; });
	let tot = 0, sh = 0, sp = 0; const N = 200;
	for (let f = 0; f < N; f++) {
		seen.clear(); shadows = 0;
		cam.x = 8400 + f * 3; cam.y = 10250; const v = cam.viewRect(32);
		r.beginFrame(); view.drawGround(r, cam, v, world); view.drawSolids(r, cam, v, world); r.endFrame();
		tot += (typeof seen.size === "function" ? seen.size() : seen.size); sh += shadows; sp += r.drawCount();
	}
	console.log(`${label}: ${(sp / N).toFixed(0)} town sprites, ${(tot / N).toFixed(0)} distinct opts tables, ${(sh / N).toFixed(0)} shadow() tables per frame`);
}
