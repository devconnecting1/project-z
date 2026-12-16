#!/usr/bin/env node
/*
 * The five non-zombies (docs/ENEMIES.md, slice F1 "Fundação"; DESIGN_RULES INI-01, INI-02, INI-04): the feral dog, the
 * crow, the rat swarm, the raider and the giant spider, types 6..10 of the zombie path, through the REAL shared and
 * server code (the TypeScript itself, with the Luau shims of tools/luau-shim.mjs):
 *
 *   1) the data: one row per type in order, `isCreature`, who surrenders (all but the spider), `zombieDef` answering
 *      their rows, `createCreature` with every field of theirs born at once, the day raising hp and damage but never
 *      the speed, the pack's alpha, the hours;
 *   2) the wire, note 28 of shared/net/protocol.ts: bit 7 of `meta` as the type's 4th bit (6..10 travel, 11..15 are
 *      refused), the per-type flags (shared/net/creatureWire.ts: the surrender in bit 5, the brains' bits 3/4/6, the
 *      rats' count in `extra`, the variant in `big`), the client's mirror, and a fuzz of records and raw meta bytes;
 *   3) the surrender (INI-02) on the real ServerSimulation: a dog, a crow, the rats and a raider beaten to 0 hp stop
 *      being targets (a second blow changes nothing), never throw blood (fur, feathers or cloth instead), flee and
 *      leave as a Despawned -- never a Killed -- within ROUTE_MAX; the spider dies like the horde (blood, Killed);
 *   4) the separate credit (INI-04): XP and assists as a zombie's, CreaturesBeaten / RaidersRouted and the kind's bit,
 *      and NOTHING of a zombie's -- zombieKills, Horde Breaker, the session's kills (the match board), the night's
 *      tally (BestNight) -- while a walker's kill still moves them; an admin's spawn and an assisted run pay nothing;
 *   5) the ceilings and the natural channel (INI-01, ENEMIES §2.4, §2.9): nothing without the server's word, nothing
 *      on day 1, each kind in its hours, its group per cluster and its ceiling per server, CREATURE_CAP in all, never
 *      inside MP-09's safe radius, the 150 never passed, and the kinds whose place is the seed's left for their slice;
 *   6) the night is the horde's: at the ceiling a wave walker takes the place of the farthest non-zombie nobody fights
 *      nor sees, and of no other -- the day's ambient walker never does.
 *
 * Usage: node tools/test-creatures.mjs   (npm run test:creatures)
 */
import { join } from "node:path";
import { installShims } from "./luau-shim.mjs";

const { SRC, require } = installShims({ seed: 7 });

const CR = require(join(SRC, "shared/data/creatures.ts"));
const { ZOMBIES, zombieDef } = require(join(SRC, "shared/data/zombies.ts"));
const ENT = require(join(SRC, "shared/game/entities.ts"));
const CFG = require(join(SRC, "shared/net/mpConfig.ts"));
const P = require(join(SRC, "shared/net/protocol.ts"));
const CW = require(join(SRC, "shared/net/creatureWire.ts"));
const FXW = require(join(SRC, "shared/net/fxWire.ts"));
const SAVE = require(join(SRC, "shared/game/save.ts"));
const { PlayStat } = require(join(SRC, "shared/data/stats.ts"));
const TIT = require(join(SRC, "shared/data/titles.ts"));
const DC = require(join(SRC, "shared/data/deathCause.ts"));
const { createWorld } = require(join(SRC, "shared/game/world.ts"));
const Ctx = require(join(SRC, "shared/sim/ai/context.ts"));
const { Population, MP09_SAFE_RADIUS } = require(join(SRC, "shared/sim/ai/population.ts"));
const T = require(join(SRC, "shared/sim/ai/creatureTuning.ts"));
const { ServerSimulation } = require(join(SRC, "server/sim/simulation.ts"));
const { WorldClock } = require(join(SRC, "server/sim/waves.ts"));
const { createServerPlayer } = require(join(SRC, "server/sim/players.ts"));
const { Progress } = require(join(SRC, "server/sim/progress.ts"));
const { DeathCause } = require(join(SRC, "server/sim/zombies.ts"));
const REP = require(join(SRC, "server/net/replication.ts"));

let failures = 0;
let checks = 0;
function check(ok, what, detail) {
	checks += 1;
	if (ok) return true;
	failures += 1;
	console.log(`  FALHOU: ${what}${detail !== undefined ? ` -- ${detail}` : ""}`);
	return false;
}
function checkEq(got, want, what) {
	return check(got === want, what, got === want ? undefined : `esperado ${want}, veio ${got}`);
}
function section(title, fn) {
	console.log(`\n${title}`);
	fn();
}

const TYPES = [6, 7, 8, 9, 10];
const NAMES = { 6: "dog", 7: "crow", 8: "rats", 9: "raider", 10: "spider" };

// ================================================================ 1) the data

section("1) a tabela: tipos 6..10 em ordem, isCreature, quem se rende, createCreature com tudo de nascenca", () => {
	checkEq(CR.CREATURES.length, 5, "cinco linhas");
	check(
		CR.CREATURES.every((d, i) => d.id === CR.CREATURE_TYPE_MIN + i),
		"uma linha por tipo, em ordem (6..10)",
	);
	checkEq(CR.CREATURE_TYPE_MAX, CFG.ZOMBIE_TYPE_MAX, "o ultimo tipo e o ZOMBIE_TYPE_MAX do fio");
	checkEq(ZOMBIES.length + CR.CREATURES.length, CFG.ZOMBIE_TYPE_MAX, "zumbis 1..5 + nao-zumbis 6..10");
	for (let t = -1; t <= 16; t++) {
		checkEq(CR.isCreature(t), t >= 6 && t <= 10, `isCreature(${t})`);
	}
	for (const t of TYPES) {
		checkEq(CR.surrenders(t), t !== 10, `${NAMES[t]}: ${t !== 10 ? "se rende" : "morre como a horda"} (INI-02)`);
		checkEq(zombieDef(t), CR.creatureDef(t), `zombieDef(${t}) e a linha do ${NAMES[t]}`);
		checkEq(CR.creatureKindBit(t), t - 6, `o bit do ${NAMES[t]} em CreatureKinds`);
		checkEq(CR.creatureDef(t).hitDebris === undefined, t === 10, `${NAMES[t]}: sangue so na aranha`);
	}
	checkEq(CR.creatureDef(5), undefined, "um zumbi nao tem linha de nao-zumbi");
	checkEq(zombieDef(11).id, 1, "um tipo desconhecido cai no walker, como antes");
	checkEq(CR.CREATURE_KIND_COUNT, TIT.CREATURE_KINDS, "os bits do titulo = os tipos");

	const KEYS = ["routed", "routeT", "variant", "cbits", "attackCd", "group", "homeX", "homeY", "count"];
	for (const t of TYPES) {
		const def = CR.creatureDef(t);
		const a = ENT.createCreature(t, 100, 200, 1);
		const b = ENT.createCreature(t, 100, 200, 30);
		check(
			KEYS.every(k => Object.prototype.hasOwnProperty.call(a, k) && a[k] !== undefined),
			`${NAMES[t]}: todo campo proprio nasce no createCreature`,
			KEYS.filter(k => a[k] === undefined).join(", "),
		);
		checkEq(a.type, t, `${NAMES[t]}: o tipo`);
		checkEq(a.special, false, `${NAMES[t]}: nunca um especial (a cota dos especiais e da horda)`);
		checkEq(a.routed, false, `${NAMES[t]}: nasce de pe`);
		checkEq(a.hp, def.hp, `${NAMES[t]}: hp do dia 1`);
		checkEq(a.damage, def.dmg, `${NAMES[t]}: dano do dia 1`);
		checkEq(a.moveSpeed, def.speed, `${NAMES[t]}: velocidade da tabela`);
		check(b.hp > a.hp && b.damage >= a.damage, `${NAMES[t]}: o dia sobe hp e dano`);
		checkEq(b.moveSpeed, a.moveSpeed, `${NAMES[t]}: o dia nunca sobe a velocidade (ENEMIES §3)`);
		checkEq(a.exp, def.exp, `${NAMES[t]}: o XP da tabela`);
		checkEq(ENT.zombieRadius(a), def.radius, `${NAMES[t]}: o raio da tabela`);
		checkEq(CR.creatureDef(t).fromDay >= 2, true, `${NAMES[t]}: nunca no dia 1 do mundo`);
	}
	const alpha = ENT.createCreature(6, 0, 0, 1, true);
	check(
		alpha.variant === true && alpha.scale === ENT.DOG_ALPHA_SCALE && alpha.hp === 110 && alpha.exp === 20,
		"o alfa da matilha: 1,25x, 110 de hp, 20 XP",
	);
	const z = ENT.createZombie(1, 0, 0, 1);
	checkEq(z.special, false, "um walker continua nao especial");
	checkEq(ENT.createZombie(3, 0, 0, 1).special, true, "um explosivo continua especial");
	// the hours: [from, to), wrapping past midnight; from = to is all day
	const dog = CR.creatureDef(6);
	check(CR.creatureOutAt(dog, 5) && CR.creatureOutAt(dog, 7) && !CR.creatureOutAt(dog, 8), "cao: 05-08");
	const rats = CR.creatureDef(8);
	check(CR.creatureOutAt(rats, 23) && CR.creatureOutAt(rats, 2) && !CR.creatureOutAt(rats, 12), "ratos: 19-05");
	check(
		[0, 6, 13, 23].every(h => CR.creatureOutAt(CR.creatureDef(10), h)),
		"aranha: o dia inteiro",
	);
});

// ================================================================ 2) the wire

function rint(a, b) {
	return a + Math.floor(Math.random() * (b - a + 1));
}
function record(t, flags, extra, big, aware) {
	return {
		netId: rint(1, 65535),
		x: rint(0, 4000),
		y: rint(0, 4000),
		angle: 0,
		flags,
		type: t,
		big,
		mid: false,
		aware,
		extra,
	};
}
function roundTrip(z) {
	const res = P.encodeSnapshot({ tick: 3, players: [], zombies: [z], bosses: [] });
	return P.decodeSnapshotPart(res.parts[0])?.zombies[0];
}

section("2) o fio, nota 28: bit 7 do meta e o 4o bit do tipo, bits por tipo, espelho do cliente, fuzz", () => {
	// every type, every awareness, both `big`, a few flags and an extra
	for (let t = 1; t <= CFG.ZOMBIE_TYPE_MAX; t++) {
		for (let a = 0; a <= P.ZOMBIE_AWARE_MAX; a++) {
			const z = record(t, 32 + 8, t * 3, a % 2 === 1, a);
			const back = roundTrip(z);
			check(
				back !== undefined &&
					back.type === t &&
					back.aware === a &&
					back.big === z.big &&
					back.flags === z.flags &&
					back.extra === z.extra,
				`tipo ${t}, consciencia ${a}: ida e volta`,
			);
		}
	}
	// the encoder clamps a type past the data instead of writing 11..15
	checkEq(
		roundTrip(record(13, 0, undefined, false, 0))?.type,
		CFG.ZOMBIE_TYPE_MAX,
		"o codificador grampeia 13 em 10",
	);
	// raw meta bytes: a valid type is 1..10, 11..15 and 0 are refused, the awareness and big never move the type
	const one = P.encodeSnapshot({ tick: 1, players: [], zombies: [record(1, 0, undefined, false, 0)], bosses: [] });
	const bytes = [];
	for (let i = 0; i < buffer.len(one.parts[0]); i++) bytes.push(buffer.readu8(one.parts[0], i));
	const toBuf = arr => {
		const b = buffer.create(arr.length);
		arr.forEach((v, i) => buffer.writeu8(b, i, v));
		return b;
	};
	const metaAt = bytes.length - 1;
	let refused = 0;
	for (let meta = 0; meta < 256; meta++) {
		const b = bytes.slice();
		b[metaAt] = meta;
		const d = P.decodeSnapshotPart(toBuf(b));
		const want = (meta % 8) + (meta >= 128 ? 8 : 0);
		if (want < 1 || want > CFG.ZOMBIE_TYPE_MAX) {
			if (d === undefined) refused += 1;
			else check(false, `meta ${meta} (tipo ${want}) devia ser recusado`);
		} else {
			const z = d?.zombies[0];
			check(
				z !== undefined &&
					z.type === want &&
					z.aware === Math.floor(meta / 32) % 4 &&
					z.big === ((meta & 8) !== 0) &&
					z.mid === ((meta & 16) !== 0),
				`meta ${meta}: tipo ${want}, consciencia e grande nos bits de sempre`,
			);
		}
	}
	// type 0: bit 7 clear and bits 0-2 zero (16 bytes); 11..15: bit 7 set and bits 0-2 = 3..7 (5 x 16 bytes)
	checkEq(refused, 16 + 80, "recusados: tipo 0 (16 bytes) e 11..15 (80 bytes)");

	// the per-type bits (creatureWire.ts)
	for (const t of TYPES) {
		const z = ENT.createCreature(t, 0, 0, 3, t === 6 || t === 9);
		z.cbits = 255;
		const flags = CW.creatureFlags(z);
		checkEq(flags & 7, 0, `${NAMES[t]}: os bits 0-2 nunca vem do cerebro proprio`);
		checkEq(flags & 32, 0, `${NAMES[t]}: de pe, nunca o bit da rendicao`);
		checkEq(flags & ~CW.CREATURE_STATE_BITS & 255, 0, `${NAMES[t]}: so os bits 3, 4 e 6 do cerebro`);
		z.hp = 0;
		checkEq(
			(CW.creatureFlags(z) & CW.CREATURE_ROUTED_BIT) !== 0,
			t !== 10,
			`${NAMES[t]}: com 0 de hp o bit 5 diz ${t !== 10 ? "rendido" : "nada (a aranha morre)"}`,
		);
		checkEq(CW.creatureBig(z), t === 6 || t === 9, `${NAMES[t]}: o variante vai no big`);
		// the server's block
		const block = REP.zombieBlockOf(z, 77, false);
		checkEq(block.type, t, `${NAMES[t]}: o bloco do servidor leva o tipo`);
		checkEq(block.flags & 32, t !== 10 ? 32 : 0, `${NAMES[t]}: o bloco leva a rendicao`);
		checkEq(block.big, t === 6 || t === 9, `${NAMES[t]}: o bloco leva o variante`);
	}
	const swarm = ENT.createCreature(8, 0, 0, 1);
	checkEq(CW.creatureExtra(swarm), Math.ceil(swarm.hp / CW.RAT_HP), "ratos: o extra e quantos (pelo hp, ate a F4)");
	swarm.count = 9;
	checkEq(CW.creatureExtra(swarm), 9, "ratos: o extra e a contagem quando o cerebro a tem");
	checkEq(CW.creatureExtra(ENT.createCreature(6, 0, 0, 1)), undefined, "cao sem byte proprio: nenhum extra");
	// a zombie's block never changes (jump height, spit)
	const jumper = ENT.createZombie(5, 0, 0, 3);
	jumper.jumping = true;
	jumper.jumpHeight = 20;
	const jb = REP.zombieBlockOf(jumper, 5, false);
	check(jb.flags === P.ZombieFlag.Jumping && jb.extra === 20, "um saltador continua com o bit e a altura de sempre");
	const big = ENT.createZombie(1, 0, 0, 3);
	big.scale = 1.4;
	checkEq(REP.zombieBlockOf(big, 6, false).big, true, "o walker grande continua big");

	// the client's mirror of a surrendered raider and of a standing rat swarm
	const m = ENT.createZombie(1, 0, 0, 1);
	m.type = 9;
	CW.mirrorCreature(m, 1 + 32 + 16, 0, true);
	check(
		m.routed === true && m.hp === 1 && m.jumping === false && m.rush === false && m.fuse === -1 && m.aware === 0,
		"espelho: rendido, de pe, nunca saltador, investida ou pavio, sem marca",
	);
	checkEq(m.cbits, 16, "espelho: o bit 4 do saqueador (mirando) chega ao cerebro da vista");
	const r = ENT.createZombie(1, 0, 0, 1);
	r.type = 8;
	CW.mirrorCreature(r, 0, 11, false);
	check(r.routed === false && r.count === 11, "espelho: o enxame com 11 ratos");

	// fuzz: random records of every type round-trip as they were sent (within the wire's own masks)
	let bad = 0;
	for (let i = 0; i < 20000; i++) {
		const t = rint(1, CFG.ZOMBIE_TYPE_MAX);
		const extra = Math.random() < 0.5 ? rint(0, 255) : undefined;
		const z = record(t, rint(0, 127), extra, Math.random() < 0.5, rint(0, 3));
		const back = roundTrip(z);
		if (
			back === undefined ||
			back.type !== t ||
			back.flags !== z.flags ||
			back.big !== z.big ||
			back.aware !== z.aware ||
			back.extra !== z.extra
		) {
			bad += 1;
		}
	}
	checkEq(bad, 0, "fuzz: 20 000 registros de todos os tipos voltam iguais");
	// fuzz: random bytes in the meta of a record never decode a type outside 1..10
	let outside = 0;
	for (let i = 0; i < 5000; i++) {
		const b = bytes.slice();
		b[metaAt] = rint(0, 255);
		b[metaAt - 1] = rint(0, 127);
		const d = P.decodeSnapshotPart(toBuf(b));
		const t = d?.zombies[0]?.type;
		if (t !== undefined && (t < 1 || t > CFG.ZOMBIE_TYPE_MAX)) outside += 1;
	}
	checkEq(outside, 0, "fuzz: nenhum byte de meta decodifica um tipo fora de 1..10");
	// the hit materials are appended to the debris table, after glass
	for (const t of TYPES) {
		const mat = CR.creatureDef(t).hitDebris;
		if (mat !== undefined)
			checkEq(FXW.debrisMaterialOf(FXW.debrisMaterialId(mat)), mat, `${NAMES[t]}: ${mat} no fio`);
	}
});

// ================================================================ the real server

const SIM_HZ = 60;
function town({ day = 3, hour = 12, creatures = false } = {}) {
	const world = createWorld(6000, 6000);
	const clock = new WorldClock({ day, dayTime: hour });
	const sim = new ServerSimulation({ world, clock, zombies: true, creatures });
	const fx = [];
	sim.onFx = e => fx.push(e);
	return { sim, world, clock, fx };
}
function arrive(t, slot, x, y, save = SAVE.defaultSave()) {
	const sp = createServerPlayer({ slot, userId: 900 + slot, name: `s${slot}` }, save, x, y, t.sim.tick, SIM_HZ);
	t.sim.add(sp);
	return sp;
}
/** the horde without the town's own walkers, so a test sees only what it put there */
function quietHorde(t) {
	const h = t.sim.horde;
	for (let i = h.zombies.length - 1; i >= 0; i--) if (!CR.isCreature(h.zombies[i].type)) h.zombies.splice(i, 1);
}
function put(t, type, x, y, opts = {}) {
	const z = ENT.createCreature(type, x, y, t.clock.day, opts.variant === true);
	if (opts.unpaid) z.unpaid = true;
	z.alpha = 1;
	t.sim.horde.zombies.push(z);
	return z;
}
function steps(t, n, each) {
	for (let i = 0; i < n; i++) {
		t.sim.step();
		if (each !== undefined && each(i) === true) return i + 1;
	}
	return n;
}

// ================================================================ 3) the surrender

section(
	"3) rendicao (INI-02): de pe ate 0 de hp, depois nunca mais alvo, sem sangue, sai em silencio; a aranha morre",
	() => {
		for (const t0 of TYPES) {
			const t = town();
			const sp = arrive(t, 0, 3000, 3000);
			t.sim.step();
			const c = put(t, t0, 3160, 3000);
			t.sim.step();
			quietHorde(t);
			const netId = t.sim.horde.netIdOf(c);
			check(netId > 0, `${NAMES[t0]}: tem netId`);
			t.fx.length = 0;
			t.sim.combat.hitZombieWith(sp, c, c.hp + 50, 0, 0);
			const blood = t.fx.filter(e => e.t === P.FxType.Blood).length;
			const debris = t.fx.filter(e => e.t === P.FxType.Debris);
			const def = CR.creatureDef(t0);
			if (def.surrenders) {
				checkEq(blood, 0, `${NAMES[t0]}: o golpe nao solta sangue`);
				check(
					debris.length === 1 && debris[0].material === FXW.debrisMaterialId(def.hitDebris),
					`${NAMES[t0]}: solta ${def.hitDebris} no lugar do sangue`,
				);
			} else {
				check(blood === 1 && debris.length === 0, `${NAMES[t0]}: sangra o vermelho da horda`);
			}
			check(c.hp <= 0, `${NAMES[t0]}: 0 de hp`);
			const exp = sp.save.exp;
			const level = sp.save.level;
			// a second blow on a body at 0: nothing at all (no hp, no stat, no XP, no fx)
			const statsBefore = sp.save.stats.slice();
			t.fx.length = 0;
			t.sim.combat.hitZombieWith(sp, c, 999, 5, 1);
			check(
				t.fx.length === 0 &&
					sp.save.exp === exp &&
					sp.save.level === level &&
					sp.save.stats.join() === statsBefore.join(),
				`${NAMES[t0]}: ja rendido/morto, um segundo golpe nao faz nada`,
			);
			const deaths = [];
			let gone = -1;
			const max = Math.ceil((T.ROUTE_MAX + 0.5) * SIM_HZ);
			const startX = c.x;
			steps(t, max, i => {
				if (i === 0 && def.surrenders) {
					check(
						c.routed === true && c.aware === 0,
						`${NAMES[t0]}: rendido no tick seguinte, sem estado de caca`,
					);
					const block = REP.zombieBlockOf(c, netId, false);
					check((block.flags & 32) !== 0, `${NAMES[t0]}: o registro leva o bit da rendicao`);
				}
				t.sim.horde.takeDeaths(deaths);
				const d = deaths.find(e => e.netId === netId);
				if (d !== undefined) {
					gone = i;
					return true;
				}
				return false;
			});
			const d = deaths.find(e => e.netId === netId);
			if (def.surrenders) {
				check(
					d !== undefined && d.cause === DeathCause.Despawned,
					`${NAMES[t0]}: sai como Despawned, nunca Killed`,
				);
				check(
					gone >= Math.floor(T.ROUTE_HOLD * SIM_HZ) - 1,
					`${NAMES[t0]}: fica parado ${T.ROUTE_HOLD} s antes de sumir`,
				);
				check(
					gone <= Math.ceil(T.ROUTE_MAX * SIM_HZ) + 1,
					`${NAMES[t0]}: some em no maximo ${T.ROUTE_MAX} s`,
					`tick ${gone}`,
				);
				check(Math.abs(c.x - 3000) > Math.abs(startX - 3000), `${NAMES[t0]}: fugiu para longe do sobrevivente`);
			} else {
				check(
					d !== undefined && d.cause === DeathCause.Killed && gone <= 1,
					`${NAMES[t0]}: morre como a horda (Killed)`,
				);
			}
			checkEq(t.sim.horde.zombies.includes(c), false, `${NAMES[t0]}: fora do mundo`);
		}
		// a surrendered body is no target for anything the server aims: a shot ray passes it
		const t = town();
		const sp = arrive(t, 0, 3000, 3000);
		t.sim.step();
		const dog = put(t, 6, 3100, 3000);
		quietHorde(t);
		dog.hp = 0;
		dog.routed = true;
		dog.routeT = 0.1;
		check(
			t.sim.combat.hitZombieWith(sp, dog, 50, 0, 0) === undefined && dog.hp === 0,
			"o combate ignora um rendido",
		);
	},
);

// ================================================================ 4) the credit

section("4) credito separado (INI-04): XP e assistencia, CreaturesBeaten, RaidersRouted, o bit; nada de zumbi", () => {
	const t = town();
	const a = arrive(t, 0, 3000, 3000);
	const b = arrive(t, 1, 3050, 3000);
	t.sim.step();
	quietHorde(t);
	const credited = [];
	const prog = t.sim.progress;
	for (const t0 of TYPES) {
		const c = put(t, t0, 3150, 3000 + t0 * 30);
		const kills0 = a.save.zombieKills;
		const exp0 = a.save.exp + a.save.level * 1e6;
		const bExp0 = b.save.exp + b.save.level * 1e6;
		const beaten0 = a.save.stats[PlayStat.CreaturesBeaten];
		const raiders0 = a.save.stats[PlayStat.RaidersRouted];
		// b hurts it first: an assist (MP-15)
		t.sim.combat.hitZombieWith(b, c, 1, 0, 0);
		t.sim.combat.hitZombieWith(a, c, c.hp + 1, 0, 0);
		credited.push(t0);
		checkEq(a.save.zombieKills, kills0, `${NAMES[t0]}: zombieKills nao se mexe`);
		check(a.save.exp + a.save.level * 1e6 > exp0, `${NAMES[t0]}: o XP do golpe final`);
		check(b.save.exp + b.save.level * 1e6 > bExp0, `${NAMES[t0]}: a assistencia ganha a parte dela (MP-15)`);
		checkEq(a.save.stats[PlayStat.CreaturesBeaten], beaten0 + 1, `${NAMES[t0]}: +1 CreaturesBeaten`);
		checkEq(
			a.save.stats[PlayStat.RaidersRouted],
			raiders0 + (t0 === 9 ? 1 : 0),
			`${NAMES[t0]}: RaidersRouted ${t0 === 9 ? "+1" : "igual"}`,
		);
		checkEq(b.save.stats[PlayStat.CreaturesBeaten], 0, `${NAMES[t0]}: a assistencia nao conta como derrotado`);
	}
	checkEq(a.save.titleStats[TIT.TitleStat.CreatureKinds], 31, "os cinco bits de CreatureKinds");
	checkEq(a.save.titleStats[TIT.TitleStat.ZombieKinds], 0, "nenhum bit de zumbi (o Tracker so ve zumbi)");
	checkEq(prog.statsOf(0).kills, 0, "o placar da partida (MP-23): zero zumbis postos no chao");
	check(!SAVE.ownsTitle(a.save, TIT.TitleId.HordeBreaker), "nenhum Horde Breaker");
	// the night's tally (BestNight, MON-05's nights) is fed only by `killCredited`: never by a non-zombie
	let nightKills = 0;
	const saveN = SAVE.defaultSave();
	const progN = new Progress({ saveOf: () => saveN, killCredited: () => (nightKills += 1) });
	for (const t0 of TYPES) progN.creatureBeaten(100 + t0, 10, 0, 0, t0);
	checkEq(nightKills, 0, "a contagem da noite (BestNight) nao ouve nenhum nao-zumbi");
	progN.zombieKilled(99, 10, 0, 0, 1, -1);
	checkEq(nightKills, 1, "...e ouve um zumbi, como sempre");
	// many more: still never a zombie's title
	for (let i = 0; i < TIT.HORDE_BREAKER_KILLS + 5; i++) prog.creatureBeaten(5000 + i, 8, 0, 0, 6);
	checkEq(a.save.zombieKills, 0, `${TIT.HORDE_BREAKER_KILLS + 5} caes depois: zombieKills 0`);
	check(!SAVE.ownsTitle(a.save, TIT.TitleId.HordeBreaker), "...e nenhum Horde Breaker");
	// a walker still counts as it always did (the same path, untouched)
	const w = ENT.createZombie(1, 3150, 3300, 3);
	t.sim.horde.zombies.push(w);
	t.sim.combat.hitZombieWith(a, w, w.hp + 1, 0, 0);
	checkEq(a.save.zombieKills, 1, "um walker continua contando em zombieKills");
	checkEq(prog.statsOf(0).kills, 1, "...e no placar da partida");
	// an admin's spawn pays nobody
	const unpaid = put(t, 9, 3150, 2800, { unpaid: true });
	const s0 = a.save.stats.join();
	const e0 = a.save.exp;
	t.sim.combat.hitZombieWith(a, unpaid, unpaid.hp + 1, 0, 0);
	check(a.save.stats.join() === s0 && a.save.exp === e0, "o spawn do admin (unpaid) nao paga nada");
	// an assisted run (§9.3): XP yes, the counters no
	const saveC = SAVE.defaultSave();
	const progC = new Progress({ saveOf: () => saveC, paysRewards: () => false });
	progC.creatureBeaten(1, 25, 0, 0, 9);
	check(
		saveC.stats[PlayStat.CreaturesBeaten] === 0 && saveC.titleStats[TIT.TitleStat.CreatureKinds] === 0,
		"uma run assistida nao conta derrotados nem tipos",
	);
	// a machine's surrender: its survivor gets the XP only
	const saveM = SAVE.defaultSave();
	const progM = new Progress({ saveOf: () => saveM });
	const pay = progM.creatureBeaten(2, 25, 0, 0, 6, true);
	check(pay.length === 1 && pay[0].exp === 25 && saveM.stats[PlayStat.CreaturesBeaten] === 0, "a torreta: so o XP");
	// the causes of death of a survivor
	checkEq(DC.deathKindOf({ x: 0, y: 0, lastHurt: DC.HurtBy.Creature }, []), DC.DeathKind.Creature, "morte: animal");
	checkEq(DC.deathKindOf({ x: 0, y: 0, lastHurt: DC.HurtBy.Raider }, []), DC.DeathKind.Raider, "morte: saqueador");
	checkEq(
		DC.deathKindOf({ x: 0, y: 0, lastHurt: DC.HurtBy.Raider }, [{ x: 10, y: 0, hp: 100 }]),
		DC.DeathKind.Boss,
		"perto de um chefe vivo continua chefe",
	);
});

section("4b) a mordida de um nao-zumbi fere pelo servidor e diz quem foi", () => {
	const t = town();
	const sp = arrive(t, 0, 3000, 3000);
	t.sim.step();
	quietHorde(t);
	const dog = put(t, 6, 3000 + 40, 3000);
	const raider = put(t, 9, 3000 - 45, 3000);
	const hp0 = sp.state.hp;
	steps(t, SIM_HZ * 3);
	check(sp.state.hp < hp0, "o cao e o saqueador mordem (vento, guarda, mordida)");
	check(
		sp.state.lastHurt === DC.HurtBy.Creature || sp.state.lastHurt === DC.HurtBy.Raider,
		"a causa e de nao-zumbi",
		`lastHurt ${sp.state.lastHurt}`,
	);
	check(dog.hp > 0 && raider.hp > 0, "e continuam de pe (nada os feriu)");
});

// ================================================================ 5) the ceilings and the channel

function fakeClock({ day = 3, hour = 12, night = false } = {}) {
	return {
		day,
		dayTime: hour,
		darkAlpha: night ? 0.9 : 0,
		isNight: night,
		isRaining: false,
		weather: 0,
		fog: 0,
		thunderMask: 1,
		morningCount: 0,
		soundMatters: () => true,
		waveQueues: [0, 0, 0],
		specialWaveQueues: [0, 0, 0],
		wave1Active: false,
		wave2Active: false,
		wave3Active: false,
	};
}
function fakeRefs(players, clock, creatures) {
	return {
		world: createWorld(9000, 9000),
		players,
		zombies: [],
		bosses: [],
		bullets: [],
		fx: [],
		clock,
		field: { heading: () => undefined, targetOf: () => -1, costAt: () => undefined },
		ai: Ctx.newBrainState(),
		saveOf: () => SAVE.defaultSave(),
		onExp: () => {},
		creatures,
	};
}
function survivor(x, y) {
	return { x, y, dead: false, hp: 100, hpMax: 100 };
}
function run(pop, refs, seconds, dt = 0.25, each) {
	for (let s = 0; s < seconds; s += dt) {
		pop.update(refs, dt);
		if (each !== undefined) each();
	}
}
const count = (refs, type) =>
	refs.zombies.filter(z => (type === undefined ? CR.isCreature(z.type) : z.type === type)).length;

section("5) os tetos e o canal natural (INI-01, ENEMIES §2.4, §2.9)", () => {
	// off: nothing is ever born by itself
	{
		const refs = fakeRefs([survivor(4000, 4000)], fakeClock(), false);
		const pop = new Population();
		run(pop, refs, 300);
		checkEq(count(refs), 0, "sem a palavra do servidor: nenhum nao-zumbi em 5 min");
	}
	// on, day 1: nothing (a newcomer's first day)
	{
		const refs = fakeRefs([survivor(4000, 4000)], fakeClock({ day: 1 }), true);
		const pop = new Population();
		run(pop, refs, 300);
		checkEq(count(refs), 0, "dia 1: nenhum");
	}
	// on, day 3 at noon: raiders (08-18, ring), never a dog (05-08), never a seed kind before its slice
	{
		const p = survivor(4000, 4000);
		const refs = fakeRefs([p], fakeClock({ day: 3, hour: 12 }), true);
		const pop = new Population();
		let peakRaiders = 0;
		let tooClose = 0;
		let over = 0;
		const seen = new Set();
		run(pop, refs, 300, 0.25, () => {
			peakRaiders = Math.max(peakRaiders, count(refs, 9));
			if (refs.zombies.length > CFG.MAX_ZOMBIES) over += 1;
			for (const z of refs.zombies) {
				if (!CR.isCreature(z.type) || seen.has(z)) continue;
				seen.add(z);
				if (Math.hypot(z.spawnX - p.x, z.spawnY - p.y) < MP09_SAFE_RADIUS) tooClose += 1;
			}
		});
		check(peakRaiders >= 1, "meio-dia do dia 3: chegam saqueadores pelo anel");
		check(peakRaiders <= CR.creatureDef(9).group, `no maximo ${CR.creatureDef(9).group} por aglomerado`);
		checkEq(count(refs, 6), 0, "meio-dia: nenhum cao (05-08)");
		checkEq(
			count(refs, 7) + count(refs, 8) + count(refs, 10),
			0,
			"corvo, ratos, aranha: esperam o lugar da semente",
		);
		checkEq(tooClose, 0, "nenhum nasce dentro do raio da MP-09");
		checkEq(over, 0, "os 150 nunca passam");
	}
	// at dawn, day 3: dogs; four survivors far apart: the per-server ceiling holds
	{
		const ps = [survivor(1500, 1500), survivor(7500, 1500), survivor(1500, 7500), survivor(7500, 7500)];
		const refs = fakeRefs(ps, fakeClock({ day: 3, hour: 6 }), true);
		const pop = new Population();
		let peak = 0;
		run(pop, refs, 400, 0.25, () => (peak = Math.max(peak, count(refs, 6))));
		check(peak >= 1, "amanhecer: chegam caes");
		check(peak <= CR.creatureDef(6).perServer, `no maximo ${CR.creatureDef(6).perServer} caes no servidor`);
	}
	// CREATURE_CAP: 24 already in the world (an admin's), the channel adds none
	{
		const p = survivor(4000, 4000);
		const refs = fakeRefs([p], fakeClock({ day: 3, hour: 12 }), true);
		for (let i = 0; i < CFG.CREATURE_CAP; i++) {
			const z = ENT.createCreature(10, p.x + 300 + (i % 6) * 60, p.y + 300 + Math.floor(i / 6) * 60, 3);
			z.unpaid = true;
			refs.zombies.push(z);
		}
		const pop = new Population();
		run(pop, refs, 120);
		checkEq(
			count(refs),
			CFG.CREATURE_CAP,
			`com ${CFG.CREATURE_CAP} nao-zumbis no mundo o canal nao poe mais nenhum`,
		);
	}
	// the 150: a full horde leaves no room for a raider
	{
		const p = survivor(4000, 4000);
		const refs = fakeRefs([p], fakeClock({ day: 3, hour: 12 }), true);
		for (let i = 0; i < CFG.MAX_ZOMBIES; i++) {
			refs.zombies.push(ENT.createZombie(1, p.x + 800 * Math.cos(i), p.y + 800 * Math.sin(i), 3));
		}
		const pop = new Population();
		run(pop, refs, 120);
		checkEq(count(refs), 0, "com 150 zumbis o canal nao passa do teto");
		check(refs.zombies.length <= CFG.MAX_ZOMBIES, "e o total nunca passa de 150");
	}
});

// ================================================================ 6) the night is the horde's

section("6) a noite e da horda: no teto, a onda tira o nao-zumbi mais longe que ninguem luta nem ve", () => {
	const A = survivor(2000, 2000);
	const B = survivor(7000, 7000);
	const clock = fakeClock({ day: 3, hour: 20, night: true });
	const refs = fakeRefs([A, B], clock, false);
	// B's cluster carries 140 walkers (so A's own tide is empty and asks for walkers)
	for (let i = 0; i < 140; i++) {
		refs.zombies.push(ENT.createZombie(1, B.x + 850 * Math.cos(i * 0.7), B.y + 850 * Math.sin(i * 0.7), 3));
	}
	// 10 raiders round A, off every screen (700 u below A: past the 580 of half a screen) and idle
	const evictable = [];
	for (let i = 0; i < 8; i++) {
		const z = ENT.createCreature(9, A.x - 400 + i * 100, A.y + 700 + (i % 2) * 150, 3);
		z.aware = 0;
		refs.zombies.push(z);
		evictable.push(z);
	}
	const chasing = ENT.createCreature(9, A.x + 600, A.y + 1000, 3);
	chasing.aware = 3;
	const onScreen = ENT.createCreature(9, A.x + 200, A.y + 200, 3);
	refs.zombies.push(chasing, onScreen);
	checkEq(refs.zombies.length, CFG.MAX_ZOMBIES, "o mundo esta no teto (140 + 10)");
	const pop = new Population();
	// first, the ambient day/night walker at the ceiling: never evicts
	run(pop, refs, 30);
	checkEq(count(refs), 10, "sem onda: nenhum nao-zumbi sai (o ambiente espera no teto, como sempre)");
	// the wave opens
	clock.wave1Active = true;
	clock.waveQueues[0] = 6;
	let over = 0;
	run(pop, refs, 120, 0.25, () => {
		if (refs.zombies.length > CFG.MAX_ZOMBIES) over += 1;
	});
	checkEq(over, 0, "a onda nunca passa dos 150");
	checkEq(clock.waveQueues[0], 0, "a onda inteira chegou (6 walkers)");
	checkEq(count(refs), 4, "6 nao-zumbis cederam a vaga");
	check(refs.zombies.includes(chasing), "o que esta lutando (perseguindo) fica");
	check(refs.zombies.includes(onScreen), "o que esta na tela de alguem fica");
	const left = evictable.filter(z => refs.zombies.includes(z));
	const gone = evictable.filter(z => !refs.zombies.includes(z));
	const dA = z => Math.hypot(z.x - A.x, z.y - A.y);
	check(gone.length === 6 && left.every(l => gone.every(g => dA(g) >= dA(l) - 1e-6)), "saem os mais longe primeiro");
});

console.log(`\n${failures === 0 ? "OK" : "FALHOU"}: ${checks - failures} de ${checks} verificacoes`);
process.exit(failures === 0 ? 0 : 1);
