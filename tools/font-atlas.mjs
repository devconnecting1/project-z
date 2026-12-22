/*
 * The game's two fonts as the picture tools draw them (tools/ui-raster.mjs): Press Start 2P, the pixel font of titles,
 * buttons, numbers and keys, and Roboto, the font of sentences (docs/DESIGN_RULES UI-01, the owner's "fonte mista",
 * 2026-12-22). The bitmaps are made once from the real font files by tools/gen-font-atlas.py and committed in
 * tools/font-atlas/, so a rendered screen shows the letters, widths and line breaks the game shows.
 *
 *   import { faceOf, lineWidth, drawLine } from "./font-atlas.mjs";
 *   const face = faceOf(px, { bold, pixel });     // the strip and its metrics, at the size the label really draws
 *   lineWidth(face, "Start")                      // its width in screen px
 *   drawLine(face, "Start", x, top, plot)         // plot(px, py, coverage 0..1) for every lit pixel
 *
 * Press Start 2P is drawn at whole multiples of 8 px (the font's own grid: the game snaps it the same way, skin.ts
 * pixelTextPx) and sampled nearest, so it stays sharp; Roboto is drawn from the strip of the nearest size at or under
 * the label's, anti-aliased like the engine.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePNG } from "./png-lite.mjs";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "font-atlas");
const META = JSON.parse(readFileSync(join(DIR, "fonts.json"), "utf8"));
const strips = new Map();

function strip(name) {
	let s = strips.get(name);
	if (s === undefined) {
		s = decodePNG(readFileSync(join(DIR, `${name}.png`)));
		strips.set(name, s);
	}
	return s;
}

/** the pixel font's size in screen px for a label of `px`: a whole multiple of its 8 px grid, 8 at least */
export function pixelPx(px) {
	return Math.max(8, Math.min(96, Math.floor((px + 0.5) / 8) * 8));
}

/** the face a label of `px` is drawn with: `{ name, meta, img, scale }` (scale: screen px per strip px) */
export function faceOf(px, { bold = false, pixel = false } = {}) {
	if (pixel) {
		const name = "pixel-8";
		return { name, meta: META.faces[name], img: strip(name), scale: pixelPx(px) / 8 };
	}
	const sizes = META.robotoSizes;
	let size = sizes[0];
	for (const s of sizes) if (s <= px + 0.25) size = s;
	const name = `sans${bold ? "-bold" : ""}-${size}`;
	return { name, meta: META.faces[name], img: strip(name), scale: 1 };
}

function glyphOf(face, ch) {
	return face.meta.glyphs[ch] ?? face.meta.glyphs[ch.normalize("NFD")[0]] ?? face.meta.glyphs["?"];
}

/** `text`'s width in screen px with `face` (the advances, as the engine lays a line out) */
export function lineWidth(face, text) {
	let w = 0;
	for (const ch of Array.from(text)) w += glyphOf(face, ch)[2];
	return w * face.scale;
}

/** the line's height in screen px with `face` */
export function lineHeight(face) {
	return face.meta.height * face.scale;
}

/**
 * Draws `text` with its left edge at `x` and its top at `top` (screen px of the canvas), `hs` squeezing it across (1:
 * as drawn). `plot(px, py, a)` gets every pixel with ink, `a` its coverage.
 */
export function drawLine(face, text, x, top, plot, hs = 1) {
	const { img, scale } = face;
	let pen = 0;
	for (const ch of Array.from(text)) {
		const [gx, gw, adv, pad = 0] = glyphOf(face, ch);
		const cols = Math.ceil(gw * scale * hs);
		const rows = Math.round(face.meta.height * scale);
		const left = Math.round(x + (pen - pad) * scale * hs);
		for (let r = 0; r < rows; r++) {
			const sy = Math.min(img.h - 1, Math.floor(r / scale));
			for (let c = 0; c < cols; c++) {
				const sx = gx + Math.min(gw - 1, Math.floor(c / (scale * hs)));
				const a = img.data[(sy * img.w + sx) * 4 + 3] / 255;
				if (a > 0) plot(left + c, Math.round(top) + r, a);
			}
		}
		pen += adv;
	}
}
