/*
 * The characters as shapes (docs/DESIGN_RULES.md ART-08..ART-11): every survivor body (each outfit, each grip,
 * walking, swinging and downed), the weapons in their hands, every zombie type and every pet, described once in the
 * body's own frame. tools/character-art.mjs rasterises these parts, at every heading, into the sprite sheets of
 * design/world-art (4 world units per texel, like the town).
 *
 * Only the generator reads this file: the game never builds a character from parts. It draws the baked cells
 * (client/view/charArt.ts), or -- with no asset id -- the flat drawing it always had (survivorView.ts,
 * humanoidView.ts, cosmeticsView.ts). So nothing here has to be allocation-free or Luau-safe.
 *
 * Frame: `f` along the heading (forward), `l` to the body's right; `w` is a part's size along its own axis (the
 * heading turned by `tilt`), `h` across it. World units, and the sizes are the FILL: the one-texel outline goes
 * round the whole silhouette. The proportions are the flat drawing's, which the owner already reads at a glance: a
 * survivor 24 x 38 with a 22 head and the hands on the weapon; a zombie 26 x 36 with a 20 head and its arms straight
 * ahead. What the pixel art adds is the outline, the light, the cloth, the wear and the blood.
 *
 * Why so few parts: at 4 units per texel a detail is a texel or nothing. Every part here is meant to land on whole
 * texels at every heading, and the colour ramps (charRamp) are what give the form. No random noise: a speck that
 * jumps from texel to texel as the body turns reads as flicker, not dirt.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { installShims } from "./luau-shim.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** the palette of shared/engine/colors.ts, as [r, g, b] 0..255 (the same reader tools/gen-world-art.mjs uses) */
export const PALETTE = (() => {
	const src = readFileSync(join(ROOT, "src", "shared", "engine", "colors.ts"), "utf8");
	const out = {};
	for (const m of src.matchAll(/(\w+): Color3\.fromRGB\((\d+), (\d+), (\d+)\)/g)) {
		out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
	}
	return out;
})();

const clamp255 = v => Math.max(0, Math.min(255, Math.round(v)));

/**
 * A colour ramp as a pixel artist builds one: `deep` (the darkest, for contact shadows), `dark`, `base`, `light`.
 * Shadows shift cool and a little more saturated, lights warm -- the town's rule (ART-02).
 */
export function charRamp(r, g, b) {
	return {
		deep: [clamp255(r * 0.42 + 4), clamp255(g * 0.42 + 4), clamp255(b * 0.5 + 12)],
		dark: [clamp255(r * 0.7), clamp255(g * 0.72 + 2), clamp255(b * 0.82 + 8)],
		base: [r, g, b],
		light: [clamp255(r + (255 - r) * 0.3 + 10), clamp255(g + (250 - g) * 0.28 + 8), clamp255(b + (226 - b) * 0.2)],
	};
}
const rampOf = c => charRamp(c[0], c[1], c[2]);
const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scalec = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** the outline ink: near black with a hint of warmth (LEG-03: darker than every ground of the town) */
export const INK = [22, 18, 22];
/** the ring of a downed survivor: the survivor's blood (LEG-02, MP-03) */
export const INK_DOWNED = [118, 20, 26];

// ---------------------------------------------------------------- parts

/**
 * A list of parts, painted in `layer` order (then insertion order). Options:
 *   shape  "box" (rounded by `round`) or "oval"
 *   dome   0..1, how round the part is lit (1 a sphere/pillow, 0 flat)
 *   lift   stands above what is under it: casts a one-texel shadow down-right (light from the top left)
 *   detail a small mark that must survive at this scale: wins a texel it covers by a third
 *   thin   a limb: counts in the silhouette at a lower coverage, so a diagonal arm stays one piece
 *   flat   lit as a flat surface whatever its shape (blood, stripes, patches: printed on what is under them)
 *   glow   lit from inside (acid, boils): bright core, no shadow side
 *   ring   outlined where it lies over the body too (a head, a hat): the selective outline of pixel art
 */
export class Parts {
	constructor() {
		this.list = [];
	}
	box(f, l, w, h, ramp, layer, o = {}) {
		this.list.push({ shape: "box", f, l, w, h, ramp, layer, tilt: 0, round: 0, dome: 1, ...o });
		return this;
	}
	oval(f, l, w, h, ramp, layer, o = {}) {
		this.list.push({ shape: "oval", f, l, w, h, ramp, layer, tilt: 0, round: 0, dome: 1, ...o });
		return this;
	}
	/** a limb from (f0, l0) to (f1, l1), `width` across, rounded ends */
	limb(f0, l0, f1, l1, width, ramp, layer, o = {}) {
		const len = Math.hypot(f1 - f0, l1 - l0);
		return this.box((f0 + f1) / 2, (l0 + l1) / 2, len + width * 0.3, width, ramp, layer, {
			tilt: Math.atan2(l1 - l0, f1 - f0),
			round: width / 2,
			thin: true,
			...o,
		});
	}
}

const SIDES = [-1, 1];

// ================================================================ survivors

/** OutfitLook (shared/data/cosmetics.ts): 0 plain, 1 Santa, 2 Zombie, 3 Cowboy, 4..21 the outfits of 2026-12-16 */
export const OUTFITS = 24;

const SKIN = charRamp(226, 184, 146);
/**
 * The survivors' blue since the first build (COLORS.player), barely deeper: it is what tells a survivor from the
 * lawn and the road at a glance (LEG-03, measured by tools/test-world-art.mjs §5), so it stays bright.
 */
const JACKET = rampOf(mixc(PALETTE.player, [52, 96, 150], 0.1));
const JACKET_PATCH = charRamp(142, 128, 92);
const PACK = charRamp(164, 140, 90);
const PACK_FLAP = charRamp(122, 100, 62);
const HAIR = charRamp(62, 46, 38);
const BOOTS = charRamp(70, 54, 44);

const SANTA_RED = charRamp(196, 38, 46);
const SANTA_FUR = charRamp(240, 238, 230);
const SANTA_SACK = charRamp(150, 112, 70);
const SANTA_BOOTS = charRamp(44, 36, 36);

const COSTUME_RAGS = charRamp(112, 102, 88);
const COSTUME_TORN = charRamp(72, 64, 56);
const COSTUME_SKIN = charRamp(150, 186, 112);
const COSTUME_HAIR = charRamp(62, 54, 44);
const COSTUME_PACK = charRamp(94, 88, 74);
const COSTUME_BOOTS = charRamp(58, 50, 44);

const COWBOY_SHIRT = charRamp(226, 206, 164);
const COWBOY_VEST = charRamp(104, 64, 34);
const COWBOY_HAT = charRamp(188, 142, 84);
const COWBOY_CROWN = charRamp(160, 114, 62);
const COWBOY_BAND = charRamp(66, 42, 26);
const COWBOY_ROLL = charRamp(98, 108, 126);
const COWBOY_STRAP = charRamp(70, 48, 32);
const COWBOY_BOOTS = charRamp(106, 66, 36);

/** what each outfit wears: torso, sleeve, cuff (or undefined), hand, boots */
const OUTFIT = [
	{ torso: JACKET, sleeve: JACKET, cuff: undefined, hand: SKIN, boots: BOOTS },
	{ torso: SANTA_RED, sleeve: SANTA_RED, cuff: SANTA_FUR, hand: SANTA_FUR, boots: SANTA_BOOTS },
	{ torso: COSTUME_RAGS, sleeve: COSTUME_RAGS, cuff: COSTUME_TORN, hand: COSTUME_SKIN, boots: COSTUME_BOOTS },
	{ torso: COWBOY_SHIRT, sleeve: COWBOY_SHIRT, cuff: undefined, hand: SKIN, boots: COWBOY_BOOTS },
];

// ---------------------------------------------------------------- the outfits of 2026-12-16 (OutfitLook 4..21)
// A job in town the night the town fell, each told from above by ONE shape or colour: a hat's outline, a tank or a
// bag on the back, a vest or bands on the torso (MON-02, MON-04). No red on a survivor body: red is damage (LEG-02).
// Every one keeps the survivor's read: hands on the weapon, something worn on the back or on top (P3, LEG-03).

const BADGE = charRamp(224, 180, 66);
const GLOVE = charRamp(46, 46, 50);
const DARK_BOOTS = charRamp(44, 40, 40);
const LENS = charRamp(150, 196, 214);

const FF_COAT = charRamp(222, 186, 100);
const FF_BAND = charRamp(228, 232, 234);
const FF_HELMET = charRamp(232, 230, 222);
const TANK = charRamp(176, 182, 190);
const POL_SHIRT = charRamp(66, 104, 180);
const POL_VEST = charRamp(36, 38, 46);
const POL_CAP = charRamp(56, 86, 156);
const MED_SCRUB = charRamp(206, 120, 160);
const MED_CAP = charRamp(230, 156, 188);
const MED_BAG = charRamp(224, 224, 214);
const MECH = charRamp(134, 150, 176);
const MECH_CAP = charRamp(70, 96, 150);
const MECH_RAG = charRamp(214, 146, 60);
const SOLD = charRamp(154, 158, 150);
const SOLD_VEST = charRamp(108, 114, 108);
const SOLD_HELM = charRamp(128, 134, 126);
const HAZ = charRamp(228, 198, 56);
const HAZ_VISOR = charRamp(44, 58, 66);
const CAMO = charRamp(108, 106, 72);
const CAMO_BLOT = charRamp(70, 80, 50);
const HUNT_ORANGE = charRamp(226, 126, 42);
const TEE = charRamp(122, 124, 130);
const HIVIS = charRamp(190, 222, 64);
const REFLECT = charRamp(236, 236, 230);
const HARD_HAT = charRamp(238, 198, 44);
const CHEF = charRamp(238, 236, 228);
const BUTTON = charRamp(60, 60, 66);
const TOQUE = charRamp(248, 248, 242);
const LEATHER = charRamp(44, 42, 46);
const ZIP = charRamp(170, 176, 184);
const BANDANA = charRamp(214, 212, 204);
const LAB = charRamp(232, 236, 238);
const PEN = charRamp(60, 90, 170);
const DENIM = charRamp(72, 100, 150);
const WHITE_TEE = charRamp(228, 224, 212);
const STRAW = charRamp(222, 192, 112);
const STRAW_BAND = charRamp(120, 90, 50);
const PLAID = charRamp(200, 150, 52);
const PLAID_DARK = charRamp(32, 40, 34);
const MAIL_SHIRT = charRamp(152, 188, 214);
const MAIL_CAP = charRamp(60, 86, 148);
const SATCHEL = charRamp(128, 92, 56);
const STRAP = charRamp(96, 68, 40);
const JUMPSUIT = charRamp(228, 142, 48);
const PATCH_WHITE = charRamp(240, 236, 224);
const BUZZ = charRamp(96, 80, 64);
const BOMBER = charRamp(112, 76, 46);
const FUR = charRamp(226, 210, 176);
const AVIATOR = charRamp(92, 64, 40);
const PONCHO = charRamp(208, 196, 170);
const PONCHO_STRIPE = charRamp(124, 96, 64);
const SCARF = charRamp(132, 92, 60);
const TRENCH = charRamp(44, 58, 104);
const MASK = charRamp(52, 56, 60);
const FILTER = charRamp(84, 88, 96);
const MASK_LENS = charRamp(110, 150, 140);
/** the Christmas outfits (TEM-05): an emerald far from the zombies' sage skin, so an elf never reads as one (LEG-03) */
const ELF_GREEN = charRamp(30, 124, 78);
const ELF_RED = charRamp(186, 40, 50);
const ELF_HAT = charRamp(22, 98, 62);
const ELF_BELT = charRamp(52, 40, 34);
const SWEATER_RED = charRamp(190, 44, 52);
const SWEATER_KNIT = charRamp(238, 234, 224);
const SWEATER_GREEN = charRamp(40, 112, 66);

/** a flat back pack, as the plain survivor's but in the outfit's colour */
const backPack = (p, ramp, flap) => {
	p.box(-11, 0, 8, 18, ramp, 4, { round: 3, lift: true });
	if (flap !== undefined) p.box(-13.5, 0, 3, 13, flap, 5, { round: 1, flat: true });
};
/** an air tank on the back: a long rounded cylinder (firefighter, hazmat) */
const backTank = p => {
	p.box(-11, 0, 8, 16, TANK, 4, { round: 4, lift: true, dome: 1 });
	p.box(-11, 0, 8, 2, GLOVE, 5, { flat: true });
};
/** a face from above: hair on the crown, the brow at the front */
const bareHead = (p, hair) => {
	p.oval(1.5, 0, 17, 17, hair, 10, { lift: true });
	p.oval(8, 0, 4, 8, SKIN, 11, { detail: true, dome: 0.5 });
};

/**
 * OutfitLook 4..21: { look, torso, sleeve, cuff, hand, boots, legs (downed), crown (downed head), crownSize, body(p),
 * head(p) } -- body draws what is worn on the torso and the back (layers 3..5), head what is on top (9..12)
 */
const MORE = {
	4: {
		look: "Firefighter",
		...{ torso: FF_COAT, sleeve: FF_COAT, cuff: FF_BAND, hand: GLOVE, boots: DARK_BOOTS, legs: FF_COAT },
		crown: FF_HELMET,
		crownSize: 19,
		body: p => {
			// the reflective bands across the coat and the air tank: the shape no other survivor has
			p.box(3, 0, 2.5, 28, FF_BAND, 3, { flat: true });
			p.box(-3, 0, 2.5, 28, FF_BAND, 3, { flat: true });
			backTank(p);
		},
		head: p => {
			// the helmet's long back brim, then its dome, then the badge at the front
			p.oval(-1, 0, 22, 19, FF_HELMET, 10, { lift: true, dome: 0.5, ring: true });
			p.oval(2, 0, 14, 14, FF_HELMET, 11, { dome: 0.9 });
			p.box(8, 0, 3, 5, FF_BAND, 12, { round: 1, detail: true });
		},
	},
	5: {
		look: "Police",
		...{ torso: POL_SHIRT, sleeve: POL_SHIRT, cuff: undefined, hand: SKIN, boots: DARK_BOOTS, legs: POL_VEST },
		crown: POL_CAP,
		crownSize: 17,
		body: p => {
			// a dark vest over the blue shirt (the shirt still shows around it), the badge, a radio, the pack on the back
			p.box(1, 0, 11, 17, POL_VEST, 3, { round: 4, dome: 0.7 });
			backPack(p, POL_SHIRT, POL_VEST);
			p.box(3, 6, 3, 3, BADGE, 4, { round: 1, flat: true, detail: true });
			p.box(-4, -9, 4, 4, POL_VEST, 4, { round: 1, lift: true });
		},
		head: p => {
			// the peaked cap: a round top and a black visor ahead of it
			p.oval(1, 0, 16, 16, POL_CAP, 10, { lift: true, dome: 0.6, ring: true });
			p.oval(8, 0, 6, 13, POL_VEST, 11, { dome: 0.3 });
			p.box(1, 0, 3, 3, BADGE, 12, { round: 1, detail: true });
		},
	},
	6: {
		look: "Medic",
		...{ torso: MED_SCRUB, sleeve: MED_SCRUB, cuff: undefined, hand: MED_BAG, boots: MED_BAG, legs: MED_SCRUB },
		crown: MED_CAP,
		crownSize: 16,
		body: p => {
			// pink scrubs (teal was the colour of the fifth zombie), a white kit bag with a band (no red cross: LEG-02)
			p.box(-11, 0, 8, 16, MED_BAG, 4, { round: 3, lift: true });
			p.box(-11, 0, 8, 3, MED_SCRUB, 5, { flat: true });
			p.box(3, 8, 4, 4, MED_CAP, 3, { round: 1, flat: true, detail: true });
		},
		head: p => {
			// the scrub cap, tied at the back
			p.oval(1, 0, 16, 16, MED_CAP, 10, { lift: true, dome: 0.7, ring: true });
			p.limb(-6, 0, -10, 2.5, 3, MED_CAP, 11);
		},
	},
	7: {
		look: "Mechanic",
		...{ torso: MECH, sleeve: MECH, cuff: undefined, hand: GLOVE, boots: BOOTS, legs: MECH },
		crown: MECH_CAP,
		crownSize: 16,
		body: p => {
			// the coverall's chest pocket with a rag hanging out, and the tool bag on the back
			p.box(3, 7, 5, 5, MECH_CAP, 3, { round: 1, flat: true });
			p.box(4, 9, 3, 3, MECH_RAG, 4, { round: 1, flat: true, detail: true });
			backPack(p, MECH_RAG, MECH_CAP);
		},
		head: p => {
			// a cap with its brim forward
			p.oval(1, 0, 16, 16, MECH_CAP, 10, { lift: true, dome: 0.6, ring: true });
			p.oval(8, 0, 6, 12, MECH_CAP, 11, { dome: 0.2 });
		},
	},
	8: {
		look: "Soldier",
		...{ torso: SOLD, sleeve: SOLD, cuff: undefined, hand: GLOVE, boots: DARK_BOOTS, legs: SOLD },
		crown: SOLD_HELM,
		crownSize: 19,
		body: p => {
			// urban grey camo (olive sat on the lawn and near the walker's green), the plate carrier and the field pack
			p.box(0, 0, 14, 24, SOLD_VEST, 3, { round: 4, dome: 0.6 });
			for (const l of [-6, 0, 6]) p.box(4, l, 3.5, 4.5, SOLD, 4, { round: 1, flat: true });
			backPack(p, SOLD_VEST, SOLD);
		},
		head: p => {
			// the round helmet: a rim wider than the head, the dome on it
			p.oval(1, 0, 19, 19, SOLD_HELM, 10, { lift: true, dome: 0.5, ring: true });
			p.oval(0.5, 0, 14, 14, SOLD_HELM, 11, { dome: 1 });
		},
	},
	9: {
		look: "Hazmat",
		...{ torso: HAZ, sleeve: HAZ, cuff: GLOVE, hand: GLOVE, boots: DARK_BOOTS, legs: HAZ },
		crown: HAZ,
		crownSize: 18,
		body: p => {
			// a whole yellow suit, its seam down the front, and the tank on the back
			p.box(4, 0, 2, 24, HAZ_VISOR, 3, { flat: true });
			backTank(p);
		},
		head: p => {
			// the hood, with the dark visor across the front: the one survivor with no face
			p.oval(1, 0, 18, 18, HAZ, 10, { lift: true, dome: 0.8, ring: true });
			p.box(6.5, 0, 4.5, 12, HAZ_VISOR, 11, { round: 2, dome: 0.4 });
		},
	},
	10: {
		look: "Hunter",
		...{ torso: CAMO, sleeve: CAMO, cuff: undefined, hand: SKIN, boots: BOOTS, legs: CAMO_BLOT },
		crown: HUNT_ORANGE,
		crownSize: 16,
		body: p => {
			// camouflage under a blaze-orange vest: the hunter is meant to be seen by other hunters
			p.box(2, -6, 5, 5, CAMO_BLOT, 3, { round: 2, flat: true });
			p.box(-3, 7, 5, 4, CAMO_BLOT, 3, { round: 2, flat: true });
			for (const side of SIDES) p.box(0, side * 9, 13, 9, HUNT_ORANGE, 3, { round: 3, dome: 0.6 });
			backPack(p, CAMO_BLOT, undefined);
		},
		head: p => {
			p.oval(1, 0, 16, 16, HUNT_ORANGE, 10, { lift: true, dome: 0.6, ring: true });
			p.oval(8, 0, 6, 12, HUNT_ORANGE, 11, { dome: 0.2 });
		},
	},
	11: {
		look: "Builder",
		...{ torso: TEE, sleeve: TEE, cuff: undefined, hand: GLOVE, boots: BOOTS, legs: DENIM },
		crown: HARD_HAT,
		crownSize: 18,
		body: p => {
			// the hi-vis vest with its silver stripes, and a work pack on the back
			for (const side of SIDES) p.box(0, side * 8.5, 14, 11, HIVIS, 3, { round: 3, dome: 0.6 });
			for (const side of SIDES) p.box(1, side * 8.5, 2, 11, REFLECT, 4, { flat: true });
			backPack(p, STRAW_BAND, DENIM);
		},
		head: p => {
			// the hard hat: a brim, the dome, and the ridge along it
			p.oval(1, 0, 19, 18, HARD_HAT, 10, { lift: true, dome: 0.5, ring: true });
			p.oval(1, 0, 14, 13, HARD_HAT, 11, { dome: 1 });
			p.box(1, 0, 13, 2.5, HARD_HAT, 12, { round: 1, dome: 0.3 });
		},
	},
	12: {
		look: "Chef",
		...{ torso: CHEF, sleeve: CHEF, cuff: undefined, hand: SKIN, boots: DARK_BOOTS, legs: BUTTON },
		crown: TOQUE,
		crownSize: 20,
		body: p => {
			// the double-breasted jacket: two rows of buttons
			for (const l of [-3, 3])
				for (const f of [-3, 1, 5]) p.box(f, l, 2, 2, BUTTON, 3, { round: 1, flat: true, detail: true });
			backPack(p, PACK, PACK_FLAP);
		},
		head: p => {
			// the tall puffed toque from above: a wide round cloud, the biggest white on any survivor
			p.oval(0, 0, 20, 20, TOQUE, 10, { lift: true, dome: 0.9, ring: true });
			for (const [f, l] of [
				[3, 4],
				[3, -4],
				[-3, 4],
				[-3, -4],
			])
				p.oval(f, l, 8, 8, TOQUE, 11, { dome: 1 });
		},
	},
	13: {
		look: "Biker",
		...{ torso: LEATHER, sleeve: LEATHER, cuff: undefined, hand: GLOVE, boots: DARK_BOOTS, legs: DENIM },
		crown: BANDANA,
		crownSize: 17,
		body: p => {
			// the leather jacket: an off-centre zip and a studded collar
			p.limb(5, -4, -6, 2, 1.8, ZIP, 3, { flat: true });
			for (const l of [-10, -6, 6, 10]) p.box(5, l, 2, 2, ZIP, 4, { round: 1, flat: true, detail: true });
			backPack(p, SATCHEL, STRAP);
		},
		head: p => {
			// a pale bandana over the hair (the jacket is black: the head is what reads), its knot and tails at the back
			p.oval(1.5, 0, 17, 17, BANDANA, 10, { lift: true, dome: 0.7, ring: true });
			p.limb(-6, 0, -11, -3, 3, BANDANA, 11);
			p.limb(-6, 0, -11, 3, 3, BANDANA, 11);
		},
	},
	14: {
		look: "Scientist",
		...{ torso: LAB, sleeve: LAB, cuff: undefined, hand: SKIN, boots: BOOTS, legs: BUTTON },
		crown: HAIR,
		crownSize: 17,
		body: p => {
			// the lab coat: its collar, a pen in the pocket, and the long tails behind
			for (const side of SIDES) p.limb(6, side * 2, 2, side * 8, 2.5, TEE, 3, { flat: true });
			p.box(3, 8, 2, 4, PEN, 4, { round: 1, flat: true, detail: true });
			backPack(p, GLOVE, PEN);
			p.box(-10, 0, 6, 26, LAB, 1, { round: 3 });
		},
		head: p => {
			// hair, and the safety goggles pushed up on it
			bareHead(p, HAIR);
			p.box(3, 0, 4, 14, GLOVE, 12, { round: 2, flat: true });
			for (const side of SIDES) p.oval(3, side * 3.5, 4, 5, LENS, 13, { detail: true });
		},
	},
	15: {
		look: "Farmer",
		...{ torso: WHITE_TEE, sleeve: WHITE_TEE, cuff: undefined, hand: SKIN, boots: BOOTS, legs: DENIM },
		crown: STRAW,
		crownSize: 21,
		body: p => {
			// denim overalls over a white tee: the bib and both straps
			p.box(1, 0, 10, 14, DENIM, 3, { round: 2, dome: 0.5 });
			for (const side of SIDES) p.box(-1, side * 6, 14, 3, DENIM, 3, { flat: true });
			p.box(-5, 0, 6, 22, DENIM, 3, { round: 2, flat: true });
			p.oval(-12, 3, 11, 14, STRAW, 4, { lift: true, dome: 0.9 });
		},
		head: p => {
			// a small straw hat: a brim and a banded crown
			p.oval(1, 0, 21, 21, STRAW, 10, { lift: true, dome: 0.4, ring: true });
			p.oval(0.5, 0, 12, 11, STRAW_BAND, 11, { dome: 0.4 });
			p.oval(0.5, 0, 9, 8, STRAW, 12, { dome: 0.9 });
		},
	},
	16: {
		look: "Lumberjack",
		...{ torso: PLAID, sleeve: PLAID, cuff: PLAID_DARK, hand: SKIN, boots: BOOTS, legs: DENIM },
		crown: PLAID,
		crownSize: 17,
		body: p => {
			// the yellow-and-black buffalo plaid: dark bars across and along it (green would sit on the lawn and the walker)
			for (const f of [-4, 3]) p.box(f, 0, 2, 28, PLAID_DARK, 3, { flat: true });
			for (const l of [-7, 7]) p.box(0, l, 14, 2, PLAID_DARK, 3, { flat: true });
			backPack(p, STRAW, STRAW_BAND);
		},
		head: p => {
			// the beanie in the plaid's yellow, its folded rim dark
			p.oval(1.5, 0, 17, 17, PLAID, 10, { lift: true, dome: 0.8, ring: true });
			p.oval(7, 0, 5, 14, PLAID_DARK, 11, { dome: 0.3 });
		},
	},
	17: {
		look: "Mail carrier",
		...{ torso: MAIL_SHIRT, sleeve: MAIL_SHIRT, cuff: undefined, hand: SKIN, boots: DARK_BOOTS, legs: MAIL_CAP },
		crown: MAIL_CAP,
		crownSize: 16,
		body: p => {
			// the mail bag on one hip, its strap across the chest
			p.limb(5, -12, -5, 11, 2.5, STRAP, 3, { flat: true });
			p.box(-6, 13, 12, 7, SATCHEL, 4, { round: 2, lift: true });
			p.box(-6, 13, 4, 7, STRAP, 5, { flat: true });
		},
		head: p => {
			p.oval(1, 0, 16, 16, MAIL_CAP, 10, { lift: true, dome: 0.6, ring: true });
			p.oval(8, 0, 6, 12, MAIL_CAP, 11, { dome: 0.2 });
		},
	},
	18: {
		look: "Prisoner",
		...{ torso: JUMPSUIT, sleeve: JUMPSUIT, cuff: undefined, hand: SKIN, boots: MED_BAG, legs: JUMPSUIT },
		crown: BUZZ,
		crownSize: 15,
		body: p => {
			// the bright jumpsuit, a number patch on the shoulder and a white laundry sack on the back
			p.oval(-12, 3, 11, 14, PATCH_WHITE, 4, { lift: true, dome: 0.9 });
			p.box(3, -7, 3, 4, PATCH_WHITE, 3, { round: 1, flat: true, detail: true });
		},
		head: p => {
			// a buzz cut: the smallest head of all, skin showing through
			p.oval(1.5, 0, 15, 15, SKIN, 10, { lift: true, ring: true });
			p.oval(0, 0, 12, 13, BUZZ, 11, { dome: 0.6 });
		},
	},
	19: {
		look: "Pilot",
		...{ torso: BOMBER, sleeve: BOMBER, cuff: FUR, hand: AVIATOR, boots: BOOTS, legs: DENIM },
		crown: AVIATOR,
		crownSize: 17,
		body: p => {
			// the bomber jacket's fur collar around the neck
			p.box(5, 0, 5, 22, FUR, 3, { round: 2.5, dome: 0.8 });
			backPack(p, AVIATOR, undefined);
		},
		head: p => {
			// the leather flying cap with its ear flaps, and the goggles over the brow
			p.oval(1.5, 0, 17, 17, AVIATOR, 10, { lift: true, dome: 0.7, ring: true });
			for (const side of SIDES) p.box(0, side * 7.5, 7, 4, AVIATOR, 11, { round: 2 });
			p.box(5, 0, 3, 14, GLOVE, 12, { round: 1, flat: true });
			for (const side of SIDES) p.oval(5.5, side * 3.5, 4.5, 5, LENS, 13, { detail: true });
		},
	},
	20: {
		look: "Wanderer",
		...{ torso: PONCHO, sleeve: PONCHO, cuff: PONCHO_STRIPE, hand: GLOVE, boots: BOOTS, legs: PONCHO_STRIPE },
		crown: PONCHO,
		crownSize: 18,
		body: p => {
			// earned at day 15: a dusty poncho wider than the shoulders, striped at the hem, a scarf at the neck
			p.box(0, 0, 18, 34, PONCHO, 3, { round: 8, dome: 0.7 });
			for (const side of SIDES) p.box(0, side * 15, 16, 2, PONCHO_STRIPE, 4, { flat: true });
			p.box(5, 0, 5, 16, SCARF, 4, { round: 2.5, dome: 0.7 });
			p.box(-11, 0, 8, 14, SCARF, 4, { round: 3, lift: true });
		},
		head: p => {
			// the hood up, goggles on it
			p.oval(0.5, 0, 18, 18, PONCHO, 10, { lift: true, dome: 0.7, ring: true });
			p.box(5, 0, 3, 14, GLOVE, 11, { round: 1, flat: true });
			for (const side of SIDES) p.oval(5.5, side * 3.5, 4.5, 5, LENS, 12, { detail: true });
		},
	},
	21: {
		look: "Veteran",
		...{ torso: TRENCH, sleeve: TRENCH, cuff: BADGE, hand: GLOVE, boots: DARK_BOOTS, legs: TRENCH },
		crown: MASK,
		crownSize: 17,
		body: p => {
			// earned at day 50: a navy greatcoat with gold buttons and belt buckle, its tails long behind, a field pack
			p.box(-10, 0, 7, 28, TRENCH, 1, { round: 3 });
			p.box(-1, 0, 2, 28, FILTER, 3, { flat: true });
			p.box(-1, 0, 3, 4, BADGE, 4, { round: 1, flat: true, detail: true });
			for (const f of [-5, 4])
				for (const l of [-4, 4]) p.box(f, l, 2, 2, BADGE, 4, { round: 1, flat: true, detail: true });
			p.box(-11, 0, 8, 26, FUR, 4, { round: 4, lift: true });
			for (const side of SIDES) p.box(-11, side * 6, 9, 2.5, STRAP, 5, { flat: true });
		},
		head: p => {
			// the gas mask: two round lenses and the filter ahead of the face
			p.oval(1.5, 0, 17, 17, MASK, 10, { lift: true, dome: 0.7, ring: true });
			for (const side of SIDES) p.oval(5, side * 4, 5, 5, MASK_LENS, 11, { detail: true });
			p.oval(9, 0, 5, 6, FILTER, 12, { lift: true, detail: true });
		},
	},
	22: {
		look: "Elf",
		...{ torso: ELF_GREEN, sleeve: ELF_GREEN, cuff: SANTA_FUR, hand: SKIN, boots: ELF_RED, legs: ELF_RED },
		crown: ELF_HAT,
		crownSize: 17,
		body: p => {
			// Christmas (TEM-05): the green tunic, a red pointed collar, a dark belt with a gold buckle, a wrapped gift on the back
			p.box(4, 0, 8, 28, ELF_RED, 3, { round: 3, dome: 0.8 });
			for (const side of SIDES) p.box(4, side * 12, 5, 5, BADGE, 4, { round: 2.5, flat: true, detail: true });
			p.box(-1, 0, 3, 28, ELF_BELT, 3, { flat: true });
			p.box(-1, 0, 3, 4, BADGE, 4, { round: 1, flat: true, detail: true });
			p.box(-11, 0, 9, 15, ELF_RED, 4, { round: 1.5, lift: true });
			p.box(-11, 0, 9, 2.5, BADGE, 5, { flat: true });
			p.box(-11, 0, 2.5, 15, BADGE, 5, { flat: true });
		},
		head: p => {
			// the pointed hat, a darker green than the tunic: its brim of white fur over the brow, its tip falling back to
			// one side with a gold bell
			p.oval(1, 0, 16, 16, ELF_HAT, 10, { lift: true, dome: 0.6, ring: true });
			p.box(-8, 3, 12, 8, ELF_HAT, 11, { round: 3.5, tilt: 0.35, dome: 0.5 });
			p.oval(-14, 6, 5, 5, BADGE, 12, { lift: true, detail: true });
			p.box(6, 0, 3.5, 15, SANTA_FUR, 12, { round: 1.5, dome: 0.5 });
		},
	},
	23: {
		look: "Holiday sweater",
		...{ torso: SWEATER_RED, sleeve: SWEATER_RED, cuff: SWEATER_KNIT, hand: SKIN, boots: BOOTS, legs: DENIM },
		crown: SWEATER_GREEN,
		crownSize: 16,
		body: p => {
			// Christmas (TEM-05): the knitted red jumper with one white band across the shoulders and a green scarf whose
			// tail hangs down the back (no pack, and no more stripes: the red must show from above)
			p.box(4, 0, 2.5, 26, SWEATER_KNIT, 3, { flat: true });
			p.box(-11, 6, 8, 4, SWEATER_GREEN, 4, { round: 2, lift: true });
		},
		head: p => {
			// a green knitted beanie with a white rolled brim and a big white pom-pom: green over red from above
			p.oval(1, 0, 16, 16, SWEATER_GREEN, 10, { lift: true, dome: 0.6, ring: true });
			p.box(6, 0, 3.5, 15, SWEATER_KNIT, 11, { round: 1.5, dome: 0.5 });
			p.oval(-1, 0, 6, 6, SWEATER_KNIT, 12, { lift: true, dome: 0.8 });
		},
	},
};
for (let o = 4; o < OUTFITS; o++) {
	if (MORE[o] === undefined) throw new Error(`character-model: OutfitLook ${o} has no look`);
	OUTFIT[o] = MORE[o];
}

/** the torso's depth along the heading and its width across it (fill), and where the arms leave it */
const TORSO_W = 16;
const TORSO_H = 30;
const SHOULDER_F = 1;
const SHOULDER_L = 11;
/** how far a boot swings along the heading at full stride, and how far the shoulders sway with it (radians) */
const STRIDE = 9;
const SWAY = 0.08;

/**
 * A standing survivor holding with the given hands ([fR, lR, fL, lL]: right hand, then left, in the body frame --
 * charSheets.GRIP_HANDS) at stride `step` (-1..1): boots, torso, what the outfit carries on the back, both arms
 * and the head or hat, as ONE silhouette. The weapon is not here: it is its own sprite, under this one.
 */
export function survivorParts(outfit, hands, step) {
	const p = new Parts();
	const o = OUTFIT[outfit] ?? OUTFIT[0];
	for (const side of SIDES) p.box(step * STRIDE * side, side * 6.5, 10, 8, o.boots, 0, { round: 3.5, dome: 0.6 });
	// the shoulders sway a little with the stride: the walk reads even with the boots under the body
	p.box(0, 0, TORSO_W, TORSO_H, o.torso, 2, { round: 7, dome: 0.85, main: true, tilt: step * SWAY });
	if (outfit === 1) {
		// Santa: the toy sack over one shoulder instead of a pack
		p.oval(-12, 3, 12, 15, SANTA_SACK, 4, { lift: true, dome: 0.9 });
		p.box(-7, 7, 4, 4, charRamp(96, 70, 44), 5, { round: 1, flat: true, detail: true });
	} else if (outfit === 2) {
		// the zombie costume: rags torn open on painted green skin, a pack that has seen better days; still a
		// SURVIVOR silhouette -- hands on the weapon, a pack on the back, no arms reaching out (P3, LEG-03)
		p.box(2, -8, 6, 5, COSTUME_SKIN, 3, { tilt: 0.5, round: 1, flat: true, detail: true });
		p.box(-1, 8, 6, 5, COSTUME_SKIN, 3, { tilt: -0.4, round: 1, flat: true, detail: true });
		p.box(-11, 0, 8, 17, COSTUME_PACK, 4, { round: 3, lift: true });
		p.box(-13, -4, 3.5, 4, COSTUME_TORN, 5, { flat: true, detail: true });
	} else if (outfit === 3) {
		// the cowboy: cream shirt, an open leather vest over the shoulders, a bedroll strapped across the back
		cowboyVest(p);
		p.box(-11, 0, 8, 26, COWBOY_ROLL, 4, { round: 4, lift: true });
		for (const side of SIDES) p.box(-11, side * 6, 9, 2.5, COWBOY_STRAP, 5, { flat: true });
	} else if (MORE[outfit] !== undefined) {
		MORE[outfit].body(p);
	} else {
		// plain: the blue work jacket with a patch on one shoulder (it has seen a few days out here), and the
		// backpack -- the survivor's signature from above: no zombie carries one (P3)
		p.box(-2, 9, 5, 5, JACKET_PATCH, 3, { round: 1, flat: true, detail: true });
		p.box(-11, 0, 8, 18, PACK, 4, { round: 3, lift: true });
		p.box(-13.5, 0, 3, 13, PACK_FLAP, 5, { round: 1, flat: true });
	}
	// the arms, from the shoulders to the hands, over the torso and under the head
	const [fR, lR, fL, lL] = hands;
	arm(p, o, SHOULDER_F, SHOULDER_L, fR, lR);
	arm(p, o, SHOULDER_F, -SHOULDER_L, fL, lL);
	head(p, outfit);
	return p.list;
}

function arm(p, o, sf, sl, hf, hl) {
	p.limb(sf, sl, hf, hl, 7, o.sleeve, 6, { dome: 0.7 });
	const len = Math.hypot(hf - sf, hl - sl);
	if (o.cuff !== undefined && len > 10) {
		const k = (len - 4) / len;
		p.oval(sf + (hf - sf) * k, sl + (hl - sl) * k, 6, 7.5, o.cuff, 7, { flat: true });
	}
	p.oval(hf, hl, 8, 8, o.hand, 8, { detail: true, lift: true, dome: 0.7 });
}

/** the Santa's head and the cowboy's hat, and the cowboy's vest: functions, so their zombie versions reuse them */
function santaHead(p) {
	// the beard pokes out ahead of the face, a thin fur brim rings the red cap, and the cap's tip droops back
	// to the pom-pom: the only survivor whose head has a tail (MON-04)
	p.oval(8, 0, 8, 11, SANTA_FUR, 9, { dome: 0.6 });
	p.oval(1, 0, 17, 17, SANTA_FUR, 10, { lift: true, dome: 0.8, ring: true });
	p.oval(0.5, 0, 13, 13, SANTA_RED, 11, { dome: 0.8 });
	p.limb(-3, 1.5, -10, 5, 5.5, SANTA_RED, 11);
	p.oval(-12.5, 6, 7, 7, SANTA_FUR, 12, { lift: true, detail: true });
}

function cowboyHead(p) {
	// the brim is wider than the head: that width is the silhouette from above (MON-04)
	p.oval(1, 0, 23, 23, COWBOY_HAT, 10, { lift: true, dome: 0.5, ring: true });
	p.oval(0.5, 0, 13, 12, COWBOY_BAND, 11, { dome: 0.4 });
	p.oval(0.5, 0, 9.5, 9, COWBOY_CROWN, 12, { dome: 0.9 });
}

function cowboyVest(p) {
	for (const side of SIDES) p.box(-1, side * 8.5, 13, 11, COWBOY_VEST, 3, { round: 3.5, dome: 0.7 });
}

/** the head seen from above, or the hat on it: over the arms (a hand passes under a brim, never over a face) */
function head(p, outfit) {
	if (outfit === 1) {
		santaHead(p);
	} else if (outfit === 3) {
		cowboyHead(p);
	} else if (outfit === 2) {
		// a green-painted face under a shock of dark hair: the costume's head, not a zombie's bare scalp
		p.oval(1.5, 0, 16, 16, COSTUME_SKIN, 10, { lift: true, ring: true });
		p.oval(-1.5, 0, 10, 14, COSTUME_HAIR, 11, { dome: 0.7 });
	} else if (MORE[outfit] !== undefined) {
		MORE[outfit].head(p);
	} else {
		p.oval(1.5, 0, 17, 17, HAIR, 10, { lift: true });
		// the brow at the front of the head: which way they look, even with nothing in their hands
		p.oval(8, 0, 4, 8, SKIN, 11, { detail: true, dome: 0.5 });
	}
}

/**
 * Downed (MP-03): flat on the belly, dragging themselves on with both arms, legs trailing; long along the heading
 * instead of wide across it, which alone says "someone is down". `drag` -1..1 swaps which arm pulls.
 */
export function downedParts(outfit, drag) {
	const p = new Parts();
	const o = OUTFIT[outfit] ?? OUTFIT[0];
	const head = [HAIR, SANTA_RED, COSTUME_SKIN, COWBOY_HAT][outfit] ?? MORE[outfit]?.crown ?? HAIR;
	const legs =
		[charRamp(62, 70, 90), SANTA_RED, COSTUME_TORN, charRamp(78, 84, 104)][outfit] ?? MORE[outfit]?.legs ?? JACKET;
	const headSize = outfit === 3 ? 19 : Math.min(MORE[outfit]?.crownSize ?? 15, 19);
	for (const side of SIDES) {
		p.limb(-8, side * 5, -20 + drag * 3 * side, side * 7, 8, legs, 0);
		p.box(-23 + drag * 3 * side, side * 7, 6, 7.5, o.boots, 1, { round: 2 });
		const reach = 20 - drag * 4 * side;
		p.limb(6, side * 9, reach, side * 11, 7, o.sleeve, 1);
		p.oval(reach + 2, side * 11, 8, 8, o.hand, 2, { detail: true });
	}
	p.box(0, 0, 25, 19, o.torso, 3, { round: 8, main: true });
	if (outfit === 0) p.box(-3, 0, 12, 12, PACK, 4, { round: 3, lift: true });
	if (outfit === 1) p.oval(-3, 2, 12, 13, SANTA_SACK, 4, { lift: true });
	if (outfit === 3) p.box(-5, 0, 7, 17, COWBOY_ROLL, 4, { round: 3.5, lift: true });
	p.oval(15, 0, headSize, headSize, head, 5, { lift: true });
	if (outfit === 1) p.oval(13, 0, 17, 17, SANTA_FUR, 4, { lift: true });
	return p.list;
}

// ================================================================ weapons

const STEEL = charRamp(196, 202, 212);
const DARK_STEEL = charRamp(88, 92, 102);
const GUNMETAL = charRamp(62, 64, 72);
const WOOD = charRamp(142, 96, 54);
const LIGHT_WOOD = charRamp(196, 156, 100);
const GRIP = charRamp(64, 44, 32);
const GOLD = charRamp(224, 180, 66);
const ORANGE = charRamp(214, 110, 36);
const RED_TANK = charRamp(170, 40, 36);
const BOWSTRING = charRamp(214, 206, 180);

/**
 * The weapon visuals, one per row of the weapons sheet, lying along +f and centred: the back end (the handle, the
 * grip, the stock) at -len/2. `len` is the drawn length along the aim: for melee the blade from 14 u to the weapon's
 * reach (MELEE_REACH: "the original's reach was the weapon sprite", so the sprite keeps that length), for guns the
 * length survivorView.ts has always drawn them at.
 */
export function weaponParts(visual, len) {
	const p = new Parts();
	const a = -len / 2;
	const b = len / 2;
	switch (visual) {
		case "dagger":
			p.box(a + 4, 0, 8, 4, GRIP, 0, { round: 1.5 });
			p.box(a + 9, 0, 2.5, 10, DARK_STEEL, 1, { flat: true });
			p.box((a + 10 + b) / 2, 0, b - a - 10, 4.5, STEEL, 0, { round: 2, dome: 0.5 });
			break;
		case "blade":
			p.box(a + 5, 0, 10, 4, GRIP, 0, { round: 1.5 });
			p.box(a + 10.5, 0, 2.5, 10, DARK_STEEL, 1, { flat: true });
			p.box((a + 12 + b) / 2, 0, b - a - 12, 4.5, STEEL, 0, { round: 2, dome: 0.5 });
			break;
		case "goldBlade":
			p.box(a + 5, 0, 10, 4, GRIP, 0, { round: 1.5 });
			p.box(a + 10.5, 0, 2.5, 10, GOLD, 1, { flat: true });
			p.box((a + 12 + b) / 2, 0, b - a - 12, 4.5, GOLD, 0, { round: 2, dome: 0.5 });
			break;
		case "axe":
		case "stoneAxe":
		case "goldAxe": {
			const headRamp = visual === "stoneAxe" ? charRamp(128, 124, 116) : visual === "goldAxe" ? GOLD : STEEL;
			p.box(0, 0, len, 4.5, WOOD, 0, { round: 2 });
			p.box(b - 5, 4, 9, 13, headRamp, 1, { round: 2, lift: true });
			break;
		}
		case "bat":
			p.box(a + 6, 0, 12, 4.5, GRIP, 0, { round: 2 });
			p.box((a + 10 + b) / 2, 0, b - a - 10, 7.5, LIGHT_WOOD, 0, { round: 3.5, dome: 0.8 });
			break;
		case "club":
			p.box(0, 0, len, 5.5, WOOD, 0, { round: 2.5 });
			p.box(a + 5, 0, 10, 6, GRIP, 1, { round: 2 });
			break;
		case "crowbar":
			p.box(0, 0, len, 4.5, charRamp(150, 40, 36), 0, { round: 2 });
			p.box(b - 2, 3, 6, 4.5, charRamp(150, 40, 36), 0, { tilt: 1.1, round: 2 });
			break;
		case "golf":
			p.box(0, 0, len, 3.5, DARK_STEEL, 0, { round: 1.5 });
			p.box(a + 5, 0, 10, 5, GRIP, 1, { round: 2 });
			p.box(b - 2, 3, 7, 6, STEEL, 1, { round: 2 });
			break;
		case "saw":
			p.box(a + 5, 0, 10, 6, WOOD, 0, { round: 2 });
			p.box((a + 9 + b) / 2, 1, b - a - 9, 9, STEEL, 0, { round: 1, dome: 0.4 });
			break;
		case "chainsaw":
			p.box(a + 8, 0, 16, 12, ORANGE, 1, { round: 3, lift: true });
			p.box((a + 14 + b) / 2, 0, b - a - 14, 7, DARK_STEEL, 0, { round: 3.5, dome: 0.4 });
			break;
		case "pistol":
			p.box(a + 4, 0, 8, 5, GRIP, 0, { round: 1 });
			p.box(1, 0, len - 4, 6, GUNMETAL, 1, { round: 1, dome: 0.6 });
			break;
		case "rifle":
			p.box(a + 7, 0, 14, 7, WOOD, 0, { round: 2 });
			p.box(0, 0, len * 0.42, 7, GUNMETAL, 1, { round: 1 });
			p.box((b - len * 0.1 + b) / 2 - len * 0.12, 0, len * 0.46, 4, GUNMETAL, 0, { round: 1 });
			break;
		case "shotgun":
			p.box(a + 7, 0, 14, 7, WOOD, 0, { round: 2 });
			p.box(-1, 0, len * 0.3, 7, GUNMETAL, 1, { round: 1 });
			p.box(len * 0.2, 0, len * 0.55, 5.5, GUNMETAL, 0, { round: 1 });
			p.box(len * 0.18, 0, 9, 7.5, WOOD, 1, { round: 2 });
			break;
		case "mg":
			p.box(a + 6, 0, 12, 8, GUNMETAL, 0, { round: 2 });
			p.box(-2, 0, len * 0.4, 10, GUNMETAL, 1, { round: 2 });
			p.box(len * 0.28, 0, len * 0.44, 4.5, DARK_STEEL, 0, { round: 1 });
			p.box(-3, 6, 8, 6, charRamp(96, 100, 62), 2, { round: 1, lift: true });
			break;
		case "sniper":
			p.box(a + 8, 0, 16, 7, charRamp(76, 82, 62), 0, { round: 2 });
			p.box(-2, 0, len * 0.34, 6, GUNMETAL, 1, { round: 1 });
			p.box(len * 0.25, 0, len * 0.5, 3.5, GUNMETAL, 0, { round: 1 });
			p.box(-1, 0, 16, 4, DARK_STEEL, 2, { round: 2, lift: true });
			break;
		case "bow":
			// held across the aim: the limbs curve back to the string
			p.limb(0, -3, -3, -20, 4.5, WOOD, 1);
			p.limb(0, 3, -3, 20, 4.5, WOOD, 1);
			p.limb(-5, -18, -5, 18, 1.8, BOWSTRING, 0, { flat: true });
			p.box(0, 0, 5, 7, GRIP, 2, { round: 2 });
			break;
		case "crossbow":
			p.box(-6, 0, 22, 6, WOOD, 0, { round: 2 });
			p.limb(5, 0, 1, -18, 4, DARK_STEEL, 1);
			p.limb(5, 0, 1, 18, 4, DARK_STEEL, 1);
			p.limb(0, -17, 0, 17, 1.8, BOWSTRING, 0, { flat: true });
			break;
		case "flamer":
			p.box(a + 8, 0, 16, 10, RED_TANK, 1, { round: 4, lift: true });
			p.box(4, 0, len * 0.6, 5, DARK_STEEL, 0, { round: 2 });
			break;
		default:
			// the stun gun and anything new: a compact gun
			p.box(a + 6, 0, 12, 7, charRamp(210, 190, 60), 1, { round: 2 });
			p.box(4, 0, len * 0.55, 5, GUNMETAL, 0, { round: 1 });
			break;
	}
	return p.list;
}

// ================================================================ zombies

const ZOMBIE_SHOES = charRamp(56, 54, 50);
const ZOMBIE_HAIR = charRamp(50, 44, 36);
/**
 * the victims' blood on a zombie's mouth, hands and shirt: a survivor's red, dried darker (LEG-02: a survivor bleeds a
 * bright red, the horde a dark brownish one; this is what they did, not what they bleed)
 */
const BLOOD = charRamp(128, 22, 26);
const ACID = rampOf(PALETTE.acid);
const BOIL = charRamp(238, 176, 72);
const BONE = charRamp(212, 206, 186);

/**
 * Each type keeps the body colour it always had (COLORS.zombie1..5): the SKIN is that colour -- head and arms, the
 * parts that read first -- so the hue that tells a spitter from a walker never moved; what is left of their clothes
 * is the same hue, darker and dirtier, torn to show the skin (grime, ART-10).
 */
function zombieStyle(skin) {
	const cloth = mixc(scalec(skin, 0.52), [88, 86, 80], 0.38);
	return {
		skin: rampOf(skin),
		head: rampOf(mixc(skin, [214, 212, 184], 0.32)),
		cloth: rampOf(cloth),
		torn: rampOf(scalec(cloth, 0.7)),
	};
}
const ZOMBIE_STYLE = {
	1: zombieStyle(PALETTE.zombie1),
	2: zombieStyle(PALETTE.zombie2),
	3: zombieStyle(PALETTE.zombie3),
	4: zombieStyle(PALETTE.zombie4),
	5: zombieStyle(PALETTE.zombie5),
};

/** the radius each type is baked at (shared/data/zombies.ts `radius`); the runtime scales from it */
export const ZOMBIE_RADIUS = { 1: 16, 2: 16, 3: 17, 4: 17, 5: 16 };

/**
 * A zombie of type `kind` (1 walker, 2 spitter, 3 exploder, 4 charger, 5 jumper), each with a silhouette of its own
 * (ART-10). `step` -1..1 is the stride (the shoulders lurch with it), `windup` 0..1 the spitter swelling to spit,
 * `air` the jumper in flight, `rush` the charger charging.
 */
export function zombieParts(kind, step, windup = 0, air = false, rush = false) {
	const p = new Parts();
	const z = ZOMBIE_STYLE[kind] ?? ZOMBIE_STYLE[1];
	const lurch = step * 0.1;
	if (kind === 2) {
		// ---- spitter: hunched, arms hanging, a head too big for it and the acid sac swelling under the jaw
		const k = Math.max(0, Math.min(1, windup));
		for (const side of SIDES) {
			p.box(step * STRIDE * side, side * 6.5, 9, 7, ZOMBIE_SHOES, 0, { round: 3, dome: 0.5 });
			p.limb(0, side * 11, -10 - step * side * 2, side * 15, 6.5, z.skin, 1);
		}
		p.box(-1, 0, 15, 26, z.cloth, 2, { round: 7, dome: 0.85, tilt: lurch, main: true });
		p.box(-5, -6, 5, 6, z.torn, 3, { round: 1, flat: true, detail: true });
		// the sac bulges out ahead of the head: the green glow is what says "spitter" across the street
		p.oval(13 - 2 * k, 0, 12 + 6 * k, 14 + 7 * k, ACID, 6, { glow: true, lift: true });
		p.oval(1 - 6 * k, 0, 18, 18, z.head, 5, { lift: true, ring: true });
		p.oval(-3 - 6 * k, -3, 6, 7, ZOMBIE_HAIR, 6, { detail: true });
		p.oval(20 - 2 * k, 3, 4, 4, ACID, 7, { glow: true, detail: true });
		return p.list;
	}
	if (kind === 3) {
		// ---- exploder: a bloated round belly of bare skin, stubs for arms, boils about to burst
		for (const side of SIDES) {
			p.box(step * 5 * side, side * 9, 9, 8, ZOMBIE_SHOES, 0, { round: 3, dome: 0.5 });
			p.limb(3, side * 14, 9 - step * side, side * 18, 7.5, z.skin, 1);
		}
		p.oval(0, 0, 30, 33, z.skin, 2, { tilt: lurch * 0.4, main: true });
		p.box(-10, 0, 8, 27, z.torn, 3, { round: 4, dome: 0.6 });
		p.oval(-2, -8, 8, 8, BOIL, 4, { glow: true, detail: true });
		p.oval(4, 8, 7, 7, BOIL, 4, { glow: true, detail: true });
		p.oval(-6, 6, 5, 5, BOIL, 4, { glow: true, detail: true });
		p.oval(13, 0, 13, 13, z.head, 5, { lift: true, ring: true });
		p.box(18, 0, 3, 5, BLOOD, 6, { flat: true, detail: true });
		return p.list;
	}
	if (kind === 4) {
		// ---- charger: shoulders like a door, in the rags of a jersey; the head low and forward between them,
		// heavy fists hanging at its sides -- swung back when it charges
		const lean = rush ? 4 : 0;
		const s = rush ? 1.4 : 1;
		for (const side of SIDES) {
			p.box(step * 7 * s * side - lean, side * 8, 10, 8, ZOMBIE_SHOES, 0, { round: 3, dome: 0.5 });
			const hf = rush ? -12 + step * side * 2 : 5 - step * side * 3;
			const hl = side * (rush ? 19 : 20);
			p.limb(0, side * 15, hf, hl, 8.5, z.skin, 3, { dome: 0.8 });
			p.oval(hf + (rush ? -1 : 1), hl, 10, 10, z.skin, 3, { dome: 0.8 });
			p.box(hf + (rush ? -3 : 4), hl, 3, 7, BLOOD, 4, { flat: true, detail: true });
		}
		p.box(lean * 0.5, 0, 18, 34, z.cloth, 2, { round: 8, dome: 0.85, tilt: lurch * 0.6, main: true });
		for (const side of SIDES) p.oval(lean * 0.5 - 1, side * 9, 13, 12, z.skin, 3, { dome: 0.9 });
		p.box(-5 + lean * 0.5, 0, 3.5, 22, z.torn, 4, { flat: true, tilt: lurch * 0.6 });
		p.oval(11 + lean, 0, 14, 14, z.head, 5, { lift: true, ring: true });
		p.box(16.5 + lean, 0, 3, 5, BLOOD, 6, { flat: true, detail: true });
		return p.list;
	}
	if (kind === 5) {
		// ---- jumper: crouched on long splayed legs; arms down in front, reaching out only in the air
		for (const side of SIDES) {
			const kf = air ? -22 : -14 + step * side * 3;
			const kl = side * (air ? 8 : 14);
			p.limb(-3, side * 6, kf, kl, 7, z.cloth, 0);
			p.box(kf - 3, kl + side * 1, 8, 6.5, ZOMBIE_SHOES, 0, { round: 2, tilt: side * 0.4 });
			if (air) p.limb(3, side * 8, 21, side * 7, 6, z.skin, 1);
			else p.limb(2, side * 9, 13, side * 12, 6, z.skin, 1);
		}
		p.box(1, 0, 15, 22, z.cloth, 2, { round: 7, dome: 0.85, tilt: lurch, main: true });
		// the ribs through what is left of the shirt
		for (const side of SIDES) p.box(0, side * 6, 11, 2.2, BONE, 3, { flat: true, tilt: lurch });
		p.oval(-3, -2, 5, 5, BLOOD, 3, { flat: true, detail: true });
		p.oval(9, 0, 15, 15, z.head, 5, { lift: true, ring: true });
		p.box(14.5, 0, 3, 5, BLOOD, 6, { flat: true, detail: true });
		return p.list;
	}
	// ---- walker: arms straight ahead (the zombie's silhouette, P3), a torn shirt, bloody hands and mouth
	// the arms leave the shoulders' outer edge and reach past the head, which hangs forward between them
	for (const side of SIDES) {
		const sway = step * side;
		p.box(step * 7 * side, side * 7, 9, 7, ZOMBIE_SHOES, 0, { round: 3, dome: 0.5 });
		p.limb(1, side * 11.5, 27 - sway * 3, side * (10.5 + lurch * 6), 6.5, z.skin, 3, { dome: 0.7 });
		p.box(29 - sway * 3, side * 10.5, 4, 6.5, BLOOD, 4, { flat: true, detail: true });
	}
	p.box(-1, 0, 15, 29, z.cloth, 2, { round: 7, dome: 0.85, tilt: lurch, main: true });
	p.box(-3, 8, 7, 6, z.skin, 3, { round: 2, flat: true, detail: true });
	p.oval(2, -7, 6, 6, BLOOD, 3, { flat: true, detail: true });
	p.oval(5, 0, 16, 15, z.head, 5, { lift: true, ring: true });
	p.oval(1.5, -2.5, 6, 7, ZOMBIE_HAIR, 6, { detail: true });
	p.box(12, 0, 3, 6, BLOOD, 6, { flat: true, detail: true });
	return p.list;
}

// ---------------------------------------------------------------- the walkers were people (ART-18)

let looksModule;
/** src/client/view/zombieLooks.ts through the Luau shims: the people the walker was, the table the client draws from */
export function walkerLooks() {
	if (looksModule === undefined) {
		const { SRC, require } = installShims();
		looksModule = require(join(SRC, "client/view/zombieLooks.ts"));
	}
	return looksModule;
}

/**
 * What each ex-person wears BESIDES the colours the shared table holds (cloth, skin, head, hair: the flat reserve draws
 * those too). Seen from above a walker is its head, its two reaching arms and a strip of back and shoulders, so that is
 * where the clothes go: the sleeves on the arms, a mark on the back, the hair on the head.
 *   sleeve  how far down the arm the sleeve reaches (0..1; 0 = a short stub, a T-shirt's); `sleeveInk` its colour
 *   band    a ring on the sleeve in `trim` (a reflective band); `trim` the second cloth: bands, straps, prints, grease
 *   mark    what is on the back: a function of the part list, drawn over the torso and under the head
 *   torn    where the shirt is torn open to the skin, [f, l], or none (a uniform is not torn)
 *   wound   where the blood is, [f, l] -- moderate: one spot, the bitten hand and the mouth (no gore)
 */
const WALKER_DRESS = {
	"office worker": {
		sleeve: 0.6,
		trim: [92, 86, 80],
		mark: (p, trim) => {
			for (const side of SIDES) p.box(-5.6, side * 4.6, 5, 2.6, trim, 3, { flat: true, detail: true });
		},
		torn: [-4, 9],
		wound: [2, -8],
	},
	nurse: {
		sleeve: 0.18,
		trim: [170, 180, 170],
		mark: (p, trim) => {
			p.box(-6, 0, 2.6, 5, trim, 3, { flat: true, detail: true });
		},
		wound: [-3, 9],
	},
	"police officer": {
		sleeve: 0.4,
		trim: [138, 144, 150],
		mark: (p, trim) => {
			p.box(-6, 0, 3, 17, trim, 3, { flat: true, detail: true });
		},
		wound: [3, -8],
		shoes: [30, 30, 34],
	},
	firefighter: {
		sleeve: 0.78,
		band: 0.55,
		trim: [186, 182, 90],
		mark: (p, trim) => {
			p.box(-5, 0, 2.6, 19, trim, 3, { flat: true, detail: true });
		},
		wound: [-4, -9],
		shoes: [84, 64, 46],
	},
	cook: {
		sleeve: 0.3,
		trim: [176, 166, 140],
		mark: (p, trim) => {
			p.limb(-3.4, -7.5, -7.6, 7.5, 2.4, trim, 3, { flat: true, detail: true });
			p.limb(-3.4, 7.5, -7.6, -7.5, 2.4, trim, 3, { flat: true, detail: true });
		},
		torn: [-3, -9],
		wound: [2, 9],
	},
	hoodie: {
		sleeve: 0.82,
		trim: [134, 124, 112],
		mark: (p, trim) => {
			p.oval(-5.2, 0, 5.4, 11, trim, 3, { dome: 0.8 });
		},
		wound: [-4, 9],
	},
	mechanic: {
		sleeve: 0.5,
		trim: [48, 44, 40],
		mark: (p, trim) => {
			p.oval(-5.4, 6, 4.4, 4.4, trim, 3, { flat: true, detail: true });
			p.box(-6.8, -3, 2.4, 9, trim, 3, { flat: true, detail: true });
		},
		wound: [2, -8],
	},
	"t-shirt": {
		sleeve: 0.2,
		trim: [196, 176, 154],
		mark: (p, trim) => {
			p.box(-5.4, 0, 3.4, 8, trim, 3, { flat: true, detail: true });
		},
		torn: [-3, 9],
		wound: [1, -9],
	},
};

/**
 * Walker number `look` (the table's order) at stride `step`: the plain walker's silhouette, cell by cell -- the same
 * torso, head and reaching arms in the same places -- dressed as the person it was. Every part sits inside what the plain
 * walker covers (a sleeve is the arm itself recoloured, a mark lies on the torso, hair on the head or on the back of the
 * torso), so the masks of the plain walker (zombiesFill / zombiesRim) are every look's masks; tools/test-world-art.mjs
 * checks it texel by texel at every heading.
 */
export function walkerParts(look, step) {
	const L = walkerLooks().WALKER_LOOK_TABLE[look];
	if (L.outfit !== undefined) return outfitWalkerParts(L, look, step);
	const p = new Parts();
	const dress = WALKER_DRESS[L.name];
	const skin = rampOf(L.skin);
	const head = rampOf(L.head);
	const cloth = rampOf(L.cloth);
	const trim = rampOf(dress.trim);
	const hair = rampOf(L.hair);
	const shoes = dress.shoes === undefined ? ZOMBIE_SHOES : charRamp(...dress.shoes);
	const lurch = step * 0.1;
	for (const side of SIDES) {
		const sway = step * side;
		const f1 = 27 - sway * 3;
		const l1 = side * (10.5 + lurch * 6);
		p.box(step * 7 * side, side * 7, 9, 7, shoes, 0, { round: 3, dome: 0.5 });
		p.limb(1, side * 11.5, f1, l1, 6.5, skin, 3, { dome: 0.7 });
		// the sleeve is the arm itself, recoloured as far down as it goes; a band on it is the same arm again
		const along = t => [1 + (f1 - 1) * t, side * 11.5 + (l1 - side * 11.5) * t];
		const stub = along(dress.sleeve);
		p.limb(1, side * 11.5, stub[0], stub[1], 6.5, cloth, 3, { dome: 0.7 });
		if (dress.band !== undefined) {
			const a = along(dress.band - 0.14);
			const b = along(dress.band);
			p.limb(a[0], a[1], b[0], b[1], 6.5, trim, 3, { dome: 0.7 });
		}
		p.box(29 - sway * 3, side * 10.5, 4, 6.5, BLOOD, 4, { flat: true, detail: true });
	}
	p.box(-1, 0, 15, 29, cloth, 2, { round: 7, dome: 0.85, tilt: lurch, main: true });
	if (dress.torn !== undefined)
		p.box(dress.torn[0], dress.torn[1], 7, 6, skin, 3, { round: 2, flat: true, detail: true });
	dress.mark(p, trim);
	p.oval(dress.wound[0], dress.wound[1], 6, 6, BLOOD, 3, { flat: true, detail: true });
	// a head of long or tied-up hair has it behind, on the shoulders, under the head
	const H = walkerLooks().Hair;
	if (L.cut === H.Long) p.box(-5, 0, 6, 11, hair, 4, { round: 2.6, dome: 0.8 });
	p.oval(5, 0, 16, 15, head, 5, { lift: true, ring: true });
	if (L.cut === H.Crop) p.oval(3.2, 0, 11.5, 12.5, hair, 6, { dome: 0.9 });
	else if (L.cut === H.Cover) p.oval(3.6, 0, 12.5, 13.5, hair, 6, { dome: 0.95 });
	else if (L.cut === H.Long) p.oval(2.2, 0, 12.5, 13, hair, 6, { dome: 0.9 });
	else if (L.cut === H.Bun) {
		p.oval(3.2, 0, 11, 12, hair, 6, { dome: 0.9 });
		p.oval(-2.4, 0, 5.6, 5.6, hair, 7, { dome: 1 });
	} else {
		for (const side of SIDES) p.oval(1, side * 4.8, 4, 3.2, hair, 6, { detail: true });
	}
	p.box(12, 0, 3, 6, BLOOD, 6, { flat: true, detail: true });
	return p.list;
}

// ---------------------------------------------------------------- the Wardrobe, zombified (ART-22)

/** grime, what days of lying in the street do to any colour */
const GRIME = [92, 90, 70];
/** the brightest channel a zombie's clothes keep: white on a survivor is dirty beige on the dead (LEG-03) */
const DIRTY_MAX = 168;
/** and the brightest a blue keeps */
const NAVY_MAX = 74;

/**
 * A survivor's colour as the dead wear it: mixed with grime, a blue darkened to navy (a faint one to weathered grey:
 * bright blue is the survivor's, ART-18) and nothing left near white. Greens, reds, yellows and browns keep their hue,
 * so the outfit still reads.
 */
export function zombify(c) {
	let [r, g, b] = mixc(c, GRIME, 0.22);
	const mx = Math.max(r, g, b);
	const d = mx - Math.min(r, g, b);
	if (d > 0 && mx > 0 && d / mx > 0.1) {
		const h = ((mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
		// a faint teal (a gas mask's lens) counts too: the ramp's dark shade leans blue
		const strong = d / mx > 0.3;
		if (h <= 285 && (h >= 175 || (h >= 150 && !strong))) {
			if (strong) {
				// a strong blue (a uniform, denim) goes to a dark navy, too dim to be taken for the survivor's
				const k = Math.min(1, NAVY_MAX / mx);
				[r, g, b] = [r * k, g * k, b * k];
			} else {
				const lum = 0.3 * r + 0.59 * g + 0.11 * b;
				[r, g, b] = [lum, lum * 1.01, lum * 0.93];
			}
		}
	}
	const k = Math.min(1, DIRTY_MAX / Math.max(r, g, b));
	return [Math.round(r * k), Math.round(g * k), Math.round(b * k)];
}

const dirtied = new Map();
const dirtyRamp = ramp => {
	let out = dirtied.get(ramp);
	if (out === undefined) dirtied.set(ramp, (out = rampOf(zombify(ramp.base))));
	return out;
};

/** what an outfit wears on the chest and shoulders (Santa and the cowboy are drawn inline for the survivors) */
function wornBody(p, outfit) {
	if (outfit === 1) {
		// the fur collar and the black belt with its buckle: the sack stays behind (no zombie carries one)
		p.box(5, 0, 4, 22, SANTA_FUR, 3, { round: 2, dome: 0.8 });
		p.box(-2, 0, 3, 28, ELF_BELT, 4, { flat: true });
		p.box(-2, 0, 3.5, 4, BADGE, 5, { round: 1, flat: true, detail: true });
	} else if (outfit === 3) {
		cowboyVest(p);
	} else {
		MORE[outfit].body(p);
	}
}

/** how far down the arm each outfit's sleeve goes (0..1): a tee's stub to a protective suit's whole arm */
const ZOMBIE_SLEEVES = {
	1: 0.74, // Santa
	3: 0.52, // Cowboy, rolled up
	4: 0.8, // Firefighter
	5: 0.45, // Police officer
	6: 0.28, // Medic
	7: 0.52, // Mechanic
	8: 0.62, // Soldier
	9: 0.85, // Hazmat
	10: 0.74, // Hunter
	11: 0.25, // Builder
	12: 0.6, // Chef
	13: 0.76, // Biker
	14: 0.8, // Scientist
	15: 0.25, // Farmer
	16: 0.62, // Lumberjack
	17: 0.45, // Mail carrier
	18: 0.5, // Prisoner
	19: 0.76, // Pilot
	20: 0.7, // Wanderer
	21: 0.8, // Veteran
	22: 0.7, // Elf
	23: 0.76, // Holiday sweater
};
/** where the hat ends up on the walker's head, along the heading: pushed back, so the rotting face shows ahead */
const HAT_F = 0.5;
/** the widest a hat stays on the dead: the walker's head is 16 x 15 */
const HAT_MAX = 15.5;
/** radians the hat sits askew */
const HAT_ASKEW = 0.22;

/**
 * A Wardrobe outfit (shared/data/cosmetics.ts OutfitLook) on a walker: the plain walker's silhouette -- arms reaching,
 * no backpack, the grey-green skin, bloodied hands and mouth -- in the outfit's own clothes and hat, the survivor's own
 * shapes dirtied (`zombify`), one sleeve ripped, the hat knocked back and askew. `L` is its row of the looks table
 * (cloth: the torso and the sleeves), `look` picks which side is torn.
 */
function outfitWalkerParts(L, look, step) {
	const o = L.outfit;
	const wear = OUTFIT[o];
	const p = new Parts();
	const skin = rampOf(L.skin);
	const head = rampOf(L.head);
	const cloth = rampOf(L.cloth);
	const lurch = step * 0.1;
	const torn = look % 2 === 0 ? -1 : 1;
	for (const side of SIDES) {
		const sway = step * side;
		const f1 = 27 - sway * 3;
		const l1 = side * (10.5 + lurch * 6);
		p.box(step * 7 * side, side * 7, 9, 7, dirtyRamp(wear.boots), 0, { round: 3, dome: 0.5 });
		p.limb(1, side * 11.5, f1, l1, 6.5, skin, 6, { dome: 0.7 });
		const along = t => [1 + (f1 - 1) * t, side * 11.5 + (l1 - side * 11.5) * t];
		const reach = ZOMBIE_SLEEVES[o] * (side === torn ? 0.45 : 1);
		const stub = along(reach);
		p.limb(1, side * 11.5, stub[0], stub[1], 6.5, cloth, 6, { dome: 0.7 });
		if (wear.cuff !== undefined && side !== torn) {
			const a = along(reach - 0.14);
			p.limb(a[0], a[1], stub[0], stub[1], 6.5, dirtyRamp(wear.cuff), 6, { dome: 0.7 });
		}
		p.box(29 - sway * 3, side * 10.5, 4, 6.5, BLOOD, 7, { flat: true, detail: true });
	}
	p.box(-1, 0, 15, 29, cloth, 2, { round: 7, dome: 0.85, tilt: lurch, main: true });
	// what it wears in front; what it carried on the back stays behind (P3: no zombie carries a pack)
	const worn = new Parts();
	wornBody(worn, o);
	for (const part of worn.list) {
		if (part.f > -9) p.list.push({ ...part, f: part.f - 1, ramp: dirtyRamp(part.ramp) });
	}
	p.box(-4, -torn * 9, 7, 6, skin, 5, { round: 2, flat: true, detail: true });
	p.oval(2, torn * 8, 6, 6, BLOOD, 5, { flat: true, detail: true });
	// the head, then the hat: the survivor's own, shrunk to fit, pushed back and askew
	p.oval(5, 0, 16, 15, head, 8, { lift: true, ring: true });
	const hat = new Parts();
	if (o === 1) santaHead(hat);
	else if (o === 3) cowboyHead(hat);
	else MORE[o].head(hat);
	const k = Math.min(0.85, HAT_MAX / Math.max(...hat.list.map(q => q.w)));
	const tilt = HAT_ASKEW * torn;
	const c = Math.cos(tilt);
	const s = Math.sin(tilt);
	for (const part of hat.list) {
		const df = (part.f - 1) * k;
		const dl = part.l * k;
		p.list.push({
			...part,
			f: HAT_F + df * c - dl * s,
			l: torn + df * s + dl * c,
			w: part.w * k,
			h: part.h * k,
			round: part.round * k,
			tilt: part.tilt + tilt,
			ramp: part.ramp === SKIN ? head : dirtyRamp(part.ramp),
		});
	}
	p.box(12, 0, 3, 6, BLOOD, 14, { flat: true, detail: true });
	return p.list;
}

// ================================================================ pets

const dog = (coat, head, muzzle, ears, paws, scale, slim) => ({
	coat: charRamp(...coat),
	head: charRamp(...head),
	muzzle: charRamp(...muzzle),
	ears: charRamp(...ears),
	paws: charRamp(...paws),
	scale,
	slim,
});
/** PetLook 4..6 (shared/data/cosmetics.ts) */
const DOGS = {
	4: dog([204, 148, 86], [208, 154, 92], [234, 198, 146], [150, 98, 54], [176, 122, 66], 1, 0.95),
	// a wolf-grey darker than the pigeon's slate, so the two greys of the catalogue never read as one
	5: dog([88, 92, 102], [96, 100, 110], [240, 240, 238], [76, 80, 90], [156, 158, 162], 1.24, 1.15),
	6: dog([44, 38, 38], [48, 42, 42], [182, 110, 52], [30, 26, 26], [162, 96, 46], 1, 0.82),
};
const MALAMUTE_WHITE = charRamp(240, 240, 238);

/** a dog trotting (`swing` -1..1: diagonal pairs of paws together) or standing (`wag` -1..1 of the tail) */
export function dogParts(pet, swing, wag) {
	const p = new Parts();
	const d = DOGS[pet] ?? DOGS[4];
	const s = d.scale;
	const w = d.slim;
	const sw = swing * 4;
	// the legs splay a little out of the body's outline: from above, four paws are what says "dog", not "loaf"
	for (const side of SIDES) {
		p.box((10 + sw * side) * s, side * 8 * w * s, 6.5 * s, 5 * s, d.paws, 0, { round: 2 });
		p.box((-10 - sw * side) * s, side * 8 * w * s, 6.5 * s, 5 * s, d.paws, 0, { round: 2 });
	}
	if (pet === 6) p.box(-15 * s, 0, 5 * s, 3.5 * s, d.coat, 0, { round: 1, tilt: wag * 0.3 });
	else if (pet === 4) p.limb(-12 * s, 0, -20 * s, (1 + wag * 4) * s, 4.5 * s, d.coat, 0);
	p.oval(0, 0, 27 * s, 12.5 * w * s, d.coat, 1, { main: true });
	for (const side of SIDES) p.box(13 * s, side * 5.5 * s, 7 * s, 4.5 * s, d.ears, 2, { tilt: side * -0.7, round: 1 });
	p.box(20 * s, 0, 7 * s, 5.5 * s, d.muzzle, 2, { round: 2 });
	p.box(23.5 * s, 0, 2 * s, 3 * s, charRamp(28, 22, 22), 3, { detail: true, flat: true });
	p.oval(14 * s, 0, 12 * s, 12 * s, d.head, 3, { lift: true, ring: true });
	if (pet === 5) {
		// the white mask down the face, and the bushy tail curled up over the back
		p.oval(17.5 * s, 0, 5.5 * s, 6 * s, MALAMUTE_WHITE, 4, { detail: true });
		p.oval(-10 * s, (2 + wag * 2) * s, 10 * s, 10 * s, MALAMUTE_WHITE, 4, { lift: true });
	} else if (pet === 6) {
		for (const side of SIDES)
			p.oval(16.5 * s, side * 3 * s, 3 * s, 3 * s, d.muzzle, 4, { detail: true, flat: true });
	}
	return p.list;
}

const bird = (body, head, wing, tip, tail, beak, scale, soars) => ({
	body: charRamp(...body),
	head: charRamp(...head),
	wing: charRamp(...wing),
	tip: charRamp(...tip),
	tail: charRamp(...tail),
	beak: charRamp(...beak),
	scale,
	soars,
});
/** PetLook 1..3 */
const BIRDS = {
	1: bird([134, 140, 154], [100, 106, 122], [150, 156, 170], [58, 60, 68], [92, 96, 108], [56, 56, 60], 1, false),
	2: bird(
		[240, 240, 238],
		[250, 250, 250],
		[232, 232, 228],
		[186, 186, 194],
		[222, 222, 220],
		[232, 150, 140],
		1,
		false,
	),
	3: bird([104, 66, 36], [198, 160, 84], [116, 74, 40], [46, 30, 18], [90, 58, 32], [238, 198, 66], 1.35, true),
};

/** a bird with its wings spread `open` 0..1 (0: a landed pigeon, wings folded along its back) */
export function birdParts(pet, open) {
	const p = new Parts();
	const b = BIRDS[pet] ?? BIRDS[1];
	const s = b.scale;
	if (open > 0.02) {
		// a little shorter than the flat drawing's 24: the outline texel goes round the tip too
		const reach = 22 * open * s;
		const half = 4.5 * s;
		for (const side of SIDES) {
			p.box(-1 * s, side * (half + reach / 2), 10 * s, reach + 2, b.wing, 0, { round: 3 * s, dome: 0.6 });
			if (reach > 9)
				p.box(-3 * s, side * (half + reach - 3.5 * s), 7 * s, 7 * s, b.tip, 1, { round: 2, flat: true });
		}
	}
	p.box(-9 * s, 0, 8 * s, (b.soars ? 11 : 7) * s, b.tail, 0, { round: 2 * s, dome: 0.5 });
	p.oval(0, 0, 15 * s, 10 * s, b.body, 2, { main: true });
	if (open <= 0.02) {
		for (const side of SIDES) p.box(-2.5 * s, side * 3 * s, 10 * s, 3.5 * s, b.wing, 3, { round: 1.5, dome: 0.5 });
		for (const side of SIDES) p.box(-6 * s, side * 3 * s, 2.5 * s, 3.5 * s, b.tip, 4, { flat: true, detail: true });
	}
	p.oval(8 * s, 0, 7.5 * s, 7.5 * s, b.head, 5, { lift: true });
	p.box(12.5 * s, 0, 4 * s, (b.soars ? 3.5 : 2.5) * s, b.beak, 6, { detail: true, round: 1 });
	return p.list;
}
