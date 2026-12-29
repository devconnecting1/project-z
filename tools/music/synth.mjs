// The soundtrack's instruments (tools/gen-music.mjs, DESIGN_RULES SND-09): every sound is computed here, with no
// sample, no library and no dependency. They play at SR (the studio renders at 44.1 kHz and resamples at the end).
export const SR = 44100;
export const TAU = Math.PI * 2;
export const n = sec => Math.max(1, Math.round(sec * SR));
export const hz = m => 440 * Math.pow(2, (m - 69) / 12);

export function rngOf(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function blep(t, dt) {
	if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
	if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
	return 0;
}

/** topology-preserving state variable filter, safe with a moving cutoff */
export class SVF {
	constructor() { this.a = 0; this.b = 0; this.set(1000, 0.7); }
	set(f, q) {
		this.g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR);
		this.k = 1 / q;
		this.a1 = 1 / (1 + this.g * (this.g + this.k));
		this.a2 = this.g * this.a1;
		this.a3 = this.g * this.a2;
	}
	step(x) {
		const v3 = x - this.b;
		const v1 = this.a1 * this.a + this.a2 * v3;
		const v2 = this.b + this.a2 * this.a + this.a3 * v3;
		this.a = 2 * v1 - this.a;
		this.b = 2 * v2 - this.b;
		this.lp = v2; this.bp = v1; this.hp = x - this.k * v1 - v2;
		return v2;
	}
}
export function filt(x, type, f, q = 0.707) {
	const s = new SVF(); s.set(f, q);
	const out = new Float64Array(x.length);
	for (let i = 0; i < x.length; i++) { s.step(x[i]); out[i] = s[type]; }
	return out;
}

const adsr = (t, dur, a, d, s, r) => {
	const at = v => (v < a ? Math.sin((v / a) * Math.PI / 2) : s + (1 - s) * Math.exp(-(v - a) / d));
	if (t < dur) return at(t);
	return at(dur) * Math.exp(-((t - dur) / r) * 4.6);
};

/** detuned saw ensemble spread across the stereo field: strings, pads, the ostinato */
export function ensemble(rng, midi, dur, o = {}) {
	const { voices = 7, detune = 14, spread = 0.85, a = 0.3, d = 1, s = 1, r = 0.6, cut = 2400, cutStart, cutTime = 0.25, q = 0.6, vib = 0 } = o;
	const len = n(dur + r);
	const L = new Float64Array(len), R = new Float64Array(len);
	for (let v = 0; v < voices; v++) {
		const spot = voices === 1 ? 0 : (v / (voices - 1)) * 2 - 1;
		const cents = spot * detune + (rng() - 0.5) * 4;
		const pan = (v % 2 === 0 ? spot : -spot) * spread;
		const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
		const lfoR = 0.15 + rng() * 0.5, lfoP = rng() * TAU, vr = 4.8 + rng() * 1.2;
		let ph = rng();
		const f0 = hz(midi) * Math.pow(2, cents / 1200);
		let f = f0;
		for (let i = 0; i < len; i++) {
			if ((i & 63) === 0) {
				const t = i / SR;
				const drift = 3 * Math.sin(TAU * lfoR * t + lfoP) + vib * Math.sin(TAU * vr * t + lfoP) * Math.min(1, t / 0.5);
				f = f0 * Math.pow(2, drift / 1200);
			}
			const dt = f / SR;
			const w = 2 * ph - 1 - blep(ph, dt);
			ph += dt; if (ph >= 1) ph -= 1;
			L[i] += w * gl; R[i] += w * gr;
		}
	}
	const fl = new SVF(), fr = new SVF();
	const norm = 1 / Math.sqrt(voices);
	for (let i = 0; i < len; i++) {
		const t = i / SR;
		if ((i & 31) === 0) {
			const c = cutStart === undefined ? cut : cut + (cutStart - cut) * Math.exp(-t / cutTime);
			fl.set(c, q); fr.set(c, q);
		}
		const e = adsr(t, dur, a, d, s, r) * norm;
		L[i] = fl.step(L[i]) * e; R[i] = fr.step(R[i]) * e;
	}
	return [L, R];
}

/** horn section: the filter opens with the breath, a scoop into the note, late vibrato */
export function horn(rng, midi, dur, o = {}) {
	const { a = 0.07, r = 0.35, bright = 1 } = o;
	const len = n(dur + r);
	const L = new Float64Array(len), R = new Float64Array(len);
	const players = [[-8, -0.45], [0, 0.0], [7, 0.45], [-3, 0.2]];
	for (const [cents, pan] of players) {
		let ph = rng(), ph2 = rng();
		const lag = n(rng() * 0.018);
		const vr = 4.6 + rng() * 0.9;
		const f0 = hz(midi) * Math.pow(2, cents / 1200);
		const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
		const flt = new SVF();
		let f = f0, c = 600;
		for (let i = 0; i + lag < len; i++) {
			const t = i / SR;
			const e = adsr(t, dur, a, 0.5, 0.82, r);
			if ((i & 31) === 0) {
				const vib = t > 0.28 ? Math.min(1, (t - 0.28) / 0.45) * 11 * Math.sin(TAU * vr * t) : 0;
				const scoop = -35 * Math.exp(-t / 0.035);
				f = f0 * Math.pow(2, (vib + scoop) / 1200);
				const swell = 0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t / Math.max(0.3, dur)));
				c = Math.min(7000, f0 * 1.6 + 2600 * bright * e * swell);
				flt.set(c, 0.9);
			}
			const dt = f / SR, dt2 = f * 1.0035 / SR;
			const w = (2 * ph - 1 - blep(ph, dt)) * 0.7 + (2 * ph2 - 1 - blep(ph2, dt2)) * 0.3;
			ph += dt; if (ph >= 1) ph -= 1;
			ph2 += dt2; if (ph2 >= 1) ph2 -= 1;
			const y = Math.tanh(flt.step(w) * 1.5) * e * 0.4;
			L[i + lag] += y * gl; R[i + lag] += y * gr;
		}
	}
	// the horn's body resonance
	const bl = filt(L, "bp", 1150, 1.4), br = filt(R, "bp", 1150, 1.4);
	for (let i = 0; i < len; i++) { L[i] += bl[i] * 0.45; R[i] += br[i] * 0.45; }
	return [L, R];
}

/** a choir on "ah": singers through three vowel formants */
export function choir(rng, midi, dur, o = {}) {
	const { a = 0.55, r = 0.9 } = o;
	const len = n(dur + r);
	const side = () => {
		const src = new Float64Array(len);
		for (let s = 0; s < 4; s++) {
			let ph = rng();
			const vr = 4.4 + rng() * 1.6, vp = rng() * TAU, depth = 9 + rng() * 10;
			const f0 = hz(midi) * Math.pow(2, (rng() - 0.5) * 16 / 1200);
			const lag = n(rng() * 0.09);
			let f = f0;
			for (let i = 0; i + lag < len; i++) {
				if ((i & 63) === 0) f = f0 * Math.pow(2, depth * Math.sin(TAU * vr * (i / SR) + vp) * Math.min(1, i / SR / 0.6) / 1200);
				const dt = f / SR;
				src[i + lag] += 2 * ph - 1 - blep(ph, dt);
				ph += dt; if (ph >= 1) ph -= 1;
			}
		}
		for (let i = 0; i < len; i++) src[i] += (rng() * 2 - 1) * 0.12;
		const f1 = filt(src, "bp", 730, 6), f2 = filt(src, "bp", 1120, 8), f3 = filt(src, "bp", 2650, 10), body = filt(src, "lp", 420, 0.7);
		const out = new Float64Array(len);
		for (let i = 0; i < len; i++) out[i] = (f1[i] * 0.55 + f2[i] * 0.3 + f3[i] * 0.14 + body[i] * 0.12) * 0.35 * adsr(i / SR, dur, a, 2, 0.9, r);
		return out;
	};
	return [side(), side()];
}

/** plucked string (Karplus-Strong): the harp */
export function pluck(rng, midi, dur, o = {}) {
	const { bright = 0.5, decay = 1.4 } = o;
	const f = hz(midi);
	const len = n(dur + 0.4);
	const period = SR / f - 0.5;
	const size = Math.ceil(period) + 2;
	const line = new Float64Array(size);
	let exc = 0;
	for (let i = 0; i < size; i++) { exc += bright * (rng() * 2 - 1 - exc); line[i] = exc; }
	let mean = 0; for (const v of line) mean += v; mean /= size;
	for (let i = 0; i < size; i++) line[i] -= mean;
	const out = new Float64Array(len);
	const g = Math.pow(0.001, 1 / (f * decay));
	let w = 0, prev = 0;
	const hist = new Float64Array(len + size);
	for (let i = 0; i < size; i++) hist[i] = line[i];
	for (let i = 0; i < len; i++) {
		const rd = i + size - period - 0.0;
		const i0 = Math.floor(rd), fr = rd - i0;
		const s = hist[i0] * (1 - fr) + hist[i0 + 1] * fr;
		const y = g * 0.5 * (s + prev);
		prev = s;
		hist[i + size] = y;
		const t = i / SR;
		out[i] = y * (t > dur ? Math.exp(-(t - dur) / 0.08) : 1) * 1.6;
	}
	return out;
}

/** celesta: a struck metal bar with a soft mallet */
export function celesta(rng, midi, o = {}) {
	const { decay = 1.3 } = o;
	const f = hz(midi), len = n(decay * 2.2);
	const out = new Float64Array(len);
	for (const [ratio, amp, tau] of [[1, 1, decay * 0.55], [1.0028, 0.45, decay * 0.5], [3.99, 0.22, 0.14], [2.0, 0.12, 0.3], [9.8, 0.07, 0.035]]) {
		if (f * ratio > 16000) continue;
		const w = TAU * f * ratio / SR;
		for (let i = 0; i < len; i++) out[i] += Math.sin(w * i) * amp * Math.exp(-i / SR / tau);
	}
	for (let i = 0; i < n(0.006); i++) out[i] += (rng() * 2 - 1) * 0.08 * (1 - i / n(0.006));
	for (let i = 0; i < n(0.002); i++) out[i] *= i / n(0.002);
	return out;
}

/** a tower bell (Risset's partials): the town's church */
export function bell(midi, o = {}) {
	const { dur = 5 } = o;
	const f = hz(midi), len = n(dur);
	const out = new Float64Array(len);
	const P = [[0.56, 0, 1, 1], [0.56, 1, 0.67, 0.9], [0.92, 0, 1, 0.65], [0.92, 1.7, 1.8, 0.55], [1.19, 0, 2.67, 0.325], [1.7, 0, 1.67, 0.35], [2, 0, 1.46, 0.25], [2.74, 0, 1.33, 0.2], [3, 0, 1.33, 0.15], [3.76, 0, 1, 0.1], [4.07, 0, 1.33, 0.075]];
	for (const [ratio, off, amp, rel] of P) {
		const w = TAU * (f * ratio + off) / SR, tau = (dur * rel) / 4.5;
		for (let i = 0; i < len; i++) out[i] += Math.sin(w * i) * amp * Math.exp(-i / SR / tau) * 0.09;
	}
	for (let i = 0; i < n(0.004); i++) out[i] *= i / n(0.004);
	return out;
}

export function bass(midi, dur, o = {}) {
	const { a = 0.01, d = 0.35, s = 0.6, r = 0.12, cut = 320, grit = 0.35 } = o;
	const len = n(dur + r), f = hz(midi);
	const out = new Float64Array(len);
	const flt = new SVF();
	let ph = 0;
	for (let i = 0; i < len; i++) {
		const t = i / SR;
		if ((i & 31) === 0) flt.set(cut * (1 + 2.5 * Math.exp(-t / 0.07)), 0.8);
		const dt = f / SR;
		const saw = 2 * ph - 1 - blep(ph, dt);
		const sub = Math.sin(TAU * ph);
		ph += dt; if (ph >= 1) ph -= 1;
		out[i] = Math.tanh((sub * 0.8 + flt.step(saw) * grit) * 1.3) * 0.75 * adsr(t, dur, a, d, s, r);
	}
	return out;
}

/** big war drum */
export function taiko(rng, vel = 1, o = {}) {
	const { low = 52, high = 118, tau = 0.3 } = o;
	const len = n(tau * 4);
	const out = new Float64Array(len);
	const nz = new Float64Array(len);
	for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
	const skin = filt(nz, "lp", 1400, 0.8);
	let p1 = 0, p2 = 0, p3 = 0;
	for (let i = 0; i < len; i++) {
		const t = i / SR;
		const f = low + (high - low) * Math.exp(-t / 0.045);
		p1 += f / SR; p2 += f * 1.59 / SR; p3 += f * 2.14 / SR;
		const body = Math.sin(TAU * p1) * Math.exp(-t / tau) + 0.35 * Math.sin(TAU * p2) * Math.exp(-t / (tau * 0.35)) + 0.2 * Math.sin(TAU * p3) * Math.exp(-t / (tau * 0.2));
		out[i] = Math.tanh((body * 1.15 + skin[i] * 0.9 * Math.exp(-t / 0.022)) * vel * 1.1) * 0.85 * Math.min(1, i / 40);
	}
	return out;
}

/** the backbeat: a wide field snare */
export function snare(rng, vel = 1) {
	const len = n(0.5);
	const nz = new Float64Array(len);
	for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
	const a = filt(nz, "bp", 1900, 0.8), b = filt(nz, "hp", 3800, 0.7);
	const out = new Float64Array(len);
	let p = 0;
	for (let i = 0; i < len; i++) {
		const t = i / SR;
		p += (178 + 70 * Math.exp(-t / 0.015)) / SR;
		out[i] = (a[i] * 0.9 * Math.exp(-t / 0.11) + b[i] * 0.45 * Math.exp(-t / 0.08) + Math.sin(TAU * p) * 0.55 * Math.exp(-t / 0.06)) * vel * Math.min(1, i / 20);
	}
	return out;
}

export function cymbal(rng, dur = 3, vel = 1) {
	const len = n(dur);
	const side = () => {
		const x = new Float64Array(len);
		const freqs = [3010, 3560, 4230, 5120, 6170, 7340, 8650, 10100].map(f => f * (0.97 + rng() * 0.06));
		const ph = freqs.map(() => rng());
		for (let i = 0; i < len; i++) {
			let v = (rng() * 2 - 1) * 1.6;
			for (let k = 0; k < freqs.length; k++) { ph[k] += freqs[k] / SR; if (ph[k] >= 1) ph[k] -= 1; v += ph[k] < 0.5 ? 0.22 : -0.22; }
			x[i] = v;
		}
		const h = filt(filt(x, "hp", 3200, 0.7), "lp", 12000, 0.7);
		for (let i = 0; i < len; i++) h[i] *= Math.exp(-i / SR / (dur * 0.22)) * Math.min(1, i / 60) * vel * 0.28;
		return h;
	};
	return [side(), side()];
}

/** sleigh bells: a handful of little jingles per shake */
export function sleigh(rng, vel = 1) {
	const len = n(0.2);
	const out = new Float64Array(len);
	for (let j = 0; j < 9; j++) {
		const at = n(rng() * 0.035);
		const f = 2600 + rng() * 2600, tau = 0.018 + rng() * 0.03;
		for (const [ratio, amp] of [[1, 1], [1.47, 0.6], [2.09, 0.35]]) {
			if (f * ratio > 15000) continue;
			const w = TAU * f * ratio / SR;
			for (let i = 0; at + i < len; i++) out[at + i] += Math.sin(w * i) * amp * Math.exp(-i / SR / tau) * Math.min(1, i / 30) * 0.075 * vel;
		}
	}
	return out;
}

export function riser(rng, dur, vel = 1) {
	const len = n(dur);
	const side = () => {
		const s = new SVF();
		const out = new Float64Array(len);
		for (let i = 0; i < len; i++) {
			const k = i / len;
			if ((i & 31) === 0) s.set(250 * Math.pow(26, k), 2.2);
			s.step(rng() * 2 - 1);
			out[i] = s.bp * Math.pow(k, 2.4) * vel * Math.min(1, (len - i) / n(0.05));
		}
		return out;
	};
	return [side(), side()];
}

/** wind over the empty town */
export function wind(rng, dur) {
	const len = n(dur);
	const side = () => {
		const s = new SVF();
		const out = new Float64Array(len);
		const p1 = rng() * TAU, p2 = rng() * TAU;
		for (let i = 0; i < len; i++) {
			const t = i / SR;
			// whole cycles over the file, so the loop wraps
			const l1 = Math.sin(TAU * 3 * t / dur + p1), l2 = Math.sin(TAU * 7 * t / dur + p2);
			if ((i & 63) === 0) s.set(520 + 260 * l1 + 90 * l2, 2.6);
			s.step(rng() * 2 - 1);
			out[i] = s.bp * (0.6 + 0.3 * l2 + 0.1 * l1);
		}
		return out;
	};
	return [side(), side()];
}

/** feedback delay network reverb, stereo in and out */
export function fdn(inL, inR, { decay = 2.6, damp = 4500, pre = 0.025, size = 1 } = {}) {
	const len = inL.length;
	const lens = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797].map(d => Math.round(d * size));
	const lines = lens.map(d => new Float64Array(d));
	const idx = lens.map(() => 0);
	const lp = lens.map(() => 0);
	const gains = lens.map(d => Math.pow(10, (-3 * d) / SR / decay));
	const c = 1 - Math.exp(-TAU * damp / SR);
	const outL = new Float64Array(len), outR = new Float64Array(len);
	const P = n(pre);
	const ap = (buf, delays) => {
		let x = buf;
		for (const d of delays) {
			const line = new Float64Array(d), y = new Float64Array(len);
			let j = 0;
			for (let i = 0; i < len; i++) { const b = line[j]; const v = x[i] + b * 0.6; y[i] = b - v * 0.6; line[j] = v; j = (j + 1) % d; }
			x = y;
		}
		return x;
	};
	const dl = ap(inL, [142, 379, 613]), dr = ap(inR, [107, 317, 577]);
	const v = new Float64Array(8);
	for (let i = 0; i < len; i++) {
		const a = i >= P ? dl[i - P] : 0, b = i >= P ? dr[i - P] : 0;
		for (let k = 0; k < 8; k++) v[k] = lines[k][idx[k]];
		outL[i] = (v[0] - v[2] + v[4] - v[6]) * 0.5;
		outR[i] = (v[1] - v[3] + v[5] - v[7]) * 0.5;
		// 8x8 Hadamard
		for (let h = 1; h < 8; h <<= 1) for (let k = 0; k < 8; k += h << 1) for (let m = k; m < k + h; m++) { const x = v[m], y = v[m + h]; v[m] = x + y; v[m + h] = x - y; }
		for (let k = 0; k < 8; k++) {
			lp[k] += c * (v[k] * 0.35355 - lp[k]);
			lines[k][idx[k]] = lp[k] * gains[k] + (k % 2 === 0 ? a : b) * 0.5;
			idx[k] = (idx[k] + 1) % lens[k];
		}
	}
	return [outL, outR];
}

/** a dry shaker: a breath of bright noise */
export function shaker(rng, vel = 1) {
	const len = n(0.09);
	const nz = new Float64Array(len);
	for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
	const out = filt(filt(nz, "hp", 4200, 0.7), "lp", 9500, 0.7);
	for (let i = 0; i < len; i++) out[i] *= Math.min(1, i / n(0.012)) * Math.exp(-i / SR / 0.022) * vel * 0.5;
	return out;
}

/** a wooden flute: a sine with soft overtones, breath and a slow vibrato */
export function flute(rng, midi, dur, o = {}) {
	const { a = 0.09, r = 0.3 } = o;
	const len = n(dur + r), f0 = hz(midi);
	const nz = new Float64Array(len);
	for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
	const breath = filt(nz, "bp", Math.min(f0 * 2, 6000), 3);
	const out = new Float64Array(len);
	let ph = 0, f = f0;
	for (let i = 0; i < len; i++) {
		const t = i / SR;
		if ((i & 63) === 0) {
			const vib = t > 0.25 ? Math.min(1, (t - 0.25) / 0.5) * 9 * Math.sin(TAU * 5.1 * t) : 0;
			f = f0 * Math.pow(2, (vib - 20 * Math.exp(-t / 0.04)) / 1200);
		}
		ph += f / SR;
		if (ph >= 1) ph -= 1;
		const tone = Math.sin(TAU * ph) + 0.22 * Math.sin(2 * TAU * ph) + 0.08 * Math.sin(3 * TAU * ph);
		out[i] = (tone * 0.5 + breath[i] * 0.06) * adsr(t, dur, a, 0.8, 0.85, r);
	}
	return out;
}
