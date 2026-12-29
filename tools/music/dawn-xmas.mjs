// The Christmas waltz (DESIGN_RULES SND-09, TEM-01): an original tune for the town under snow, played at dawn in place
// of the dawn theme while the town is drawn for Christmas. The music box sings it
// over sleigh bells and plucked chords, the horns answer, and the last time round the strings and the choir carry it.
// A minor turning to C major, three in a bar, 150 bpm, 48 bars (57.6 s).
import * as S from "./synth.mjs";

const BPM = 150, BEAT = 60 / BPM, BARS = 48;

const CH = {
	Am: { bass: 45, notes: [57, 60, 64] },
	F: { bass: 41, notes: [57, 60, 65] },
	C: { bass: 36, notes: [55, 60, 64] },
	G: { bass: 43, notes: [55, 59, 62] },
	Dm: { bass: 38, notes: [57, 62, 65] },
	E: { bass: 40, notes: [56, 59, 64] },
};
const PROG = ["Am", "Am", "F", "F", "C", "C", "G", "G", "Dm", "Dm", "Am", "Am", "F", "G", "E", "Am"];
/** the tune, sixteen bars: [bar, beat, beats, midi] */
const TUNE = [
	[0, 0, 1, 76], [0, 1, 1, 81], [0, 2, 1, 83], [1, 0, 2, 84], [1, 2, 1, 83], [2, 0, 2, 81], [2, 2, 1, 77], [3, 0, 3, 81],
	[4, 0, 1, 79], [4, 1, 1, 84], [4, 2, 1, 86], [5, 0, 2, 88], [5, 2, 1, 86], [6, 0, 1, 84], [6, 1, 1, 83], [6, 2, 1, 79], [7, 0, 3, 83],
	[8, 0, 1, 86], [8, 1, 1, 84], [8, 2, 1, 81], [9, 0, 2, 77], [9, 2, 1, 81], [10, 0, 1, 84], [10, 1, 1, 83], [10, 2, 1, 81], [11, 0, 3, 76],
	[12, 0, 1, 81], [12, 1, 1, 84], [12, 2, 1, 89], [13, 0, 2, 86], [13, 2, 1, 83], [14, 0, 1, 80], [14, 1, 1, 83], [14, 2, 1, 86], [15, 0, 3, 81],
];

function compose({ add, rng, at, jit, vel }) {
	for (let bar = 0; bar < BARS; bar++) {
		const ch = CH[PROG[bar % 16]];
		const round = Math.floor(bar / 16);
		add("bass", at(bar, 0) + jit(4), S.bass(ch.bass, BEAT * 1.6, { cut: 300, grit: 0.3, d: 0.4, s: 0.4 }), { g: 0.36, h: 0.08 });
		for (const beat of [1, 2]) {
			for (const m of ch.notes) add("harp", at(bar, beat) + jit(8), S.pluck(rng, m + 12, BEAT * 0.6, { bright: 0.6, decay: 0.8 }), { g: vel(0.34, 0.2), pan: -0.3, h: 0.3 });
			if (round > 0) for (const m of ch.notes) add("ost", at(bar, beat) + jit(5), S.ensemble(rng, m, BEAT * 0.45, { voices: 3, detune: 9, a: 0.012, d: 0.1, s: 0.3, r: 0.1, cut: 1100, cutStart: 3800, cutTime: 0.07, spread: 0.7 }), { g: vel(0.12, 0.15), h: 0.3 });
		}
		for (const m of ch.notes) add("pad", at(bar), S.ensemble(rng, m, BEAT * 3 - 0.05, { voices: 4, detune: 10, a: 0.25, r: 0.4, cut: 1400 + round * 500 }), { g: 0.08, h: 0.45 });
		// the sleigh: louder on the one
		for (let beat = 0; beat < 3; beat++) {
			add("sleigh", at(bar, beat) + jit(5), S.sleigh(rng, vel(beat === 0 ? 0.85 : 0.45, 0.25)), { g: 0.55, pan: 0.4, h: 0.2 });
			if (round > 0) add("sleigh", at(bar, beat + 0.5) + jit(5), S.sleigh(rng, vel(0.25, 0.3)), { g: 0.5, pan: 0.45, h: 0.2 });
		}
		if (round > 0) add("drums", at(bar, 0) + jit(4), S.taiko(rng, round === 2 ? 0.8 : 0.55, { low: 55, high: 115, tau: 0.24 }), { g: 0.4, h: 0.25, rm: 0.2 });
		if (round === 2) for (const m of ch.notes) add("choir", at(bar), S.choir(rng, m, BEAT * 3 - 0.08, { a: 0.2, r: 0.4 }), { g: 0.11, h: 0.6 });
		// the horns lean into the change, the second time round
		if (round === 1 && bar % 2 === 0) add("horn", at(bar), S.horn(rng, ch.notes[1] - 12, BEAT * 5.5, { a: 0.2, bright: 0.7 }), { g: 0.26, pan: -0.2, h: 0.45 });
	}
	for (let round = 0; round < 3; round++) {
		for (const [b, beat, beats, m] of TUNE) {
			const when = at(round * 16 + b, beat) + jit(6);
			add("celesta", when, S.celesta(rng, m, { decay: 1.1 }), { g: vel(round === 2 ? 0.17 : 0.24, 0.12), pan: 0.15, h: 0.4, ec: 0.18 });
			if (round === 1) add("horn", when, S.horn(rng, m - 24, beats * BEAT * 0.9, { a: 0.06, bright: 0.8 }), { g: vel(0.3, 0.1), h: 0.4 });
			if (round === 2) add("strings", when, S.ensemble(rng, m - 12, beats * BEAT * 0.97, { voices: 7, detune: 12, a: 0.08, r: 0.25, cut: 5600, vib: 9, spread: 0.95 }), { g: 0.34, h: 0.45 });
		}
	}
	add("bell", at(0), S.bell(69, { dur: 4 }), { g: 0.24, pan: -0.3, h: 0.6 });
	add("bell", at(32), S.bell(69, { dur: 4 }), { g: 0.3, pan: 0.3, h: 0.6 });
}

export const DAWN_XMAS = {
	seed: 0x0250_1225,
	bpm: BPM,
	beats: 3,
	bars: BARS,
	tail: 6,
	arc: [[0, -1.5], [16, -0.5], [32, 0.5], [47, 0], [48, -1.5]],
	compose,
};
