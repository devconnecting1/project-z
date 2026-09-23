// Scratch: sprites one survivor costs through the real drawSurvivor (no outfit/pet, then with each outfit look)
import { join } from "node:path";
import { installShims } from "/home/user/project-z/tools/luau-shim.mjs";
import { installFakeGui } from "/home/user/project-z/tools/fake-gui.mjs";
const { SRC, require } = installShims({ seed: 7 });
const gui = installFakeGui();
const { Camera } = require(join(SRC, "shared/engine/camera.ts"));
const { Renderer } = require(join(SRC, "shared/engine/renderer.ts"));
const SV = require(join(SRC, "client/view/survivorView.ts"));
const root = gui.make("Frame");
const r = new Renderer(root, "Sprites");
const cam = new Camera(); cam.setView(1280, 720); r.setView(1280, 720);
const look = SV.createLook(); const swing = SV.createSwingTrail();
let max = 0, min = 1e9;
for (let outfit = 0; outfit < 12; outfit++) {
	look.x = 0; look.y = 0; look.angle = 0.3; look.outfit = outfit; look.weapon = require(join(SRC, "shared/data/weapons.ts")).WEAPONS[1];
	r.beginFrame();
	try { SV.drawSurvivor(r, cam, look, swing); } catch (e) { console.log("err", e.message); break; }
	r.endFrame();
	max = Math.max(max, r.drawCount()); min = Math.min(min, r.drawCount());
}
console.log(`one survivor: ${min}-${max} sprites (outfits 0-11, empty hands)`);
