#!/usr/bin/env node
/*
 * Last Town's OWN soundtrack, composed and synthesised here -- no sample, no library, no dependency
 * (docs/AUDIO_PLAN.md §2, DESIGN_RULES SND-01..08 and SND-09).
 *
 *   npm run audio:music                   render every track into design/audio/banks/<name>.wav, list them in
 *                                         design/audio/music.json, then run tools/gen-sfx.mjs, which puts them in the
 *                                         manifest, the README, docs/audio/preview.html and src/shared/data/audioAssets.ts
 *   npm run audio:music -- --check        render in memory and compare with the committed files (1 LSB of tolerance)
 *   npm run audio:music -- --mp3 <dir>    also write an MP3 of each track (needs ffmpeg; for listening on a phone)
 *
 * A track is uploaded like a sound bank (one Roblox audio asset each, SND-08) and played as one take that loops over
 * the whole file (Sound.LoopRegion): until its id is approved the game keeps the night bed of the library (SND-09).
 *
 * THE STYLE
 *   The game is pixel art made by code, so its music is the 8/16-bit vocabulary made the same way: band-limited
 *   square and saw waves, a triangle, filtered noise for the drums, a small reverb. The key is A minor (the UI's
 *   blips are in A major: the two meet on A). Every looping track is one seamless loop: the score is rendered twice
 *   and the SECOND pass is kept, so its first bar already carries the reverb and the release that ring over from the
 *   end of the loop -- the wrap is a sample like any other, with no click and no gap.
 *
 * ADAPTIVE COMBAT
 *   The combat track is two stems of the same length and tempo: `musicCombat` (bass pulse, kick, hats, a dark pad)
 *   and `musicCombatHigh` (lead melody, snare, a fast arpeggio). The game starts both together and only moves the
 *   second's volume: a few zombies after you play the first alone; a crowd or low HP brings the second in. Both are
 *   finished with ONE gain, measured on their sum, so the mix of the two is the mix that was composed.
 *
 * THE TITLE THEME (tools/music/)
 *   The menus have a theme of their own in a different voice, chosen by the owner from a sample on 2026-12-28:
 *   cinematic, in stereo, with strings, horns, a choir, war drums, harp, music box and a church bell (all synthesised
 *   in tools/music/synth.mjs, mixed by tools/music/studio.mjs, written in tools/music/title.mjs). It renders at
 *   44.1 kHz and is resampled to the banks' 32 kHz. Its sleigh bells are a second file, `musicTitleXmas`, played in
 *   sync only while the town is drawn for Christmas (TEM-01).
 *
 * LOUDNESS (SND-03 for music)
 *   Integrated loudness (ITU-R BS.1770-4, gated) at -16 LUFS for the full mix, true peak (4x oversampled) at or
 *   under -1 dBTP, a 25 Hz high-pass, no DC. Music is mixed under the gunshot (-14 momentary) by the BGM bus.
 *
 * 32 kHz, 16-bit, like the sound banks, and every track well under Roblox's 7-minute and 20 MB limits: the fight
 * tracks in mono, the title theme in stereo. Each track is its own file (a music bank would pass 7 minutes and stop a
 * fade per track).
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodeWav, encodeWav, integrated, MUSIC_TARGET, SR, truePeak } from "./gen-sfx.mjs";
import { loudness, renderPiece, resample } from "./music/studio.mjs";
import { SR as STUDIO_SR } from "./music/synth.mjs";
import { TITLE } from "./music/title.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** where the tracks are written, next to the sound banks (a test points this at a copy) */
export const AUDIO_DIR = resolve(process.env.PZ_AUDIO_DIR ?? join(ROOT, "design", "audio"));
const BANK_DIR = join(AUDIO_DIR, "banks");
/** the list tools/gen-sfx.mjs reads to put the tracks in the manifest */
export const MUSIC_LIST = join(AUDIO_DIR, "music.json");

/** true-peak ceiling of every track and of the combat stems' sum (dBTP) */
export const MUSIC_CEILING = -1;

// ---------------------------------------------------------------- maths

const TAU = Math.PI * 2;
const n = sec => Math.max(1, Math.round(sec * SR));
const dbToGain = d => Math.pow(10, d / 20);
const gainToDb = v => (v <= 1e-12 ? -240 : 20 * Math.log10(v));
/** equal-tempered note frequency (A4 = 440, MIDI 69) */
const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const seedOf = s => createHash("sha256").update(s).digest().readUInt32LE(0);

function polyBlep(t, dt) {
	if (t < dt) {
		const x = t / dt;
		return x + x - x * x - 1;
	}
	if (t > 1 - dt) {
		const x = (t - 1) / dt;
		return x * x + x + x + 1;
	}
	return 0;
}

/** RBJ biquad over a whole buffer, fixed coefficients */
function biquad(x, type, freq, q = 0.707) {
	const w = (TAU * Math.min(freq, SR * 0.45)) / SR;
	const cw = Math.cos(w);
	const al = Math.sin(w) / (2 * q);
	let b0;
	let b1;
	let b2;
	if (type === "lp") {
		b0 = (1 - cw) / 2;
		b1 = 1 - cw;
		b2 = b0;
	} else if (type === "hp") {
		b0 = (1 + cw) / 2;
		b1 = -(1 + cw);
		b2 = b0;
	} else {
		b0 = al;
		b1 = 0;
		b2 = -al;
	}
	const a0 = 1 + al;
	const a1 = -2 * cw;
	const a2 = 1 - al;
	const out = new Float64Array(x.length);
	let x1 = 0;
	let x2 = 0;
	let y1 = 0;
	let y2 = 0;
	for (let i = 0; i < x.length; i++) {
		const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
		x2 = x1;
		x1 = x[i];
		y2 = y1;
		y1 = y;
		out[i] = y;
	}
	return out;
}

/** a one-pole low-pass whose cutoff follows `cut(t)` (cheap, per voice) */
function onePole(x, cut) {
	let y = 0;
	for (let i = 0; i < x.length; i++) {
		const c = Math.min(0.99, (TAU * cut(i / SR)) / SR);
		y += c * (x[i] - y);
		x[i] = y;
	}
	return x;
}

/** a small Freeverb (8 combs, 4 all-passes): the room every track sits in */
function reverb(x, { room = 0.82, damp = 0.35, tailSec = 2 } = {}) {
	const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(d => Math.round((d * SR) / 44100));
	const aps = [556, 441, 341, 225].map(d => Math.round((d * SR) / 44100));
	const out = new Float64Array(x.length + n(tailSec));
	for (const d of combs) {
		const line = new Float64Array(d);
		let idx = 0;
		let store = 0;
		for (let i = 0; i < out.length; i++) {
			const inp = i < x.length ? x[i] : 0;
			const o = line[idx];
			store = o * (1 - damp) + store * damp;
			line[idx] = inp + store * room;
			idx = (idx + 1) % d;
			out[i] += o / combs.length;
		}
	}
	for (const d of aps) {
		const line = new Float64Array(d);
		let idx = 0;
		for (let i = 0; i < out.length; i++) {
			const b = line[idx];
			const inp = out[i];
			line[idx] = inp + b * 0.5;
			out[i] = b - inp;
			idx = (idx + 1) % d;
		}
	}
	return out;
}

// ---------------------------------------------------------------- instruments

/**
 * One pitched voice: wave (square / saw / tri / sine), an ADSR in seconds, an optional low-pass that opens with the
 * note and closes over its length, a light vibrato for held notes. Returns a buffer to be mixed at the note's start.
 */
function voice(midi, dur, o = {}) {
	const {
		wave = "square",
		duty = 0.5,
		vel = 1,
		a = 0.004,
		d = 0.12,
		s = 0.6,
		r = 0.08,
		cut,
		cutEnd,
		vib = 0,
		detune = 0,
		glideFrom,
		glide = 0.04,
	} = o;
	const total = dur + r;
	const out = new Float64Array(n(total));
	const f = hz(midi) * Math.pow(2, detune / 1200);
	let ph = 0;
	for (let i = 0; i < out.length; i++) {
		const t = i / SR;
		let fi = f;
		if (glideFrom !== undefined) fi = f + (hz(glideFrom) - f) * Math.exp(-t / glide);
		if (vib > 0 && t > 0.15) fi *= 1 + vib * Math.sin(TAU * 5.5 * t) * Math.min(1, (t - 0.15) / 0.3);
		const dt = fi / SR;
		let v;
		if (wave === "square") {
			v = ph < duty ? 1 : -1;
			v += polyBlep(ph, dt);
			v -= polyBlep((ph - duty + 1) % 1, dt);
		} else if (wave === "saw") {
			v = 2 * ph - 1 - polyBlep(ph, dt);
		} else if (wave === "tri") {
			v = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;
		} else {
			v = Math.sin(TAU * ph);
		}
		ph += dt;
		if (ph >= 1) ph -= 1;
		// ADSR
		let env;
		if (t < a) env = t / a;
		else if (t < dur) env = s + (1 - s) * Math.exp(-(t - a) / d);
		else {
			const held = s + (1 - s) * Math.exp(-(dur - a) / d);
			env = held * Math.exp(-((t - dur) / r) * 5);
		}
		out[i] = v * env * vel;
	}
	if (cut !== undefined) {
		const end = cutEnd ?? cut;
		onePole(out, t => end + (cut - end) * Math.exp(-t / Math.max(0.05, dur * 0.6)));
	}
	return out;
}

/** several detuned saws under a slow low-pass: the pad */
function pad(midis, dur, { vel = 1, cut = 1400, a = 0.35, r = 0.6 } = {}) {
	const out = new Float64Array(n(dur + r));
	for (const m of midis) {
		for (const det of [-9, 0, 8]) {
			const v = voice(m, dur, { wave: "saw", vel: vel / (midis.length * 2.2), a, d: 1, s: 1, r, detune: det });
			for (let i = 0; i < v.length && i < out.length; i++) out[i] += v[i];
		}
	}
	return onePole(out, () => cut);
}

/** drums: noise and sine sweeps, the 8-bit kit */
function drum(kind, rng, vel = 1) {
	if (kind === "kick") {
		const out = new Float64Array(n(0.32));
		let ph = 0;
		for (let i = 0; i < out.length; i++) {
			const t = i / SR;
			const f = 45 + 115 * Math.exp(-t / 0.035);
			ph += f / SR;
			out[i] = Math.sin(TAU * ph) * Math.exp(-t / 0.13) * vel;
			if (t < 0.004) out[i] += (rng() * 2 - 1) * 0.5 * vel * (1 - t / 0.004);
		}
		return out;
	}
	if (kind === "snare") {
		const len = n(0.22);
		const nz = new Float64Array(len);
		for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
		const body = biquad(nz, "bp", 1900, 0.9);
		const out = new Float64Array(len);
		let ph = 0;
		for (let i = 0; i < len; i++) {
			const t = i / SR;
			ph += (185 + 60 * Math.exp(-t / 0.02)) / SR;
			out[i] = (body[i] * 1.6 * Math.exp(-t / 0.07) + Math.sin(TAU * ph) * 0.55 * Math.exp(-t / 0.045)) * vel;
		}
		return out;
	}
	if (kind === "hat" || kind === "openhat") {
		const len = n(kind === "hat" ? 0.05 : 0.22);
		const tau = kind === "hat" ? 0.012 : 0.07;
		const nz = new Float64Array(len);
		for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
		const hi = biquad(nz, "hp", 7000);
		for (let i = 0; i < len; i++) hi[i] *= Math.exp(-i / SR / tau) * vel * 0.7;
		return hi;
	}
	if (kind === "tom") {
		const out = new Float64Array(n(0.25));
		let ph = 0;
		for (let i = 0; i < out.length; i++) {
			const t = i / SR;
			ph += (95 + 70 * Math.exp(-t / 0.05)) / SR;
			out[i] = Math.sin(TAU * ph) * Math.exp(-t / 0.1) * vel;
		}
		return out;
	}
	if (kind === "crash") {
		const len = n(1.6);
		const nz = new Float64Array(len);
		for (let i = 0; i < len; i++) nz[i] = rng() * 2 - 1;
		const hi = biquad(nz, "hp", 4200);
		for (let i = 0; i < len; i++) hi[i] *= Math.exp(-i / SR / 0.45) * vel * 0.45;
		return hi;
	}
	throw new Error(`unknown drum ${kind}`);
}

// ---------------------------------------------------------------- the score

/** a chord name -> its notes from a root (MIDI) */
const TRIADS = { m: [0, 3, 7], M: [0, 4, 7], dim: [0, 3, 6], sus: [0, 5, 7] };
const chord = (root, kind) => TRIADS[kind].map(i => root + i);

/**
 * A track is a function that writes notes into named stems through `put(stem, beat, buffer)` and drums through
 * `hit(stem, beat, kind, vel)`. Beats are quarter notes from the start of the loop.
 */
function score(spec, rng) {
	const beatSec = 60 / spec.bpm;
	const lengthSec = spec.bars * 4 * beatSec;
	const passes = spec.loop ? 2 : 1;
	const total = n(lengthSec * passes + (spec.loop ? 0 : (spec.tail ?? 3)) + 3);
	const dry = {};
	const wet = {};
	for (const st of spec.stems) {
		dry[st] = new Float64Array(total);
		wet[st] = new Float64Array(total);
	}
	const mixAt = (target, at, buf, gain = 1) => {
		const s0 = n(at);
		for (let i = 0; i < buf.length && s0 + i < target.length; i++) target[s0 + i] += buf[i] * gain;
	};
	for (let pass = 0; pass < passes; pass++) {
		const offset = pass * lengthSec;
		const api = {
			beatSec,
			put(stem, beat, buf, send = 0.2) {
				mixAt(dry[stem], offset + beat * beatSec, buf, 1);
				if (send > 0) mixAt(wet[stem], offset + beat * beatSec, buf, send);
			},
			note(stem, beat, beats, midi, o = {}, send = 0.2) {
				api.put(stem, beat, voice(midi, beats * beatSec, o), send);
			},
			hit(stem, beat, kind, vel = 1, send = 0.08) {
				api.put(stem, beat, drum(kind, rng, vel), send);
			},
			pad(stem, beat, beats, midis, o = {}, send = 0.35) {
				api.put(stem, beat, pad(midis, beats * beatSec, o), send);
			},
		};
		spec.compose(api);
	}
	const stems = {};
	const start = spec.loop ? n(lengthSec) : 0;
	const keep = spec.loop ? n(lengthSec) : total;
	for (const st of spec.stems) {
		const verb = reverb(wet[st], spec.reverb);
		const sum = new Float64Array(total);
		for (let i = 0; i < total; i++) sum[i] = dry[st][i] + verb[i];
		let x = biquad(biquad(sum, "hp", 25), "hp", 25);
		x = x.slice(start, start + keep);
		stems[st] = x;
	}
	return { stems, lengthSec };
}

// ---- combat: A minor, 128 bpm, 24 bars (45 s), two stems

const COMBAT_CHORDS = [
	[45, "m"],
	[45, "m"],
	[41, "M"],
	[43, "M"],
	[45, "m"],
	[45, "m"],
	[50, "m"],
	[52, "M"],
];
/** the combat melody, one 8-bar phrase: [bar, beat, beats, midi] */
const COMBAT_LEAD = [
	[0, 0, 1.5, 76],
	[0, 1.5, 0.5, 72],
	[0, 2, 1, 74],
	[0, 3, 1, 76],
	[1, 0, 3, 69],
	[2, 0, 1.5, 72],
	[2, 1.5, 0.5, 74],
	[2, 2, 1, 72],
	[2, 3, 1, 69],
	[3, 0, 2, 71],
	[3, 2, 1, 74],
	[3, 3, 1, 79],
	[4, 0, 1.5, 81],
	[4, 1.5, 0.5, 79],
	[4, 2, 1, 76],
	[4, 3, 1, 74],
	[5, 0, 2, 76],
	[5, 2, 2, 72],
	[6, 0, 1.5, 77],
	[6, 1.5, 0.5, 76],
	[6, 2, 1, 74],
	[6, 3, 1, 72],
	[7, 0, 2, 71],
	[7, 2, 1, 80],
	[7, 3, 1, 76],
];

function composeCombat(m) {
	const bars = 24;
	for (let bar = 0; bar < bars; bar++) {
		const phrase = Math.floor(bar / 8);
		const [root, kind] = COMBAT_CHORDS[bar % 8];
		const b0 = bar * 4;
		const bass = root - 12;
		// low stem: the bass pulse, in eighths, an octave hop on the off-beats
		const steps = [0, 0, 12, 0, 0, 12, 7, 12];
		for (let k = 0; k < 8; k++) {
			const mi = bass + steps[k];
			m.note(
				"low",
				b0 + k * 0.5,
				0.42,
				mi,
				{ wave: "square", duty: 0.25, vel: 0.78, d: 0.08, s: 0.35, r: 0.03, cut: 2600, cutEnd: 700 },
				0.05,
			);
			m.note("low", b0 + k * 0.5, 0.42, mi - 12, { wave: "tri", vel: 0.75, d: 0.1, s: 0.5, r: 0.03 }, 0);
		}
		// the pad holds the chord, quietly, the whole bar
		m.pad("low", b0, 4, chord(root, kind), { vel: phrase === 0 ? 0.42 : 0.36, cut: 1100 });
		// drums: kick on 1 and 3 in the first phrase, four on the floor after; hats in eighths, open on the "and" of 4
		for (let beat = 0; beat < 4; beat++) {
			if (phrase > 0 || beat % 2 === 0) m.hit("low", b0 + beat, "kick", 0.95);
			m.hit("low", b0 + beat + 0.5, "hat", beat === 3 ? 0.35 : 0.5);
			if (phrase > 0) m.hit("low", b0 + beat, "hat", 0.3);
		}
		if (bar % 8 === 7) {
			m.hit("low", b0 + 3, "tom", 0.7);
			m.hit("low", b0 + 3.5, "tom", 0.6);
		} else {
			m.hit("low", b0 + 3.5, "openhat", 0.3);
		}
		// high stem: snare on 2 and 4, a crash at each phrase, the arpeggio, and the melody from the second phrase
		m.hit("high", b0 + 1, "snare", 0.55);
		m.hit("high", b0 + 3, "snare", 0.55);
		if (bar % 8 === 7) {
			m.hit("high", b0 + 3.5, "snare", 0.5);
			m.hit("high", b0 + 3.75, "snare", 0.6);
		}
		if (bar % 8 === 0) m.hit("high", b0, "crash", 0.8, 0.15);
		const arp = chord(root + 12, kind);
		for (let k = 0; k < 16; k++) {
			const mi = arp[[0, 1, 2, 1][k % 4]] + (k >= 8 ? 12 : 0);
			m.note(
				"high",
				b0 + k * 0.25,
				0.2,
				mi,
				{ wave: "square", duty: 0.125, vel: 0.08, d: 0.05, s: 0.2, r: 0.02, cut: 4200 },
				0.18,
			);
		}
	}
	for (let phrase = 1; phrase < 3; phrase++) {
		for (const [bar, beat, beats, mi] of COMBAT_LEAD) {
			const at = (phrase * 8 + bar) * 4 + beat;
			const o = { wave: "square", duty: 0.5, vel: 0.24, d: 0.25, s: 0.55, r: 0.1, vib: 0.006, cut: 5200 };
			m.note("high", at, beats * 0.92, mi, o, 0.28);
			// the last phrase doubles the melody an octave down with a softer pulse wave
			if (phrase === 2) m.note("high", at, beats * 0.92, mi - 12, { ...o, duty: 0.25, vel: 0.22 }, 0.25);
		}
	}
}

// ---- boss: A Phrygian with the tritone, 140 bpm, 32 bars (55 s)

const BOSS_CHORDS = [
	[45, "m"],
	[45, "m"],
	[46, "M"],
	[45, "m"],
	[45, "m"],
	[45, "m"],
	[51, "M"],
	[52, "M"],
];
/** the boss motif: slow, heavy, falling by half steps ([bar, beat, beats, midi]) */
const BOSS_LEAD = [
	[0, 0, 3, 69],
	[0, 3, 1, 70],
	[1, 0, 4, 69],
	[2, 0, 2, 74],
	[2, 2, 2, 72],
	[3, 0, 4, 70],
	[4, 0, 1, 69],
	[4, 1, 1, 72],
	[4, 2, 2, 75],
	[5, 0, 4, 76],
	[6, 0, 2, 75],
	[6, 2, 2, 70],
	[7, 0, 2, 71],
	[7, 2, 2, 68],
];

function composeBoss(m) {
	const bars = 32;
	for (let bar = 0; bar < bars; bar++) {
		const phrase = Math.floor(bar / 8);
		const [root, kind] = BOSS_CHORDS[bar % 8];
		const b0 = bar * 4;
		const bass = root - 24;
		// the gallop: an eighth and two sixteenths on every beat, distorted saw
		for (let beat = 0; beat < 4; beat++) {
			for (const [off, len] of [
				[0, 0.45],
				[0.5, 0.22],
				[0.75, 0.22],
			]) {
				m.note(
					"main",
					b0 + beat + off,
					len,
					bass,
					{ wave: "saw", vel: 0.7, d: 0.06, s: 0.4, r: 0.02, cut: 1500, cutEnd: 380 },
					0.03,
				);
			}
			m.note("main", b0 + beat, 0.9, bass - 12, { wave: "sine", vel: 0.55, d: 0.2, s: 0.5, r: 0.03 }, 0);
			// four on the floor, snare on 2 and 4, sixteenth hats from the second phrase
			m.hit("main", b0 + beat, "kick", 1);
			if (beat % 2 === 1) m.hit("main", b0 + beat, "snare", 0.85);
			for (let s = 0; s < (phrase > 0 ? 4 : 2); s++)
				m.hit("main", b0 + beat + s * (phrase > 0 ? 0.25 : 0.5), "hat", s % 2 === 0 ? 0.45 : 0.28);
		}
		if (bar % 8 === 0) m.hit("main", b0, "crash", 0.9, 0.2);
		if (bar % 8 === 7) for (const t of [2, 2.5, 3, 3.5]) m.hit("main", b0 + t, "tom", 0.75);
		// the dark pad, an octave down, and the tritone drone on the last two chords of each phrase
		m.pad("main", b0, 4, chord(root - 12, kind), { vel: 0.3, cut: 900 }, 0.4);
		if (bar % 8 === 6)
			m.note("main", b0, 8, 45 - 12 + 6, { wave: "saw", vel: 0.18, a: 0.5, d: 1, s: 1, r: 0.6, cut: 500 }, 0.3);
	}
	// the motif enters with the second phrase; the fourth doubles it an octave up
	for (let phrase = 1; phrase < 4; phrase++) {
		for (const [bar, beat, beats, mi] of BOSS_LEAD) {
			const at = (phrase * 8 + bar) * 4 + beat;
			m.note(
				"main",
				at,
				beats * 0.95,
				mi - 12,
				{ wave: "saw", vel: 0.3, a: 0.02, d: 0.4, s: 0.7, r: 0.2, vib: 0.008, cut: 2600, cutEnd: 1400 },
				0.35,
			);
			m.note(
				"main",
				at,
				beats * 0.95,
				mi - 12,
				{ wave: "square", duty: 0.3, vel: 0.2, a: 0.02, d: 0.4, s: 0.7, r: 0.2, detune: 7 },
				0.35,
			);
			if (phrase === 3)
				m.note(
					"main",
					at,
					beats * 0.95,
					mi,
					{ wave: "square", duty: 0.5, vel: 0.2, d: 0.4, s: 0.6, r: 0.2, vib: 0.01, cut: 5000 },
					0.4,
				);
		}
	}
}

// ---------------------------------------------------------------- the tracks

/**
 * name: the event in shared/data/sounds.ts and the file name. `stems` lists the files one score writes (the first is
 * the track's own name; a second stem gets its own event). All stems of a track share one finishing gain.
 */
export const TRACKS = [
	{
		name: "musicCombat",
		files: { low: "musicCombat", high: "musicCombatHigh" },
		volume: 0.42,
		why: {
			musicCombat: "combat, first layer: bass pulse in eighths, kick and hats, a dark pad (A minor, 128 bpm)",
			musicCombatHigh: "combat, second layer in sync: the melody, the snare and a fast arpeggio",
		},
		stems: ["low", "high"],
		bpm: 128,
		bars: 24,
		loop: true,
		reverb: { room: 0.78, damp: 0.4 },
		compose: composeCombat,
		when: "zombies alert and close (3 or more); the high stem with 8 or more, or under half HP",
	},
	{
		name: "musicBoss",
		files: { main: "musicBoss" },
		volume: 0.45,
		why: { musicBoss: "boss: a galloping saw bass, four on the floor, a falling motif on the tritone (140 bpm)" },
		stems: ["main"],
		bpm: 140,
		bars: 32,
		loop: true,
		reverb: { room: 0.84, damp: 0.45 },
		compose: composeBoss,
		when: "a boss alive in the area of interest (beats combat)",
	},
	{
		name: "musicTitle",
		// the desk's layers -> the files (the second only plays at Christmas)
		files: { base: "musicTitle", xmas: "musicTitleXmas" },
		channels: { musicTitle: 2, musicTitleXmas: 1 },
		volume: 0.45,
		why: {
			musicTitle: "title screen: harp and music box, then war drums, horns and choir (A minor, 100 bpm, stereo)",
			musicTitleXmas: "title screen at Christmas: the sleigh bells, in sync with the theme (TEM-01)",
		},
		piece: TITLE,
		when: "the title screen and the menus opened from it; the run's own music takes over",
	},
];

/** a soft knee on the full mix: tanh above 0.7, transparent under it */
function softClip(x) {
	for (let i = 0; i < x.length; i++) {
		const v = x[i];
		const a = Math.abs(v);
		if (a > 0.7) x[i] = Math.sign(v) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3));
	}
	return x;
}

/** a piece of the studio (tools/music/): its layers, at the banks' rate, in the channels each file keeps */
function renderStudio(spec) {
	const layers = renderPiece(spec.piece);
	const files = {};
	let lengthSec = 0;
	for (const [layer, file] of Object.entries(spec.files)) {
		const [l, r] = layers[layer];
		const channels = spec.channels[file] === 2 ? [l, r] : [l.map((v, i) => (v + r[i]) / 2)];
		files[file] = channels.map(c => resample(c, STUDIO_SR, SR));
		lengthSec = files[file][0].length / SR;
	}
	// resampling may lift a peak by a hair: the ceiling is the last word here too, with one gain for every layer
	const worst = Math.max(...Object.values(files).flatMap(f => f.map(c => truePeak(c))));
	if (worst > MUSIC_CEILING - 0.05) {
		const g = dbToGain(MUSIC_CEILING - 0.05 - worst);
		for (const f of Object.values(files)) for (const c of f) for (let i = 0; i < c.length; i++) c[i] *= g;
	}
	return { files, lengthSec };
}

/** render one track: { file: [channels] } with the shared gain that puts the sum at the target under the ceiling */
export function renderTrack(spec) {
	if (spec.piece !== undefined) return renderStudio(spec);
	const rng = mulberry32(seedOf(spec.name));
	const { stems, lengthSec } = score(spec, rng);
	const names = spec.stems;
	const sumOf = () => {
		const s = new Float64Array(stems[names[0]].length);
		for (const st of names) for (let i = 0; i < s.length; i++) s[i] += stems[st][i];
		return s;
	};
	let gain = dbToGain(MUSIC_TARGET - integrated(sumOf()));
	const out = {};
	for (let round = 0; round < 3; round++) {
		for (const st of names) out[st] = softClip(stems[st].map(v => v * gain));
		const sum = new Float64Array(out[names[0]].length);
		for (const st of names) for (let i = 0; i < sum.length; i++) sum[i] += out[st][i];
		const loud = integrated(sum);
		if (Math.abs(loud - MUSIC_TARGET) < 0.1) break;
		gain *= dbToGain(MUSIC_TARGET - loud);
	}
	// the ceiling is the last word, on the sum and on each stem alone
	const sum = new Float64Array(out[names[0]].length);
	for (const st of names) for (let i = 0; i < sum.length; i++) sum[i] += out[st][i];
	let worst = truePeak(sum);
	for (const st of names) worst = Math.max(worst, truePeak(out[st]));
	if (worst > MUSIC_CEILING - 0.05) {
		const g = dbToGain(MUSIC_CEILING - 0.05 - worst);
		for (const st of names) for (let i = 0; i < out[st].length; i++) out[st][i] *= g;
	}
	const files = {};
	for (const st of names) files[spec.files[st]] = [out[st]];
	return { files, lengthSec };
}

/** the measurements a test and the README read back, of one file's channels */
export function measure(channels) {
	return {
		lufs: channels.length === 1 ? integrated(channels[0]) : loudness(channels, SR),
		peak: Math.max(...channels.map(c => truePeak(c))),
		seconds: channels[0].length / SR,
	};
}

/** the sound banks' 16-bit WAV; a stereo track is the same file with two interleaved channels */
function wavOf(channels) {
	if (channels.length === 1) return encodeWav(channels[0]);
	const len = channels[0].length * channels.length;
	const mixed = new Float64Array(len);
	channels.forEach((c, k) => {
		for (let i = 0; i < c.length; i++) mixed[i * channels.length + k] = c[i];
	});
	const out = encodeWav(mixed);
	out.writeUInt16LE(channels.length, 22);
	out.writeUInt32LE(SR * channels.length * 2, 28);
	out.writeUInt16LE(channels.length * 2, 32);
	return out;
}

// ---------------------------------------------------------------- main

async function main(args) {
	const t0 = Date.now();
	const check = args.includes("--check");
	const mp3 = args.indexOf("--mp3");
	const mp3Dir = mp3 >= 0 ? resolve(args[mp3 + 1]) : undefined;
	mkdirSync(BANK_DIR, { recursive: true });
	let drift = 0;
	const list = [];
	for (const spec of TRACKS) {
		const { files } = renderTrack(spec);
		for (const [file, channels] of Object.entries(files)) {
			const bytes = wavOf(channels);
			const path = join(BANK_DIR, `${file}.wav`);
			const m = measure(channels);
			if (check) {
				if (!existsSync(path)) {
					console.log(`${file}: missing (run npm run audio:music)`);
					drift++;
					continue;
				}
				const old = decodeWav(readFileSync(path)).samples;
				const now = decodeWav(bytes).samples;
				let worst = old.length === now.length ? 0 : Infinity;
				for (let i = 0; i < Math.min(old.length, now.length) && worst !== Infinity; i++)
					worst = Math.max(worst, Math.abs(old[i] - now[i]));
				if (worst > 1) {
					console.log(`${file}: the committed file differs from the renderer`);
					drift++;
				}
				continue;
			}
			writeFileSync(path, bytes);
			list.push({
				name: file,
				file: `banks/${file}.wav`,
				seconds: Math.round(m.seconds * 1e6) / 1e6,
				...(channels.length > 1 ? { channels: channels.length } : {}),
				volume: spec.volume,
				why: spec.why[file],
				lufs: Math.round(m.lufs * 10) / 10,
				truePeak: Math.round(m.peak * 100) / 100,
			});
			console.log(
				`${file}: ${m.seconds.toFixed(2)} s, ${m.lufs.toFixed(1)} LUFS, ${m.peak.toFixed(2)} dBTP -> ${relative(ROOT, path)}`,
			);
			if (mp3Dir !== undefined) {
				mkdirSync(mp3Dir, { recursive: true });
				execFileSync("ffmpeg", [
					"-y",
					"-loglevel",
					"error",
					"-i",
					path,
					"-b:a",
					"160k",
					join(mp3Dir, `${file}.mp3`),
				]);
			}
		}
	}
	if (check) {
		console.log(
			drift === 0 ? `the music matches the renderer` : `${drift} track(s) drifted: run npm run audio:music`,
		);
		process.exit(drift === 0 ? 0 : 1);
	}
	writeFileSync(MUSIC_LIST, `${JSON.stringify(list, undefined, "\t")}\n`);
	console.log(`${TRACKS.length} tracks, ${list.length} files in ${Date.now() - t0} ms; the manifest next:`);
	execFileSync(process.execPath, [join(ROOT, "tools", "gen-sfx.mjs")], { cwd: ROOT, stdio: "inherit" });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	await main(process.argv.slice(2));
}
