/*
 * Last Town: the pixel art of the lobby, the town square of a public server (docs/DESIGN_RULES.md HUB-01..HUB-05; laid
 * out by shared/hub/hubMap.ts, drawn by client/view/hubView.ts). Its pieces are baked into ONE atlas
 * (design/world-art/hub.png) and its two ground tiles (hubCobble, hubCliff) stand on their own, all written by
 * tools/gen-world-art.mjs with the rest of the town (`npm run art:world`) and uploaded with it; until a texture has an
 * id, hubView draws that piece flat (ART-01).
 *
 * THE STYLE is the town's and the interiors' (ART-02, ART-12): the same painter (tools/furniture-art.mjs `Canvas`,
 * `shade`): 4 world units per texel, a one-texel dark outline, a few tones per material, light from the top left. A piece
 * stands on the ground and is seen from the front-and-above, like the signs and the pumps (ART-07, EDI-16). Original
 * art: no sprite, name or layout of another game, no religious symbol (CON-06).
 */
import { Canvas, pack, ramp, rng, shade, mix } from "./furniture-art.mjs";

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

// ---------------------------------------------------------------- materials

function hubMaterials() {
	const m = {};
	const add = (name, base, opts) => (m[name] = ramp(base, opts));
	add("stone", [142, 136, 126]);
	add("stoneLight", [176, 168, 154]);
	add("stoneDark", [96, 92, 90]);
	add("stoneWarm", [160, 134, 104]);
	add("brick", [142, 82, 64]);
	add("wood", [138, 94, 58]);
	add("woodDark", [92, 62, 42]);
	add("woodLight", [180, 136, 86]);
	add("bark", [106, 76, 54]);
	add("barkDark", [76, 54, 40]);
	add("cut", [186, 150, 104]);
	add("iron", [72, 76, 86], { shine: true });
	add("ironDark", [44, 46, 54], { shine: true });
	add("gold", [226, 184, 70], { shine: true });
	add("goldDark", [168, 126, 46], { shine: true });
	add("red", [178, 54, 48], { soft: true });
	add("cream", [230, 222, 200], { soft: true });
	add("purple", [112, 74, 138], { soft: true });
	add("blue", [64, 106, 168], { soft: true });
	add("green", [78, 128, 76], { soft: true });
	add("teal", [58, 140, 140], { soft: true });
	add("paper", [224, 216, 190], { soft: true });
	add("straw", [196, 164, 92], { soft: true });
	add("leaf", [56, 104, 58], { soft: true });
	add("leafDark", [36, 78, 46], { soft: true });
	add("leafLight", [88, 138, 70], { soft: true });
	add("moss", [92, 118, 60], { soft: true });
	add("snow", [226, 232, 238], { soft: true });
	add("snowShade", [188, 200, 220], { soft: true });
	add("water", [70, 130, 170], { shine: true });
	add("waterDeep", [46, 92, 130], { shine: true });
	add("glass", [255, 206, 120], { shine: true });
	// the dark beyond a gate and the steps that go down into it
	m.void = { ...ramp([18, 14, 26]), o: [14, 10, 18] };
	m.step1 = { ...ramp([92, 86, 92]), o: [30, 26, 34] };
	m.step2 = { ...ramp([68, 62, 74]), o: [24, 20, 30] };
	m.step3 = { ...ramp([46, 42, 56]), o: [18, 14, 24] };
	return m;
}

// ---------------------------------------------------------------- helpers

/** a box with its silhouette stepped like a block of masonry: joints every `bw` x `bh` texels, rows shifted */
function masonry(c, x, y, w, h, mat, z, bw, bh, seed) {
	const r = rng(seed);
	for (let yy = 0; yy < h; yy++) {
		for (let xx = 0; xx < w; xx++) {
			const row = Math.floor(yy / bh);
			const shift = row % 2 === 0 ? 0 : Math.floor(bw / 2);
			const joint = yy % bh === bh - 1 || (xx + shift) % bw === bw - 1;
			c.dot(x + xx, y + yy, mat, z, joint ? -1 : 0);
		}
	}
	// a few stones a shade lighter or darker, so a wall is never one flat tone
	for (let row = 0; row * bh < h; row++) {
		const shift = row % 2 === 0 ? 0 : Math.floor(bw / 2);
		for (let col = -1; col * bw - shift < w; col++) {
			const roll = r();
			if (roll > 0.34) continue;
			const t = roll < 0.17 ? 1 : -1;
			for (let yy = row * bh; yy < Math.min(h, row * bh + bh - 1); yy++) {
				for (let xx = Math.max(0, col * bw - shift); xx < Math.min(w, col * bw - shift + bw - 1); xx++) {
					if (c.has(x + xx, y + yy)) c.tone[c.i(x + xx, y + yy)] += t;
				}
			}
		}
	}
}

/** planks along x or y with a darker seam every `p` texels */
function planks(c, x, y, w, h, mat, z, p = 4, along = "x") {
	for (let yy = 0; yy < h; yy++) {
		for (let xx = 0; xx < w; xx++) {
			const seam = along === "x" ? yy % p === p - 1 : xx % p === p - 1;
			c.dot(x + xx, y + yy, mat, z, seam ? -1 : 0);
		}
	}
}

/** an arch: everything inside the rect under the top half-ellipse */
function arch(c, cx, top, halfW, bottom, mat, z) {
	const rise = halfW * 0.8;
	for (let y = Math.round(top); y < bottom; y++) {
		let half = halfW;
		if (y < top + rise) {
			const t = (top + rise - y) / rise;
			half = halfW * Math.sqrt(Math.max(0, 1 - t * t));
		}
		for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) c.dot(x, y, mat, z);
	}
}

/** a chain from (x0, y0) to (x1, y1): alternating links */
function chain(c, x0, y0, x1, y1, z) {
	const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
	for (let i = 0; i <= n; i++) {
		const x = Math.round(x0 + ((x1 - x0) * i) / n);
		const y = Math.round(y0 + ((y1 - y0) * i) / n);
		const odd = Math.floor(i / 2) % 2 === 0;
		c.box(x, y, 2, odd ? 2 : 1, odd ? "iron" : "ironDark", z);
	}
}

function padlock(c, x, y, z) {
	c.box(x + 1, y - 3, 1, 3, "iron", z);
	c.box(x + 5, y - 3, 1, 3, "iron", z);
	c.box(x + 2, y - 4, 3, 1, "iron", z);
	c.round(x, y, 7, 6, "gold", z + 1);
	c.box(x + 3, y + 2, 1, 2, "ironDark", z + 2);
}

function flame(c, x, y, z) {
	const F = [
		[0, -5, "red"],
		[-1, -4, "red"],
		[0, -4, "gold"],
		[1, -3, "red"],
		[-2, -3, "red"],
		[-1, -3, "gold"],
		[0, -3, "glass"],
		[1, -2, "gold"],
		[-2, -2, "gold"],
		[-1, -2, "glass"],
		[0, -2, "glass"],
		[2, -2, "red"],
		[-2, -1, "red"],
		[-1, -1, "gold"],
		[0, -1, "glass"],
		[1, -1, "gold"],
		[2, -1, "red"],
	];
	for (const [dx, dy, mat] of F) c.dot(x + dx, y + dy, mat, z);
}

// ---------------------------------------------------------------- the gates

function greatGate(c) {
	// the cliff face behind the arch
	masonry(c, 10, 10, 108, 90, "stoneDark", 1, 12, 6, 11);
	// the arch's voussoirs and the dark beyond
	arch(c, 64, 14, 40, 100, "stoneLight", 3);
	for (let a = 0; a <= 180; a += 15) {
		const rad = (a * Math.PI) / 180;
		for (let k = 31; k <= 39; k++) {
			const x = Math.round(64 - Math.cos(rad) * k);
			const y = Math.round(46 - Math.sin(rad) * k * 0.8);
			c.shadeAt(x, y, -2);
		}
	}
	arch(c, 64, 24, 31, 100, "void", 2);
	// the stairs going down into the dark
	for (const [y, half, mat] of [
		[90, 30, "step1"],
		[82, 26, "step2"],
		[75, 22, "step3"],
		[69, 18, "step3"],
	]) {
		c.box(64 - half, y, half * 2, 5, mat, 3);
		c.shadeBox(64 - half, y, half * 2, 1, 2);
		c.shadeBox(64 - half, y + 4, half * 2, 1, -1);
	}
	// the pillars, their plinths and caps
	for (const x of [0, 102]) {
		masonry(c, x + 1, 24, 24, 72, "stone", 6, 10, 8, x + 3);
		c.box(x, 92, 26, 8, "stoneDark", 8);
		c.shadeBox(x, 92, 26, 2, 2);
		c.box(x, 18, 26, 6, "stoneLight", 9);
		// a brazier on each cap
		c.round(x + 7, 11, 12, 7, "ironDark", 10);
		c.box(x + 9, 11, 8, 2, "iron", 11);
		flame(c, x + 12, 11, 12);
		flame(c, x + 15, 12, 13);
		// a town banner down each pillar
		c.box(x + 8, 34, 10, 30, "red", 10);
		c.box(x + 8, 34, 10, 2, "gold", 11);
		for (let i = 0; i < 5; i++) c.clear(x + 8 + i, 63 - i);
		for (let i = 0; i < 5; i++) c.clear(x + 17 - i, 63 - i);
		c.box(x + 11, 43, 4, 6, "gold", 11);
		c.box(x + 12, 41, 2, 2, "goldDark", 11);
	}
	// the lintel over the arch and its keystone: a lit lantern carved in the stone
	masonry(c, 22, 3, 84, 12, "stoneLight", 7, 14, 6, 5);
	c.box(22, 14, 84, 2, "stoneDark", 8);
	c.round(55, 4, 18, 22, "stone", 10);
	c.box(61, 9, 6, 9, "glass", 11);
	c.box(60, 8, 8, 1, "ironDark", 12);
	c.box(60, 18, 8, 1, "ironDark", 12);
	c.box(63, 6, 2, 2, "ironDark", 12);
	// moss where the stone is old
	const r = rng(77);
	for (let i = 0; i < 90; i++) {
		const x = Math.floor(r() * 128);
		const y = Math.floor(16 + r() * 84);
		if (c.has(x, y) && c.mat[c.i(x, y)] !== "void" && (x < 30 || x > 98)) c.mat[c.i(x, y)] = "moss";
	}
}

function gateFrame(c, mat, seed) {
	masonry(c, 4, 4, 64, 60, "stoneDark", 1, 10, 6, seed);
	for (const x of [0, 56]) {
		masonry(c, x + 1, 14, 14, 46, mat, 5, 8, 7, seed + x);
		c.box(x, 58, 16, 6, "stoneDark", 7);
		c.box(x, 10, 16, 5, "stoneLight", 7);
	}
}

function gateSewer(c) {
	gateFrame(c, "brick", 21);
	arch(c, 36, 8, 24, 64, "brick", 3);
	for (let a = 0; a <= 180; a += 18) {
		const rad = (a * Math.PI) / 180;
		for (let k = 18; k <= 23; k++)
			c.shadeAt(Math.round(36 - Math.cos(rad) * k), Math.round(27 - Math.sin(rad) * k * 0.8), -1);
	}
	arch(c, 36, 14, 18, 64, "void", 4);
	// the grate
	for (let x = 21; x <= 51; x += 6) c.box(x, 18, 2, 44, "iron", 6);
	c.box(18, 30, 36, 2, "ironDark", 7);
	c.box(18, 48, 36, 2, "ironDark", 7);
	// the drain's water
	c.box(20, 57, 32, 7, "waterDeep", 5);
	for (let x = 22; x < 50; x += 5) c.box(x, 59 + (x % 2), 3, 1, "water", 6);
	chain(c, 17, 32, 54, 50, 8);
	padlock(c, 32, 40, 9);
	const r = rng(33);
	for (let i = 0; i < 40; i++) {
		const x = Math.floor(4 + r() * 64);
		const y = Math.floor(30 + r() * 30);
		if (c.has(x, y) && c.mat[c.i(x, y)] === "brick") c.mat[c.i(x, y)] = "moss";
	}
}

function gateMine(c) {
	masonry(c, 4, 6, 64, 58, "stoneWarm", 1, 9, 7, 41);
	arch(c, 36, 12, 24, 64, "void", 2);
	// the timber frame
	for (const x of [9, 55]) {
		planks(c, x, 14, 8, 50, "wood", 6, 3, "y");
		c.box(x - 1, 60, 10, 4, "woodDark", 7);
		c.box(x, 20, 8, 2, "iron", 8);
	}
	planks(c, 4, 8, 64, 9, "woodLight", 8, 3, "x");
	c.box(4, 16, 64, 1, "woodDark", 9);
	for (const x of [8, 20, 50, 62]) c.box(x, 11, 2, 2, "ironDark", 10);
	// rails running into the dark, on their sleepers
	for (let y = 46; y < 64; y += 5) c.box(22, y, 28, 2, "woodDark", 3);
	for (const x of [27, 43]) c.box(x, 44, 2, 20, "iron", 4);
	// boards nailed across
	for (let i = 0; i < 40; i++) {
		const x = 16 + i;
		c.box(x, 24 + Math.floor(i * 0.62), 1, 5, "wood", 7);
		c.box(x, 48 - Math.floor(i * 0.62), 1, 5, "woodLight", 9);
	}
	chain(c, 17, 52, 55, 52, 10);
	padlock(c, 33, 52, 11);
}

// ---------------------------------------------------------------- the trunks

function trunk(c, seed, hollow) {
	const r = rng(seed);
	const L = c.L;
	const D = c.D;
	const cx = L / 2;
	// the body: a column, rounder light on its left, with vertical bark
	for (let y = 6; y < D - 8; y++) {
		const flare = y > D - 26 ? ((y - (D - 26)) / 18) ** 2 * 9 : 0;
		const half = 13 + flare + Math.sin((y + seed) * 0.21) * 1.2;
		for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) {
			const u = (x - cx) / half;
			const tone = u < -0.55 ? 1 : u > 0.5 ? -1 : 0;
			c.dot(x, y, "bark", 4, tone);
		}
	}
	// bark grooves
	for (let g = 0; g < 26; g++) {
		const x = Math.floor(cx - 11 + r() * 22);
		let y = Math.floor(10 + r() * (D - 30));
		const len = 6 + Math.floor(r() * 14);
		for (let i = 0; i < len; i++) {
			if (c.has(x, y)) c.mat[c.i(x, y)] = "barkDark";
			y++;
		}
	}
	// the broken top: jagged splinters and the pale cut wood
	for (let x = Math.round(cx - 13); x < Math.round(cx + 13); x++) {
		const h = 2 + Math.floor(r() * 8);
		for (let y = 6 - Math.min(6, h); y < 8; y++) c.dot(x, y, y < 7 ? "bark" : "cut", 5);
	}
	c.ellipse(cx, 8, 11, 3, "cut", 6);
	c.ellipse(cx, 8, 6, 1.5, "woodLight", 7);
	// roots spreading over the ground
	for (const [dx, len, drop] of [
		[-12, 10, 5],
		[-6, 7, 8],
		[4, 8, 8],
		[11, 11, 5],
	]) {
		for (let i = 0; i < len; i++) {
			const x = Math.round(cx + dx + (dx < 0 ? -i : i) * 0.9);
			const y = Math.round(D - 14 + (i / len) * drop);
			c.round(x - 2, y - 2, 5, 5, "bark", 3);
		}
	}
	// two dead branches
	for (const [y0, dir, n] of [
		[22, -1, 10],
		[36, 1, 11],
	]) {
		for (let i = 0; i < n; i++) c.box(Math.round(cx + dir * (12 + i)), Math.round(y0 - i * 0.6), 2, 3, "bark", 5);
		for (let i = 0; i < 4; i++) c.box(Math.round(cx + dir * (16 + i)), Math.round(y0 - 6 - i), 1, 2, "barkDark", 5);
	}
	if (hollow) {
		c.ellipse(cx - 1, D - 34, 5, 8, "barkDark", 8);
		c.ellipse(cx - 1, D - 32, 3, 6, "void", 9);
	}
	// moss on the shaded side
	for (let i = 0; i < 70; i++) {
		const x = Math.floor(cx + r() * 14);
		const y = Math.floor(D - 50 + r() * 42);
		if (c.has(x, y)) c.mat[c.i(x, y)] = "moss";
	}
}

// ---------------------------------------------------------------- the stalls and stations

/** a striped awning with a scalloped front edge */
function awning(c, x, y, w, h, a, b, z) {
	for (let xx = 0; xx < w; xx++) {
		const mat = Math.floor(xx / 6) % 2 === 0 ? a : b;
		for (let yy = 0; yy < h; yy++) c.dot(x + xx, y + yy, mat, z, yy < 3 ? 1 : yy > h - 4 ? -1 : 0);
		const scallop = [1, 2, 3, 3, 2, 1][xx % 6];
		for (let yy = 0; yy < scallop; yy++) c.dot(x + xx, y + h + yy, mat, z, -1);
	}
}

function stall(c) {
	// the posts and the back wall
	planks(c, 8, 22, 56, 26, "woodDark", 1, 5, "y");
	// shelves with stock on the back wall
	for (const sy of [28, 37]) {
		c.box(10, sy + 5, 52, 2, "wood", 2);
		for (let x = 12; x < 60; x += 6) {
			const k = (x + sy) % 4;
			if (k === 0) c.round(x, sy, 4, 5, "red", 3);
			else if (k === 1) c.round(x, sy + 1, 4, 4, "green", 3);
			else if (k === 2) c.box(x, sy + 1, 4, 4, "paper", 3);
			else c.round(x, sy, 3, 5, "blue", 3);
		}
	}
	for (const x of [4, 64]) planks(c, x, 16, 4, 42, "wood", 6, 3, "y");
	// the counter
	planks(c, 2, 44, 68, 14, "wood", 5, 7, "y");
	c.box(0, 42, 72, 4, "woodLight", 8);
	// wares on the counter: bread, a bandage roll, a canteen, ammo boxes
	c.round(8, 37, 9, 5, "cut", 9);
	c.shadeBox(10, 38, 1, 3, -1);
	c.shadeBox(13, 38, 1, 3, -1);
	c.round(22, 36, 6, 6, "cream", 9);
	c.box(24, 38, 2, 2, "red", 10);
	c.box(33, 36, 7, 6, "green", 9);
	c.box(34, 35, 2, 1, "iron", 10);
	c.box(45, 38, 7, 4, "gold", 9);
	c.box(54, 37, 8, 5, "green", 9);
	c.box(56, 38, 4, 1, "goldDark", 10);
	// the awning
	awning(c, 0, 8, 72, 12, "red", "cream", 12);
	planks(c, 2, 4, 68, 5, "woodDark", 11, 3, "x");
}

function tailor(c) {
	// the tent's back and roof
	for (let y = 2; y < 30; y++) {
		const half = 8 + ((y - 2) / 28) * 24;
		for (let x = Math.round(32 - half); x < Math.round(32 + half); x++) {
			const stripe = Math.floor((x - 32 + 64) / 8) % 2 === 0;
			c.dot(x, y, "purple", 6, (stripe ? 0 : -1) + (x < 24 ? 1 : 0));
		}
	}
	c.box(30, 0, 4, 3, "gold", 8);
	for (let x = 2; x < 62; x += 6) {
		c.box(x, 30, 5, 3, "gold", 7);
		c.box(x + 1, 33, 3, 1, "goldDark", 7);
	}
	c.box(6, 32, 52, 20, "woodDark", 1);
	for (const x of [3, 59]) planks(c, x, 30, 3, 24, "wood", 7, 3, "y");
	// a mirror
	c.round(8, 34, 12, 16, "gold", 4);
	c.box(10, 36, 8, 12, "water", 5);
	c.box(11, 37, 2, 4, "snow", 6);
	// the rack of clothes
	c.box(23, 35, 34, 2, "iron", 9);
	for (const [x, mat] of [
		[25, "red"],
		[33, "blue"],
		[41, "green"],
		[49, "cream"],
	]) {
		c.box(x + 3, 37, 1, 2, "iron", 9);
		c.box(x, 39, 7, 11, mat, 10);
		c.box(x - 1, 39, 1, 4, mat, 10);
		c.box(x + 7, 39, 1, 4, mat, 10);
		c.box(x + 3, 39, 1, 4, "void", 11);
	}
	planks(c, 2, 52, 60, 4, "wood", 8, 2, "x");
}

function board(c) {
	for (const x of [6, 38]) planks(c, x, 14, 4, 34, "woodDark", 4, 3, "y");
	planks(c, 3, 12, 42, 26, "wood", 5, 6, "x");
	c.box(3, 12, 42, 1, "woodLight", 6);
	// papers pinned, the one on top with a gold seal
	c.box(7, 16, 11, 14, "paper", 7);
	c.box(20, 17, 12, 17, "paper", 7);
	c.box(34, 15, 8, 11, "paper", 7);
	for (const [x, y, w] of [
		[9, 19, 7],
		[9, 22, 5],
		[9, 25, 7],
		[22, 24, 8],
		[22, 27, 8],
		[22, 30, 5],
		[35, 18, 5],
		[35, 21, 4],
	])
		c.inkBox(x, y, w, 1, [120, 110, 96]);
	c.round(23, 19, 6, 4, "gold", 8);
	c.box(12, 16, 1, 1, "red", 9);
	c.box(25, 17, 1, 1, "red", 9);
	c.box(37, 15, 1, 1, "red", 9);
	// the little roof
	for (let i = 0; i < 6; i++) c.box(1 + i, 10 - i, 46 - i * 2, 1, i % 2 === 0 ? "green" : "leaf", 8 + i);
}

function trophy(c) {
	// two banners behind
	for (const x of [3, 37]) {
		c.box(x + 3, 6, 2, 46, "iron", 2);
		c.box(x, 8, 8, 24, "blue", 3);
		c.box(x, 8, 8, 2, "gold", 4);
		for (let i = 0; i < 4; i++) {
			c.clear(x + i, 31 - i);
			c.clear(x + 7 - i, 31 - i);
		}
		c.box(x + 2, 16, 4, 4, "gold", 4);
	}
	// the plinth
	masonry(c, 10, 34, 28, 18, "stoneLight", 5, 9, 6, 61);
	c.box(8, 31, 32, 4, "stone", 6);
	c.box(8, 52, 32, 4, "stoneDark", 6);
	c.box(17, 40, 14, 6, "goldDark", 7);
	// the cup
	c.box(19, 27, 10, 3, "goldDark", 8);
	c.box(22, 22, 4, 6, "gold", 9);
	c.ellipse(23.5, 16, 8, 6, "gold", 10);
	c.box(16, 9, 16, 7, "gold", 10);
	c.box(15, 8, 18, 2, "gold", 11);
	c.box(17, 10, 14, 1, "goldDark", 11);
	for (const x of [12, 33]) {
		c.box(x, 11, 3, 2, "gold", 9);
		c.box(x + (x < 20 ? 0 : 1), 13, 2, 4, "gold", 9);
		c.box(x + (x < 20 ? 1 : 0), 16, 3, 2, "gold", 9);
	}
	c.box(19, 11, 2, 7, "snow", 12);
}

function forge(c) {
	// the chimney and the furnace
	masonry(c, 8, 2, 14, 20, "brick", 4, 7, 4, 71);
	c.box(6, 0, 18, 4, "stoneDark", 6);
	masonry(c, 2, 20, 36, 34, "brick", 3, 9, 5, 72);
	c.box(0, 18, 40, 5, "stone", 6);
	arch(c, 20, 30, 11, 50, "void", 5);
	c.box(12, 44, 16, 6, "red", 6);
	flame(c, 16, 46, 7);
	flame(c, 22, 45, 8);
	flame(c, 26, 47, 7);
	for (let x = 12; x < 28; x += 3) c.box(x, 48, 2, 2, "glass", 9);
	// the anvil on its block
	planks(c, 45, 44, 14, 12, "woodDark", 4, 4, "y");
	c.box(48, 39, 8, 5, "ironDark", 6);
	c.box(42, 33, 20, 6, "iron", 7);
	c.box(40, 34, 3, 3, "iron", 7);
	c.box(43, 33, 18, 2, "iron", 8);
	// a hammer and a tool rack
	c.box(52, 25, 2, 9, "wood", 9);
	c.box(49, 23, 8, 4, "iron", 10);
	c.box(42, 8, 20, 2, "woodDark", 5);
	for (const x of [45, 51, 57]) {
		c.box(x, 10, 1, 9, "wood", 6);
		c.box(x - 1, 17, 3, 3, "iron", 6);
	}
}

function dummy(c) {
	planks(c, 8, 14, 4, 18, "woodDark", 3, 3, "y");
	c.box(5, 30, 10, 3, "woodDark", 4);
	planks(c, 1, 13, 18, 3, "wood", 5, 2, "y");
	c.round(5, 10, 10, 14, "straw", 6);
	for (let y = 12; y < 23; y += 3) c.shadeBox(5, y, 10, 1, -1);
	c.round(6, 1, 8, 9, "straw", 7);
	c.box(7, 4, 2, 1, "woodDark", 8);
	c.box(11, 4, 2, 1, "woodDark", 8);
	c.ellipse(9.5, 17, 3.5, 3.5, "cream", 9);
	c.ellipse(9.5, 17, 2, 2, "red", 10);
	c.dot(9, 17, "cream", 11);
}

function news(c) {
	planks(c, 4, 12, 28, 24, "wood", 3, 6, "y");
	c.box(8, 16, 20, 10, "void", 4);
	planks(c, 6, 26, 24, 3, "woodLight", 6, 2, "x");
	for (const x of [9, 17, 24]) {
		c.box(x, 21, 6, 5, "paper", 5);
		c.inkBox(x + 1, 22, 4, 1, [110, 100, 90]);
		c.inkBox(x + 1, 24, 3, 1, [110, 100, 90]);
	}
	c.box(9, 31, 8, 4, "paper", 5);
	for (let i = 0; i < 6; i++) c.box(1 + i, 10 - i, 34 - i * 2, 2, i % 2 === 0 ? "teal" : "green", 7 + i);
}

function barrel(c) {
	c.round(1, 3, 12, 14, "wood", 4);
	for (let x = 3; x < 12; x += 3) c.shadeBox(x, 4, 1, 12, -1);
	c.box(1, 6, 12, 2, "iron", 5);
	c.box(1, 13, 12, 2, "iron", 5);
	c.ellipse(6.5, 3, 5, 2, "woodLight", 6);
}

function crates(c) {
	const crate = (x, y, w, h, z) => {
		planks(c, x, y, w, h, "wood", z, 4, "x");
		c.box(x, y, w, 2, "woodLight", z + 1);
		c.box(x, y, 2, h, "woodDark", z + 1);
		c.box(x + w - 2, y, 2, h, "woodDark", z + 1);
		for (let i = 0; i < Math.min(w, h) - 4; i++) c.box(x + 2 + i, y + 2 + i, 2, 1, "woodDark", z + 1);
	};
	crate(0, 10, 14, 12, 3);
	crate(13, 12, 11, 10, 4);
	crate(5, 0, 12, 10, 5);
}

function lantern(c) {
	c.box(4, 10, 2, 24, "ironDark", 3);
	c.box(2, 33, 6, 3, "iron", 4);
	c.box(1, 2, 8, 2, "ironDark", 6);
	c.box(3, 0, 4, 2, "iron", 6);
	c.box(2, 4, 6, 7, "glass", 5);
	c.box(2, 4, 1, 7, "iron", 7);
	c.box(7, 4, 1, 7, "iron", 7);
	c.box(4, 5, 2, 3, "snow", 8);
	c.box(1, 11, 8, 2, "ironDark", 6);
}

function banner(c) {
	c.box(6, 0, 2, 46, "woodDark", 2);
	c.box(1, 2, 12, 2, "wood", 3);
	c.box(2, 4, 10, 26, "red", 4);
	for (let i = 0; i < 5; i++) {
		c.clear(2 + i, 29 - i);
		c.clear(11 - i, 29 - i);
	}
	c.box(2, 4, 10, 2, "gold", 5);
	c.box(5, 12, 4, 6, "gold", 5);
	c.box(6, 10, 2, 2, "goldDark", 5);
	c.box(3, 44, 8, 2, "stoneDark", 5);
}

function fountain(c) {
	// the basin (a squat ring of stone) and its water, the middle column and its spray
	c.ellipse(35.5, 36, 34, 17, "stoneDark", 3);
	c.ellipse(35.5, 33, 34, 17, "stone", 4);
	for (let a = 0; a < 360; a += 30) {
		const rad = (a * Math.PI) / 180;
		for (let k = 0.82; k <= 1.0; k += 0.02)
			c.shadeAt(Math.round(35.5 + Math.cos(rad) * 34 * k), Math.round(33 + Math.sin(rad) * 17 * k), -1);
	}
	c.ellipse(35.5, 33, 28, 13, "waterDeep", 3);
	c.ellipse(35.5, 34, 24, 10, "water", 3);
	const r = rng(13);
	for (let i = 0; i < 40; i++) {
		const x = Math.round(14 + r() * 42);
		const y = Math.round(26 + r() * 16);
		if (c.has(x, y) && c.mat[c.i(x, y)] === "water") c.inkBox(x, y, 2, 1, [150, 200, 224]);
	}
	// the column: an old lamp the town never stopped lighting
	c.box(31, 18, 10, 18, "stoneLight", 6);
	c.box(29, 33, 14, 4, "stone", 7);
	c.box(28, 16, 16, 4, "stone", 8);
	c.box(32, 6, 8, 10, "glass", 9);
	c.box(31, 4, 10, 3, "ironDark", 10);
	c.box(34, 1, 4, 3, "iron", 10);
	for (const x of [31, 40]) c.box(x, 6, 1, 10, "ironDark", 10);
	for (const [x, y] of [
		[24, 24],
		[22, 28],
		[47, 24],
		[49, 28],
		[26, 21],
		[45, 21],
	])
		c.box(x, y, 2, 3, "snow", 9);
}

function xmasTree(c) {
	// the planter: the same footprint as the fountain's basin (TEM-02: the season changes no solid)
	c.ellipse(39.5, 100, 32, 10, "woodDark", 2);
	planks(c, 10, 88, 60, 14, "wood", 3, 6, "y");
	c.box(8, 86, 64, 3, "woodLight", 5);
	c.box(8, 101, 64, 3, "woodDark", 5);
	c.ellipse(39.5, 86, 30, 6, "snow", 6);
	c.box(35, 76, 10, 14, "barkDark", 7);
	// the tiers, wide at the foot
	const tiers = [
		[84, 34, 26],
		[66, 29, 24],
		[50, 23, 22],
		[35, 17, 19],
		[22, 11, 15],
	];
	let z = 8;
	const r = rng(5);
	for (const [bottom, half, h] of tiers) {
		for (let y = bottom - h; y < bottom; y++) {
			const t = (y - (bottom - h)) / h;
			const w = 2 + half * t;
			for (let x = Math.round(39.5 - w); x <= Math.round(39.5 + w); x++) {
				const u = (x - 39.5) / Math.max(1, w);
				c.dot(x, y, u > 0.4 ? "leafDark" : u < -0.5 ? "leafLight" : "leaf", z);
			}
		}
		// the boughs' jagged hem, with snow on it
		for (let x = Math.round(39.5 - half); x <= Math.round(39.5 + half); x += 5) {
			c.box(x, bottom, 3, 2, "leafDark", z);
			c.box(x, bottom - 1, 3, 1, "snow", z + 1);
		}
		z += 2;
	}
	// the garlands: strings of little lights swagged across each tier
	for (const [bottom, half] of tiers) {
		for (let x = Math.round(39.5 - half + 3); x <= Math.round(39.5 + half - 3); x++) {
			const u = (x - 39.5) / half;
			const y = Math.round(bottom - 8 - u * u * -4 + Math.sin(x * 0.4) * 0.5);
			if (!c.has(x, y)) continue;
			if (x % 4 === 0) c.box(x, y, 2, 2, x % 8 === 0 ? "glass" : "red", z + 1);
			else c.inkAt(x, y, [206, 170, 80]);
		}
	}
	// baubles
	const BALL = ["red", "gold", "blue", "purple", "cream"];
	for (let i = 0; i < 46; i++) {
		const y = Math.round(14 + r() * 66);
		const x = Math.round(12 + r() * 56);
		if (c.has(x, y) && c.has(x + 1, y + 1) && String(c.mat[c.i(x, y)]).startsWith("leaf")) {
			const mat = BALL[Math.floor(r() * BALL.length)];
			c.round(x, y, 3, 3, mat, z + 2);
			c.dot(x, y, "snow", z + 3);
		}
	}
	// the star
	const star = [
		"....#....",
		"....#....",
		"...###...",
		"#########",
		".#######.",
		"..#####..",
		".###.###.",
		".##...##.",
	];
	for (let y = 0; y < star.length; y++)
		for (let x = 0; x < 9; x++) if (star[y][x] === "#") c.dot(35 + x, y, "gold", z + 4);
}

function gifts(c) {
	const gift = (x, y, w, h, a, b, z) => {
		c.box(x, y, w, h, a, z);
		c.box(x, y, w, 2, a, z + 1);
		c.shadeBox(x, y, w, 2, 1);
		c.box(x + Math.floor(w / 2) - 1, y, 2, h, b, z + 2);
		c.box(x + Math.floor(w / 2) - 3, y - 2, 2, 2, b, z + 3);
		c.box(x + Math.floor(w / 2) + 1, y - 2, 2, 2, b, z + 3);
	};
	gift(1, 6, 11, 11, "red", "gold", 3);
	gift(11, 9, 10, 9, "green", "cream", 5);
	gift(6, 13, 8, 6, "blue", "cream", 8);
}

function candyCane(c) {
	for (let y = 5; y < 28; y++) for (let x = 6; x < 9; x++) c.dot(x, y, (y + x) % 6 < 3 ? "red" : "cream", 4);
	for (const [x, y] of [
		[5, 3],
		[6, 2],
		[5, 2],
		[4, 1],
		[3, 1],
		[2, 2],
		[1, 3],
		[1, 4],
		[1, 5],
		[1, 6],
	]) {
		c.box(x, y, 3, 2, (x + y) % 4 < 2 ? "red" : "cream", 5);
	}
	c.ellipse(7, 28, 4, 1.5, "snow", 6);
}

function snowPile(c) {
	// a drift: a blue-shaded foot, lumps of white on it and loose flakes beside (no outline: it is snow on snow)
	c.ellipse(14, 11, 12, 4, "snowShade", 2);
	c.ellipse(11, 10, 8, 3, "snow", 3);
	c.ellipse(17, 8, 7, 4, "snow", 4);
	c.ellipse(10, 8, 4, 3, "snow", 5);
	for (const [x, y] of [
		[1, 12],
		[3, 15],
		[26, 9],
		[24, 14],
		[13, 3],
	])
		c.dot(x, y, "snow", 1);
}

function flowers(c) {
	const r = rng(19);
	c.ellipse(14, 9, 13, 5, "leaf", 2);
	for (let i = 0; i < 22; i++) {
		const x = Math.round(3 + r() * 22);
		const y = Math.round(3 + r() * 9);
		const mat = ["cream", "purple", "gold"][Math.floor(r() * 3)];
		c.box(x, y, 2, 2, mat, 4);
		c.dot(x, y + 2, "leafDark", 3);
	}
}

function bench(c) {
	planks(c, 0, 2, 28, 4, "woodLight", 5, 2, "x");
	planks(c, 0, 7, 28, 4, "wood", 4, 2, "x");
	for (const x of [2, 24]) c.box(x, 10, 2, 4, "ironDark", 3);
}

function exitArch(c) {
	for (const x of [4, 70]) {
		planks(c, x, 8, 6, 40, "woodDark", 4, 3, "y");
		c.box(x - 2, 45, 10, 3, "stoneDark", 5);
	}
	planks(c, 0, 4, 80, 8, "wood", 6, 4, "x");
	planks(c, 24, 12, 32, 9, "woodLight", 7, 3, "x");
	for (const x of [28, 40, 52]) c.box(x - 2, 14, 4, 4, "gold", 8);
	for (const x of [14, 62]) {
		c.box(x, 12, 1, 4, "iron", 7);
		c.box(x - 2, 16, 5, 6, "glass", 8);
		c.box(x - 2, 15, 5, 1, "ironDark", 9);
	}
}

/** the pieces and their size in texels */
const PIECES = [
	["greatGate", 128, 100, greatGate, 2],
	["gateSewer", 72, 64, gateSewer, 2],
	["gateMine", 72, 64, gateMine, 2],
	["trunkA", 56, 104, c => trunk(c, 5, false), 2],
	["trunkB", 56, 104, c => trunk(c, 9, true), 2],
	["stall", 72, 58, stall, 2],
	["tailor", 64, 56, tailor, 2],
	["board", 48, 48, board, 2],
	["trophy", 48, 56, trophy, 2],
	["forge", 64, 56, forge, 2],
	["dummy", 20, 33, dummy, 2],
	["news", 36, 36, news, 2],
	["barrel", 14, 18, barrel, 1],
	["crates", 24, 22, crates, 1],
	["lantern", 10, 36, lantern, 1],
	["banner", 14, 46, banner, 1],
	["fountain", 71, 55, fountain, 2],
	["xmasTree", 80, 112, xmasTree, 2],
	["gifts", 22, 19, gifts, 1],
	["candyCane", 12, 30, candyCane, 1],
	["snowPile", 28, 16, snowPile, 0, false],
	["flowers", 28, 15, flowers, 0],
	["bench", 28, 14, bench, 1],
	["exitArch", 80, 48, exitArch, 2],
];

// ---------------------------------------------------------------- the flat pieces (painted directly, no outline)

function img(w, h) {
	return { w, h, d: new Float32Array(w * h * 4) };
}

function put(t, x, y, c, a = 255) {
	if (x < 0 || y < 0 || x >= t.w || y >= t.h) return;
	const i = (y * t.w + x) * 4;
	t.d[i] = c[0];
	t.d[i + 1] = c[1];
	t.d[i + 2] = c[2];
	t.d[i + 3] = a;
}

const PLAZA = 176;

/** the round plaza in the middle of the square: kerb, two rings of pavers, an eight-pointed rose, a lantern's mark */
function medallion() {
	const t = img(PLAZA, PLAZA);
	const r = rng(3);
	const c = PLAZA / 2 - 0.5;
	const jitter = [];
	for (let i = 0; i < 400; i++) jitter.push((r() - 0.5) * 16);
	for (let y = 0; y < PLAZA; y++) {
		for (let x = 0; x < PLAZA; x++) {
			const dx = x - c;
			const dy = y - c;
			const d = Math.hypot(dx, dy);
			if (d > 88) continue;
			const ang = (Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2);
			let col;
			const ring = (r0, r1, blocks, base, offset) => {
				const k = Math.floor(ang * blocks + offset) % blocks;
				const frac = (ang * blocks + offset) % 1;
				const joint = frac < 0.07 || d - r0 < 1 || r1 - d < 1;
				const v = jitter[(k + Math.floor(r0)) % 400];
				return joint ? mix(base, BLACK, 0.28) : [base[0] + v, base[1] + v, base[2] + v];
			};
			if (d > 83) col = mix([96, 88, 76], BLACK, d > 86 ? 0.35 : 0);
			else if (d > 70) col = ring(70, 83, 44, [150, 138, 118], 0);
			else if (d > 66) col = [104, 92, 76];
			else if (d > 50) col = ring(50, 66, 28, [170, 156, 132], 0.5);
			else if (d > 47) col = [112, 98, 80];
			else if (d > 34) col = ring(34, 47, 20, [146, 126, 104], 0);
			// the centre is one disc with an inner groove (a ring of one block would leave a dark wedge)
			else col = d > 33 || (d > 21 && d < 22) ? mix([178, 164, 140], BLACK, 0.22) : [178, 164, 140];
			// the rose: eight points, long ones on the roads
			const a8 = Math.atan2(dy, dx);
			const long = Math.abs(Math.sin(a8 * 2)) ** 0.45;
			const reach = 46 - long * 30;
			const near = Math.abs(((((a8 / (Math.PI / 4)) % 1) + 1.5) % 1) - 0.5);
			const width = (1 - d / Math.max(1, reach)) * 0.55;
			if (d < reach && near < width) col = dx * -0.7 + dy * -0.7 > 0 ? [214, 176, 98] : [168, 130, 70];
			if (d < 10) col = d > 8 ? [92, 70, 44] : d > 4 ? [214, 176, 98] : [255, 214, 130];
			const speck = r();
			if (speck < 0.05) col = mix(col, BLACK, 0.12);
			else if (speck > 0.97) col = mix(col, WHITE, 0.1);
			put(t, x, y, col);
		}
	}
	return t;
}

/** Christmas: snow blown over the plaza's rim in drifts and into its joints, the roads' mouths swept (TEM-07) */
function medallionSnow() {
	const t = img(PLAZA, PLAZA);
	const r = rng(8);
	const c = PLAZA / 2 - 0.5;
	// value noise on a coarse grid: the drifts' ragged edges
	const grid = [];
	for (let i = 0; i < 40 * 40; i++) grid.push(r());
	const noise = (x, y, size) => {
		const gx = x / size;
		const gy = y / size;
		const ix = Math.floor(gx);
		const iy = Math.floor(gy);
		const fx = gx - ix;
		const fy = gy - iy;
		const at = (a, b) => grid[((b % 40) * 40 + (a % 40)) % grid.length];
		const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
		const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
		return top * (1 - fy) + low * fy;
	};
	/** how deep the snow lies at a texel: nothing on the roads' mouths, more towards the rim */
	const depth = (x, y) => {
		const dx = x - c;
		const dy = y - c;
		const d = Math.hypot(dx, dy);
		if (d > 87) return -1;
		const rim = Math.max(0, (d - 58) / 29);
		let s = noise(x, y, 13) * 0.75 + noise(x + 71, y + 29, 5) * 0.35 + rim * 0.55 - 1;
		if (Math.abs(dx) < 24 || Math.abs(dy) < 17) s -= 0.3;
		return s;
	};
	for (let y = 0; y < PLAZA; y++) {
		for (let x = 0; x < PLAZA; x++) {
			const s = depth(x, y);
			if (s > 0.06) {
				// blue where the drift ends towards the light's far side, white on top
				const low = depth(x, y + 2) <= 0.06;
				const col = low ? [190, 202, 222] : s > 0.22 ? [234, 239, 246] : [218, 226, 238];
				put(t, x, y, col, low ? 235 : 245);
			} else if (s > -1 && r() < 0.035) put(t, x, y, [228, 234, 240], 190);
		}
	}
	return t;
}

const PAD_W = 68;
const PAD_H = 52;

/** a party pad: a low stone slab with a rune frame and four places to stand (grey at rest, gold when somebody is on it) */
function pad(active) {
	const t = img(PAD_W, PAD_H);
	const r = rng(active ? 31 : 30);
	const rune = active ? [255, 206, 92] : [128, 176, 190];
	const runeDim = active ? [196, 140, 52] : [86, 122, 136];
	for (let y = 0; y < PAD_H; y++) {
		for (let x = 0; x < PAD_W; x++) {
			const cut = Math.min(x, PAD_W - 1 - x) + Math.min(y, PAD_H - 1 - y);
			if (cut < 5) continue;
			const edge = Math.min(x, PAD_W - 1 - x, y, PAD_H - 1 - y, cut - 5);
			let col;
			if (edge < 1) col = [38, 34, 42];
			else if (edge < 4) col = y < PAD_H / 2 ? [148, 146, 152] : [104, 102, 112];
			else {
				col = active ? [122, 112, 100] : [112, 114, 122];
				if (x % 17 === 0 || y % 13 === 0) col = mix(col, BLACK, 0.2);
			}
			if (edge === 6) col = (x + y) % 9 < 6 ? rune : runeDim;
			const n = r();
			if (n < 0.06) col = mix(col, BLACK, 0.14);
			else if (n > 0.96) col = mix(col, WHITE, 0.1);
			put(t, x, y, col);
		}
	}
	// the four places
	for (const [cx, cy] of [
		[20, 17],
		[47, 17],
		[20, 35],
		[47, 35],
	]) {
		for (let y = -5; y <= 5; y++) {
			for (let x = -7; x <= 7; x++) {
				const k = (x * x) / 49 + (y * y) / 25;
				if (k <= 1 && k > 0.55) put(t, cx + x, cy + y, rune);
				else if (k <= 0.55 && k > 0.4) put(t, cx + x, cy + y, runeDim);
			}
		}
		put(t, cx, cy, rune);
		put(t, cx + 1, cy, rune);
	}
	return t;
}

/** Christmas: a garland with lights and bows, hung along the great gate's lintel */
function garland() {
	const t = img(128, 18);
	const r = rng(44);
	for (let x = 4; x < 124; x++) {
		const sag = Math.round(Math.sin(((x - 4) / 30) * Math.PI) ** 2 * 7);
		for (let y = 0; y < 5; y++) {
			const col = r() < 0.35 ? [36, 82, 46] : r() < 0.3 ? [92, 142, 74] : [58, 108, 58];
			if (r() < 0.86 || y === 2) put(t, x, sag + y, col);
		}
		if (x % 7 === 0) {
			const light = [
				[255, 214, 120],
				[220, 70, 60],
				[100, 170, 230],
			][(x / 7) % 3];
			put(t, x, sag + 4, light);
			put(t, x + 1, sag + 4, light);
			put(t, x, sag + 5, light);
			put(t, x + 1, sag + 5, mix(light, BLACK, 0.3));
		}
	}
	for (const x of [4, 34, 64, 94, 122]) {
		for (const [dx, dy] of [
			[-2, 0],
			[-1, 0],
			[-2, 1],
			[2, 0],
			[1, 0],
			[2, 1],
			[0, 1],
			[0, 2],
			[-1, 3],
			[1, 3],
			[-1, 4],
			[1, 4],
		])
			put(t, x + dx, dy, [190, 46, 44]);
	}
	return t;
}

/** a soft round light, white with its own alpha: tinted by the client (the lanterns, the braziers, the pads) */
function glow() {
	const t = img(48, 48);
	for (let y = 0; y < 48; y++) {
		for (let x = 0; x < 48; x++) {
			const d = Math.hypot(x - 23.5, y - 23.5) / 23.5;
			if (d >= 1) continue;
			// in steps, like the rest of the pixel art
			const a = Math.ceil((1 - d) ** 1.6 * 6) / 6;
			put(t, x, y, WHITE, Math.round(a * 150));
		}
	}
	return t;
}

// ---------------------------------------------------------------- the ground tiles

/** warm cobbles of the square's roads: rounded stones in mortar, seamless */
function cobble(Tex) {
	const S = 32;
	const t = new Tex(S, S, true);
	const r = rng(91);
	const mortar = [106, 90, 72];
	for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, mix(mortar, BLACK, r() < 0.2 ? 0.12 : 0));
	const STONES = [
		[150, 130, 104],
		[160, 140, 112],
		[138, 120, 98],
		[154, 136, 112],
	];
	for (let row = 0; row < 4; row++) {
		let x = row % 2 === 0 ? 0 : 4;
		const end = x + S;
		while (x < end) {
			const w = Math.min(end - x, 6 + Math.floor(r() * 4));
			const y = row * 8;
			const base = STONES[Math.floor(r() * STONES.length)];
			for (let yy = 0; yy < 7; yy++) {
				for (let xx = 0; xx < w - 1; xx++) {
					const corner = (xx === 0 || xx === w - 2) && (yy === 0 || yy === 6);
					if (corner) continue;
					let c = base;
					if (yy === 0 || xx === 0) c = mix(base, WHITE, 0.14);
					else if (yy === 6 || xx === w - 2) c = mix(base, BLACK, 0.18);
					else if (r() < 0.08) c = mix(base, BLACK, 0.08);
					t.set(x + xx, y + yy, c);
				}
			}
			x += w;
		}
	}
	return t;
}

/** the face of the cliffs round the square: stacked dark rock, seamless */
function cliff(Tex) {
	const S = 32;
	const t = new Tex(S, S, true);
	const r = rng(57);
	for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) t.set(x, y, [44, 36, 34]);
	const ROCKS = [
		[94, 76, 66],
		[104, 84, 70],
		[82, 68, 62],
		[112, 92, 76],
	];
	let y = 0;
	for (const h of [11, 9, 12]) {
		let x = Math.floor(r() * S);
		const end = x + S;
		while (x < end) {
			const w = Math.min(end - x, 7 + Math.floor(r() * 9));
			const base = ROCKS[Math.floor(r() * ROCKS.length)];
			const top = Math.floor(r() * 2);
			for (let yy = top; yy < h - 1; yy++) {
				for (let xx = 0; xx < w - 1; xx++) {
					if ((xx === 0 || xx === w - 2) && (yy === top || yy === h - 2)) continue;
					let c = base;
					if (yy === top || xx === 0) c = mix(base, WHITE, 0.16);
					else if (yy >= h - 3 || xx >= w - 3) c = mix(base, BLACK, 0.22);
					else if (r() < 0.07) c = mix(base, BLACK, 0.14);
					t.set(x + xx, y + yy, c);
				}
			}
			x += w;
		}
		y += h;
	}
	return t;
}

/**
 * The whole hub art: `{ atlas, cells, tiles, report }`. `Tex` is gen-world-art's texel canvas (for the tiles).
 */
export function hubArt(Tex) {
	const MAT = hubMaterials();
	const entries = [];
	for (const [key, w, h, draw, shadow, outline] of PIECES) {
		const cv = new Canvas(w, h);
		draw(cv);
		entries.push({ key, img: shade(cv, MAT, { shadow, outline: outline !== false }), shadow });
	}
	entries.push({ key: "medallion", img: medallion(), shadow: 0 });
	entries.push({ key: "medallionSnow", img: medallionSnow(), shadow: 0 });
	entries.push({ key: "pad", img: pad(false), shadow: 0 });
	entries.push({ key: "padActive", img: pad(true), shadow: 0 });
	entries.push({ key: "garland", img: garland(), shadow: 0 });
	entries.push({ key: "glow", img: glow(), shadow: 0 });
	const packed = pack(entries);
	const atlas = { w: packed.w, h: packed.h, toCanvas: () => ({ w: packed.w, h: packed.h, data: packed.data }) };
	return {
		atlas,
		cells: packed.cells,
		tiles: [
			["hubCobble", cobble(Tex), "the lobby's roads: warm cobbles"],
			["hubCliff", cliff(Tex), "the cliffs round the lobby: stacked rock"],
		],
		report: { cells: entries.length },
	};
}

/** src/client/view/hubAtlas.ts */
export function hubAtlasModule(art, textureName) {
	const rows = Object.keys(art.cells)
		.sort()
		.map(k => {
			const [x, y, w, h] = art.cells[k];
			return `\t${k}: [${x}, ${y}, ${w}, ${h}],`;
		})
		.join("\n");
	return (
		"// generated by tools/gen-world-art.mjs (tools/hub-art.mjs) — do not edit\n" +
		"// the lobby's pieces (docs/DESIGN_RULES.md HUB-02): [x, y, w, h] in texels of the atlas\n\n" +
		`export const HUB_ATLAS = "${textureName}";\n\n` +
		"export const HUB_CELLS = {\n" +
		rows +
		"\n} as const;\n\n" +
		"export type HubCell = keyof typeof HUB_CELLS;\n"
	);
}
