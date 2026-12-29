// "The Last Town", the title screen's theme (DESIGN_RULES SND-09): original, A minor, 100 bpm with a triplet feel,
// 32 bars (76.8 s) that loop. Quiet at first (harp, the music box, the church bell), then war drums and horns, a full
// climax and the embers. The sleigh bells are their own layer, played only while the town is drawn for Christmas.
// The owner picked it from a sample on 2026-12-28.
import * as S from "./synth.mjs";

const { SR, n, rngOf } = S;
const BPM = 100, BEAT = 60 / BPM, BAR = BEAT * 4, BARS = 32, LOOP = BARS * BAR;

const CH = {
	Am: { pad: [57, 64, 69, 72], choir: [64, 69, 72], ost: [57, 64, 69, 72, 69, 64], bass: 33 },
	F: { pad: [53, 60, 65, 69], choir: [65, 69, 72], ost: [53, 60, 65, 69, 65, 60], bass: 29 },
	C: { pad: [55, 60, 64, 72], choir: [64, 67, 72], ost: [55, 60, 64, 72, 64, 60], bass: 36 },
	G: { pad: [55, 59, 62, 71], choir: [62, 67, 71], ost: [55, 59, 62, 71, 62, 59], bass: 31 },
	Dm: { pad: [53, 57, 62, 69], choir: [62, 65, 69], ost: [53, 57, 62, 69, 62, 57], bass: 38 },
	Esus: { pad: [52, 57, 59, 64], choir: [64, 69, 71], ost: [52, 57, 59, 64, 59, 57], bass: 28 },
	E: { pad: [52, 56, 59, 64], choir: [64, 68, 71], ost: [52, 56, 59, 64, 59, 56], bass: 28 },
};
// one chord every two bars
const PROG = ["Am", "F", "C", "G", "Am", "F", "C", "G", "F", "G", "Am", "C", "Dm", "F", "Esus", "E"];

/** the theme of the town, 8 bars: [bar, beat, beats, midi] */
const THEME = [
	[0, 0, 1, 69], [0, 1, 2, 76], [0, 3, 1, 74], [1, 0, 2, 72], [1, 2, 0.667, 71], [1, 2.667, 1.333, 72],
	[2, 0, 1, 69], [2, 1, 2, 77], [2, 3, 1, 76], [3, 0, 3, 72], [3, 3, 1, 74],
	[4, 0, 1, 67], [4, 1, 2, 76], [4, 3, 1, 74], [5, 0, 1.333, 72], [5, 1.333, 0.667, 74], [5, 2, 2, 76],
	[6, 0, 1.333, 74], [6, 1.333, 0.667, 79], [6, 2, 2, 74], [7, 0, 2, 71], [7, 2, 1, 72], [7, 3, 1, 71],
];
/** the climax's answer over F, G, Am, C */
const HIGH = [
	[0, 0, 2, 72], [0, 2, 1, 77], [0, 3, 1, 81], [1, 0, 3, 79], [1, 3, 1, 77],
	[2, 0, 2, 74], [2, 2, 1, 79], [2, 3, 1, 83], [3, 0, 3, 81], [3, 3, 1, 79],
	[4, 0, 1.333, 76], [4, 1.333, 0.667, 81], [4, 2, 2, 84], [5, 0, 2, 83], [5, 2, 1, 81], [5, 3, 1, 79],
	[6, 0, 3, 79], [6, 3, 1, 76], [7, 0, 2, 74], [7, 2, 2, 76],
];
/** the celesta's snow motif, two bars per chord: [beat, midi] */
const SNOW = {
	Am: [[0, 76], [0.667, 81], [1.333, 83], [2, 84], [4, 83], [5.333, 81], [6.667, 76]],
	F: [[0, 72], [0.667, 77], [1.333, 79], [2, 81], [4, 79], [5.333, 77], [6.667, 72]],
	C: [[0, 79], [0.667, 84], [1.333, 86], [2, 88], [4, 86], [5.333, 84], [6.667, 79]],
	G: [[0, 79], [0.667, 83], [1.333, 84], [2, 86], [4, 84], [5.333, 83], [6.667, 79]],
	Dm: [[0, 77], [0.667, 81], [1.333, 84], [2, 86], [4, 84], [5.333, 81], [6.667, 77]],
	Esus: [[0, 76], [0.667, 81], [1.333, 83], [2, 88], [4, 83], [5.333, 81], [6.667, 76]],
	E: [[0, 76], [0.667, 80], [1.333, 83], [2, 88], [4, 83], [5.333, 80]],
};


/** the wind over the town, one loop long with its tail folded into its head; louder where the music is thin */
let windCache;
function windLoop() {
	if (windCache !== undefined) return windCache;
	const [wl, wr] = S.wind(rngOf(77), LOOP + 2);
	const L = n(LOOP), X = n(2);
	for (const w of [wl, wr]) for (let i = 0; i < X; i++) { const k = i / X; w[i] = w[i] * Math.sin((k * Math.PI) / 2) + w[L + i] * Math.cos((k * Math.PI) / 2); }
	const level = bar => { const pts = [[0, 1], [8, 0.55], [16, 0.25], [24, 0.8], [30, 1], [32, 1]]; let i = 0; while (i < pts.length - 2 && bar > pts[i + 1][0]) i++; const [a, va] = pts[i], [b, vb] = pts[i + 1]; return va + ((vb - va) * (bar - a)) / (b - a); };
	windCache = [wl.slice(0, L), wr.slice(0, L)];
	for (const w of windCache) for (let i = 0; i < L; i++) w[i] *= 0.05 * level(i / SR / BAR);
	return windCache;
}

function compose({ add, rng, at, jit, vel, t0 }) {
	for (let c = 0; c < PROG.length; c++) {
		const ch = CH[PROG[c]];
		const bar = c * 2;
		const sec = Math.floor(bar / 8); // 0 intro, 1 build, 2 climax, 3 ember
		// warm strings under everything
		const padGain = [0.15, 0.14, 0.15, 0.14][sec];
		const padCut = [1300, 2200, 3600, 1800][sec];
		ch.pad.forEach((m, i) => {
			add("pad", at(bar), S.ensemble(rng, m, BAR * 2 - 0.1, { voices: 6, detune: 12, a: sec === 0 ? 1.1 : 0.45, r: 1.1, cut: padCut, spread: 0.9 }), { g: padGain * (i === 0 ? 1.15 : 1), h: 0.45 });
		});
		// choir: from the second half of the build
		if (sec === 2 || sec === 3 || (sec === 1 && bar >= 12)) {
			const g = [0, 0.13, 0.17, 0.13][sec];
			for (const m of ch.choir) add("choir", at(bar), S.choir(rng, m, BAR * 2 - 0.2, { a: sec === 2 ? 0.25 : 0.8 }), { g, h: 0.6 });
			if (sec === 2) add("choir", at(bar), S.choir(rng, ch.choir[0] - 12, BAR * 2 - 0.2, { a: 0.3 }), { g: 0.14, h: 0.5 });
		}
		// bass
		if (sec === 0 || sec === 3) {
			add("bass", at(bar), S.bass(ch.bass + 12, BAR * 2 - 0.1, { a: 0.8, d: 3, s: 0.8, r: 0.5, cut: 190, grit: 0.25 }), { g: 0.3, h: 0.05 });
		} else if (sec === 1) {
			for (let b = 0; b < 8; b++) add("bass", at(bar, b), S.bass(ch.bass + 12, BEAT * 0.8, { cut: 300 }), { g: vel(b % 4 === 0 ? 0.44 : 0.34), h: 0.03 });
		} else {
			for (let b = 0; b < 8; b++) {
				add("bass", at(bar, b), S.bass(ch.bass + 12, BEAT * 0.55, { cut: 420, grit: 0.5 }), { g: vel(0.44), h: 0.02 });
				add("bass", at(bar, b + 0.667), S.bass(ch.bass + 12, BEAT * 0.25, { cut: 420, grit: 0.5 }), { g: vel(0.3), h: 0.02 });
				add("bass", at(bar, b), S.bass(ch.bass, BEAT * 0.9, { cut: 150, grit: 0.1 }), { g: 0.08, h: 0 });
			}
		}
	}

	// the triplet ostinato: harp at the edges, bowed short strings in the middle
	for (let bar = 0; bar < BARS; bar++) {
		const ch = CH[PROG[Math.floor(bar / 2)]];
		const sec = Math.floor(bar / 8);
		for (let k = 0; k < 12; k++) {
			const m = ch.ost[k % 6];
			const accent = [1, 0.55, 0.72][k % 3] * (k === 0 ? 1.15 : 1);
			const when = at(bar, k / 3) + jit(5);
			if (sec === 0 || sec === 3 || (sec === 1 && bar < 12)) {
				const g = sec === 0 ? 0.42 + 0.16 * Math.min(1, bar / 4) : sec === 1 ? 0.36 : 0.45;
				add("harp", when, S.pluck(rng, m + 12, BEAT * 0.9, { bright: 0.45 + 0.2 * accent, decay: 1.1 }), { g: vel(g * accent, 0.18), pan: -0.45 + 0.18 * (k % 6), h: 0.35, ec: 0.1 });
			}
			if (sec === 1 || sec === 2) {
				const g = sec === 1 ? 0.38 + 0.17 * ((bar - 8) / 8) : 0.62;
				add("ost", when, S.ensemble(rng, m, BEAT / 3 * 0.75, { voices: 4, detune: 9, a: 0.012, d: 0.12, s: 0.25, r: 0.09, cut: 1100, cutStart: 4600, cutTime: 0.07, spread: 0.5 }), { g: vel(g * accent, 0.14), pan: -0.25, h: 0.22 });
				if (sec === 2) add("ost", when + 0.004, S.ensemble(rng, m + 12, BEAT / 3 * 0.7, { voices: 3, detune: 10, a: 0.012, d: 0.1, s: 0.2, r: 0.08, cut: 1500, cutStart: 6500, cutTime: 0.06, spread: 0.7 }), { g: vel(0.36 * accent, 0.14), pan: 0.35, h: 0.25 });
			}
		}
	}

	// horns carry the theme; the strings answer above them in the climax
	for (const [b, beat, beats, m] of THEME) add("horn", at(8 + b, beat) + jit(8), S.horn(rng, m - 12, beats * BEAT * 0.96, { bright: 0.8 + (b >= 4 ? 0.15 : 0) }), { g: vel(0.5, 0.08), h: 0.4 });
	for (const [b, beat, beats, m] of HIGH) {
		const when = at(16 + b, beat) + jit(7);
		add("horn", when, S.horn(rng, m - 12, beats * BEAT * 0.97, { bright: 1.15 }), { g: vel(0.56, 0.08), h: 0.4 });
		add("strings", when, S.ensemble(rng, m, beats * BEAT * 0.98, { voices: 7, detune: 13, a: 0.09, r: 0.3, cut: 6200, vib: 9, spread: 0.95 }), { g: 0.34, h: 0.45 });
	}
	// low brass holds the harmony in the climax
	for (let c = 8; c < 12; c++) {
		const ch = CH[PROG[c]];
		for (const m of [ch.bass + 24, ch.bass + 31]) add("horn", at(c * 2), S.horn(rng, m, BAR * 2 - 0.3, { a: 0.18, bright: 0.55 }), { g: 0.22, h: 0.35 });
	}
	// an echo of the theme, far away, before the loop comes round
	for (const [b, beat, beats, m] of THEME.slice(0, 11)) add("horn", at(24 + b, beat), S.horn(rng, m - 12, beats * BEAT * 0.95, { a: 0.14, bright: 0.45 }), { g: 0.17, pan: 0.2, h: 0.8 });

	// the snow motif (the Christmas touch)
	for (const c of [0, 1, 2, 3, 12, 13, 14, 15]) {
		const name = PROG[c];
		for (const [beat, m] of SNOW[name]) add("celesta", at(c * 2, beat) + jit(4), S.celesta(rng, m, { decay: 1.5 }), { g: vel(c >= 12 ? 0.15 : 0.19, 0.12), pan: 0.28, h: 0.4, ec: 0.35 });
	}

	// the church bell: the loop's first beat, and the climax
	add("bell", at(0), S.bell(57, { dur: 6 }), { g: 0.62, pan: -0.15, h: 0.55 });
	add("bell", at(4), S.bell(57, { dur: 5 }), { g: 0.3, pan: 0.25, h: 0.7 });
	add("bell", at(16), S.bell(65, { dur: 6 }), { g: 0.6, pan: 0.15, h: 0.5 });
	add("drums", at(0), S.taiko(rng, 1, { low: 48, high: 95, tau: 0.8 }), { g: 0.6, h: 0.35 });

	// drums
	const drum = (bar, beat, v, o = {}, g = 0.6, send = {}) => add("drums", at(bar, beat) + jit(3), S.taiko(rng, v, o), { g, rm: 0.25, h: 0.12, ...send });
	const roll = (bar, fromBeat, count, v0, v1, g = 0.45) => {
		for (let k = 0; k < count; k++) drum(bar, fromBeat + k / 3, v0 + ((v1 - v0) * k) / Math.max(1, count - 1), { low: 70, high: 150, tau: 0.17 }, g, { pan: -0.3 + (0.6 * k) / count });
	};
	for (let bar = 4; bar < 8; bar++) { drum(bar, 0, 0.55, { tau: 0.4 }, 0.42); drum(bar, 0.667, 0.3, { tau: 0.2 }, 0.3); drum(bar, 2, 0.45, { tau: 0.35 }, 0.36); }
	roll(7, 2, 6, 0.3, 0.9);
	for (let bar = 8; bar < 16; bar++) {
		for (let b = 0; b < 4; b++) drum(bar, b, b === 0 ? 0.95 : 0.6, {}, 0.56);
		if (bar >= 12) { drum(bar, 1.667, 0.4, { low: 70, high: 140, tau: 0.16 }, 0.34); drum(bar, 3.667, 0.45, { low: 70, high: 140, tau: 0.16 }, 0.34); }
		if (bar === 15) roll(15, 1, 9, 0.4, 1, 0.55);
	}
	add("fx", at(15, 0), S.riser(rng, BAR, 0.5), { g: 0.22, h: 0.3 });
	for (let bar = 16; bar < 24; bar++) {
		for (let b = 0; b < 4; b++) {
			drum(bar, b, b % 2 === 0 ? 1 : 0.75, { low: 58, high: 135, tau: 0.3 }, 0.66);
			drum(bar, b + 0.667, 0.42, { low: 75, high: 150, tau: 0.14 }, 0.3, { pan: b % 2 ? 0.35 : -0.35 });
		}
		add("drums", at(bar, 1) + jit(3), S.snare(rng, vel(0.9)), { g: 0.34, h: 0.35, rm: 0.2 });
		add("drums", at(bar, 3) + jit(3), S.snare(rng, vel(1)), { g: 0.36, h: 0.35, rm: 0.2 });
		if (bar % 2 === 1) roll(bar, 3, 3, 0.5, 0.95, 0.42);
		if (bar % 4 === 0) add("drums", at(bar), S.cymbal(rng, 3.6, 1), { g: 0.34, h: 0.3 });
		for (let b = 0; b < 4; b++) { add("sleigh", at(bar, b) + jit(4), S.sleigh(rng, vel(0.8, 0.3)), { g: 0.7, pan: 0.45, h: 0.15 }); add("sleigh", at(bar, b + 0.667) + jit(4), S.sleigh(rng, vel(0.55, 0.3)), { g: 0.7, pan: 0.45, h: 0.15 }); }
	}
	add("drums", at(24), S.cymbal(rng, 4.5, 0.9), { g: 0.3, h: 0.5 });
	add("drums", at(24), S.taiko(rng, 1, { low: 50, high: 100, tau: 0.75 }), { g: 0.6, h: 0.4 });
	for (let bar = 4; bar < 8; bar++) for (let b = 0; b < 4; b++) add("sleigh", at(bar, b) + jit(5), S.sleigh(rng, vel(0.4, 0.3)), { g: 0.5, pan: 0.45, h: 0.3 });
	for (let bar = 24; bar < 32; bar++) for (const b of [1, 3]) add("sleigh", at(bar, b) + jit(5), S.sleigh(rng, vel(0.42, 0.3)), { g: 0.5, pan: 0.45, h: 0.35 });
	for (let bar = 25; bar < 28; bar++) drum(bar, 0, 0.55, { tau: 0.5 }, 0.42, { h: 0.3 });
	for (let bar = 28; bar < 31; bar++) { drum(bar, 0, 0.55, { tau: 0.4 }, 0.4); drum(bar, 0.667, 0.3, { tau: 0.2 }, 0.3); drum(bar, 2, 0.45, { tau: 0.35 }, 0.34); }
	roll(31, 1, 9, 0.2, 0.85, 0.45);
	add("fx", at(31, 0), S.riser(rng, BAR, 0.6), { g: 0.2, h: 0.4 });
	add("wind", t0, windLoop(), { h: 0.2 });
}

export const TITLE = {
	seed: 0x1a57_704e,
	bpm: BPM,
	bars: BARS,
	tail: 6,
	layers: { xmas: ["sleigh"] },
	// quiet at the start, full at the climax, settling again before it comes round (dB by bar)
	arc: [[0, -3.5], [4, -3], [8, -1.5], [16, 0], [24, -0.5], [25, -2.5], [32, -3.5]],
	compose,
};
