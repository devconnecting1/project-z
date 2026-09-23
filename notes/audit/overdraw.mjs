// Scratch: average layers of blended quads per screen pixel for the town alone (art on), from the sprites' rects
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
const W = 1280, H = 720;
const root = gui.make("Frame");
const r = new Renderer(root, "Sprites");
const cam = new Camera(); cam.setView(W, H); r.setView(W, H);
const s = { x: 0, y: 0 };
const view = new WorldView((x, y, len) => ((s.x = 0.2588 * len), (s.y = 0.9659 * len), s));
const spots = [[8400, 10250, "downtown"], [16476, 11722, "street"], [5000, 5000, "residential"], [12000, 14000, "mixed"]];
for (const [cx, cy, label] of spots) {
	cam.x = cx; cam.y = cy; const v = cam.viewRect(32);
	r.beginFrame(); view.drawGround(r, cam, v, world); view.drawSolids(r, cam, v, world); r.endFrame();
	const cov = new Uint16Array(W * H);
	let quads = 0;
	for (const f of r.layer.__children) {
		if (!f.Visible) continue;
		const img = f.__children.find(c => c.ClassName === "ImageLabel" && c.Visible);
		const bgOn = f.BackgroundTransparency < 1;
		if (!bgOn && !img) continue;
		const layers = (bgOn ? 1 : 0) + (img ? 1 : 0);
		const sx = f.Size.X.Offset, sy = f.Size.Y.Offset;
		const ax = f.AnchorPoint.X, ay = f.AnchorPoint.Y;
		const x0 = Math.max(0, Math.floor(f.Position.X.Offset - ax * sx)), y0 = Math.max(0, Math.floor(f.Position.Y.Offset - ay * sy));
		const x1 = Math.min(W, x0 + sx), y1 = Math.min(H, y0 + sy);
		quads++;
		for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cov[y * W + x] += layers;
	}
	let sum = 0, max = 0; for (const c of cov) { sum += c; if (c > max) max = c; }
	console.log(`${label}: ${quads} drawn quads, average ${(sum / (W * H)).toFixed(2)} layers per pixel (max ${max}); + 1 for the night light map, + scrim/menus when open`);
}
