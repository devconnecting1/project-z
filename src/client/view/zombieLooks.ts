/*
 * The walkers were people (docs/DESIGN_RULES.md ART-18).
 *
 * Every walker used to be the same green body in the same torn shirt, so a horde read as a stamp. The walker is the
 * commonest zombie, and it is what is left of a townsperson: so it now comes in WALKER_LOOKS "ex-people" -- an office
 * worker, a nurse, a police officer, a firefighter, a cook, a hoodie, a mechanic, a T-shirt -- each with its own
 * clothes, hair and skin tone, always the grey-green skin that marks the enemy (LEG-03, ART-10), never the survivor's
 * blue and never white (a survivor is the blue one; a white shirt would read as a friend and vanish on the concrete).
 *
 * Which look a zombie has comes from its ID, here, on the client, and nowhere else: the id is the server's, the same on
 * every client, and the hash is integer arithmetic only (every step under 2^53, so it is the same number in Luau and in
 * Node, like the trees' `treeHash`), so one zombie is one person on every screen, in the lobby's flight and in the
 * catalog. Nothing of this is on the wire and nothing of it is in the server: a look is a way to DRAW a walker, never a
 * thing it is -- it has the walker's hitbox, speed and drops. Next to the look an id picks a tone (a slight shade of the
 * whole sprite) and a size (+-SIZE_JITTER), so that two people in the same clothes still do not stand in a row of
 * copies.
 *
 * The survivors' Wardrobe walks too (ART-22): OUTFIT_SHARE of the walkers wear one of its outfits, zombified -- the same
 * walker silhouette and grey-green skin, no backpack, so a zombie firefighter is never taken for a friend (P3, LEG-03).
 *
 * The table below is read by both sides: tools/character-model.mjs bakes the `zombiesB` sheet from it (through the
 * generator's shims, like charSheets.ts), and client/view/humanoidView.ts draws the flat reserve from it (no asset id:
 * ART-01 -- the same shirt, hair and skin in Frames, so the variety exists before the textures are approved). Only
 * `humanoidView.drawZombie` and `charArt.drawZombieArt` use it at run time; nothing here allocates.
 */
import { OutfitLook } from "shared/data/cosmetics";
import { isChristmas } from "shared/data/theme";
import { WALKER_PEOPLE } from "./charSheets";

/** a colour as the generator and the flat drawing both read it: [r, g, b], 0..255 */
export type Rgb = readonly [number, number, number];

/** how a look's hair is cut (the generator draws the shapes; the flat drawing only needs to know if there is any) */
export const Hair = {
	/** none: a bald head, or one with a few grey tufts above the ears */
	Bald: 0,
	/** short all over */
	Crop: 1,
	/** a cap, a helmet or a hood: the head's top is the cloth's colour */
	Cover: 2,
	/** long, falling over the back of the shoulders */
	Long: 3,
	/** tied up in a bun */
	Bun: 4,
} as const;

export interface WalkerLook {
	/** what the person was (the sheet's catalogue, the docs and the tests read it; the game never does) */
	name: string;
	/** arms and hands: the walker's grey-green, a shade paler, ashier or sootier (never far from COLORS.zombie1) */
	skin: Rgb;
	/** the head, the palest part */
	head: Rgb;
	/** what is left of the shirt on the back and the shoulders: the person's colour, dirtied */
	cloth: Rgb;
	/** hair, or the colour of the cap, helmet or hood */
	hair: Rgb;
	/** a Hair value */
	cut: number;
	/** a Wardrobe outfit zombified (OutfitLook, ART-22); absent on the eight ex-people */
	outfit?: number;
	/** an outfit of the season: its walkers only walk while the map is in its Christmas look (TEM-01, TEM-05) */
	christmas?: boolean;
}

/**
 * The ex-people, then the Wardrobe's outfits. The cloth is the colour the person wore, dirtied (mixed towards the walker's grime, so that
 * a horde stays one horde); no blue and no white among them, and none is the colour of another zombie TYPE's skin
 * (the spitter's lilac, the exploder's red-orange, the charger's ochre, the jumper's teal): the type has to read at a
 * glance, and these are only people (tools/test-world-art.mjs §10g measures all of it).
 */
export const WALKER_LOOK_TABLE: ReadonlyArray<WalkerLook> = [
	{
		name: "office worker",
		skin: [108, 142, 100],
		head: [140, 166, 124],
		cloth: [146, 130, 110],
		hair: [72, 54, 42],
		cut: Hair.Crop,
	},
	{
		name: "nurse",
		skin: [116, 156, 104],
		head: [146, 174, 130],
		cloth: [138, 150, 138],
		hair: [100, 120, 110],
		cut: Hair.Cover,
	},
	{
		name: "police officer",
		skin: [94, 132, 88],
		head: [128, 156, 112],
		cloth: [62, 64, 60],
		hair: [116, 88, 62],
		cut: Hair.Crop,
	},
	{
		name: "firefighter",
		skin: [96, 130, 82],
		head: [130, 154, 110],
		cloth: [122, 94, 66],
		hair: [104, 82, 60],
		cut: Hair.Cover,
	},
	{
		name: "cook",
		skin: [114, 152, 98],
		head: [146, 170, 128],
		cloth: [132, 110, 98],
		hair: [142, 94, 54],
		cut: Hair.Bun,
	},
	{
		name: "hoodie",
		skin: [106, 140, 98],
		head: [138, 162, 122],
		cloth: [120, 110, 100],
		hair: [132, 122, 110],
		cut: Hair.Cover,
	},
	{
		name: "mechanic",
		skin: [98, 134, 84],
		head: [130, 154, 110],
		cloth: [96, 98, 74],
		hair: [138, 134, 126],
		cut: Hair.Bald,
	},
	{
		name: "t-shirt",
		skin: [112, 148, 104],
		head: [144, 168, 128],
		cloth: [164, 110, 124],
		hair: [176, 150, 98],
		cut: Hair.Long,
	},
	// the Wardrobe's outfits on the dead (ART-22): the survivor's own clothes and hat, dirtied (tools/character-model.mjs
	// `zombify`); `cloth` is the torso and the sleeves, `hair` the hat (or the hair) -- both what the flat reserve draws
	{
		name: "Santa skin",
		outfit: OutfitLook.Santa,
		christmas: true,
		skin: [108, 142, 100],
		head: [140, 166, 124],
		cloth: [150, 36, 52],
		hair: [150, 36, 52],
		cut: Hair.Cover,
	},
	{
		name: "Cowboy skin",
		outfit: OutfitLook.Cowboy,
		skin: [116, 156, 104],
		head: [146, 174, 130],
		cloth: [166, 156, 136],
		hair: [167, 131, 81],
		cut: Hair.Cover,
	},
	{
		name: "Firefighter skin",
		outfit: OutfitLook.Firefighter,
		skin: [94, 132, 88],
		head: [128, 156, 112],
		cloth: [120, 86, 58],
		hair: [168, 166, 157],
		cut: Hair.Cover,
	},
	{
		name: "Police officer skin",
		outfit: OutfitLook.Police,
		skin: [96, 130, 82],
		head: [130, 154, 110],
		cloth: [46, 54, 74],
		hair: [44, 50, 72],
		cut: Hair.Cover,
	},
	{
		name: "Medic skin",
		outfit: OutfitLook.Medic,
		skin: [114, 152, 98],
		head: [146, 170, 128],
		cloth: [168, 105, 130],
		hair: [168, 119, 136],
		cut: Hair.Cover,
	},
	{
		name: "Mechanic skin",
		outfit: OutfitLook.Mechanic,
		skin: [106, 140, 98],
		head: [138, 162, 122],
		cloth: [168, 164, 128],
		hair: [44, 52, 72],
		cut: Hair.Cover,
	},
	{
		name: "Soldier skin",
		outfit: OutfitLook.Soldier,
		skin: [98, 134, 84],
		head: [130, 154, 110],
		cloth: [140, 143, 132],
		hair: [120, 124, 114],
		cut: Hair.Cover,
	},
	{
		name: "Hazmat skin",
		outfit: OutfitLook.Hazmat,
		skin: [112, 148, 104],
		head: [144, 168, 128],
		cloth: [166, 160, 54],
		hair: [168, 148, 50],
		cut: Hair.Cover,
	},
	{
		name: "Hunter skin",
		outfit: OutfitLook.Hunter,
		skin: [108, 142, 100],
		head: [140, 166, 124],
		cloth: [104, 102, 72],
		hair: [168, 101, 41],
		cut: Hair.Cover,
	},
	{
		name: "Builder skin",
		outfit: OutfitLook.Builder,
		skin: [116, 156, 104],
		head: [146, 174, 130],
		cloth: [115, 117, 117],
		hair: [168, 142, 41],
		cut: Hair.Cover,
	},
	{
		name: "Chef skin",
		outfit: OutfitLook.Chef,
		skin: [94, 132, 88],
		head: [128, 156, 112],
		cloth: [168, 166, 158],
		hair: [168, 168, 161],
		cut: Hair.Cover,
	},
	{
		name: "Biker skin",
		outfit: OutfitLook.Biker,
		skin: [96, 130, 82],
		head: [130, 154, 110],
		cloth: [55, 53, 51],
		hair: [168, 166, 157],
		cut: Hair.Cover,
	},
	{
		name: "Scientist skin",
		outfit: OutfitLook.Scientist,
		skin: [114, 152, 98],
		head: [146, 170, 128],
		cloth: [166, 168, 166],
		hair: [69, 56, 45],
		cut: Hair.Crop,
	},
	{
		name: "Farmer skin",
		outfit: OutfitLook.Farmer,
		skin: [106, 140, 98],
		head: [138, 162, 122],
		cloth: [168, 165, 153],
		hair: [168, 147, 89],
		cut: Hair.Cover,
	},
	{
		name: "Lumberjack skin",
		outfit: OutfitLook.Lumberjack,
		skin: [98, 134, 84],
		head: [130, 154, 110],
		cloth: [146, 140, 30],
		hair: [168, 130, 53],
		cut: Hair.Cover,
	},
	{
		name: "Mail carrier skin",
		outfit: OutfitLook.MailCarrier,
		skin: [112, 148, 104],
		head: [144, 168, 128],
		cloth: [160, 161, 149],
		hair: [40, 50, 72],
		cut: Hair.Cover,
	},
	{
		name: "Prisoner skin",
		outfit: OutfitLook.Prisoner,
		skin: [108, 142, 100],
		head: [140, 166, 124],
		cloth: [168, 104, 44],
		hair: [95, 82, 65],
		cut: Hair.Crop,
	},
	{
		name: "Pilot skin",
		outfit: OutfitLook.Pilot,
		skin: [116, 156, 104],
		head: [146, 174, 130],
		cloth: [108, 79, 51],
		hair: [92, 70, 47],
		cut: Hair.Cover,
	},
	{
		name: "Wanderer skin",
		outfit: OutfitLook.Wanderer,
		skin: [94, 132, 88],
		head: [128, 156, 112],
		cloth: [168, 159, 136],
		hair: [168, 159, 136],
		cut: Hair.Cover,
	},
	{
		name: "Veteran skin",
		outfit: OutfitLook.Veteran,
		skin: [96, 130, 82],
		head: [130, 154, 110],
		cloth: [40, 48, 70],
		hair: [61, 63, 62],
		cut: Hair.Cover,
	},
	{
		name: "Elf skin",
		outfit: OutfitLook.Elf,
		christmas: true,
		skin: [114, 152, 98],
		head: [146, 170, 128],
		cloth: [44, 117, 76],
		hair: [37, 96, 64],
		cut: Hair.Cover,
	},
	{
		name: "Holiday sweater skin",
		outfit: OutfitLook.HolidaySweater,
		christmas: true,
		skin: [106, 140, 98],
		head: [138, 162, 122],
		cloth: [148, 40, 56],
		hair: [51, 107, 67],
		cut: Hair.Cover,
	},
];

// ---------------------------------------------------------------- who is who

/** a prime under 2^26: the square of anything below it stays under 2^53, exact in every double */
const P = 67108859;

/**
 * An exact 0..1 hash of a zombie's id and a salt: integer steps only (the trees' `treeHash`, shared/game/world.ts), the
 * same number on every platform. Non-linear on purpose: ids are counted 1, 2, 3 ..., and a linear hash of a counter is a
 * pattern again -- a horde of look 0, 1, 2, 3 ... in a row.
 */
function unit(id: number, salt: number): number {
	let s = (math.floor(math.abs(id)) * 7919 + salt * 104729 + 12345) % P;
	s = (s * s + 7) % P;
	s = (s * 48271 + 11) % P;
	s = (s * s + 13) % P;
	s = (s * 16807 + 17) % P;
	return s / P;
}

/** the share of walkers that wear a Wardrobe outfit (ART-22); the rest are the eight ex-people, most of a town */
export const OUTFIT_SHARE = 0.4;

/** the table's outfit rows: all of them, and the ones that walk all year */
const OUTFIT_ROWS: Array<number> = [];
const YEAR_ROUND_ROWS: Array<number> = [];
for (let i = WALKER_PEOPLE; i < WALKER_LOOK_TABLE.size(); i++) {
	OUTFIT_ROWS.push(i);
	if (WALKER_LOOK_TABLE[i].christmas !== true) YEAR_ROUND_ROWS.push(i);
}

/** which row of WALKER_LOOK_TABLE a zombie wears (0..WALKER_LOOKS - 1) */
export function lookOfZombie(id: number): number {
	if (unit(id, 6) < OUTFIT_SHARE) {
		const rows = isChristmas() ? OUTFIT_ROWS : YEAR_ROUND_ROWS;
		return rows[math.min(rows.size() - 1, math.floor(unit(id, 7) * rows.size()))];
	}
	return math.min(WALKER_PEOPLE - 1, math.floor(unit(id, 1) * WALKER_PEOPLE));
}

/** does this walker wear a Santa cap while the map theme is Christmas? (TEM-03: a share of them, by id, like its look) */
export function wearsXmasCap(id: number, share: number): boolean {
	return unit(id, 5) < share;
}

/** a walker's size is its type's radius times 1 +- this (a horde of copies is a stamp; 7% is a head's width at most) */
export const SIZE_JITTER = 0.07;

/** the factor a zombie's drawing is scaled by: 1 - SIZE_JITTER .. 1 + SIZE_JITTER */
export function sizeOfZombie(id: number): number {
	return 1 + (unit(id, 2) * 2 - 1) * SIZE_JITTER;
}

/** how many shades of tone there are */
export const TONES = 6;

/** which shade a zombie's drawing is tinted with (0..TONES - 1) */
export function toneOfZombie(id: number): number {
	return math.min(TONES - 1, math.floor(unit(id, 3) * TONES));
}

/**
 * The shades: ImageColor3 multiplies a texture, so a tone can only darken or tilt it; each channel stays at 0.94 or
 * above (the darkest tone loses a twentieth of the baked light and no more: a walker must stand out from every ground,
 * LEG-03, and the near-black outline is not tinted away), and the tilts are a few percent towards green (rot), red (dry,
 * dusty) and a grey (washed out), never towards blue. Tone 0 is white: the baked colour.
 */
export const TONE_TINTS: ReadonlyArray<Color3> = [
	new Color3(1, 1, 1),
	new Color3(0.97, 0.99, 0.95),
	new Color3(0.99, 0.97, 0.94),
	new Color3(0.96, 0.97, 0.96),
	new Color3(0.98, 0.98, 0.96),
	new Color3(0.95, 0.96, 0.95),
];

/**
 * How much the flat reserve darkens its colours with a tone (the Frames cannot be tinted like a texture): 0 for tone 0
 * to 5% for the last; a few values, so the blends it makes (drawKit.mix) are memoised and never new colours per frame.
 */
export const TONE_DARKEN: ReadonlyArray<number> = [0, 0.01, 0.02, 0.03, 0.04, 0.05];
