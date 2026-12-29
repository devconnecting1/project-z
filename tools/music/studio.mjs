// The mixing desk of the soundtrack (tools/gen-music.mjs, DESIGN_RULES SND-09): a piece writes notes into named stems,
// the desk adds the rooms they play in, finishes the mix and hands back one or more LAYERS that add up to it.
//
// A layer is a set of stems the game can switch on its own (the sleigh bells of the Christmas theme, TEM-01). The
// whole mix goes through the compressor and the limiter once, and the gain they worked out is applied to each layer,
// so playing every layer together is exactly the finished mix.
import { SR, SVF, fdn, filt, n, rngOf } from "./synth.mjs";

/** K-weighted, gated integrated loudness of a multi-channel signal (ITU-R BS.1770-4), in LUFS */
export function loudness(channels, rate) {
	const shelf = () => {
		const K = Math.tan((Math.PI * 1681.974450955533) / rate);
		const Q = 0.7071752369554196;
		const Vh = Math.pow(10, 3.999843853973347 / 20);
		const Vb = Math.pow(Vh, 0.4996667741545416);
		const a0 = 1 + K / Q + K * K;
		return [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
	};
	const highPass = () => {
		const K = Math.tan((Math.PI * 38.13547087602444) / rate);
		const Q = 0.5003270373238773;
		const a0 = 1 + K / Q + K * K;
		return [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
	};
	const run = (x, [b0, b1, b2, a1, a2]) => {
		const y = new Float64Array(x.length);
		let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
		for (let i = 0; i < x.length; i++) {
			const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
			x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
		}
		return y;
	};
	const block = Math.round(0.4 * rate), hop = Math.round(0.1 * rate);
	const power = [];
	for (const c of channels) {
		const y = run(run(c, shelf()), highPass());
		for (let b = 0, s = 0; s + block <= y.length; s += hop, b++) {
			let e = 0;
			for (let i = s; i < s + block; i++) e += y[i] * y[i];
			power[b] = (power[b] ?? 0) + e / block;
		}
	}
	const lufs = p => -0.691 + 10 * Math.log10(Math.max(p, 1e-20));
	const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
	const loud = power.filter(p => lufs(p) > -70);
	if (loud.length === 0) return -70;
	const gate = lufs(mean(loud)) - 10;
	return lufs(mean(loud.filter(p => lufs(p) > gate)));
}

/** a seamless loop from one sample rate to another: a windowed sinc that wraps round the ends */
export function resample(x, from, to) {
	const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
	const g = gcd(from, to);
	const up = to / g, down = from / g;
	const half = 32, beta = 8.6;
	const cutoff = 0.96 * Math.min(1, to / from);
	const bessel = v => { let s = 1, t = 1; for (let k = 1; k < 24; k++) { t *= (v / (2 * k)) * (v / (2 * k)); s += t; } return s; };
	const phases = [];
	for (let p = 0; p < up; p++) {
		const taps = new Float64Array(half * 2);
		let sum = 0;
		for (let j = 0; j < half * 2; j++) {
			const t = j - half + 1 - p / up;
			const sinc = t === 0 ? cutoff : Math.sin(Math.PI * cutoff * t) / (Math.PI * t);
			const w = bessel(beta * Math.sqrt(Math.max(0, 1 - (t / half) ** 2))) / bessel(beta);
			taps[j] = sinc * w;
			sum += taps[j];
		}
		for (let j = 0; j < half * 2; j++) taps[j] /= sum;
		phases.push(taps);
	}
	const len = Math.round((x.length * up) / down);
	const out = new Float64Array(len);
	for (let m = 0; m < len; m++) {
		const at = m * down;
		const i0 = Math.floor(at / up), taps = phases[at % up];
		let v = 0;
		for (let j = 0; j < half * 2; j++) v += x[(((i0 + j - half + 1) % x.length) + x.length) % x.length] * taps[j];
		out[m] = v;
	}
	return out;
}

/** the gain curve of a stereo-linked feed-forward compressor */
function compressorGain(L, R, { thr, ratio, att, rel }) {
	const a = Math.exp(-1 / (SR * att)), r = Math.exp(-1 / (SR * rel));
	const gain = new Float64Array(L.length);
	let env = 0;
	for (let i = 0; i < L.length; i++) {
		const p = (L[i] * L[i] + R[i] * R[i]) / 2;
		env = p > env ? a * env + (1 - a) * p : r * env + (1 - r) * p;
		const db = 10 * Math.log10(env + 1e-12);
		gain[i] = db > thr ? Math.pow(10, -((db - thr) * (1 - 1 / ratio)) / 20) : 1;
	}
	return gain;
}

/** the gain curve of a 4 ms look-ahead limiter at `ceiling` (linear) */
function limiterGain(L, R, ceiling) {
	const total = L.length, look = n(0.004), release = Math.exp(-1 / (SR * 0.12));
	const need = new Float64Array(total);
	for (let i = 0; i < total; i++) {
		const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
		need[i] = p > ceiling ? ceiling / p : 1;
	}
	// the lowest gain needed over the next `look` samples
	const low = new Float64Array(total);
	const queue = new Int32Array(total);
	let head = 0, tail = 0;
	for (let i = 0; i < total + look; i++) {
		if (i < total) {
			while (tail > head && need[queue[tail - 1]] >= need[i]) tail--;
			queue[tail++] = i;
		}
		const j = i - look;
		if (j < 0) continue;
		while (queue[head] < j) head++;
		low[j] = need[queue[head]];
	}
	const gain = new Float64Array(total);
	const window = new Float64Array(look).fill(1);
	let held = 1, sum = look, w = 0;
	for (let i = 0; i < total; i++) {
		held = Math.min(low[i], 1 - (1 - held) * release);
		sum += held - window[w];
		window[w] = held;
		w = (w + 1) % look;
		gain[i] = Math.min(sum / look, need[i]);
	}
	return gain;
}

/**
 * Render a looping piece: { seed, bpm, bars, beats (per bar, 4), tail, layers: { name: [stems] }, compose(api),
 * arc: [[bar, dB]], lufs }.
 * The score is written twice with the same dice and the second pass is kept, so the loop's first bar already carries
 * the reverb that rings over from its end. Returns { base: [L, R], <layer>: [L, R] } at SR.
 */
export function renderPiece(piece) {
	const beat = 60 / piece.bpm, bar = beat * (piece.beats ?? 4), loop = piece.bars * bar;
	const total = n(loop * 2 + piece.tail);
	const stereo = () => [new Float64Array(total), new Float64Array(total)];
	const names = ["base", ...Object.keys(piece.layers ?? {})];
	const groups = Object.fromEntries(names.map(k => [k, { dry: stereo(), hall: stereo(), room: stereo(), echo: stereo() }]));
	const groupOf = stem => groups[names.find(k => piece.layers?.[k]?.includes(stem)) ?? "base"];

	function add(stem, at, buf, o = {}) {
		const { g = 1, pan = 0, h = 0.25, rm = 0, ec = 0 } = o;
		const isStereo = Array.isArray(buf);
		const L = isStereo ? buf[0] : buf, R = isStereo ? buf[1] : buf;
		const gl = isStereo ? g * Math.min(1, 1 - pan) : g * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
		const gr = isStereo ? g * Math.min(1, 1 + pan) : g * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
		const s0 = Math.round(at * SR);
		const to = groupOf(stem);
		for (let i = 0; i < L.length && s0 + i < total; i++) {
			if (s0 + i < 0) continue;
			const l = L[i] * gl, r = R[i] * gr, j = s0 + i;
			to.dry[0][j] += l; to.dry[1][j] += r;
			if (h) { to.hall[0][j] += l * h; to.hall[1][j] += r * h; }
			if (rm) { to.room[0][j] += l * rm; to.room[1][j] += r * rm; }
			if (ec) { to.echo[0][j] += l * ec; to.echo[1][j] += r * ec; }
		}
	}

	for (const pass of [0, 1]) {
		const rng = rngOf(piece.seed);
		const t0 = pass * loop;
		piece.compose({
			add,
			rng,
			beat,
			bar,
			loop,
			t0,
			at: (b, inBar = 0) => t0 + b * bar + inBar * beat,
			jit: (ms = 6) => ((rng() - 0.5) * 2 * ms) / 1000,
			vel: (v, spread = 0.1) => v * (1 - spread / 2 + rng() * spread),
		});
	}

	// each group through the same rooms and the same tone, so that the groups still add up to the mix
	const arc = piece.arc ?? [[0, 0], [piece.bars, 0]];
	const dbAt = b => {
		let i = 0;
		while (i < arc.length - 2 && b > arc[i + 1][0]) i++;
		const [a, va] = arc[i], [c, vc] = arc[i + 1];
		return va + ((vc - va) * (b - a)) / (c - a);
	};
	const mixes = {};
	for (const name of names) {
		const g = groups[name];
		const big = fdn(g.hall[0], g.hall[1], { decay: 3.2, damp: 5200, pre: 0.028, size: 1.25 });
		const small = fdn(g.room[0], g.room[1], { decay: 1.1, damp: 3800, pre: 0.008, size: 0.6 });
		// a ping-pong echo on the triplet
		const ping = stereo();
		const d = n((beat * 2) / 3);
		const fl = new SVF(), fr = new SVF();
		fl.set(3200, 0.6); fr.set(3200, 0.6);
		for (let i = d; i < total; i++) {
			ping[0][i] = fl.step(g.echo[0][i - d] + ping[1][i - d] * 0.45);
			ping[1][i] = fr.step(g.echo[1][i - d] * 0.4 + ping[0][i - d] * 0.45);
		}
		const mix = stereo();
		for (let c = 0; c < 2; c++) {
			for (let i = 0; i < total; i++) mix[c][i] = g.dry[c][i] + big[c][i] * 0.34 + small[c][i] * 0.28 + ping[c][i] * 0.7;
			// rumble out, a little air and body
			const x = filt(filt(mix[c], "hp", 38, 0.707), "hp", 38, 0.707);
			const air = filt(x, "hp", 4500, 0.6), body = filt(x, "bp", 300, 0.8);
			for (let i = 0; i < total; i++) x[i] += air[i] * 0.12 + body[i] * 0.14;
			mix[c] = x;
		}
		// wider above the bass, and the arc of the piece (dB by bar)
		const side = new Float64Array(total);
		for (let i = 0; i < total; i++) side[i] = (mix[0][i] - mix[1][i]) / 2;
		const wide = filt(side, "hp", 180, 0.707);
		for (let i = 0; i < total; i++) {
			const m = (mix[0][i] + mix[1][i]) / 2, s = side[i] + wide[i] * 0.6;
			const gain = Math.pow(10, dbAt(((i / SR) % loop) / bar) / 20);
			mix[0][i] = (m + s) * gain; mix[1][i] = (m - s) * gain;
		}
		mixes[name] = mix;
	}

	// finish the whole mix once, remembering the gain at every sample
	const full = stereo();
	for (const name of names) for (let c = 0; c < 2; c++) for (let i = 0; i < total; i++) full[c][i] += mixes[name][c][i];
	const gain = new Float64Array(total).fill(1);
	const apply = curve => {
		for (let i = 0; i < total; i++) {
			const v = typeof curve === "number" ? curve : curve[i];
			gain[i] *= v; full[0][i] *= v; full[1][i] *= v;
		}
	};
	const L0 = n(loop);
	const kept = x => [x[0].subarray(L0, L0 * 2), x[1].subarray(L0, L0 * 2)];
	const target = piece.lufs ?? -16;
	let peak = 0;
	for (const c of full) for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(c[i]));
	apply(0.9 / peak);
	apply(Math.pow(10, (target - loudness(kept(full), SR)) / 20));
	apply(compressorGain(full[0], full[1], piece.comp ?? { thr: -15, ratio: 1.6, att: 0.025, rel: 0.25 }));
	apply(Math.pow(10, (target - loudness(kept(full), SR)) / 20));
	apply(limiterGain(full[0], full[1], Math.pow(10, -1.6 / 20)));

	// a note that starts a few milliseconds early (the humanised timing) rings across the wrap: the loop's last 20 ms
	// fade into what really came before its first sample, so the wrap is a sample like any other
	const xf = n(0.02);
	const out = {};
	for (const name of names) {
		out[name] = mixes[name].map(c => {
			const y = new Float64Array(L0);
			for (let i = 0; i < L0; i++) y[i] = c[L0 + i] * gain[L0 + i];
			for (let i = 0; i < xf; i++) {
				const k = (i + 1) / xf, at = L0 - xf + i;
				y[at] = y[at] * (1 - k) + c[at] * gain[at] * k;
			}
			return y;
		});
	}
	return out;
}
