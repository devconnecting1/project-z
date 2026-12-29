// The quiet night (DESIGN_RULES SND-09): the bed under the dark when nothing is chasing. A low drone, the wind, a far
// harp and a three-note call that comes and goes, one slow heartbeat of a drum. A minor, 60 bpm, 16 bars (64 s).
import * as S from "./synth.mjs";

const BPM = 60, BEAT = 60 / BPM, BAR = BEAT * 4, BARS = 16, LOOP = BARS * BAR;

const CHORDS = [
	{ drone: 33, pad: [57, 60, 64] },
	{ drone: 33, pad: [57, 60, 65] },
	{ drone: 29, pad: [53, 57, 64] },
	{ drone: 28, pad: [52, 56, 59] },
];
/** the call: [bar, beat, midi]; it never finishes the same way twice */
const CALL = [
	[1, 0, 76], [1, 1, 81], [1, 2.5, 83],
	[5, 0, 76], [5, 1, 81], [5, 2.5, 84],
	[9, 0, 76], [9, 1, 81],
	[13, 0, 83], [13, 1.5, 80], [13, 3, 76],
];
const HARP = [
	[0, 2, 57], [0, 3, 64], [2, 1, 60], [2, 2.5, 69], [3, 2, 64], [4, 2, 57], [4, 3, 65], [6, 1, 60], [6, 2.5, 72],
	[7, 2, 65], [8, 2, 53], [8, 3, 64], [10, 1, 57], [10, 2.5, 69], [11, 2, 64], [12, 2, 52], [12, 3, 59],
	[14, 1, 56], [14, 2.5, 64], [15, 2, 68],
];

function windLoop() {
	const [wl, wr] = S.wind(S.rngOf(31), LOOP + 3);
	const L = S.n(LOOP), X = S.n(3);
	for (const w of [wl, wr]) for (let i = 0; i < X; i++) {
		const k = i / X;
		w[i] = w[i] * Math.sin((k * Math.PI) / 2) + w[L + i] * Math.cos((k * Math.PI) / 2);
	}
	return [wl.slice(0, L), wr.slice(0, L)];
}

function compose({ add, rng, at, jit, vel, t0 }) {
	for (let c = 0; c < 4; c++) {
		const ch = CHORDS[c];
		const bar = c * 4;
		add("pad", at(bar), S.ensemble(rng, ch.drone, BAR * 4, { voices: 5, detune: 9, a: 2.5, r: 2.5, cut: 460 }), { g: 0.3, h: 0.3 });
		add("pad", at(bar), S.ensemble(rng, ch.drone + 7, BAR * 4, { voices: 4, detune: 8, a: 3.5, r: 2.5, cut: 420 }), { g: 0.22, h: 0.35 });
		add("bass", at(bar), S.bass(ch.drone, BAR * 4 - 0.5, { a: 2, d: 5, s: 0.8, r: 1.5, cut: 140, grit: 0.15 }), { g: 0.08, h: 0.05 });
		for (const m of ch.pad) add("strings", at(bar), S.ensemble(rng, m, BAR * 4 - 0.3, { voices: 5, detune: 11, a: 3, r: 2.5, cut: 1500 }), { g: 0.17, h: 0.65 });
		if (c === 1 || c === 3) for (const m of ch.pad) add("choir", at(bar + 1), S.choir(rng, m - 12, BAR * 2.5, { a: 2, r: 2 }), { g: 0.07, h: 0.7 });
	}
	for (let bar = 0; bar < BARS; bar += 2) {
		add("drums", at(bar, 0) + jit(8), S.taiko(rng, 0.6, { low: 46, high: 80, tau: 0.45 }), { g: 0.3, h: 0.5 });
		add("drums", at(bar, 0.6) + jit(8), S.taiko(rng, 0.4, { low: 46, high: 80, tau: 0.35 }), { g: 0.22, h: 0.5 });
	}
	for (const [bar, beat, m] of HARP) add("harp", at(bar, beat) + jit(20), S.pluck(rng, m + 12, BEAT * 2.5, { bright: 0.35, decay: 2.6 }), { g: vel(0.55, 0.2), pan: (rng() - 0.5) * 0.9, h: 0.55, ec: 0.25 });
	for (const [bar, beat, m] of CALL) add("celesta", at(bar, beat) + jit(10), S.celesta(rng, m, { decay: 2.2 }), { g: vel(0.22, 0.15), pan: 0.3, h: 0.7, ec: 0.4 });
	add("bell", at(12), S.bell(52, { dur: 8 }), { g: 0.2, pan: -0.35, h: 0.8 });
	const [wl, wr] = windLoop();
	add("wind", t0, [wl.map(v => v * 0.1), wr.map(v => v * 0.1)], { h: 0.2 });
}

export const NIGHT = {
	seed: 0x0915_7000,
	bpm: BPM,
	bars: BARS,
	tail: 9,
	// a bed, not a theme: under the sounds that warn of what is coming
	lufs: -20,
	compose,
};
