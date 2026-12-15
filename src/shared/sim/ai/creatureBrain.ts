//!native
/*
 * The common brain of the five non-zombies (docs/ENEMIES.md §2.1, §2.2, §10 F1): the dog, the crow, the rats, the
 * raider and the spider -- types 6..10 of the zombie path. shared/sim/ai/zombieBrain.ts `updateOne` hands every one of
 * them here before it touches anything of a zombie's, so none of the horde's behaviour (the field's queue and orbit,
 * the barricade, the glass, the groan, the specials) ever reaches a dog, and nothing here is new code in that file
 * (it is the biggest in the game: Luau's 200 locals per chunk; ENEMIES §11.2).
 *
 * THE SKELETON every kind starts from, until its slice gives it a brain of its own (F2 dog, F3 crow, F4 rats, F5
 * raider, F6 spider):
 *   - the senses of IA-01..03 with the kind's profile (shared/data/creatures.ts `senses`: range, cone, how the dark
 *     shortens it), the memory and the four states of memory.ts -- so the marks of IA-05 mean the same over a dog;
 *   - a walk: wander, go and look, search, chase (along the chase field, then straight in), knocked back by a hit;
 *   - a bite with a wind-up you can read and step out of (its kind's own length), held through the survivor's guard
 *     (LEG-04); it never harms a construction nor opens a door (ENEMIES §3.1, §3.4);
 *   - THE END (INI-02): at 0 hp a real animal or a person SURRENDERS (`routed`): it stops being a target (every
 *     targeting skips hp <= 0), stands a moment, flees at 1.2x its speed from the nearest survivor and leaves the
 *     world in silence (`ZombieDied` Despawned) once it is on nobody's screen, in at most ROUTE_MAX seconds. It never
 *     bleeds and never falls. The spider, a mutant like the bosses, dies like the horde (blood, `Killed`).
 * The credit is paid where hp reached 0 (server/sim/combat.ts -> progress.ts `creatureBeaten`), never as a zombie.
 *
 * Pure and deterministic like the horde (MP-26): the dice are shared/engine/rng's, nothing reads a clock.
 */
import { DESIGN } from "shared/engine/constants";
import { rnd, rndRange } from "shared/engine/rng";
import { angleDiff } from "shared/engine/vec2";
import { PlayerState } from "shared/game/player";
import { WorldData } from "shared/game/world";
import * as Phys from "shared/game/physics";
import { ZombieState, zombieRadius } from "shared/game/entities";
import { CreatureDef, CreatureType, creatureDef } from "shared/data/creatures";
import { HurtBy } from "shared/data/deathCause";
import { SPEED_SCALE } from "shared/sim/types";
import * as Ctx from "shared/sim/ai/context";
import * as Mind from "shared/sim/ai/memory";
import * as Sense from "shared/sim/ai/perception";
import * as T from "shared/sim/ai/creatureTuning";

/**
 * What the horde's brain lends this one, so neither imports the other (a require cycle does not load in Luau): the
 * separation it computed for every body this tick, the tick's shared budget of line-of-sight rays (§6.4: the new bodies
 * spend the horde's, never a budget of their own) and the ONE alpha rule the interest table agrees with (§4.3).
 */
export interface BrainKit {
	readonly sepX: ReadonlyArray<number>;
	readonly sepY: ReadonlyArray<number>;
	/** one ray from the tick's budget; false when it ran out (the look waits for the next tick) */
	readonly takeRay: () => boolean;
	readonly updateAlpha: (refs: Ctx.AiRefs, z: ZombieState, dt: number) => void;
}

const PROBE_OFFSETS: ReadonlyArray<number> = [0, 0.5, -0.5, 1, -1, 1.6, -1.6];

/** the first free heading around the wanted one (the horde's `steer`, for bodies that never queue at a barricade) */
function steer(world: WorldData, z: ZombieState, r: number, wanted: number): number {
	const probe = r + 14;
	for (const off of PROBE_OFFSETS) {
		const a = wanted + off;
		if (Phys.circleBlocked(world, z.x + math.cos(a) * probe, z.y + math.sin(a) * probe, r) === undefined) return a;
	}
	return wanted;
}

/** how far this kind sees against survivor `pi` now: its own range, shortened by the dark as its profile says */
function sightOf(refs: Ctx.AiRefs, def: CreatureDef): number {
	const dark = refs.clock.darkAlpha;
	return def.senses.sight * (1 - dark * (1 - def.senses.dark));
}

/**
 * Is it sure it sees its survivor? Touch is free and through anything; otherwise a staggered look (the kind's range and
 * cone, then one ray from the shared budget), and a certainty that builds as the horde's does (perception.ts).
 */
function sense(
	refs: Ctx.AiRefs,
	z: ZombieState,
	p: PlayerState,
	pi: number,
	def: CreatureDef,
	distP: number,
	dt: number,
	was: number,
	kit: BrainKit,
): boolean {
	if (z.sensedFor !== pi) {
		if ((z.sensedFor ?? -1) >= 0) z.senseCd = 0;
		z.sensedFor = pi;
		z.losClear = false;
		z.notice = 0;
	}
	if (!p.dead && distP < Sense.TOUCH_RANGE) {
		z.notice = 1;
		z.losClear = true;
		return true;
	}
	const sight = sightOf(refs, def);
	z.senseCd = (z.senseCd ?? 0) - dt;
	if ((z.senseCd ?? 0) <= 0) {
		const toP = math.atan2(p.y - z.y, p.x - z.x);
		const inView = !p.dead && distP <= sight && math.abs(angleDiff(z.angleSlow, toP)) <= def.senses.cone;
		if (inView) {
			// no ray left this tick: the last answer stands, and it looks again next tick
			if (!kit.takeRay()) return z.losClear === true && (z.notice ?? 0) >= 1;
			z.losClear = Phys.segmentClear(refs.world, z.x, z.y, p.x, p.y, Sense.blocksSight);
		} else {
			z.losClear = false;
		}
		const interval = Sense.senseInterval(distP);
		z.senseCd = interval;
		if (z.losClear === true) {
			const t = Sense.noticeTime(distP, sight);
			z.notice = was === Mind.Aware.Chasing || t <= 0 ? 1 : math.min(1, (z.notice ?? 0) + interval / t);
		} else {
			z.notice = math.max(0, (z.notice ?? 0) - Sense.NOTICE_DECAY * interval);
		}
	} else if (z.losClear === true && (p.dead || distP > sight)) {
		z.losClear = false;
	}
	return z.losClear === true && (z.notice ?? 0) >= 1;
}

/** the random walk with pauses, from its own dice (shared/engine/rng) */
function wander(z: ZombieState, dt: number): number {
	z.wanderTimer -= dt;
	if (z.wanderTimer <= 0) {
		if (z.wanderPause === true) {
			z.wanderPause = false;
			z.wanderTimer = rndRange(T.WANDER_LEG_MIN, T.WANDER_LEG_MAX);
			z.wanderDir += rndRange(-1.2, 1.2);
		} else {
			z.wanderPause = true;
			z.wanderTimer = rndRange(T.WANDER_PAUSE_MIN, T.WANDER_PAUSE_MAX);
		}
	}
	return z.wanderPause === true ? 0 : z.moveSpeed * T.WANDER_SPEED * SPEED_SCALE;
}

function cancelWindup(z: ZombieState): void {
	z.windup = undefined;
	z.windupMax = undefined;
}

/** the bite (a stab, a peck) lands: the survivor's blood is theirs to bleed; the cause is this kind's */
function bite(refs: Ctx.AiRefs, z: ZombieState, p: PlayerState, pi: number, def: CreatureDef): void {
	const alive = p.hp > 0;
	if (Ctx.hurtPlayer(refs, p, refs.saveOf(p), z.damage)) {
		// the death screen and the analytics say who did it (shared/data/deathCause.ts): an animal, or a raider
		if (alive) p.lastHurt = z.type === CreatureType.Raider ? HurtBy.Raider : HurtBy.Creature;
		p.reactionDir = math.atan2(p.y - z.y, p.x - z.x);
		Ctx.fxBlood(refs, p.x, p.y, 4, "player", p.reactionDir);
		Ctx.fxShake(refs, pi, 3, 0.15);
		Ctx.fxSound(refs, "bite", p.x, p.y);
	}
	z.attackCd = def.recover;
}

/** touching its survivor: the wind-up, held through the guard (LEG-04), then the bite */
function contact(refs: Ctx.AiRefs, z: ZombieState, p: PlayerState, pi: number, def: CreatureDef, dt: number): void {
	if (z.stunned > 0 || (z.stagger ?? 0) > 0 || p.dead) {
		cancelWindup(z);
		return;
	}
	if (z.windup === undefined) {
		if ((z.attackCd ?? 0) > 0) return;
		z.windup = def.windup;
		z.windupMax = def.windup;
		return;
	}
	z.windup = (z.windup ?? 0) - dt;
	if ((z.windup ?? 0) > 0) return;
	if (p.attacked) {
		z.windup = 0;
		return;
	}
	cancelWindup(z);
	bite(refs, z, p, pi, def);
}

/** the heading it walks this tick and the body's facing and walk cycle */
function faceAndAnimate(
	z: ZombieState,
	movedX: number,
	movedY: number,
	face: PlayerState | undefined,
	dt: number,
): void {
	const speed = dt > 0 ? math.sqrt(movedX * movedX + movedY * movedY) / dt : 0;
	if (speed > SPEED_SCALE) z.angle = math.atan2(movedY, movedX);
	if (face !== undefined) z.angle = math.atan2(face.y - z.y, face.x - z.x);
	const diff = angleDiff(z.angleSlow, z.angle);
	const turn = T.TURN_RATE * dt;
	if (math.abs(diff) <= turn) z.angleSlow = z.angle;
	else z.angleSlow += diff > 0 ? turn : -turn;
	if (speed > SPEED_SCALE) {
		const k = math.clamp(speed / math.max(1, z.moveSpeed * SPEED_SCALE), 0.4, 1.6);
		z.feetCycle = ((z.feetCycle ?? 0) + T.FEET_RATE * dt * k) % (math.pi * 2);
	} else {
		z.feetCycle = 0;
	}
}

/** the moment hp reaches 0 for a kind that surrenders: everything it was doing stops (ENEMIES §2.2) */
function surrender(refs: Ctx.AiRefs, z: ZombieState): void {
	z.routed = true;
	z.routeT = 0;
	cancelWindup(z);
	Mind.forget(z);
	z.aware = Mind.Aware.Idle;
	z.detect = false;
	z.detectShow = 0;
	z.notice = 0;
	z.cbits = 0;
	z.cextra = undefined;
	// the server pays the credit where hp reached 0 (combat -> progress `creatureBeaten`): its `onExp` credits nobody
	refs.onExp(z.exp, z.x, z.y);
}

/**
 * A surrendered body: stands a moment, then flees the nearest survivor and leaves once nobody sees it (or ROUTE_MAX
 * has passed). Answers true when it leaves now: in silence, never as a kill (zombieBrain's pass, `routed`).
 */
function rout(refs: Ctx.AiRefs, z: ZombieState, r: number, idx: number, dt: number, kit: BrainKit): boolean {
	if (z.routed !== true) surrender(refs, z);
	z.routeT = (z.routeT ?? 0) + dt;
	z.aware = Mind.Aware.Idle;
	if ((z.routeT ?? 0) >= T.ROUTE_MAX) return true;
	if ((z.routeT ?? 0) >= T.ROUTE_HOLD && !Ctx.onSomeScreen(refs, z.x, z.y)) return true;
	let mx = 0;
	let my = 0;
	if ((z.routeT ?? 0) >= T.ROUTE_HOLD) {
		const qi = Ctx.nearestPlayerIndex(refs, z.x, z.y);
		const q = qi >= 0 ? refs.players[qi] : undefined;
		const away = q !== undefined ? math.atan2(z.y - q.y, z.x - q.x) : z.angleSlow;
		const heading = steer(refs.world, z, r, away);
		const step = z.moveSpeed * T.ROUTE_SPEED * SPEED_SCALE * dt;
		mx = math.cos(heading) * step;
		my = math.sin(heading) * step;
	}
	if (z.reactionSpeed > 0) {
		mx += math.cos(z.reactionDir) * z.reactionSpeed * SPEED_SCALE * dt;
		my += math.sin(z.reactionDir) * z.reactionSpeed * SPEED_SCALE * dt;
	}
	mx += kit.sepX[idx] ?? 0;
	my += kit.sepY[idx] ?? 0;
	const res = Phys.moveActor(refs.world, z.x, z.y, r, mx, my);
	const movedX = res.x - z.x;
	const movedY = res.y - z.y;
	z.x = res.x;
	z.y = res.y;
	faceAndAnimate(z, movedX, movedY, undefined, dt);
	kit.updateAlpha(refs, z, dt);
	return false;
}

/** the spider (a mutant) at 0 hp: dies like the horde -- the horde's blood, then `Killed` (INI-02) */
function die(refs: Ctx.AiRefs, z: ZombieState): void {
	refs.onExp(z.exp, z.x, z.y);
	Ctx.fxBlood(refs, z.x, z.y, 10);
}

/**
 * One non-zombie for one tick. Answers true when it must leave the world now: a surrendered one leaving in silence
 * (`routed` set: a despawn) or the spider dying (a kill) -- zombieBrain's pass removes it and tells which.
 */
export function updateCreature(refs: Ctx.AiRefs, z: ZombieState, idx: number, dt: number, kit: BrainKit): boolean {
	const def = creatureDef(z.type);
	if (def === undefined) return true;
	z.hitFlash = math.max(0, (z.hitFlash ?? 0) - dt);
	if (z.detectShow > 0) z.detectShow = math.max(0, z.detectShow - dt);
	if (z.stunned > 0) z.stunned = math.max(0, z.stunned - dt);
	if ((z.stagger ?? 0) > 0) z.stagger = math.max(0, (z.stagger ?? 0) - dt);
	if ((z.attackCd ?? 0) > 0) z.attackCd = math.max(0, (z.attackCd ?? 0) - dt);
	z.reactionSpeed = math.min(T.REACTION_MAX, z.reactionSpeed);
	if (z.reactionSpeed > 0) z.reactionSpeed = math.max(0, z.reactionSpeed - DESIGN.REACTION_FRICTION * dt);
	const r = zombieRadius(z);
	if (z.hp <= 0) {
		if (def.surrenders) return rout(refs, z, r, idx, dt, kit);
		die(refs, z);
		return true;
	}

	let pi = Ctx.targetIndexFor(refs, z.x, z.y);
	if (pi < 0) pi = 0;
	const p = refs.players[pi];
	let distP = Ctx.actorDist(z.x, z.y, p.x, p.y);
	const was = z.aware ?? Mind.Aware.Idle;
	const sure = sense(refs, z, p, pi, def, distP, dt, was, kit);
	if (!sure && z.losClear === true && !p.dead) Mind.report(z, p.x, p.y);
	const action = Mind.think(z, dt, sure, p.x, p.y, z.x, z.y);
	const now = Mind.awareOf(action);
	z.aware = now;
	if (now === Mind.Aware.Chasing && was !== Mind.Aware.Chasing) {
		z.detectShow = 1;
	} else if (now === Mind.Aware.Idle && was !== Mind.Aware.Idle) {
		z.notice = 0;
		z.wanderPause = true;
		z.wanderTimer = T.GIVE_UP_PAUSE;
	}

	// ---- the walk it wants (u/s along `heading`) ----------------------------------------------------
	const world = refs.world;
	const frozen = z.stunned > 0 || (z.stagger ?? 0) > 0;
	const phase = (z.id * 2.399) % (math.pi * 2);
	let heading = z.angleSlow;
	let speed = 0;
	/** whom it faces this tick, whatever way it walks (its wind-up, the last metres of a chase) */
	let face: PlayerState | undefined;
	if (frozen) {
		speed = 0;
	} else if ((z.windup ?? 0) > 0) {
		heading = math.atan2(z.y - p.y, z.x - p.x);
		speed = T.WINDUP_BACK;
		face = p;
	} else if (action === "chase") {
		const along = distP > T.DIRECT_CHASE ? refs.field.heading(z.x, z.y) : undefined;
		heading = steer(world, z, r, along ?? math.atan2(p.y - z.y, p.x - z.x));
		speed = z.moveSpeed * SPEED_SCALE;
	} else if (action === "goto") {
		const gx = z.lastSeenX ?? p.x;
		const gy = z.lastSeenY ?? p.y;
		heading = steer(world, z, r, math.atan2(gy - z.y, gx - z.x));
		speed = z.moveSpeed * T.SUSPICIOUS_SPEED * SPEED_SCALE;
	} else if (action === "search") {
		if (Mind.searchWalk(z, phase, dt, z.x, z.y)) {
			const sx = Mind.searchPointX(z, phase);
			const sy = Mind.searchPointY(z, phase);
			heading = steer(world, z, r, math.atan2(sy - z.y, sx - z.x));
			speed = z.moveSpeed * T.SEARCH_SPEED * SPEED_SCALE;
		} else {
			z.angle = Mind.lookAngle(z, phase);
		}
	} else {
		speed = wander(z, dt);
		heading = z.wanderDir;
	}
	if (action === "chase" && distP < 100) face = p;

	// ---- move: the walk, the knockback and the crowd, through real collision ----------------------
	let mx = math.cos(heading) * speed * dt;
	let my = math.sin(heading) * speed * dt;
	if (z.reactionSpeed > 0) {
		mx += math.cos(z.reactionDir) * z.reactionSpeed * SPEED_SCALE * dt;
		my += math.sin(z.reactionDir) * z.reactionSpeed * SPEED_SCALE * dt;
	}
	mx += kit.sepX[idx] ?? 0;
	my += kit.sepY[idx] ?? 0;
	const res = Phys.moveActor(world, z.x, z.y, r, mx, my);
	let movedX = res.x - z.x;
	let movedY = res.y - z.y;
	z.x = res.x;
	z.y = res.y;
	// a wall in a wander's way turns it round (it never chews through anything: no construction, no door)
	if (res.hit !== undefined && action === "idle") z.wanderDir = rnd() * math.pi * 2;

	// ---- the survivor is a solid body: stop at contact, wind up, bite ------------------------------
	const minD = r + Phys.PLAYER_RADIUS;
	const dx = z.x - p.x;
	const dy = z.y - p.y;
	distP = math.sqrt(dx * dx + dy * dy);
	if (distP < minD) {
		const nx = distP > 0.01 ? dx / distP : 1;
		const ny = distP > 0.01 ? dy / distP : 0;
		const back = Phys.moveActor(world, z.x, z.y, r, nx * (minD - distP), ny * (minD - distP));
		movedX += back.x - z.x;
		movedY += back.y - z.y;
		z.x = back.x;
		z.y = back.y;
		distP = Ctx.actorDist(z.x, z.y, p.x, p.y);
	}
	if (distP <= minD + 3 || ((z.windup ?? 0) > 0 && distP <= minD + T.BITE_REACH)) {
		contact(refs, z, p, pi, def, dt);
	} else if (z.windup !== undefined) {
		// the survivor stepped out of the wind-up: it misses and has to recover
		cancelWindup(z);
		z.attackCd = math.max(z.attackCd ?? 0, T.WHIFF_RECOVER);
	}
	if ((z.windup ?? 0) > 0) face = p;
	faceAndAnimate(z, movedX, movedY, face, dt);
	kit.updateAlpha(refs, z, dt);
	return false;
}
