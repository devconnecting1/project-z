/*
 * Music, ambience and stingers.
 *
 * Shape of the soundtrack (the original's rule, kept and tightened):
 *  - DAY: a light ambience bed — a small American town a few days into the outbreak: birds, air, no traffic
 *    (DESIGN_RULES §1) — and no music. Right after dawn an extra bird layer fades in and out.
 *  - DAWN (SND-09): when a night ends the dawn theme takes the bed ONCE, then the day's ambience comes back; while the
 *    town is drawn for Christmas the waltz plays in its place (TEM-01). A run that starts by day has no dawn to hear;
 *    death, a boss or the next night end the theme.
 *  - NIGHT: the ambience bed crossfades into the night music when the clock passes 19:00 and back at 06:00.
 *    The crossfade is short (2.5 s in, 3.5 s out) so the change of mood lands with the light change. The night music is
 *    our own quiet theme; until its bank has an approved id, the library bed.
 *  - STINGERS: one hit when each wave is announced (19h / 22h / 1h, lower and heavier every time) and one
 *    at dawn. They ride the BGM bus and are capped well below the music, so nothing ever jumps out.
 *  - HEARTBEAT: below 35% HP, in three levels like the original (35% / 22% / 10%), crossfading between
 *    them. It stops as soon as the survivor heals back over the threshold, and while dead.
 *  - COMBAT AND BOSS (our own tracks, tools/gen-music.mjs, DESIGN_RULES SND-09): at night, COMBAT_ENTER zombies chasing
 *    the survivor within COMBAT_RANGE turn the night bed into the combat track, on the same channel (a crossfade, never
 *    two beds at full volume); it goes back only after COMBAT_LEAVE seconds with none chasing, so a fight that breathes
 *    does not flip the music. Its second stem runs in sync from the same frame and only changes volume: a crowd
 *    (COMBAT_HIGH_ENTER) or the survivor under half HP brings the melody in. A living boss near beats all of it, by day
 *    too: a boss wakes at any hour, and a boss fight in silence would read as nothing happening. A track whose bank has
 *    no approved id yet is an empty slot: what was there stays.
 *  - TITLE (SND-09): behind the menus, on channels of its own. It comes in softly with the lobby (after the loading
 *    screen) and fades out when a run mounts; at Christmas the sleigh bells play with it, in sync (TEM-01).
 */
import { isSilentSlot, SoundName, soundDef } from "shared/data/sounds";
import { isChristmas } from "shared/data/theme";
import { audio, AudioTrack } from "./audio";

/** HP ratio at which each heartbeat level starts */
const HEART_L1 = 0.35;
const HEART_L2 = 0.22;
const HEART_L3 = 0.1;
/** how far above its threshold the HP has to climb before a heartbeat level is left */
export const HEART_HYSTERESIS = 0.03;

/** zombies chasing the survivor (shared/sim/ai/memory.ts Aware 3), within COMBAT_RANGE, that start the combat music */
export const COMBAT_ENTER = 3;
/** world units around the survivor where a chasing zombie counts */
export const COMBAT_RANGE = 700;
/** seconds with no zombie chasing before the combat music goes back to the night bed */
export const COMBAT_LEAVE = 6;
/** zombies chasing that bring the second stem in, and how many it takes to send it away again */
export const COMBAT_HIGH_ENTER = 8;
export const COMBAT_HIGH_LEAVE = 5;
/** HP ratio under which the second stem comes in, and over which it may leave */
export const COMBAT_HIGH_HP = 0.5;
export const COMBAT_HIGH_HP_LEAVE = 0.55;
/** seconds the second stem takes to come in or go away (its volume, not a restart: it stays in sync) */
export const COMBAT_HIGH_FADE = 2.5;
/** world units around the survivor where a living boss starts the boss music */
export const BOSS_RANGE = 1400;

/** seconds of night a run must have heard for its end to be a dawn (a clock correction across 06:00 is not one) */
export const DAWN_AFTER_NIGHT = 3;
/** the bed's crossfades: the dawn theme gives way BED_FADE_OUT before its last note, so it ends as it fades */
const BED_FADE_IN = 2.5;
const BED_FADE_OUT = 3.5;

/** dawn bird layer: full between these hours, faded at the edges */
const DAWN_FROM = 6;
const DAWN_PEAK = 7.5;
const DAWN_TO = 10;

export interface MusicState {
	isNight: boolean;
	dayTime: number;
	/** hp / hpMax of the local survivor */
	hpRatio: number;
	dead: boolean;
	/** zombies chasing the survivor within COMBAT_RANGE (0 when left out) */
	chasing?: number;
	/** a living boss within BOSS_RANGE */
	bossNear?: boolean;
	/** seconds since the last update (0 when left out) */
	dt?: number;
}

/** is our track `name` playable now (its bank has an approved, loaded id)? */
function hasTrack(name: SoundName): boolean {
	const def = soundDef(name);
	return def !== undefined && !isSilentSlot(def);
}

/** the theme this dawn plays: the waltz while the town is drawn for Christmas (TEM-01), else the dawn theme */
function dawnTrack(): SoundName | undefined {
	if (isChristmas() && hasTrack("musicDawnXmas")) return "musicDawnXmas";
	return hasTrack("musicDawn") ? "musicDawn" : undefined;
}

/** seconds of one of our tracks, from the region of its bank that loops */
function trackSeconds(name: SoundName): number {
	const def = soundDef(name);
	return def === undefined ? 0 : (def.loopEnd ?? 0) - (def.loopStart ?? 0);
}

/** 0..1 ramp of the dawn bird layer at this hour */
function dawnLevel(dayTime: number): number {
	if (dayTime <= DAWN_FROM || dayTime >= DAWN_TO) return 0;
	if (dayTime < DAWN_PEAK) return (dayTime - DAWN_FROM) / (DAWN_PEAK - DAWN_FROM);
	return 1 - (dayTime - DAWN_PEAK) / (DAWN_TO - DAWN_PEAK);
}

export class GameMusic {
	/** night music <-> day ambience; one channel, so the two never play at full volume together */
	private bed: AudioTrack;
	private dawn: AudioTrack;
	private heart: AudioTrack;
	private heartLevel = 0;
	/** the combat track's second stem: started with the first, only its volume moves */
	private high: AudioTrack;
	private inCombat = false;
	/** seconds since a zombie last chased the survivor */
	private calmFor = 0;
	private highOn = false;
	private highLevel = 0;
	/** seconds of night heard since the last day */
	private nightFor = 0;
	/** the dawn theme while it plays, and the seconds it has left */
	private dawnTheme?: SoundName;
	private dawnLeft = 0;
	/** the title theme and its Christmas bells: the menus' own channels, so leaving a run does not touch them */
	private title: AudioTrack;
	private titleBells: AudioTrack;

	constructor() {
		this.bed = audio.createTrack("bgm", BED_FADE_IN, BED_FADE_OUT);
		this.high = audio.createTrack("bgm", 2.5, 3.5);
		this.dawn = audio.createTrack("bgm", 4, 4);
		this.heart = audio.createTrack("bgm", 1.2, 1.5);
		this.title = audio.createTrack("bgm", 3, 1.5);
		this.titleBells = audio.createTrack("bgm", 3, 1.5);
	}

	/** a menu is up (the lobby and what opens from it). Calling it again while the theme plays changes nothing. */
	menus(): void {
		this.title.set("musicTitle");
		// set on the same frame as the theme, so the two start together and, being one length, stay in step
		this.titleBells.set(isChristmas() ? "musicTitleXmas" : undefined);
	}

	/** a run is mounting: the title theme fades out under it */
	leaveMenus(): void {
		this.title.stop();
		this.titleBells.stop();
	}

	/** called every frame of a live run */
	update(s: MusicState): void {
		const bed = this.pickBed(s);
		this.bed.set(bed);
		// dead: the world keeps breathing, but quietly (nothing is "playing" any more)
		this.bed.setLevel(s.dead ? 0.35 : 1);
		this.updateHigh(s, bed === "musicCombat");

		const dawn = s.dead ? 0 : dawnLevel(s.dayTime);
		if (dawn > 0.01) {
			this.dawn.set("ambDawn");
			this.dawn.setLevel(dawn);
		} else {
			this.dawn.stop();
		}

		this.updateHeartbeat(s);
	}

	/** what the bed channel plays now: the boss, the combat, or the hour's own bed (SND-09) */
	pickBed(s: MusicState): SoundName {
		this.updateDawn(s);
		const night: SoundName = hasTrack("musicNightCalm") ? "musicNightCalm" : "bgmNight";
		const base: SoundName = s.isNight ? night : (this.dawnTheme ?? "ambDay");
		if (s.dead) {
			this.inCombat = false;
			return base;
		}
		// the combat state: in with COMBAT_ENTER chasing at night, out after COMBAT_LEAVE seconds with none
		const chasing = s.chasing ?? 0;
		this.calmFor = chasing > 0 ? 0 : this.calmFor + (s.dt ?? 0);
		if (!s.isNight) this.inCombat = false;
		else if (chasing >= COMBAT_ENTER) this.inCombat = true;
		else if (this.calmFor >= COMBAT_LEAVE) this.inCombat = false;
		if (s.bossNear === true && hasTrack("musicBoss")) {
			this.dawnTheme = undefined;
			return "musicBoss";
		}
		if (this.inCombat && hasTrack("musicCombat")) return "musicCombat";
		return base;
	}

	/** the dawn theme: it starts when a night ends with the survivor alive, and it plays once (SND-09) */
	private updateDawn(s: MusicState): void {
		const dt = s.dt ?? 0;
		if (s.isNight) {
			this.nightFor += dt;
			if (this.nightFor >= DAWN_AFTER_NIGHT) this.dawnTheme = undefined;
			return;
		}
		if (this.nightFor >= DAWN_AFTER_NIGHT) {
			this.dawnTheme = dawnTrack();
			this.dawnLeft = this.dawnTheme === undefined ? 0 : trackSeconds(this.dawnTheme) - BED_FADE_OUT;
		}
		this.nightFor = 0;
		this.dawnLeft -= dt;
		if (s.dead || this.dawnLeft <= 0) this.dawnTheme = undefined;
	}

	/**
	 * The second stem of the combat track. It is set on the same frame as the first (so both start together and, being
	 * one length, stay in sync) and stays playing while the combat lasts; only its level moves, over COMBAT_HIGH_FADE.
	 */
	private updateHigh(s: MusicState, combat: boolean): void {
		if (!combat || !hasTrack("musicCombatHigh")) {
			this.high.stop();
			this.highOn = false;
			this.highLevel = 0;
			return;
		}
		const chasing = s.chasing ?? 0;
		if (chasing >= COMBAT_HIGH_ENTER || s.hpRatio < COMBAT_HIGH_HP) this.highOn = true;
		else if (chasing <= COMBAT_HIGH_LEAVE && s.hpRatio >= COMBAT_HIGH_HP_LEAVE) this.highOn = false;
		const step = (s.dt ?? 0) / COMBAT_HIGH_FADE;
		this.highLevel = this.highOn ? math.min(1, this.highLevel + step) : math.max(0, this.highLevel - step);
		this.high.set("musicCombatHigh");
		this.high.setLevel(this.highLevel);
	}

	/**
	 * A level is entered under its threshold and left only HEART_HYSTERESIS above it: the HP of a survivor regenerating
	 * against a drain, or the server's HP interpolated between snapshots, wanders across 35 % for seconds, and every
	 * crossing used to swap the heartbeat's clip.
	 */
	private updateHeartbeat(s: MusicState): void {
		let level = 0;
		if (!s.dead && s.hpRatio > 0) {
			if (this.under(s.hpRatio, HEART_L3, 3)) level = 3;
			else if (this.under(s.hpRatio, HEART_L2, 2)) level = 2;
			else if (this.under(s.hpRatio, HEART_L1, 1)) level = 1;
		}
		if (level === this.heartLevel) return;
		this.heartLevel = level;
		if (level === 0) this.heart.stop();
		else this.heart.set(level === 1 ? "heartbeat1" : level === 2 ? "heartbeat2" : "heartbeat3");
	}

	/** is `hp` inside heartbeat level `lvl` (under `threshold`, or under it + the hysteresis while already in it)? */
	private under(hp: number, threshold: number, lvl: number): boolean {
		return hp < threshold + (this.heartLevel >= lvl ? HEART_HYSTERESIS : 0);
	}

	/** wave 1, 2 or 3 was announced */
	waveStinger(wave: number): void {
		if (wave === 1) audio.play("stingerWave1");
		else if (wave === 2) audio.play("stingerWave2");
		else audio.play("stingerWave3");
	}

	/** the clock passed 7:00 and the survivor is still alive */
	dawnStinger(): void {
		audio.play("stingerDawn");
	}

	/** back to the menus: nothing from the run keeps playing behind the UI */
	stop(): void {
		this.bed.stop();
		this.high.stop();
		this.inCombat = false;
		this.calmFor = 0;
		this.highOn = false;
		this.highLevel = 0;
		this.nightFor = 0;
		this.dawnTheme = undefined;
		this.dawnLeft = 0;
		this.dawn.stop();
		this.heart.stop();
		this.heartLevel = 0;
	}
}
