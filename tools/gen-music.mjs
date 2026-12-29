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
 * the whole file (Sound.LoopRegion): until its id is approved the game keeps what it played before (SND-09).
 *
 * THE STYLE (tools/music/)
 *   Cinematic, chosen by the owner from a sample of the title theme on 2026-12-28 and carried to the rest of the
 *   soundtrack: strings, horns, a choir, war drums, harp, music box, flute and a church bell, all synthesised in
 *   tools/music/synth.mjs and mixed by tools/music/studio.mjs; one file per piece says what it plays. The studio renders
 *   at 44.1 kHz and the tracks are resampled to the banks' 32 kHz. Every loop is seamless: the score is rendered twice
 *   and the SECOND pass is kept, so its first bar already carries what rings over from the end of the loop.
 *
 * ADAPTIVE COMBAT
 *   The combat track (tools/music/horde.mjs) is two layers of the same length and tempo: `musicCombat` (bass, low
 *   strings, war drums, a dark pad) and `musicCombatHigh` (snare, running strings, horns, choir). The game starts both
 *   together and only moves the second's volume: a few zombies after you play the first alone; a crowd or low HP brings
 *   the second in. The mix gains are worked out on their sum, so the mix of the two is the mix that was composed.
 *
 * AT CHRISTMAS (TEM-01)
 *   The title theme's sleigh bells are a second file, `musicTitleXmas`, played in sync only while the town is drawn for
 *   Christmas, and the waltz `musicDawnXmas` takes the dawn theme's place.
 *
 * LOUDNESS (SND-03 for music)
 *   Integrated loudness (ITU-R BS.1770-4, gated) at -16 LUFS, true peak (4x oversampled) at or under -1 dBTP. The two
 *   calm pieces are made quieter on purpose: the night bed at -20 and the dawn theme at -19. Music is mixed under the
 *   gunshot (-14 momentary) by the BGM bus.
 *
 * 32 kHz, 16-bit, like the sound banks, and every track well under Roblox's 7-minute and 20 MB limits. The music is in
 * stereo, as it was mixed (folded to mono it loses some 4 LU); only the title's sleigh bells are a mono file. Each track
 * is its own file (a music bank would pass 7 minutes and stop a fade per track).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodeWav, encodeWav, integrated, SR, truePeak } from "./gen-sfx.mjs";
import { loudness, renderPiece, resample } from "./music/studio.mjs";
import { SR as STUDIO_SR } from "./music/synth.mjs";
import { BOSS } from "./music/boss.mjs";
import { DAWN } from "./music/dawn.mjs";
import { DAWN_XMAS } from "./music/dawn-xmas.mjs";
import { HORDE } from "./music/horde.mjs";
import { NIGHT } from "./music/night.mjs";
import { TITLE } from "./music/title.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
/** where the tracks are written, next to the sound banks (a test points this at a copy) */
export const AUDIO_DIR = resolve(process.env.PZ_AUDIO_DIR ?? join(ROOT, "design", "audio"));
const BANK_DIR = join(AUDIO_DIR, "banks");
/** the list tools/gen-sfx.mjs reads to put the tracks in the manifest */
export const MUSIC_LIST = join(AUDIO_DIR, "music.json");

/** true-peak ceiling of every track and of the combat stems' sum (dBTP) */
export const MUSIC_CEILING = -1;

const dbToGain = d => Math.pow(10, d / 20);

// ---------------------------------------------------------------- the tracks

/**
 * name: the event in shared/data/sounds.ts and the file name. `files` maps the piece's layers to the files it writes
 * (the first layer is always `base`; a second one gets its own event), `channels` says which of them are stereo. All
 * layers of a piece share one finishing gain.
 */
export const TRACKS = [
	{
		name: "musicCombat",
		files: { base: "musicCombat", high: "musicCombatHigh" },
		channels: { musicCombat: 2, musicCombatHigh: 2 },
		volume: 0.42,
		why: {
			musicCombat: "combat, first layer: low strings in eighths, bass, war drums, a dark pad (A minor, 128 bpm)",
			musicCombatHigh: "combat, second layer in sync: snare, running strings, horns and choir",
		},
		piece: HORDE,
		when: "zombies alert and close (3 or more); the high layer with 8 or more, or under half HP",
	},
	{
		name: "musicBoss",
		files: { base: "musicBoss" },
		channels: { musicBoss: 2 },
		volume: 0.45,
		why: { musicBoss: "boss: galloping low strings, war drums, horns on the tritone, choir shouts (150 bpm)" },
		piece: BOSS,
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
	{
		name: "musicNightCalm",
		files: { base: "musicNightCalm" },
		channels: { musicNightCalm: 2 },
		volume: 0.45,
		why: {
			musicNightCalm: "quiet night: a low drone, the wind, a far harp and a three-note call (60 bpm, -20 LUFS)",
		},
		piece: NIGHT,
		when: "night, with no fight and no boss",
	},
	{
		name: "musicDawn",
		files: { base: "musicDawn" },
		channels: { musicDawn: 2 },
		volume: 0.45,
		why: { musicDawn: "dawn: harp, warm strings, a wooden flute and the music box (C major, 80 bpm, -19 LUFS)" },
		piece: DAWN,
		when: "once, when a night ends; then the day's ambience",
	},
	{
		name: "musicDawnXmas",
		files: { base: "musicDawnXmas" },
		channels: { musicDawnXmas: 2 },
		// rendered at -16 LUFS: the volume brings it to the dawn theme's level (-3 dB)
		volume: 0.32,
		why: { musicDawnXmas: "dawn at Christmas: a waltz on the music box with sleigh bells, horns and choir" },
		piece: DAWN_XMAS,
		when: "once, when a night ends, while the town is drawn for Christmas (TEM-01)",
	},
];

/** render one track: { file: [channels] } at the banks' rate, in the channels each file keeps */
export function renderTrack(spec) {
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
