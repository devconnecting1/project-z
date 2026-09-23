#!/usr/bin/env node
/*
 * The item icons' atlas (docs/DESIGN_RULES.md UI-11): every icon and glyph of shared/data/itemIcons.ts rasterised
 * into one PNG by tools/gen-world-art.mjs (tools/icon-atlas.mjs), uploaded with the town's art, and drawn by
 * client/ui/itemIcon.ts as ONE ImageLabel per icon instead of 10-50 Frames. With no id the drawer is exactly the
 * Frame drawer it was.
 *
 *   npm run test:icons
 *   node tools/test-icons.mjs --golden     # rewrites tools/golden/item-icons-flat.json from the CURRENT src
 *                                          # (only when the Frame drawing changes on purpose)
 *
 * What this proves:
 *   1. THE ATLAS. The manifest's atlas entry, the PNG and the generated client/ui/itemIconAtlas.ts agree; every
 *      icon has a cell and a dimmed cell, every glyph a cell; the cells stay inside the atlas (<= 1024 x 1024, the
 *      upload limit), never overlap, keep a 2-texel transparent gutter and sit on even texels; each cell is its
 *      icon's Frame runs (itemIcon.ts iconRuns) painted in order, texel for texel, in ICON_ART (the dimmed cell in
 *      the drawer's greys, a glyph in white for ImageColor3 to tint); nothing else is painted; the id in
 *      worldArtAssets.ts is "" or belongs to THIS PNG (assets.json's sha1), and the town's preload list leaves the
 *      atlas out.
 *   2. NO ID, NO CHANGE. With no atlas id every icon, dimmed icon and glyph, at five sizes (and in Scale, before the
 *      view knows its size), in one pooled view and in a reserved one, draws the same Frames with the same colours
 *      as before the atlas: the digest of every Frame's properties after every draw equals
 *      tools/golden/item-icons-flat.json, recorded from the drawer of 38c363a. And no ImageLabel exists.
 *   3. WITH AN ID. Every icon and glyph draws as ONE visible ImageLabel (no Frame run at all): the atlas's id,
 *      ImageRectOffset / ImageRectSize = its cell (the dimmed cell when dimmed), Pixelated, untinted for art and
 *      tinted with the ink for a glyph, opaque, filling the same square the Frames fill. Rasterised, it is the Frame
 *      drawing pixel for pixel wherever a texel is a whole number of screen pixels, and within one texel edge
 *      elsewhere. A reserved view builds one ImageLabel, not its reserve of Frames.
 *   4. NO CHURN. Hundreds of repaints, clears and resizes create no Instance; the same icon again writes nothing,
 *      another icon of the same size writes only its ImageRectOffset; the rect Vector2s are cached, one per cell.
 *   5. THE FALLBACK. When the atlas cannot be fetched every live view repaints as its Frame drawing -- the same
 *      digest as a view that never had the atlas -- and views built afterwards reserve their Frames again.
 *
 * Pure Node (>= 18) + the project's TypeScript on tools/ui-shim.mjs (the counted fake Instance tree).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { decodePNG } from "./png-lite.mjs";

const GOLDEN_MODE = process.argv.includes("--golden");
const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, ROOT, require, measure, flush } = ui;
const GOLDEN = join(ROOT, "tools", "golden", "item-icons-flat.json");
const ART_DIR = join(ROOT, "design", "world-art");

const Icon = require(join(SRC, "client/ui/itemIcon.ts"));
const { ITEM_ICONS, ICON_GLYPHS } = require(join(SRC, "shared/data/itemIcons.ts"));
const { ICON_ART } = require(join(SRC, "shared/engine/colors.ts"));
const { THEME, GAME } = require(join(SRC, "client/ui/theme.ts"));
flush();

let failures = 0;
function check(ok, what, detail) {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${detail !== undefined && detail !== "" ? `  (${detail})` : ""}`);
	if (!ok) failures++;
	return ok;
}
function section(title) {
	console.log(`\n${title}`);
}

const ICON_KEYS = Object.keys(ITEM_ICONS);
const GLYPH_KEYS = Object.keys(ICON_GLYPHS);
/** the sizes a view is measured at: whole multiples of 16 and 8, and sizes that are not (a phone's tiles) */
const SIZES = [48, 44, 32, 20, 0];

const root = new Instance("Frame");
root.Name = "IconTest";

/** a view `size` px square (0: never measured, the Scale path) */
function viewAt(size, reserve = 0) {
	const v = Icon.IconView(root, "ItemIcon", 0, 0, 48, 1, reserve);
	if (size > 0) v.frame.AbsoluteSize = new Vector2(size, size);
	flush();
	return v;
}

const fmtN = v => (typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : String(v));
const fmtUDim2 = u => (u === undefined ? "-" : [u.X.Scale, u.X.Offset, u.Y.Scale, u.Y.Offset].map(fmtN).join(" "));
const fmtColor = c => (c === undefined ? "-" : [c.R, c.G, c.B].map(fmtN).join(" "));

/** everything a player could see of a view: its attributes and every child's drawn properties, in child order */
function snap(view) {
	const f = view.frame;
	const kids = f.GetChildren().map(k =>
		[
			k.ClassName,
			k.Name,
			k.Visible,
			fmtUDim2(k.Position),
			fmtUDim2(k.Size),
			fmtColor(k.BackgroundColor3),
			fmtN(k.BackgroundTransparency),
			k.ZIndex,
			k.BorderSizePixel,
		].join(","),
	);
	return [f.GetAttribute("Icon"), f.GetAttribute("Dim"), ...kids].join(";");
}

/** the draw sequence every digest runs: each icon, each icon dimmed, each glyph in two inks, a clear, a redraw */
function drawSequence(view, onStep) {
	for (const k of ICON_KEYS) {
		Icon.drawIcon(view, k);
		onStep(view);
	}
	for (const k of ICON_KEYS) {
		Icon.drawIcon(view, k, { dim: true });
		onStep(view);
	}
	for (const ink of [THEME.foreground, GAME.success]) {
		for (const k of GLYPH_KEYS) {
			Icon.drawIcon(view, k, { ink });
			onStep(view);
		}
	}
	Icon.clearIcon(view);
	onStep(view);
	Icon.drawIcon(view, ICON_KEYS[0]);
	onStep(view);
	Icon.drawIcon(view, "no_such_icon");
	onStep(view);
}

/** the digest of the Frame drawing: per size, a pooled view through the whole sequence; and a reserved view */
function flatDigests() {
	const out = {};
	for (const size of SIZES) {
		const h = createHash("sha1");
		let steps = 0;
		const view = viewAt(size);
		drawSequence(view, v => {
			h.update(snap(v));
			h.update("\n");
			steps++;
		});
		// a resize after the fact re-places every run on the new grid
		if (size > 0) {
			view.frame.AbsoluteSize = new Vector2(size + 8, size + 8);
			flush();
			h.update(snap(view));
		}
		out[`pooled${size}`] = { steps, sha1: h.digest("hex") };
		view.frame.Destroy();
	}
	const h = createHash("sha1");
	const reserve = Icon.maxItemFrames();
	const reserved = viewAt(48, reserve);
	h.update(snap(reserved));
	Icon.drawItemIcon(reserved, 1, 10);
	h.update(snap(reserved));
	Icon.drawItemIcon(reserved, 3, 12, true);
	h.update(snap(reserved));
	out.reserved48 = { steps: 3, reserve, sha1: h.digest("hex") };
	reserved.frame.Destroy();
	return out;
}

// ================================================================ 2 (first: the golden is recorded from it)

const setAtlas = id => Icon.overrideIconAtlas?.(id);

setAtlas("");
const flat = flatDigests();
if (GOLDEN_MODE) {
	const golden = {
		note: "digests of client/ui/itemIcon.ts drawing every icon, dimmed icon and glyph with Frames (no atlas id): tools/test-icons.mjs --golden",
		recordedFrom: "38c363a (the Frame drawer before the atlas)",
		digests: flat,
	};
	writeFileSync(GOLDEN, `${JSON.stringify(golden, undefined, "\t")}\n`);
	console.log(`wrote ${GOLDEN}`);
	for (const [k, v] of Object.entries(flat)) console.log(`  ${k.padEnd(12)} ${v.steps} steps  ${v.sha1}`);
	process.exit(0);
}
