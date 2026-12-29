// The boss theme (DESIGN_RULES SND-09): the town's theme turned dark. A minor bending to Phrygian (B flat) and the
// tritone (E flat), 150 bpm, 32 bars (51.2 s) that loop. Galloping low strings and war drums from the first beat, the
// horns' falling motif, choir shouts and a high string line at the peak, then a short breath before it comes round.
import * as S from "./synth.mjs";

const BPM = 150, BEAT = 60 / BPM, BAR = BEAT * 4, BARS = 32;

const CH = {
	Am: { root: 45, choir: [57, 64, 69, 72] },
	Bb: { root: 46, choir: [58, 65, 70, 74] },
	F: { root: 41, choir: [57, 65, 69, 72] },
	E: { root: 40, choir: [56, 64, 68, 71] },
	Dm: { root: 50, choir: [57, 65, 69, 74] },
	Eb: { root: 51, choir: [58, 67, 70, 75] },
};
// a chord a bar, eight bars to a section
const PROG = [
	"Am", "Am", "Bb", "Bb", "Am", "Am", "F", "E",
	"Am", "Am", "Bb", "Bb", "Am", "Am", "F", "E",
	"Dm", "Dm", "Bb", "Bb", "Eb", "Eb", "E", "E",
	"Am", "Bb", "Am", "Bb", "F", "F", "E", "E",
];
/** the horns' motif over A: [bar, beat, beats, midi] */
const MOTIF = [
	[0, 0, 1.5, 69], [0, 1.5, 0.5, 70], [0, 2, 2, 69], [1, 0, 1, 76], [1, 1, 1, 74], [1, 2, 1, 72], [1, 3, 1, 71],
	[2, 0, 3, 74], [2, 3, 1, 77], [3, 0, 2, 76], [3, 2, 2, 70],
	[4, 0, 1.5, 69], [4, 1.5, 0.5, 70], [4, 2, 2, 69], [5, 0, 1, 76], [5, 1, 1, 79], [5, 2, 2, 81],
	[6, 0, 2, 77], [6, 2, 1, 76], [6, 3, 1, 72], [7, 0, 4, 71],
];
/** the peak, over D minor, B flat, E flat and E */
const PEAK = [
	[0, 0, 3, 74], [0, 3, 1, 76], [1, 0, 2, 77], [1, 2, 2, 81],
	[2, 0, 3, 82], [2, 3, 1, 81], [3, 0, 2, 77], [3, 2, 2, 74],
	[4, 0, 3, 75], [4, 3, 1, 79], [5, 0, 2, 82], [5, 2, 2, 87],
	[6, 0, 2, 83], [6, 2, 2, 80], [7, 0, 4, 76],
];

function compose({ add, rng, at, jit, vel }) {
	for (let bar = 0; bar < BARS; bar++) {
		const ch = CH[PROG[bar]];
		const sec = Math.floor(bar / 8); // 0 the charge, 1 the motif, 2 the peak, 3 the breath
		const low = ch.root;
		// the gallop: an eighth and two sixteenths on every beat
		for (let beat = 0; beat < 4; beat++) {
			for (const [off, len, accent] of [[0, 0.45, 1], [0.5, 0.22, 0.6], [0.75, 0.22, 0.75]]) {
				const g = (sec === 3 ? 0.4 : 0.64) * accent;
				const when = at(bar, beat + off) + jit(3);
				add("ost", when, S.ensemble(rng, low, BEAT * len * 0.8, { voices: 5, detune: 11, a: 0.006, d: 0.1, s: 0.3, r: 0.06, cut: 800, cutStart: 3600, cutTime: 0.05, spread: 0.45 }), { g: vel(g, 0.12), pan: -0.15, h: 0.18 });
				add("ost", when + 0.003, S.ensemble(rng, low + 12, BEAT * len * 0.75, { voices: 4, detune: 10, a: 0.006, d: 0.09, s: 0.25, r: 0.05, cut: 1200, cutStart: 5200, cutTime: 0.05, spread: 0.7 }), { g: vel(g * 0.7, 0.12), pan: 0.3, h: 0.2 });
				add("bass", when, S.bass(low - 12 < 33 ? low : low - 12, BEAT * len * 0.85, { cut: 380, grit: 0.55, d: 0.1, s: 0.5 }), { g: vel(0.34 * accent + 0.08, 0.1), h: 0.02 });
			}
		}
		// war drums
		for (let beat = 0; beat < 4; beat++) {
			if (sec === 3 && bar < 28) {
				if (beat % 2 === 0) add("drums", at(bar, beat) + jit(3), S.taiko(rng, 0.9, { low: 55, high: 125, tau: 0.3 }), { g: 0.56, h: 0.2, rm: 0.25 });
				continue;
			}
			add("drums", at(bar, beat) + jit(3), S.taiko(rng, beat === 0 ? 1 : 0.85, { low: 60, high: 140, tau: 0.22 }), { g: 0.56, h: 0.12, rm: 0.25 });
			if (beat % 2 === 1) add("drums", at(bar, beat) + jit(3), S.snare(rng, vel(0.95)), { g: 0.4, h: 0.3, rm: 0.2 });
			if (sec > 0) add("drums", at(bar, beat + 0.75) + jit(3), S.taiko(rng, 0.45, { low: 95, high: 190, tau: 0.1 }), { g: 0.34, pan: beat % 2 ? 0.45 : -0.45, rm: 0.3 });
		}
		if (bar % 8 === 7) for (let k = 0; k < 8; k++) add("drums", at(bar, 2 + k / 4) + jit(3), S.taiko(rng, 0.4 + k * 0.08, { low: 80, high: 170, tau: 0.14 }), { g: 0.46, pan: -0.5 + k / 7, rm: 0.3, h: 0.1 });
		if (bar % 8 === 0) {
			add("drums", at(bar), S.cymbal(rng, 2.6, 1), { g: 0.36, h: 0.3 });
			add("drums", at(bar), S.taiko(rng, 1, { low: 44, high: 95, tau: 0.6 }), { g: 0.55, h: 0.35 });
			// the brass blare that opens each section
			for (const m of [CH[PROG[bar]].root - 12, CH[PROG[bar]].root, CH[PROG[bar]].root + 7]) add("horn", at(bar), S.horn(rng, m, BAR * 0.8, { a: 0.05, r: 0.3, bright: 1.6 }), { g: 0.3, h: 0.4 });
		}
		// the choir holds the chord from the motif on, and shouts at the peak
		if (sec === 1 || sec === 3) for (const m of ch.choir.slice(0, 3)) add("choir", at(bar), S.choir(rng, m, BAR - 0.08, { a: sec === 1 ? 0.2 : 0.35, r: 0.4 }), { g: sec === 1 ? 0.12 : 0.15, h: 0.55 });
		if (sec === 2) {
			for (const m of ch.choir) {
				add("choir", at(bar), S.choir(rng, m, BEAT * 1.3, { a: 0.03, r: 0.25 }), { g: 0.22, h: 0.5 });
				add("choir", at(bar, 1.5), S.choir(rng, m, BEAT * 2.3, { a: 0.05, r: 0.3 }), { g: 0.2, h: 0.5 });
			}
		}
		// short horn stabs against the gallop while the motif is silent
		if (sec === 0) for (const beat of [1.5, 3.5]) for (const m of [ch.root + 12, ch.root + 19]) add("horn", at(bar, beat) + jit(5), S.horn(rng, m, BEAT * 0.35, { a: 0.02, r: 0.12, bright: 1.3 }), { g: vel(0.34), h: 0.3 });
		// the drone of the tritone under the breath
		if (sec === 3 && bar % 4 === 0) add("pad", at(bar), S.ensemble(rng, 39, BAR * 4 - 0.2, { voices: 5, detune: 16, a: 1.2, r: 0.8, cut: 600 }), { g: 0.2, h: 0.4 });
	}
	for (const [b, beat, beats, m] of MOTIF) {
		const when = at(8 + b, beat) + jit(6);
		add("horn", when, S.horn(rng, m - 12, beats * BEAT * 0.95, { a: 0.04, bright: 1.25 }), { g: vel(0.74, 0.08), h: 0.35 });
		add("horn", when + 0.006, S.horn(rng, m - 24, beats * BEAT * 0.95, { a: 0.05, bright: 0.8 }), { g: 0.34, h: 0.3 });
	}
	for (const [b, beat, beats, m] of PEAK) {
		const when = at(16 + b, beat) + jit(6);
		add("horn", when, S.horn(rng, m - 12, beats * BEAT * 0.96, { a: 0.05, bright: 1.35 }), { g: vel(0.7, 0.08), h: 0.35 });
		add("strings", when, S.ensemble(rng, m, beats * BEAT * 0.97, { voices: 7, detune: 14, a: 0.06, r: 0.25, cut: 6800, vib: 11, spread: 0.95 }), { g: 0.36, h: 0.4 });
	}
	// a bell tolls in the breath, and everything climbs back to the top
	add("bell", at(24), S.bell(57, { dur: 5 }), { g: 0.55, pan: -0.2, h: 0.5 });
	add("bell", at(28), S.bell(51, { dur: 4 }), { g: 0.42, pan: 0.2, h: 0.55 });
	add("fx", at(30), S.riser(rng, BAR * 2, 0.8), { g: 0.3, h: 0.35 });
	for (let k = 0; k < 16; k++) add("drums", at(31, k / 4) + jit(3), S.snare(rng, 0.25 + k * 0.045), { g: 0.34, h: 0.25, rm: 0.2 });
}

export const BOSS = {
	seed: 0x0b05_5000,
	bpm: BPM,
	bars: BARS,
	tail: 6,
	arc: [[0, -1], [8, -0.5], [16, 0.5], [23, 0.5], [24, -3], [30, -2], [32, -0.5]],
	compose,
};
