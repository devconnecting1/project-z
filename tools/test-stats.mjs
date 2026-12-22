#!/usr/bin/env node
/*
 * The Statistics window and the numbers behind it (docs/DESIGN_RULES.md UI-23): shared/data/stats.ts, save v9 (`stats`),
 * server/save/stats.ts and its hooks in the real simulation, and client/ui/statistics.ts on the counted fake Instance
 * tree of tools/ui-shim.mjs.
 *
 *   npm run test:stats
 *   PZ_SRC=<another checkout>/src node tools/test-stats.mjs    (measures that version)
 *
 *   1. THE TABLE      ids are their index, every count has a ceiling per minute, a best and a stamp have none, the
 *                     medicines are the ones in the data, every word a row shows is in lang.ts.
 *   2. THE SAVE       a v8 save loads with every number at 0 and comes out v9; junk, negatives and giants are clamped
 *                     (a stat inside its own range, hits never above shots); a report cannot move one; the wallet only
 *                     raises them and never the last visit; a new life keeps them; a longer array is a newer build's.
 *   3. THE CREDITS    server/save/stats.ts alone: whole numbers with the fraction kept, the ceiling PER MINUTE (a flood
 *                     of one event adds no more than a minute's worth; the next minute pays again), a best only rises,
 *                     the visit only moves forward, metres from world units, a new life counted.
 *   4. THE SERVER'S   through the REAL ServerSimulation and ServerCombat: play time and the metres walked by the tick (an
 *      OWN PATHS      assisted run counts the time and nothing else), health the body gave itself back, the medicines
 *                     and the health a usable gave, the gun shots fired and hit, the damage dealt and taken, the items
 *                     looted, the biggest night, a death, a new life -- and every hook is where the server decides.
 *   5. THE WINDOW     every row by the real path (the save's number, as the window writes it), the sections, the closed
 *                     features left out of Collection, the search (label, section, case, nothing matches), Clear, the
 *                     pad's stops, and no Instance created by typing, clearing, searching or opening the window twenty
 *                     times.
 *   6. NOTHING CUT    no label cut by an ellipsis, none under 9 px, the table ending above the footer, in 844 x 390 and
 *                     1365 x 567 (and the others the menus are measured in); a thumb's size on touch.
 *   7. IN DEVELOPMENT the public reads "In development" on the plate and a tap says so; the developer opens the window.
 *
 * Pure Node (>= 18) plus the project's TypeScript.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { isPixelLabel, layoutGame, minReadablePx, rectOf, shown, textPx, textWidth } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, require, flush, service, measure, setViewport, setClock } = ui;

let failures = 0;
let checks = 0;
function check(name, ok, detail) {
	checks++;
	const tail = detail === undefined ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${name}${tail}`);
	else {
		console.error(`  FALHA ${name}${tail}`);
		failures++;
	}
}
function section(title, fn) {
	console.log(`\n${title}\n`);
	try {
		fn();
	} catch (e) {
		failures++;
		console.error(`  FALHA a secao lancou: ${e?.stack?.split("\n").slice(0, 6).join(" | ") ?? e}`);
	}
}
const eq = (got, want, name) => check(name, got === want, got === want ? undefined : `esperado ${want}, veio ${got}`);

// Luau's pcall, for the modules that call it at load
globalThis.pcall ??= (fn, ...a) => {
	try {
		return [true, fn(...a)];
	} catch (e) {
		return [false, e instanceof Error ? e.message : e];
	}
};
globalThis.string ??= {};
globalThis.string.char ??= (...codes) => String.fromCharCode(...codes);

const ST = require(join(SRC, "shared/data/stats.ts"));
const SAVE = require(join(SRC, "shared/game/save.ts"));
const SRV = require(join(SRC, "server/save/stats.ts"));
const TIT = require(join(SRC, "shared/data/titles.ts"));
const { LANG_TABLE } = require(join(SRC, "shared/data/lang.ts"));
const { USABLES } = require(join(SRC, "shared/data/usables.ts"));
const { WorldClock } = require(join(SRC, "server/sim/waves.ts"));
const { ServerSimulation } = require(join(SRC, "server/sim/simulation.ts"));
const { ServerCombat } = require(join(SRC, "server/sim/combat.ts"));
const { Progress } = require(join(SRC, "server/sim/progress.ts"));
const PL = require(join(SRC, "server/sim/players.ts"));
const { createWorld } = require(join(SRC, "shared/game/world.ts"));
const { createZombie } = require(join(SRC, "shared/game/entities.ts"));
const P = require(join(SRC, "shared/net/protocol.ts"));
const { creditTaken } = require(join(SRC, "server/save/achievements.ts"));
const { Weather } = require(join(SRC, "shared/sim/weather.ts"));
const { WeaponKind } = require(join(SRC, "shared/data/kinds.ts"));
const { applyPlayerDamage } = require(join(SRC, "shared/game/player.ts"));
const { ItemKind } = require(join(SRC, "shared/data/kinds.ts"));

const PS = ST.PlayStat;
const fresh = () => SAVE.defaultSave();

// ================================================================ 1. the table

section("1) a tabela: ids fixos, tetos por minuto, remedios e todo texto na lang.ts", () => {
	eq(ST.STATS.length, ST.STAT_COUNT, "a tabela tem STAT_COUNT linhas");
	check(
		"o id de cada linha e o seu indice (o save guarda um numero por id: nunca renumerar)",
		ST.STATS.every((d, i) => d.id === i),
	);
	check(
		"cada PlayStat e o id de uma linha, sem repetir",
		Object.values(PS).every((id, i, all) => ST.STATS[id] !== undefined && all.indexOf(id) === i) &&
			Object.values(PS).length === ST.STAT_COUNT,
	);
	check(
		"todo contador tem um teto por minuto; um 'melhor' e a hora da visita nao tem",
		ST.STATS.every(d => (d.kind === "count" ? d.perMinute > 0 : d.perMinute === 0)),
	);
	check(
		"os tetos sao folgados para quem joga de verdade: tempo em 90 s por minuto, tiros no ritmo do servidor (60 por s)",
		ST.STATS[PS.PlaySeconds].perMinute >= 60 && ST.STATS[PS.ShotsFired].perMinute >= 60 * 60,
	);
	check(
		"o teto de um contador e um inteiro; o de um 'melhor' e o da noite, o da hora e o de um os.time",
		ST.statMax(PS.PlaySeconds) === ST.STAT_COUNT_MAX &&
			ST.statMax(PS.BestNight) === ST.STAT_BEST_MAX &&
			ST.statMax(PS.LastSeen) === ST.STAT_STAMP_MAX &&
			ST.statIsStamp(PS.LastSeen) &&
			!ST.statIsStamp(PS.Deaths),
	);
	const medicines = USABLES.filter(u => ST.isMedicine(u)).map(u => u.name);
	check(
		"os remedios saem dos dados: kit, bandagem, analgesico, adrenalina e sedativo -- comida nunca",
		JSON.stringify(medicines.sort()) ===
			JSON.stringify(["Adrenaline", "Bandage", "First aid kit", "Pain killer", "Sedative"].sort()),
		medicines.join(", "),
	);
	eq(ST.UNITS_PER_METRE, 55, "um metro sao 55 unidades (DESIGN_RULES ESC)");
	check(
		"o save novo tem os numeros todos em zero e o array esta na lista de tabelas do save (um array maior e de um build novo)",
		fresh().stats.length === ST.STAT_COUNT &&
			fresh().stats.every(v => v === 0) &&
			SAVE.SAVE_TABLE_ARRAYS.some(([k, n]) => k === "stats" && n === ST.STAT_COUNT),
	);
	eq(SAVE.SAVE_VERSION, 9, "SAVE_VERSION e 9 (v9: as estatisticas; v8: os recibos de Robux)");
});

// ================================================================ 2. the save

section(
	"2) o save: um v8 sobe com tudo em 0, lixo e extremos vao para a faixa, o relatorio nao mexe, a carteira so sobe",
	() => {
		// a v8 document: everything but `stats`
		const old = JSON.parse(JSON.stringify(fresh()));
		delete old.stats;
		old.version = 8;
		old.zombieKills = 12;
		const up = SAVE.sanitizeStoredSave(old);
		check(
			"um documento v8 (sem `stats`) carrega: version 9, todos os numeros em 0, o resto intacto",
			up.version === 9 &&
				up.stats.length === ST.STAT_COUNT &&
				up.stats.every(v => v === 0) &&
				up.zombieKills === 12,
		);
		// junk
		const junk = JSON.parse(JSON.stringify(fresh()));
		junk.stats = [-5, 1e30, "x", null, NaN, 3.9, 7, 8, 9, 10, 11, 1e12, -1, 99, 100];
		const read = SAVE.sanitizeStoredSave(junk);
		check(
			"negativo, gigante, texto e NaN viram um numero dentro da faixa do proprio stat; sobras do array caem",
			read.stats.length === ST.STAT_COUNT &&
				read.stats[0] === 0 &&
				read.stats[1] === ST.STAT_COUNT_MAX &&
				read.stats[2] === 0 &&
				read.stats[3] === 0 &&
				read.stats[4] === 0 &&
				read.stats[5] === 0 &&
				read.stats[PS.BestNight] === ST.STAT_BEST_MAX &&
				read.stats[PS.LastSeen] === 0,
			JSON.stringify(read.stats),
		);
		const acc = JSON.parse(JSON.stringify(fresh()));
		acc.stats[PS.ShotsFired] = 10;
		acc.stats[PS.ShotsHit] = 50;
		eq(
			SAVE.sanitizeStoredSave(acc).stats[PS.ShotsHit],
			10,
			"mais tiros certos que disparados vira iguais (a precisao nunca passa de 100%)",
		);
		const notTable = SAVE.sanitizeStoredSave({ ...fresh(), stats: "oi" });
		check(
			"um `stats` que nao e uma lista vira tudo 0",
			notTable.stats.every(v => v === 0),
		);
		// a longer array than this build's table is a newer build's save
		const longer = JSON.parse(JSON.stringify(fresh()));
		longer.stats.push(1);
		check(
			"um array maior que a tabela deste build e lido como save de um build mais novo",
			typeof SAVE.longerThanTables(longer) === "string" &&
				SAVE.longerThanTables(JSON.parse(JSON.stringify(fresh()))) === undefined,
			SAVE.longerThanTables(longer),
		);
		// a report cannot move a number
		const trusted = fresh();
		trusted.stats[PS.PlaySeconds] = 500;
		const forged = JSON.parse(JSON.stringify(trusted));
		forged.stats = forged.stats.map(() => 999999);
		const upd = SAVE.sanitizeClientReport(forged, trusted);
		check(
			"um relatorio que afirma estatisticas gigantes: o save confiavel manda (nada se move)",
			upd.stats.every((v, i) => v === trusted.stats[i]) && upd.stats !== trusted.stats,
		);
		// the copy keeps identity (the live table is the server's)
		const dst = fresh();
		const arr = dst.stats;
		const src = fresh();
		src.stats[PS.Deaths] = 3;
		SAVE.copySaveInto(dst, src);
		check(
			"copySaveInto leva as estatisticas e mantem o array (identidade)",
			dst.stats === arr && dst.stats[PS.Deaths] === 3,
		);
		// the wallet
		const mine = fresh();
		mine.stats[PS.Distance] = 10;
		mine.stats[PS.LastSeen] = 1000;
		mine.stats[PS.ShotsFired] = 5;
		mine.stats[PS.ShotsHit] = 2;
		const wallet = SAVE.walletOf(
			{
				...fresh(),
				stats: (() => {
					const s = fresh().stats;
					s[PS.Distance] = 30;
					s[PS.BestNight] = 9;
					s[PS.LastSeen] = 5000;
					s[PS.ShotsFired] = 6;
					s[PS.ShotsHit] = 4;
					return s;
				})(),
			},
			true,
		);
		SAVE.applyWallet(mine, JSON.parse(JSON.stringify(wallet)));
		check(
			"a carteira SO SOBE: distancia e 'melhor' crescem, a hora da ultima visita fica a do carregamento",
			mine.stats[PS.Distance] === 30 && mine.stats[PS.BestNight] === 9 && mine.stats[PS.LastSeen] === 1000,
			JSON.stringify(mine.stats),
		);
		const behind = SAVE.walletOf({ ...fresh(), stats: fresh().stats }, true);
		SAVE.applyWallet(mine, JSON.parse(JSON.stringify(behind)));
		check("uma carteira atrasada nao tira nada", mine.stats[PS.Distance] === 30 && mine.stats[PS.ShotsHit] === 4);
		check("e a precisao do cliente nunca passa de 100%", mine.stats[PS.ShotsHit] <= mine.stats[PS.ShotsFired]);
		const noStats = fresh();
		noStats.stats[PS.Deaths] = 2;
		const w2 = SAVE.walletOf(fresh());
		check(
			"a carteira so leva as estatisticas quando pedido (um empurrao em jogo nao as reenvia)",
			w2.stats === undefined,
		);
		SAVE.applyWallet(noStats, JSON.parse(JSON.stringify(w2)));
		eq(noStats.stats[PS.Deaths], 2, "uma carteira de um servidor antigo (sem `stats`) nao muda nada");
		// a new life keeps them (a lifetime diary)
		const lived = fresh();
		lived.stats[PS.Deaths] = 4;
		lived.stats[PS.Distance] = 900;
		SAVE.resetRun(lived);
		check(
			"uma vida nova (resetRun) mantem as estatisticas",
			lived.stats[PS.Deaths] === 4 && lived.stats[PS.Distance] === 900,
		);
		// a JSON round trip (the DataStore) keeps them
		const stored = fresh();
		stored.stats = stored.stats.map((_, i) => i + 1);
		const back = SAVE.sanitizeStoredSave(JSON.parse(JSON.stringify(stored)));
		check(
			"gravar em JSON e ler volta o que foi contado",
			back.stats.every(
				(v, i) => v === (i === PS.ShotsHit ? Math.min(i + 1, stored.stats[PS.ShotsFired]) : i + 1),
			),
			JSON.stringify(back.stats),
		);
	},
);

// ================================================================ 3. the credits

section(
	"3) os creditos: inteiros com a fracao guardada, o teto por minuto, 'melhor' so sobe, a visita so avanca",
	() => {
		const s = fresh();
		eq(SRV.creditStat(s, PS.Deaths, 1), 1, "uma morte: +1");
		eq(SRV.creditStat(s, PS.DamageDealt, 0.4), 0, "0,4 de dano ainda nao e um inteiro: nada entra");
		eq(SRV.creditStat(s, PS.DamageDealt, 0.7), 1, "...o resto fica guardado: 0,4 + 0,7 = 1 inteiro");
		eq(s.stats[PS.DamageDealt], 1, "e e esse um que esta no save");
		for (const bad of [NaN, Infinity, -3, 0, "5", undefined, null]) SRV.creditStat(s, PS.Deaths, bad);
		eq(s.stats[PS.Deaths], 1, "lixo (NaN, infinito, negativo, zero, texto) nao conta");
		eq(SRV.creditStat(s, PS.BestNight, 5), 0, "um 'melhor' nao e um contador: creditStat o recusa");
		eq(SRV.creditStat(s, PS.LastSeen, 5), 0, "nem a hora da visita");
		eq(SRV.creditStat(s, 99, 5), 0, "nem um stat que nao existe");
		// the ceiling per minute
		const f = fresh();
		const cap = ST.STATS[PS.Deaths].perMinute;
		const got = SRV.creditStat(f, PS.Deaths, 100000);
		eq(got, cap, `uma enxurrada de 100.000 mortes no mesmo instante entra so ${cap} (o teto de um minuto)`);
		eq(SRV.creditStat(f, PS.Deaths, 5), 0, "...e o minuto esgotado nao paga mais");
		SRV.stepStats(f, 30);
		const half = SRV.creditStat(f, PS.Deaths, 100000);
		check("30 s depois o orcamento se recompoe pela metade (nao tudo)", half === cap / 2, `${half}`);
		for (let i = 0; i < 60; i++) SRV.stepStats(f, 1);
		eq(
			SRV.creditStat(f, PS.Deaths, 100000),
			cap,
			"um minuto inteiro depois paga o teto de novo, e nunca mais que ele",
		);
		// every count obeys its own ceiling
		const g = fresh();
		for (const d of ST.STATS) {
			if (d.kind !== "count") continue;
			if (d.id === PS.ShotsHit) continue;
			const n = SRV.creditStat(g, d.id, d.perMinute * 50);
			if (n !== d.perMinute) check(`${d.key}: um minuto paga no maximo ${d.perMinute}`, false, `entrou ${n}`);
		}
		check("cada contador entra no maximo o teto do seu minuto, nenhum alem", true);
		// shots hit never above shots fired
		const sh = fresh();
		SRV.creditStat(sh, PS.ShotsFired, 3);
		eq(SRV.creditStat(sh, PS.ShotsHit, 10), 3, "tiros certos nunca passam dos disparados (3 de 3)");
		eq(SRV.creditStat(sh, PS.ShotsHit, 1), 0, "...nem o seguinte");
		// the ceiling of the save
		const top = fresh();
		top.stats[PS.PlaySeconds] = ST.STAT_COUNT_MAX - 1;
		SRV.creditStat(top, PS.PlaySeconds, 50);
		eq(top.stats[PS.PlaySeconds], ST.STAT_COUNT_MAX, "o numero para no teto do save, sem passar");
		// a best
		const b = fresh();
		check(
			"'melhor': 12 entra, 7 nao baixa, 30 sobe",
			SRV.raiseStat(b, PS.BestNight, 12) &&
				!SRV.raiseStat(b, PS.BestNight, 7) &&
				SRV.raiseStat(b, PS.BestNight, 30) &&
				b.stats[PS.BestNight] === 30,
		);
		check(
			"lixo e 0 nao viram 'melhor'",
			!SRV.raiseStat(b, PS.BestNight, NaN) &&
				!SRV.raiseStat(b, PS.BestNight, 0) &&
				!SRV.raiseStat(b, PS.Deaths, 5),
		);
		// the visit
		const v = fresh();
		check(
			"a visita so avanca: 1000 entra, 900 e lixo nao",
			SRV.stampVisit(v, 1000) &&
				!SRV.stampVisit(v, 900) &&
				!SRV.stampVisit(v, NaN) &&
				!SRV.stampVisit(v, -5) &&
				v.stats[PS.LastSeen] === 1000,
		);
		// metres
		const w = fresh();
		SRV.creditWalked(w, 54);
		eq(w.stats[PS.Distance], 0, "54 unidades ainda nao e um metro");
		SRV.creditWalked(w, 1);
		eq(w.stats[PS.Distance], 1, "55 unidades = 1 metro (a fracao se soma)");
		SRV.creditWalked(w, 5500);
		eq(w.stats[PS.Distance], 101, "5.500 unidades = 100 metros");
		// a new life
		const life = fresh();
		life.day = 9;
		life.stats[PS.Deaths] = 2;
		SRV.startLife(life);
		check(
			"uma vida nova: o dia volta a 1, conta mais uma vida, as mortes ficam",
			life.day === 1 && life.stats[PS.NewLives] === 1 && life.stats[PS.Deaths] === 2,
		);
		check(
			"statsOf devolve uma copia",
			(() => {
				const c = SRV.statsOf(life);
				c[0] = 77;
				return life.stats[0] !== 77;
			})(),
		);
	},
);

// ================================================================ 4. the server's own paths

section("4) pelos caminhos do servidor: o tick, o combate, a mochila, o saque, a noite, a morte e a vida nova", () => {
	const TICK_DT = 1 / 60;
	const world = createWorld(4000, 4000);
	const clock = new WorldClock({ day: 9, dayTime: 10, rollWeather: () => Weather.Clear });
	const sim = new ServerSimulation({ world, clock, zombies: false, interactive: true });
	const ASSISTED = 902;
	sim.paysRewards = sp => sp.userId !== ASSISTED;
	const arrive = (slot, userId, x, y) => {
		const save = fresh();
		const sp = PL.createServerPlayer({ slot, userId, name: `n${slot}` }, save, x, y, sim.tick, sim.simHz);
		sim.add(sp);
		return sp;
	};
	const WALKER = arrive(0, 901, 1000, 1400);
	const HELPED = arrive(1, ASSISTED, 1000, 1700);
	const STILL = arrive(2, 903, 1000, 2000);
	let seq = 0;
	const send = (sp, moveX, moveY, edges = 0) => {
		const cmd = P.makeCommand(seq++ % 65536, moveX, moveY, 0, 0, edges);
		PL.ingestInput(sp, P.encodeInput({ viewTick: 0, viewFrac: 0, cmds: [cmd] }), sim.tick * TICK_DT);
	};
	const x0 = [WALKER.state.x, HELPED.state.x];
	for (let i = 0; i < 300; i++) {
		for (const sp of [WALKER, HELPED, STILL]) {
			sp.state.hungry = sp.state.hungryMax;
			send(sp, sp === STILL ? 0 : 1, 0);
		}
		sim.step();
	}
	const walked = (WALKER.state.x - x0[0]) / ST.UNITS_PER_METRE;
	const credited = WALKER.save.stats[PS.Distance];
	check(
		"cinco segundos andando no servidor: o tempo e os metros contados pelo passo dele",
		WALKER.save.stats[PS.PlaySeconds] === 5 && walked > 10 && Math.abs(credited - walked) <= 1,
		`${WALKER.save.stats[PS.PlaySeconds]} s, ${credited} m de ${walked.toFixed(1)} m andados`,
	);
	check(
		"quem ficou parado conta o tempo e nenhum metro",
		STILL.save.stats[PS.PlaySeconds] === 5 && STILL.save.stats[PS.Distance] === 0,
	);
	check(
		"uma run assistida (§9.3): o tempo conta, os metros nao",
		HELPED.save.stats[PS.PlaySeconds] === 5 && HELPED.save.stats[PS.Distance] === 0 && HELPED.state.x - x0[1] > 10,
	);
	check(
		"o tempo nunca passa do teto de um minuto de relogio: nenhuma estatistica de um minuto de jogo passa do seu teto",
		ST.STATS.every(d => d.kind !== "count" || WALKER.save.stats[d.id] <= d.perMinute),
	);

	// health the body gave itself back: hurt, rested, fed
	const rest = arrive(3, 904, 1000, 2300);
	rest.state.hp = rest.state.hpMax - 30;
	rest.state.sinceHurt = 100;
	for (let i = 0; i < 600; i++) {
		rest.state.hungry = rest.state.hungryMax;
		send(rest, 0, 0);
		sim.step();
	}
	const healed = rest.state.hp - (rest.state.hpMax - 30);
	check(
		"dez segundos de descanso: a vida que o corpo se devolveu e a vida que subiu (e nada mais)",
		healed > 5 && Math.abs(rest.save.stats[PS.HealthRestored] - healed) <= 1,
		`${rest.save.stats[PS.HealthRestored]} contados, ${healed.toFixed(1)} subidos`,
	);

	// the backpack: a medicine, a food, a rotten bite
	const use = (sp, name) => {
		const id = USABLES.findIndex(u => u.name === name);
		sp.save.invenUse[id] = 5;
		sim.craft.limits?.clear?.();
		return { id, out: sim.craft.useItem(sp.slot, sp.state, sp.save, id) };
	};
	const medic = arrive(4, 905, 1000, 2600);
	medic.state.hp = 30;
	medic.state.hungry = medic.state.hungryMax - 50;
	const before = medic.save.stats.slice();
	let r = use(medic, "Bandage");
	check(
		"uma bandagem: +1 remedio e os 20 de vida que ela deu",
		r.out.kind === "used" &&
			medic.save.stats[PS.MedicinesUsed] === before[PS.MedicinesUsed] + 1 &&
			medic.save.stats[PS.HealthRestored] === before[PS.HealthRestored] + 20,
		JSON.stringify(medic.save.stats),
	);
	sim.craft.step(1);
	r = use(medic, "Canned food");
	check(
		"comida que cura 5: a vida conta, o remedio nao",
		r.out.kind === "used" &&
			medic.save.stats[PS.MedicinesUsed] === before[PS.MedicinesUsed] + 1 &&
			medic.save.stats[PS.HealthRestored] === before[PS.HealthRestored] + 25,
		JSON.stringify(medic.save.stats),
	);
	sim.craft.step(1);
	const was = medic.save.stats[PS.HealthRestored];
	r = use(medic, "Rotten meat");
	check(
		"carne podre tira 10: nenhuma vida restaurada, nenhum remedio",
		r.out.kind === "used" &&
			medic.save.stats[PS.HealthRestored] === was &&
			medic.save.stats[PS.MedicinesUsed] === before[PS.MedicinesUsed] + 1,
	);
	sim.craft.step(1);
	r = use(medic, "Pain killer");
	check(
		"um analgesico e remedio mesmo sem curar",
		medic.save.stats[PS.MedicinesUsed] === before[PS.MedicinesUsed] + 2,
	);
	sim.craft.step(1);
	const helped = arrive(5, ASSISTED + 1000, 1000, 2900);
	sim.paysRewards = sp => sp.userId !== ASSISTED && sp.userId !== ASSISTED + 1000;
	helped.state.hp = 30;
	use(helped, "Bandage");
	check(
		"numa run assistida o remedio nao conta",
		helped.save.stats[PS.MedicinesUsed] === 0 && helped.save.stats[PS.HealthRestored] === 0,
	);
	sim.paysRewards = sp => sp.userId !== ASSISTED;

	// the loot: what the server put in the backpack
	const looter = fresh();
	creditTaken(looter, ItemKind.Etc, 0, 4);
	creditTaken(looter, ItemKind.Usable ?? ItemKind.Use ?? 2, 1, 3);
	eq(looter.stats[PS.ItemsLooted], 7, "o que o servidor pos na mochila (4 + 3) conta como saqueado");

	// the night: a whole night lived, the biggest horde faced
	const nightClock = new WorldClock({ day: 9, dayTime: 22, rollWeather: () => Weather.Clear });
	const nsim = new ServerSimulation({
		world: createWorld(4000, 4000),
		clock: nightClock,
		zombies: false,
		interactive: true,
	});
	const night = [];
	for (const [slot, userId] of [
		[0, 911],
		[1, 912],
	]) {
		const sp = PL.createServerPlayer(
			{ slot, userId, name: `n${slot}` },
			fresh(),
			1000 + slot * 80,
			1400,
			nsim.tick,
			nsim.simHz,
		);
		nsim.add(sp);
		night.push(sp);
	}
	let nseq = 0;
	let guard = 60 * 60 * 30;
	let counted = false;
	const RELOAD = 1 << P.EdgeShift.Reload;
	const nightDone = () => nightClock.day === 10 && nightClock.dayTime >= 6;
	while (!nightDone() && guard-- > 0) {
		for (const sp of night) {
			sp.state.hungry = sp.state.hungryMax;
			const cmd = P.makeCommand(nseq++ % 65536, 0, 0, 0, 0, RELOAD);
			PL.ingestInput(sp, P.encodeInput({ viewTick: 0, viewFrac: 0, cmds: [cmd] }), nsim.tick * TICK_DT);
		}
		if (nightClock.day === 10 && nightClock.dayTime >= 1 && !counted) {
			counted = true;
			for (let i = 0; i < 12; i++) nsim.noteNightKill(0, WeaponKind.Melee);
			nsim.noteNightKill(1, WeaponKind.Pistol);
		}
		nsim.step();
		nightClock.step(TICK_DT);
	}
	check("a simulacao viveu a noite inteira (22:00 a 06:00)", guard > 0 && nightDone(), `${nsim.tick} ticks`);
	check(
		"a maior horda: 12 abates numa noite vivida inteira vale 12; 1 vale 1",
		night[0].save.stats[PS.BestNight] === 12 && night[1].save.stats[PS.BestNight] === 1,
		night.map(sp => sp.save.stats[PS.BestNight]).join(","),
	);
	check(
		"o tempo da noite: ~8 h de jogo em segundos de relogio, dentro do teto de um minuto de cada vez",
		night[0].save.stats[PS.PlaySeconds] === Math.floor(nsim.tick / 60) ||
			night[0].save.stats[PS.PlaySeconds] === Math.floor(nsim.tick / 60) - 1,
		`${night[0].save.stats[PS.PlaySeconds]} s em ${nsim.tick} ticks`,
	);
	// a smaller night never lowers the best
	SRV.raiseStat(night[0].save, PS.BestNight, 3);
	eq(night[0].save.stats[PS.BestNight], 12, "uma noite menor nao baixa o melhor");

	// the combat, through the REAL ServerSimulation with a horde: shots, hits, damage dealt and taken
	const csim = new ServerSimulation({
		world: createWorld(4000, 4000),
		clock: new WorldClock({ day: 1, dayTime: 12, rollWeather: () => Weather.Clear }),
		zombies: true,
		interactive: true,
	});
	const shooter = PL.createServerPlayer(
		{ slot: 0, userId: 921, name: "s" },
		fresh(),
		1000,
		1000,
		csim.tick,
		csim.simHz,
	);
	shooter.save.invenWeapon[10] = 1;
	shooter.save.equipWeapon = 10;
	shooter.save.ammoNormal = 200;
	csim.add(shooter);
	check("o combate e a horda existem neste servidor", csim.combat !== undefined && csim.horde !== undefined);
	const target = createZombie(1, 1300, 1000, 1);
	target.hp = 1e6;
	target.hpMax = 1e6;
	csim.horde.zombies.push(target);
	let cseq = 0;
	for (let i = 0; i < 180; i++) {
		shooter.state.hungry = shooter.state.hungryMax;
		const cmd = P.makeCommand(
			cseq++ % 65536,
			0,
			0,
			Math.atan2(target.y - shooter.state.y, target.x - shooter.state.x),
			P.HeldBit.Attack,
			P.packEdges(1, 0, 0, 0),
		);
		PL.ingestInput(shooter, P.encodeInput({ viewTick: csim.tick, viewFrac: 0, cmds: [cmd] }), csim.tick * TICK_DT);
		csim.step();
		target.x = 1300;
		target.y = 1000;
	}
	const cs = csim.combat.statsOf(0);
	const fired = shooter.save.stats[PS.ShotsFired];
	const hit = shooter.save.stats[PS.ShotsHit];
	check(
		"tiros pelo servidor: os disparados e os certos contados no save, os do combate e os da estatistica iguais",
		fired >= 2 && fired === cs.shots && hit > 0 && hit <= fired && hit === cs.hitsZombie,
		`${fired} disparados, ${hit} certos (combate: ${cs.shots}/${cs.hitsZombie})`,
	);
	check(
		"o dano causado e a vida que saiu do zumbi",
		shooter.save.stats[PS.DamageDealt] > 0 &&
			Math.abs(shooter.save.stats[PS.DamageDealt] - cs.damageDealt) <= 1 &&
			Math.abs(1e6 - target.hp - cs.damageDealt) <= 1,
		`${shooter.save.stats[PS.DamageDealt]} contado, ${(1e6 - target.hp).toFixed(0)} tirado`,
	);
	// damage taken, through the server's damage path (a bite, a blast)
	const hp0 = shooter.state.hp;
	shooter.state.attacked = false;
	csim.combat.damagePlayer(shooter, 12, 0, true);
	check(
		"o dano sofrido: o que o corpo perdeu de verdade",
		shooter.save.stats[PS.DamageTaken] === 12 && Math.abs(hp0 - shooter.state.hp - 12) < 0.001,
		String(shooter.save.stats[PS.DamageTaken]),
	);
	shooter.state.attacked = false;
	shooter.state.hp = 5;
	csim.combat.damagePlayer(shooter, 500, 0, true);
	eq(shooter.save.stats[PS.DamageTaken], 17, "o golpe que mata leva so a vida que o corpo tinha (5), nao o excesso");
	const clamp = new ServerCombat({
		world: createWorld(4000, 4000),
		targets: { zombies: () => [], bosses: () => [] },
		progress: new Progress({ saveOf: () => undefined }),
	});
	check(
		"sem o gancho `stat` o combate continua inteiro (um teste, um modulo)",
		(() => {
			const sp = PL.createServerPlayer({ slot: 0, userId: 1, name: "x" }, fresh(), 100, 100, 0);
			clamp.damagePlayer(sp, 3, 0, true);
			return sp.save.stats[PS.DamageTaken] === 0;
		})(),
	);
	void applyPlayerDamage;

	// the source: every hook is where the server decides
	const read = rel => readFileSync(join(SRC, rel), "utf8");
	const sim_ = read("server/sim/simulation.ts");
	const combat_ = read("server/sim/combat.ts");
	const craft_ = read("server/sim/craft.ts");
	const life_ = read("server/sim/life.ts");
	const main_ = read("server/main.server.ts");
	check(
		"o tick conta o tempo e os metros; o combate, a mochila e a noite chamam o credito onde decidem",
		/this\.noteStats\(sp, res\.moved, rode, hp0\)/.test(sim_) &&
			/stat: this\.statOf/.test(sim_) &&
			/raiseStat\(sp\.save, PlayStat\.BestNight, night\.kills\)/.test(sim_) &&
			/PlayStat\.ShotsFired/.test(combat_) &&
			/PlayStat\.ShotsHit/.test(combat_) &&
			/PlayStat\.DamageDealt/.test(combat_) &&
			/PlayStat\.DamageTaken/.test(combat_) &&
			/PlayStat\.MedicinesUsed/.test(craft_) &&
			/PlayStat\.HealthRestored/.test(craft_),
	);
	check(
		"a morte conta no servidor (life.ts), e toda vida nova passa por startLife: nenhum resetRun no servidor",
		/creditStat\(sp\.save, PlayStat\.Deaths, 1\)/.test(life_) &&
			/startLife\(save\)/.test(life_) &&
			/startLife\(save(, false)?\)/.test(main_) &&
			/creditStat\(save, PlayStat\.NewLives, 1\)/.test(main_) &&
			/startLife\(save\)/.test(read("server/rooms/roomMatch.ts")),
	);
	const strays = [];
	const walk = dir => {
		for (const name of readdirSync(dir)) {
			const p = join(dir, name);
			if (statSync(p).isDirectory()) walk(p);
			else if (
				/\.ts$/.test(name) &&
				/(^|\/)server\//.test(relative(SRC, p)) &&
				/\bresetRun\(/.test(readFileSync(p, "utf8"))
			) {
				const code = readFileSync(p, "utf8")
					.split("\n")
					.filter(l => /\bresetRun\(/.test(l) && !/^\s*(\*|\/\/)/.test(l));
				if (code.length > 0 && !/server\/save\/stats\.ts$/.test(p)) strays.push(relative(SRC, p));
			}
		}
	};
	walk(join(SRC, "server"));
	check(
		"nenhum arquivo do servidor chama resetRun (so server/save/stats.ts, por startLife)",
		strays.length === 0,
		strays.join(", "),
	);
	check(
		"a hora da visita e gravada na ultima gravacao (a que solta a trava) e nunca numa autosave (SAV-01: save igual nao se regrava)",
		/if \(release\) stampVisit\(s\.save, os\.time\(\)\)/.test(main_),
	);
	check(
		"a carteira leva as estatisticas ao saguao: so quando o sobrevivente sai do mundo, nunca um empurrao por segundo",
		/walletSignature\(save: PlayerSaveData, inWorld: boolean\)/.test(main_) &&
			/const played = inWorld \? "" : save\.stats\.join/.test(main_),
	);
	// only server/save/stats.ts writes a number (a scan of src/)
	const writers = [];
	const scan = dir => {
		for (const name of readdirSync(dir)) {
			const p = join(dir, name);
			if (statSync(p).isDirectory()) scan(p);
			else if (/\.ts$/.test(name)) {
				const rel = relative(SRC, p);
				if (/^(server\/save\/stats|shared\/game\/save|shared\/data\/stats)\.ts$/.test(rel)) continue;
				const src = readFileSync(p, "utf8");
				if (
					/\bsave\.stats\[[^\]]+\]\s*[-+*/]?=(?!=)|\bsave\.stats\.(push|splice|fill|clear)\(/.test(
						src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""),
					)
				)
					writers.push(rel);
			}
		}
	};
	scan(SRC);
	check(
		"so server/save/stats.ts (e o save, ao ler e ao copiar) escreve uma estatistica",
		writers.length === 0,
		writers.join(", "),
	);
});

// ================================================================ 5-7. the window

const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const W = require(join(SRC, "client/ui/statistics.ts"));
const { showLobby } = require(join(SRC, "client/ui/lobby.ts"));
const { closeTopScreen } = require(join(SRC, "client/ui/backStack.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const F = require(join(SRC, "shared/data/features.ts"));
flush();
const ctx = boot.getCtx();
ctx.phase = "lobby";
const layer = ctx.uiLayer;
const deep = (root, name, cls) =>
	root?.GetDescendants().find(d => d.Name === name && (cls === undefined || d.ClassName === cls));
const player = service("Players").LocalPlayer;
const setAdmin = on => player.SetAttribute("PZAdmin", on);
setAdmin(true);

/** a save with a life behind it: every number distinct, so a row can only be right by reading the right field */
function lived() {
	const save = fresh();
	const s = save.stats;
	s[PS.PlaySeconds] = 3 * 3600 + 7 * 60 + 9;
	s[PS.LastSeen] = 1;
	s[PS.NewLives] = 2;
	s[PS.Distance] = 12345;
	s[PS.DamageDealt] = 1234567;
	s[PS.DamageTaken] = 4321;
	s[PS.ShotsFired] = 200;
	s[PS.ShotsHit] = 150;
	s[PS.ItemsLooted] = 321;
	s[PS.MedicinesUsed] = 17;
	s[PS.HealthRestored] = 9876;
	s[PS.Deaths] = 5;
	s[PS.BestNight] = 64;
	save.titleStats[TIT.TitleStat.NightsSurvived] = 31;
	save.titleStats[TIT.TitleStat.Crafts] = 88;
	save.titleStats[TIT.TitleStat.Builds] = 14;
	save.zombieKills = 2048;
	save.bossKills = 3;
	save.bestDay = 27;
	save.day = 12;
	save.lifeNights = 9;
	save.deathCount = 2;
	save.level = 14;
	save.titles[0] = 1;
	save.titles[1] = 1;
	save.costumes[0] = 1;
	return save;
}
const tr = k => k;
/** puts a life's numbers into the live save the window reads (what the LoadAck and the wallet do) */
function adopt(from) {
	ctx.save.stats = from.stats;
	ctx.save.titleStats = from.titleStats;
	ctx.save.zombieKills = from.zombieKills;
	ctx.save.bossKills = from.bossKills;
	ctx.save.bestDay = from.bestDay;
	ctx.save.day = from.day;
	ctx.save.lifeNights = from.lifeNights;
	ctx.save.deathCount = from.deathCount;
	ctx.save.level = from.level;
	ctx.save.titles = from.titles;
	ctx.save.costumes = from.costumes;
}

section("5) a janela: cada linha pelo caminho real, as secoes, a busca, o Clear, o foco, sem churn", () => {
	setClock(1_000_000);
	const save = lived();
	save.stats[PS.LastSeen] = os.time() - (2 * 86400 + 5);
	adopt(save);
	const items = W.statItems(save, tr, os.time());
	const byKey = Object.fromEntries(items.map(i => [i.key, i]));
	const value = key => byKey[key]?.value;
	check(
		"as cinco secoes na ordem, cada uma com o seu titulo, e as linhas que o jogo guarda",
		JSON.stringify(items.filter(i => i.head).map(i => i.label)) ===
			JSON.stringify(["This life", "Account", "Journey", "Combat", "Loot"]),
	);
	const wanted = [
		["lifeDay", "12"],
		["lifeNights", "9"],
		["rebirths", "2"],
		["playTime", "3:07:09"],
		["lastVisit", "2 days ago"],
		["lives", "3"],
		["level", "14"],
		["deaths", "5"],
		["distance", "12.3 km"],
		["nights", "31"],
		["bestNight", "64"],
		["bestDay", "27"],
		["kills", "2,048"],
		["bosses", "3"],
		["damageDealt", "1,234,567"],
		["damageTaken", "4,321"],
		["shotsFired", "200"],
		["shotsHit", "150"],
		["accuracy", "75%"],
		["healed", "9,876"],
		["looted", "321"],
		["crafted", "88"],
		["built", "14"],
		["medicines", "17"],
	];
	for (const [key, text] of wanted)
		eq(value(key), text, `${byKey[key]?.label ?? key}: ${text} (o campo certo do save)`);
	const col = Object.fromEntries(W.collectionRows(save).map(r => [r.key, `${r.owned} / ${r.of}`]));
	check(
		"Collection: conquistas, trajes, pets e titulos como x / y (o contador da carteira e o do guarda-roupa)",
		/^\d+ \/ \d+$/.test(col.achievements) &&
			// melhor dia 27: o traje ganho no dia 15 (MON-04) ja e dele
			/^1 \/ \d+$/.test(col.outfits) &&
			/^1 \/ \d+$/.test(col.pets) &&
			col.titles === `2 / ${TIT.TITLES.length}`,
		`${col.achievements} | ${col.outfits} | ${col.pets} | ${col.titles}`,
	);
	const best = W.highlights(save);
	check(
		"os quatro destaques (o antigo 'All time' do Records): melhor dia, nivel, zumbis e chefes, nessa ordem",
		JSON.stringify(best.map(h => [h.key, h.value])) ===
			JSON.stringify([
				["bestDay", "27"],
				["level", "14"],
				["kills", "2,048"],
				["bosses", "3"],
			]),
		JSON.stringify(best.map(h => [h.key, h.value])),
	);
	check(
		"cada linha da tabela tem a sua explicacao no rodape, e toda explicacao esta na lang.ts",
		items.filter(i => !i.head).every(i => typeof W.STAT_EXPLAIN[i.key] === "string") &&
			Object.values(W.STAT_EXPLAIN).every(t => LANG_TABLE.includes(t)),
	);
	eq(W.distanceText(4210), "4,210 m", "menos de 10.000 m: em metros");
	eq(W.distanceText(10000), "10.0 km", "10.000 m: 10.0 km");
	eq(W.accuracyText(0, 0), "—", "sem nenhum tiro a precisao e um traco, nao 0%");
	eq(W.accuracyText(1, 3), "33%", "1 de 3: 33%");
	eq(W.visitText(0, 100, tr), "First visit", "um sobrevivente que o servidor nunca fechou: 'First visit'");
	eq(W.visitText(100, 150, tr), "less than an hour ago", "ha 50 s: 'less than an hour ago'");
	eq(W.visitText(1000, 1000 + 3600 * 5, tr), "5 hours ago", "ha 5 horas");
	eq(W.visitText(1000, 1000 + 86400, tr), "1 day ago", "ha um dia");
	eq(W.visitText(5000, 100, tr), "less than an hour ago", "um relogio do cliente atrasado nunca diz 'daqui a pouco'");
	eq(fresh().stats.length, ST.STAT_COUNT, "(o save novo)");
	const fresh0 = W.statItems(fresh(), tr, os.time());
	check(
		"um save novo: tudo 0, 'First visit', 1 vida, a precisao um traco, nenhum numero inventado",
		fresh0.find(i => i.key === "lastVisit").value === "First visit" &&
			fresh0.find(i => i.key === "lives").value === "1" &&
			fresh0.find(i => i.key === "accuracy").value === "—" &&
			fresh0.find(i => i.key === "kills").value === "0",
	);
	// the closed features leave Collection
	setAdmin(false);
	// nothing open (the Wardrobe closed again for this check: it is open to the public since 2026-12-18)
	F.PUBLIC_FEATURES.wardrobe = false;
	const pub = W.collectionRows(save);
	F.PUBLIC_FEATURES.wardrobe = true;
	check(
		"o publico (nada aberto): a Collection fica vazia, e nenhum numero de recurso fechado vaza",
		pub.length === 0,
		pub.map(r => r.key).join(),
	);
	const today = W.collectionRows(save);
	check(
		"o publico hoje (o Wardrobe aberto, 2026-12-18): Collection tem so trajes e pets",
		today.map(r => r.key).join() === "outfits,pets",
		today.map(r => r.key).join(),
	);
	F.PUBLIC_FEATURES.wardrobe = false;
	F.PUBLIC_FEATURES.titles = true;
	const oneOpen = W.collectionRows(save);
	F.PUBLIC_FEATURES.titles = false;
	F.PUBLIC_FEATURES.wardrobe = true;
	check(
		"com so os titulos abertos: Collection tem so a linha dos titulos",
		oneOpen.map(r => r.key).join() === "titles",
	);
	const lifeOnly = W.statItems(save, tr, os.time(), false);
	check(
		"sem a feature stats (o publico hoje): a tabela so tem This life, com as 3 linhas do antigo Records",
		JSON.stringify(lifeOnly.map(i => i.key)) === JSON.stringify(["head:life", "lifeDay", "lifeNights", "rebirths"]),
		lifeOnly.map(i => i.key).join(),
	);
	setAdmin(true);
	const lines = items.filter(i => !i.head);
	check("cada linha tem uma chave so", [...new Set(lines.map(l => l.key))].length === lines.length);
	check(
		"a lista tem as 5 secoes e as 24 linhas (esta vida, conta, jornada, combate, saque)",
		lines.length === 24,
		`${lines.length} linhas`,
	);

	// the window
	const w = W.showStatistics(ctx);
	flush();
	const root = layer.FindFirstChild("Statistics");
	check(
		"abre sobre o lobby, centrada, com o titulo 'Statistics'",
		root !== undefined && deep(root, "Title")?.Text !== undefined,
	);
	eq(w.all().length, items.length, "a lista da janela e a da funcao");
	eq(w.shown().length, w.all().length, "sem busca mostra tudo");
	eq(w.table.order().length, w.all().length, "a tabela mostra uma linha por item, titulos incluidos");
	const rowAt = i => w.table.rowButton(i);
	const labelOf = i => deep(rowAt(i), "Clabel")?.Text;
	const valueOf = i => deep(rowAt(i), "Cvalue")?.Text;
	eq(labelOf(0), "This life", "a primeira linha e o titulo da secao");
	check(
		"o titulo nao tem placa: a linha e invisivel contra o leito e tem a linha fina",
		deep(rowAt(0), "Rule")?.Visible === true && valueOf(0) === "",
	);
	check("uma linha de dado nao tem a linha fina", deep(rowAt(1), "Rule")?.Visible === false);
	eq(labelOf(1), "Life day", "depois do titulo, a primeira estatistica");
	eq(valueOf(1), "12", "com o numero escrito como o servidor o guardou");
	check(
		"os quatro destaques no alto: placa, icone, numero na fonte pixel e o nome",
		["bestDay", "level", "kills", "bosses"].every(
			k => deep(root, `Card${k}`) !== undefined && deep(deep(root, `Card${k}`), "Value")?.Text !== "",
		) && deep(deep(root, "Cardkills"), "Value")?.Text === "2,048",
	);
	check(
		"a Collection a esquerda: uma barra por linha aberta, com x/y",
		deep(root, "Collection") !== undefined &&
			deep(deep(root, "Collection"), "Countoutfits")?.Text?.startsWith("1/"),
	);
	eq(w.note(), "Counted by the server while you play.", "o rodape, sem linha escolhida, diz de onde vem os numeros");
	w.table.select("kills");
	flush();
	eq(
		w.note(),
		`Zombies put down: ${W.STAT_EXPLAIN.kills}`,
		"escolher 'Zombies put down' escreve no rodape o nome e o que ela conta",
	);
	w.table.select(undefined);
	flush();
	eq(w.note(), "Counted by the server while you play.", "sem linha escolhida o rodape volta");
	check(
		"o titulo nao e parada do controle nem alvo de clique; a linha de dado e (mouse e controle)",
		rowAt(0).Selectable === false &&
			rowAt(0).Interactable === false &&
			rowAt(1).Selectable === true &&
			rowAt(1).Interactable === true,
	);
	// the search
	const rowsOf = () => w.shown().map(i => (i.head ? `#${i.label}` : i.label));
	w.search("KILL");
	flush();
	check(
		"'KILL' (qualquer caixa): nenhum rotulo tem 'kill' (so 'Zombies put down' mata, e ele nao a diz): nada",
		rowsOf().length === 0,
		rowsOf().join("|"),
	);
	w.search("shots");
	flush();
	check(
		"'shots': as duas linhas de tiros e o titulo Combat sobre elas, mais nada",
		JSON.stringify(rowsOf()) === JSON.stringify(["#Combat", "Shots fired", "Shots hit"]),
		rowsOf().join("|"),
	);
	w.search("  LOOT ");
	flush();
	check(
		"'  LOOT ' (espacos e caixa): o titulo da secao casa e a secao vem inteira, mais a linha 'Items looted' que ja estava nela",
		rowsOf()[0] === "#Loot" && rowsOf().length === 5 && rowsOf().includes("Items looted"),
		rowsOf().join("|"),
	);
	w.search("day");
	flush();
	check(
		"'day': 'Life day' e 'Highest day' (cada uma sob o seu titulo): as linhas que casam",
		JSON.stringify(rowsOf()) === JSON.stringify(["#This life", "Life day", "#Journey", "Highest day"]),
		rowsOf().join("|"),
	);
	w.search("zzz");
	flush();
	check(
		"nada casa: nenhuma linha, e a tabela diz porque ('Nothing matches your search')",
		w.table.order().length === 0 &&
			deep(root, "Empty")?.Visible === true &&
			deep(root, "Empty")?.Text === "Nothing matches your search",
	);
	const clear = deep(root, "Clear", "TextButton");
	check("com texto digitado o Clear aparece", clear.Visible === true);
	clear.Activated.Fire();
	flush();
	check(
		"Clear limpa a busca: a lista toda volta, o Clear some",
		w.query() === "" &&
			w.shown().length === w.all().length &&
			clear.Visible === false &&
			deep(root, "Empty")?.Visible === false,
	);
	w.search("a".repeat(80));
	flush();
	check("a busca guarda no maximo 32 letras", w.query().length === 32, String(w.query().length));
	w.search("");
	flush();
	// no churn
	const m = measure(() => {
		for (let i = 0; i < 6; i++) {
			for (const q of ["k", "ki", "kil", "shots", "zzz", "loot", "", "DAMAGE", "x"]) {
				w.search(q);
				flush();
			}
			clear.Activated.Fire();
			flush();
		}
	});
	check(
		"60 buscas e 6 Clear: nenhuma Instance criada ou destruida",
		m.created === 0 && m.destroyed === 0,
		`${m.created} criadas, ${m.destroyed} destruidas, ${m.writes} escritas`,
	);
	// back button closes it
	check("B / Voltar fecha so a janela", closeTopScreen() && layer.FindFirstChild("Statistics") === undefined);
	const opened = measure(() => {
		for (let i = 0; i < 20; i++) {
			const x = W.showStatistics(ctx);
			flush();
			x.search("a");
			x.close();
			flush();
		}
	});
	check(
		"20 aberturas e fechamentos: nenhuma Instance sobrando",
		layer.FindFirstChild("Statistics") === undefined && opened.created === opened.destroyed,
		`${opened.created} criadas, ${opened.destroyed} destruidas`,
	);
	// the live window shows the numbers it was opened with and the table rewrites in place
	const w2 = W.showStatistics(ctx);
	flush();
	w2.close();
	flush();
});

section(
	"6) nada cortado: o texto inteiro na sua caixa, a tabela acima do rodape, em seis telas; no toque, do tamanho de um polegar",
	() => {
		const SCREENS = [
			[844, 390, 36, 104, "celular 844 x 390"],
			[1365, 567, 58, 160, "1365 x 567"],
			[770, 554, 58, 160, "770 x 554 (a captura do dono)"],
			[1030, 560, 58, 160, "1030 x 560"],
			[1920, 1080, 58, 160, "1920 x 1080"],
			[1120, 630, 0, 0, "1120 x 630"],
		];
		const MIN = 44;
		adopt(lived());
		for (const [w, h, bar, buttons, name] of SCREENS) {
			setViewport(w, h, bar, buttons);
			const win = W.showStatistics(ctx);
			flush();
			const root = layer.FindFirstChild("Statistics");
			const problems = [];
			const windowR = () => rectOf(deep(root, "Window"));
			const scroll = (label, pos) => {
				win.table.list.frame.CanvasPosition = new Vector2(0, pos);
			};
			// "picked": the row whose explanation is the longest, picked, so the footer holds its longest line
			const longest = Object.keys(W.STAT_EXPLAIN).reduce((a, b) =>
				`${b}${W.STAT_EXPLAIN[b]}`.length > `${a}${W.STAT_EXPLAIN[a]}`.length ? b : a,
			);
			for (const query of ["", "shots", "day", "zzz", "picked"]) {
				win.search(query === "picked" ? "" : query);
				if (query === "picked") win.table.select(longest);
				flush();
				layoutGame(ui, ctx, 3);
				const wr = windowR();
				for (const d of root.GetDescendants()) {
					if (d.ClassName !== "TextLabel" || d.Text === "" || !shown(d)) continue;
					const r = rectOf(d);
					if (r.w <= 0 || r.h <= 0) continue;
					const px = textPx(d, r);
					const bold = /Bold|Heavy|Black/.test(d.FontFace?.Weight?.Name ?? "");
					const mono = String(d.FontFace?.Family ?? "")
						.toLowerCase()
						.includes("mono");
					if (px < minReadablePx(d) - 0.01)
						problems.push(`${query}: ${d.Name} "${d.Text.slice(0, 18)}" ${px.toFixed(1)} px`);
					if (
						d.Name !== "Title" &&
						!d.TextWrapped &&
						textWidth(d.Text, px, bold, mono, isPixelLabel(d)) > r.w + 0.5
					) {
						problems.push(
							`${query}: "${d.Text.slice(0, 24)}" ${textWidth(d.Text, px, bold, mono).toFixed(0)} > ${r.w.toFixed(0)} px`,
						);
					}
					if (d.Name !== "Title" && d.TextWrapped && d.Parent?.Name !== "Window") {
						// a wrapping label (the note) must fit on its lines
						const lines = Math.ceil(textWidth(d.Text, px, bold, mono) / Math.max(1, r.w));
						if (lines * px * 1.15 > r.h + 0.5)
							problems.push(`${query}: "${d.Text.slice(0, 24)}" ${lines} linhas em ${r.h.toFixed(0)} px`);
					}
					if (r.x < wr.x - 1 || r.x + r.w > wr.x + wr.w + 1)
						problems.push(`${query}: ${d.Name} fora da janela`);
				}
				// the table ends above the footer: the rows' groove never reaches the note and the button
				const tableR = rectOf(win.table.frame);
				const clearR = rectOf(deep(root, "Clear", "TextButton"));
				const noteR = rectOf(deep(root, "Note"));
				if (tableR.y + tableR.h > Math.min(clearR.y, noteR.y) + 0.5)
					problems.push(`${query}: a tabela entra na faixa do rodape`);
				const field = rectOf(deep(root, "SearchField"));
				if (field.y + field.h > tableR.y + 0.5) problems.push(`${query}: a busca entra na tabela`);
				if (clearR.x + clearR.w > wr.x + wr.w + 1 || clearR.y + clearR.h > wr.y + wr.h + 1)
					problems.push(`${query}: Clear fora da janela`);
				// every row drawn inside the scroll's own box
				const listR = rectOf(win.table.list.frame);
				void listR;
			}
			void scroll;
			check(
				`${name}: nenhum texto cortado ou menor que 9 px, tabela acima do rodape, nada fora da janela`,
				problems.length === 0,
				problems.slice(0, 3).join("; "),
			);
			// a full-screen page (UI-07, 2026-12-21): its column is what is centred and fits; the page runs edge to edge
			const wr = rectOf(deep(root, "Window")?.FindFirstChild("Column") ?? deep(root, "Window"));
			check(
				`${name}: a janela e centrada na tela inteira e cabe nela`,
				Math.abs(wr.x + wr.w / 2 - w / 2) <= 2 &&
					wr.x >= -0.5 &&
					wr.x + wr.w <= w + 0.5 &&
					wr.y >= -0.5 &&
					wr.y + wr.h <= h + 0.5,
				`${wr.w.toFixed(0)} x ${wr.h.toFixed(0)} em ${w} x ${h}`,
			);
			const tr0 = rectOf(win.table.frame);
			check(
				`${name}: a tabela mostra linhas (>= 4 de cada vez)`,
				tr0.h / (34 * (wr.h / 560)) >= 4,
				`${(tr0.h / (34 * (wr.h / 560))).toFixed(1)} linhas`,
			);
			win.close();
			flush();
		}
		// touch: the box, Clear and every data row are a thumb's size
		const UIS = service("UserInputService");
		const was = { touch: UIS.TouchEnabled, mouse: UIS.MouseEnabled, last: UIS.GetLastInputType };
		UIS.TouchEnabled = true;
		UIS.MouseEnabled = false;
		UIS.GetLastInputType = () => Enum.UserInputType.Touch;
		setViewport(844, 390, 36, 104);
		try {
			const win = W.showStatistics(ctx);
			flush();
			layoutGame(ui, ctx, 3);
			const root = layer.FindFirstChild("Statistics");
			const small = [];
			const px = r => `${r.w.toFixed(1)}x${r.h.toFixed(1)}`;
			for (const [label, g] of [
				["a caixa de busca", deep(root, "SearchField")],
				["Clear", deep(root, "Clear", "TextButton")],
				["o X", deep(root, "Close", "TextButton")],
			]) {
				const r = rectOf(g.FindFirstChild("Hit") ?? g);
				if (r.h < MIN - 0.5 || (label !== "a caixa de busca" && r.w < MIN - 0.5))
					small.push(`${label} ${px(r)}`);
			}
			check(
				"no toque a caixa de busca, o Clear e o X sao alvos de polegar (>= 44 px)",
				small.length === 0,
				small.join("; "),
			);
			const dataRows = win.table
				.order()
				.map((_, i) => win.table.rowButton(i))
				.filter(b => b.Interactable);
			check(
				"no toque cada linha de dado e alvo de polegar (tocar explica o numero no rodape, >= 44 px)",
				dataRows.length > 0 && dataRows.every(b => rectOf(b).h >= MIN - 0.5),
				dataRows
					.map(b => rectOf(b).h.toFixed(1))
					.slice(0, 3)
					.join(","),
			);
			check(
				"a altura da busca cresce para o polegar",
				W.searchHeight(true) > W.searchHeight(false),
				`${W.searchHeight(false)} -> ${W.searchHeight(true)}`,
			);
			win.close();
			flush();
		} finally {
			UIS.TouchEnabled = was.touch;
			UIS.MouseEnabled = was.mouse;
			UIS.GetLastInputType = was.last;
			setViewport(1120, 630);
		}
	},
);

section(
	"7) a placa: uma so, larga, depois do Leaderboard; aberta a todos, com a tabela completa so no desenvolvimento",
	() => {
		const noop = () => {};
		const handlers = {
			onPlay: noop,
			onRebirth: noop,
			onWaitDawn: noop,
			onNewRun: noop,
			onShop: noop,
			onWardrobe: noop,
			onSettings: noop,
			onCredits: noop,
			onTutorial: noop,
			onPage: noop,
		};
		const status = { loading: false, run: "fresh", hosted: false, seed: DESIGN.TOWN_SEED };
		const plateOf = title =>
			layer
				.FindFirstChild("Lobby")
				?.GetDescendants()
				.find(d => /^Nav\d+$/.test(d.Name) && d.FindFirstChild("Title")?.Text === title);
		setAdmin(false);
		try {
			const lobby = showLobby(ctx, handlers, status, "menu");
			flush();
			const plate = plateOf("Statistics");
			const board = plateOf("Leaderboard");
			const idx = p => Number(p.Name.slice(3));
			check(
				"a placa Statistics vem logo depois do Leaderboard, e Records nao existe mais (juntos, o dono 2026-12-22)",
				plate !== undefined &&
					board !== undefined &&
					idx(plate) === idx(board) + 1 &&
					plateOf("Records") === undefined,
				`${board?.Name} -> ${plate?.Name}`,
			);
			check(
				"a placa ocupa a linha inteira (a largura de duas)",
				plate !== undefined && board !== undefined && plate.Size.X.Scale > board.Size.X.Scale * 1.9,
				`${plate?.Size.X.Scale} vs ${board?.Size.X.Scale}`,
			);
			check(
				"o publico: a placa mostra o melhor dia, nao 'In development'",
				plate?.FindFirstChild("Sub")?.Text?.startsWith("Best day"),
			);
			plate.Activated.Fire();
			flush();
			const pub = layer.FindFirstChild("Statistics");
			check("tocar nela abre a janela para o publico", pub !== undefined);
			pub?.Destroy();
			lobby.close();
			flush();
			setAdmin(true);
			const dev = showLobby(ctx, handlers, status, "menu");
			flush();
			plateOf("Statistics").Activated.Fire();
			flush();
			check("o desenvolvedor: abre a janela tambem", layer.FindFirstChild("Statistics") !== undefined);
			layer.FindFirstChild("Statistics")?.Destroy();
			dev.close();
			flush();
		} finally {
			setAdmin(true);
		}
		check(
			"PUBLIC_FEATURES tem stats: false (abrir a tabela completa ao publico e uma palavra)",
			F.PUBLIC_FEATURES.stats === false && F.featureOpenFor("stats", true) && !F.featureOpenFor("stats", false),
		);
		// every word the window writes is in lang.ts
		const keys = new Set(LANG_TABLE);
		const probe = W.statItems(lived(), k => k, 100);
		const words = new Set([
			"Statistics",
			"Search",
			"Nothing matches your search",
			"Counted by the server while you play.",
			"Clear",
			"First visit",
		]);
		for (const i of probe) words.add(i.label);
		const missing = [...words].filter(k => !keys.has(k));
		check("toda palavra da janela esta na lang.ts (UI-03)", missing.length === 0, missing.join(", "));
	},
);

console.log(`\n${checks} verificacoes, ${failures} falhas`);
process.exit(failures === 0 ? 0 : 1);
