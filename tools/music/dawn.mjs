// The dawn theme (DESIGN_RULES SND-09): played once when a night ends, unhurried and a little hopeful, before the
// town's daytime sounds come back. Harp, warm strings, a wooden flute that comes in later, a few notes of the music box.
// C major, 80 bpm, 24 bars (72 s).
import * as S from "./synth.mjs";

const BPM = 80, BEAT = 60 / BPM, BAR = BEAT * 4, BARS = 24;

const CH = {
	C: { bass: 36, notes: [60, 64, 67, 72] },
	G: { bass: 31, notes: [59, 62, 67, 71] },
	Am: { bass: 33, notes: [57, 60, 64, 69] },
	F: { bass: 29, notes: [57, 60, 65, 69] },
	Em: { bass: 28, notes: [59, 64, 67, 71] },
};
// two bars a chord
const PROG = ["C", "G", "Am", "F", "C", "Em", "F", "G", "Am", "F", "C", "G"];
/** the flute's song: [bar, beat, beats, midi] */
const SONG = [
	[0, 0, 2, 76], [0, 2, 1, 79], [0, 3, 1, 76], [1, 0, 3, 72], [2, 0, 1.5, 76], [2, 1.5, 0.5, 74], [2, 2, 2, 71], [3, 0, 4, 67],
	[4, 0, 2, 69], [4, 2, 2, 72], [5, 0, 3, 77], [5, 3, 1, 76], [6, 0, 2, 74], [6, 2, 1, 76], [6, 3, 1, 74], [7, 0, 4, 71],
];
/** the harp's eighths over a chord, by index into its notes (4 = the root an octave up) */
const ARP = [0, 1, 2, 3, 4, 3, 2, 1];

function compose({ add, rng, at, jit, vel }) {
	for (let c = 0; c < PROG.length; c++) {
		const ch = CH[PROG[c]];
		const bar = c * 2;
		const sec = Math.floor(bar / 8);
		for (const m of ch.notes.slice(0, 3)) add("pad", at(bar), S.ensemble(rng, m, BAR * 2 - 0.15, { voices: 5, detune: 11, a: 1, r: 1.3, cut: 1500 + sec * 300 }), { g: 0.14, h: 0.5 });
		add("bass", at(bar), S.bass(ch.bass + 12, BAR * 2 - 0.2, { a: 0.3, d: 2, s: 0.6, r: 0.6, cut: 240, grit: 0.2 }), { g: 0.2, h: 0.05 });
		for (let k = 0; k < 16; k++) {
			const i = ARP[k % 8];
			const m = i === 4 ? ch.notes[0] + 12 : ch.notes[i];
			if (sec === 0 && k % 8 === 7) continue;
			add("harp", at(bar, k / 2) + jit(10), S.pluck(rng, m, BEAT * 1.4, { bright: 0.5, decay: 1.8 }), { g: vel(k % 4 === 0 ? 0.5 : 0.34, 0.2), pan: -0.4 + (k % 8) * 0.1, h: 0.35 });
		}
		if (sec === 2) for (const m of ch.notes.slice(1)) add("strings", at(bar), S.ensemble(rng, m + 12, BAR * 2 - 0.2, { voices: 6, detune: 12, a: 1.2, r: 1.2, cut: 3000, spread: 0.95 }), { g: 0.09, h: 0.55 });
	}
	// the flute: the second and third sections
	for (const offset of [8, 16]) {
		for (const [b, beat, beats, m] of SONG) {
			const when = at(offset + b, beat) + jit(12);
			add("flute", when, S.flute(rng, m, beats * BEAT * 0.92), { g: vel(offset === 8 ? 0.34 : 0.36, 0.1), pan: 0.15, h: 0.45, ec: 0.15 });
		}
	}
	for (const [bar, beat, m] of [[3, 2, 91], [3, 2.5, 88], [3, 3, 84], [7, 2, 86], [7, 2.5, 83], [7, 3, 79], [23, 2, 91], [23, 2.5, 86], [23, 3, 83]]) {
		add("celesta", at(bar, beat) + jit(6), S.celesta(rng, m, { decay: 1.4 }), { g: vel(0.12, 0.2), pan: 0.35, h: 0.5, ec: 0.35 });
	}
	// a light step: a soft drum on the one and a shaker, from the second section
	for (let bar = 8; bar < BARS; bar++) {
		add("drums", at(bar, 0) + jit(5), S.taiko(rng, 0.45, { low: 58, high: 100, tau: 0.2 }), { g: 0.28, h: 0.2 });
		for (let k = 0; k < 8; k++) add("shaker", at(bar, k / 2) + jit(5), S.shaker(rng, vel(k % 2 === 0 ? 0.55 : 0.9, 0.3)), { g: 0.22, pan: 0.3, h: 0.15 });
	}
}

export const DAWN = {
	seed: 0x0da7_0000,
	bpm: BPM,
	bars: BARS,
	tail: 6,
	// under the ambience of the town, not over it
	lufs: -19,
	arc: [[0, -1.5], [8, 0], [16, 0.5], [23, 0], [24, -1.5]],
	compose,
};
