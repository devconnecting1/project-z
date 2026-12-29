// The horde's theme (DESIGN_RULES SND-09), in two layers of one length: the low one (bass, low strings, war drums, a
// dark pad) plays when a fight starts; the high one (snare, running strings, horns, choir) comes in over it when the
// crowd closes in or the survivor is hurt. A minor, 128 bpm, 24 bars (45 s) that loop.
import * as S from "./synth.mjs";

const BPM = 128, BEAT = 60 / BPM, BAR = BEAT * 4, BARS = 24;

const CH = {
	Am: { root: 45, tones: [57, 60, 64, 69] },
	F: { root: 41, tones: [57, 60, 65, 69] },
	G: { root: 43, tones: [55, 59, 62, 67] },
	Dm: { root: 50, tones: [57, 62, 65, 69] },
	E: { root: 40, tones: [56, 59, 64, 68] },
};
const PROG = ["Am", "Am", "F", "G", "Am", "Am", "Dm", "E"];
/** the horns' line, one eight-bar phrase: [bar, beat, beats, midi] */
const LEAD = [
	[0, 0, 1.5, 69], [0, 1.5, 0.5, 72], [0, 2, 2, 76], [1, 0, 1, 74], [1, 1, 1, 72], [1, 2, 2, 69],
	[2, 0, 1.5, 72], [2, 1.5, 0.5, 74], [2, 2, 2, 77], [3, 0, 2, 74], [3, 2, 1, 71], [3, 3, 1, 74],
	[4, 0, 1.5, 76], [4, 1.5, 0.5, 79], [4, 2, 2, 81], [5, 0, 1, 79], [5, 1, 1, 76], [5, 2, 2, 72],
	[6, 0, 1.5, 77], [6, 1.5, 0.5, 76], [6, 2, 1, 74], [6, 3, 1, 69], [7, 0, 2, 71], [7, 2, 2, 76],
];

function compose({ add, rng, at, jit, vel }) {
	for (let bar = 0; bar < BARS; bar++) {
		const ch = CH[PROG[bar % 8]];
		const sec = Math.floor(bar / 8);
		// low: the run for your life, in eighths, with an octave hop off the beat
		const steps = [0, 0, 12, 0, 0, 12, 7, 12];
		for (let k = 0; k < 8; k++) {
			const when = at(bar, k / 2) + jit(3);
			const accent = k % 2 === 0 ? 1 : 0.7;
			add("ost", when, S.ensemble(rng, ch.root + steps[k], BEAT * 0.36, { voices: 5, detune: 10, a: 0.006, d: 0.11, s: 0.3, r: 0.07, cut: 900, cutStart: 3400, cutTime: 0.06, spread: 0.55 }), { g: vel(0.55 * accent, 0.12), h: 0.18 });
			add("bass", when, S.bass(ch.root - 12 < 31 ? ch.root : ch.root - 12, BEAT * 0.42, { cut: 360, grit: 0.45, d: 0.12, s: 0.5 }), { g: vel(0.38 * accent + 0.06, 0.1), h: 0.02 });
		}
		for (const m of ch.tones.slice(0, 3)) add("pad", at(bar), S.ensemble(rng, m - 12, BAR - 0.05, { voices: 4, detune: 12, a: 0.12, r: 0.3, cut: 1000 }), { g: 0.14, h: 0.35 });
		// low: the drums
		for (let beat = 0; beat < 4; beat++) {
			if (sec > 0 || beat % 2 === 0) add("drums", at(bar, beat) + jit(3), S.taiko(rng, beat === 0 ? 1 : 0.8, { low: 60, high: 135, tau: 0.22 }), { g: 0.56, h: 0.12, rm: 0.25 });
			add("drums", at(bar, beat + 0.5) + jit(3), S.taiko(rng, 0.35, { low: 100, high: 200, tau: 0.08 }), { g: 0.34, pan: beat % 2 ? 0.4 : -0.4, rm: 0.3 });
			for (const off of [0.25, 0.75]) add("shaker", at(bar, beat + off) + jit(4), S.shaker(rng, vel(0.7, 0.5)), { g: 0.3, pan: 0.35, h: 0.1 });
		}
		if (bar % 8 === 7) for (let k = 0; k < 4; k++) add("drums", at(bar, 2 + k / 2) + jit(3), S.taiko(rng, 0.5 + k * 0.15, { low: 75, high: 165, tau: 0.16 }), { g: 0.5, pan: -0.4 + k * 0.27, rm: 0.3 });

		// high: the backbeat, the running strings, a crash at each phrase
		add("snare", at(bar, 1) + jit(3), S.snare(rng, vel(0.9)), { g: 0.36, h: 0.3, rm: 0.2 });
		add("snare", at(bar, 3) + jit(3), S.snare(rng, vel(1)), { g: 0.38, h: 0.3, rm: 0.2 });
		if (bar % 8 === 7) for (const beat of [3.5, 3.75]) add("snare", at(bar, beat) + jit(3), S.snare(rng, 0.8), { g: 0.34, h: 0.25 });
		if (bar % 8 === 0) add("cymbal", at(bar), S.cymbal(rng, 2.4, 1), { g: 0.3, h: 0.3 });
		for (let k = 0; k < 16; k++) {
			const m = ch.tones[[0, 1, 2, 3, 2, 1, 2, 1][k % 8]] + 12;
			add("arp", at(bar, k / 4) + jit(3), S.ensemble(rng, m, BEAT / 4 * 0.75, { voices: 3, detune: 9, a: 0.005, d: 0.06, s: 0.2, r: 0.05, cut: 1500, cutStart: 6000, cutTime: 0.04, spread: 0.8 }), { g: vel(k % 4 === 0 ? 0.3 : 0.2, 0.15), h: 0.22 });
		}
		if (sec === 2) for (const m of ch.tones.slice(1)) add("choir", at(bar), S.choir(rng, m, BAR - 0.08, { a: 0.1, r: 0.35 }), { g: 0.15, h: 0.5 });
	}
	for (const phrase of [1, 2]) {
		for (const [b, beat, beats, m] of LEAD) {
			const when = at(phrase * 8 + b, beat) + jit(6);
			add("horn", when, S.horn(rng, m - 12, beats * BEAT * 0.93, { a: 0.035, r: 0.2, bright: 1.2 }), { g: vel(0.6, 0.08), h: 0.32 });
			if (phrase === 2) add("strings", when, S.ensemble(rng, m, beats * BEAT * 0.95, { voices: 6, detune: 13, a: 0.05, r: 0.2, cut: 6400, vib: 10, spread: 0.95 }), { g: 0.3, h: 0.38 });
		}
	}
}

export const HORDE = {
	seed: 0x4081_de00,
	bpm: BPM,
	bars: BARS,
	tail: 6,
	layers: { high: ["snare", "cymbal", "arp", "horn", "strings", "choir"] },
	compose,
};
