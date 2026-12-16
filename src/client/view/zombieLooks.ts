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
 * The table below is read by both sides: tools/character-model.mjs bakes the `zombiesB` sheet from it (through the
 * generator's shims, like charSheets.ts), and client/view/humanoidView.ts draws the flat reserve from it (no asset id:
 * ART-01 -- the same shirt, hair and skin in Frames, so the variety exists before the textures are approved). Only
 * `humanoidView.drawZombie` and `charArt.drawZombieArt` use it at run time; nothing here allocates.
 */
import { WALKER_LOOKS } from "./charSheets";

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
}

/**
 * The ex-people. The cloth is the colour the person wore, dirtied (mixed towards the walker's grime, so that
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

/** which of the WALKER_LOOKS people a zombie was (0..WALKER_LOOKS - 1) */
export function lookOfZombie(id: number): number {
	return math.min(WALKER_LOOKS - 1, math.floor(unit(id, 1) * WALKER_LOOKS));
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
