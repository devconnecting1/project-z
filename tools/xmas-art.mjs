/*
 * The Christmas caps and the rafflesia's bow in pixel art (docs/DESIGN_RULES.md TEM-03, ART-08): the same rasteriser
 * as the horde and the bosses (tools/character-art.mjs rasterCell: the one-texel near-black outline, the ramps lit
 * from the top left, the selective line round the brim), so a cap is drawn like the head under it and not as smooth
 * vector shapes on top of pixel art. One sheet, `xmasCaps`, laid out by src/client/view/charSheets.ts (XMAS_*: the
 * bosses' two bands of 16 headings per pose). Called by tools/gen-world-art.mjs after the bosses.
 *
 * Each cap is built in its WEARER's frame (tools/character-model.mjs walkerParts, tools/boss-model.mjs): `f` along
 * the heading, `l` to the right, world units, the origin at the wearer's centre. So the cell is drawn with the
 * wearer's own centre, scale and column, and the cap sits on the head texel for texel, whatever the heading.
 *
 * What a cap must say from above (TEM-02: it is paint, it changes nothing a player reads): a fur brim round the head,
 * the crown on it, the tip drooping out behind to one side into the pom-pom -- the survivor's Santa cap
 * (character-model.mjs head(), outfit 1) in the horde's dirty crimson and greyed fur, pushed back on the head so a
 * walker's face still shows in front.
 *
 *   import { xmasArt } from "./xmas-art.mjs";
 *   for (const t of xmasArt(Tex)) textures.push(t);   // { name, kind, tex, description }
 */
import { cellBounds, loadSheets, rasterCell } from "./character-art.mjs";
import { Parts, charRamp } from "./character-model.mjs";

/** the horde's cap: a dark, dirtied crimson (never the exploder's red-orange or a survivor's Santa coat) */
const CAP_RED = charRamp(176, 38, 48);
/** the fur gone grey */
const CAP_FUR = charRamp(232, 228, 218);
/** the bow's ribbon: gold, because a crimson bow is lost on the rafflesia's crimson petals */
const RIBBON = charRamp(224, 178, 70);
const RIBBON_KNOT = charRamp(176, 122, 44);
const HOLLY = charRamp(44, 104, 58);
const BERRY = charRamp(214, 44, 40);

/**
 * A cap on a head centred `f` forward, `size` its brim's diameter; `lean` pushes the tip out behind. The brim is the
 * ringed part (the head's selective outline), the crown sits a little back on it.
 */
function cap(p, f, size, side = 1) {
	const k = size / 16;
	// the fur brim round the head, the crown sitting back on it
	p.oval(f, 0, size, size, CAP_FUR, 10, { lift: true, dome: 0.8, ring: true });
	p.oval(f - 1.5 * k, 0, 12.5 * k, 13 * k, CAP_RED, 11, { dome: 0.8 });
	// the tip, flopped over behind and to one side (a cap that points straight back reads as a sock): two texels wide
	// even on a walker, or it is lost at this size
	p.limb(f - 3 * k, side * 2 * k, f - 10 * k, side * 7.5 * k, 7 * k, CAP_RED, 11, { dome: 0.7 });
	// and the pom-pom at its end: the white that says "Santa" from across the screen
	p.oval(f - 11.5 * k, side * 9.5 * k, 7.5 * k, 7.5 * k, CAP_FUR, 12, { lift: true });
	return p.list;
}

/** the walker's cap: its head is at f 5, 16 x 15 (character-model.mjs walkerParts); pushed back, the face shows */
export function walkerCapParts() {
	return cap(new Parts(), 2, 20);
}

/** the giant's: its small bald head at f 20 (+7 leaning into the lunge), 25 across */
export function giantCapParts(lunge = false) {
	return cap(new Parts(), 18 + (lunge ? 7 : 0), 24);
}

/** the hedgehog's: on the dome just behind the snout (boss-model.mjs hedgehogParts: the snout at f 29) */
export function hedgehogCapParts() {
	return cap(new Parts(), 15, 22);
}

/** the centipede's: on the plated head shield (centipedeHeadParts: 56 x 70 at the centre) */
export function centipedeCapParts() {
	return cap(new Parts(), 0, 26);
}

/**
 * The rafflesia's bow (a flower wears a bow, not a cap): two loops and two tails of gold ribbon -- gold, because a red
 * bow vanishes on its crimson petals --, a darker knot, two holly leaves and their berries behind it. Centred on the
 * cell; drawn where the flower's top left is.
 */
export function bowParts() {
	const p = new Parts();
	const k = 1.7;
	for (const side of [-1, 1]) {
		// a holly leaf behind each loop, pointing up and out
		p.oval(-7 * k, side * 6 * k, 10 * k, 5 * k, HOLLY, 0, { tilt: side * 0.6, dome: 0.5 });
		// the loop, and the tail hanging from the knot
		p.oval(-1 * k, side * 7.5 * k, 8 * k, 9 * k, RIBBON, 2, { tilt: side * 0.3, dome: 0.8, ring: true });
		p.limb(2 * k, side * 1.5 * k, 9 * k, side * 4.5 * k, 3.5 * k, RIBBON, 1, { dome: 0.6 });
	}
	p.oval(-8 * k, -1.2 * k, 3.5 * k, 3.5 * k, BERRY, 1, { detail: true });
	p.oval(-8 * k, 2.2 * k, 3.5 * k, 3.5 * k, BERRY, 1, { detail: true });
	p.oval(0, 0, 5 * k, 5 * k, RIBBON_KNOT, 3, { lift: true, ring: true });
	return p.list;
}

/** the sheet: { name, cell, cols, rows, cells: [col, row, parts, heading][] }, in charSheets.ts's order */
export function xmasSpec() {
	const S = loadSheets();
	const cells = [];
	const turning = (pose, parts) => {
		for (let dir = 0; dir < S.CHAR_DIRS; dir++) {
			cells.push([S.bossColumn(dir), S.bossRow(pose, dir), parts, S.dirHeading(dir)]);
		}
	};
	turning(S.XMAS_POSE_WALKER, walkerCapParts());
	turning(S.XMAS_POSE_GIANT, giantCapParts(false));
	turning(S.XMAS_POSE_GIANT_LUNGE, giantCapParts(true));
	turning(S.XMAS_POSE_HEDGEHOG, hedgehogCapParts());
	turning(S.XMAS_POSE_CENTIPEDE, centipedeCapParts());
	// the bow never turns: one cell, baked with `f` down the screen, so the leaves stand behind it and the tails hang
	cells.push([0, S.bossRow(S.XMAS_POSE_BOW, 0), bowParts(), Math.PI / 2]);
	return { name: "xmasCaps", cell: S.XMAS_CELL, cols: S.BOSS_BAND, rows: S.XMAS_POSES * S.BOSS_BANDS, cells };
}

/** the xmasCaps sheet as a texture (`Tex`: tools/gen-world-art.mjs's texel canvas); every cell keeps its margin */
export function xmasArt(Tex) {
	const spec = xmasSpec();
	const cell = spec.cell;
	const tex = new Tex(spec.cols * cell, spec.rows * cell);
	for (const [col, row, parts, heading] of spec.cells) {
		const r = rasterCell(parts, heading, cell);
		const b = cellBounds(r);
		if (b.x0 < 1 || b.y0 < 1 || b.x1 > cell - 2 || b.y1 > cell - 2) {
			throw new Error(`xmasCaps col ${col} row ${row}: touches the cell's margin (${JSON.stringify(b)})`);
		}
		for (let j = 0; j < cell; j++) {
			for (let i = 0; i < cell; i++) {
				if (r.mask[j * cell + i] === 0) continue;
				const o = (j * cell + i) * 4;
				tex.set(col * cell + i, row * cell + j, [r.rgba[o], r.rgba[o + 1], r.rgba[o + 2]], 255);
			}
		}
	}
	return [
		{
			name: "xmasCaps",
			kind: "sheet",
			tex,
			description:
				"Christmas (TEM-03): the walkers', giant's (stride, lunge), hedgehog's and centipede's caps x 32 headings (two bands of 16), and the rafflesia's bow",
		},
	];
}
