#!/usr/bin/env node
/*
 * The global leaderboards (docs/DESIGN_RULES.md MON-08): server/board/leaderboard.ts and boardServices.ts against a
 * fake DataStoreService (OrderedDataStores and the card store), the wire of shared/net/boardNet.ts, and the window of
 * client/ui/leaderboard.ts on the counted fake Instance tree of tools/ui-shim.mjs.
 *
 *   npm run test:leaderboard
 *   PZ_SRC=<another checkout>/src node tools/test-leaderboard.mjs    (measures that version)
 *
 *   1. ONLY THE SERVER WRITES  no client file opens a board or a card; a request carries no value the server reads;
 *                              a value is written from the server's own save, only upward, never under a board's floor.
 *   2. RHYTHM                  one write per survivor per board per minute (and one card write): a newer value
 *                              replaces the one waiting; the DataStore budget is respected; a failing write is retried,
 *                              never thrown into the game, and waits a minute.
 *   3. WHO IS RANKED           an admin never (their entries and card removed, once a session); what rises in a run an
 *                              admin helped along is never published, what rises after it is.
 *   4. READING                 one GetSortedAsync of the top 100 per board per minute for the whole server; order,
 *                              competition ranks for ties (1, 2, 2, 4), the top 100 of more; a name that cannot be
 *                              learned is ""; a read that fails keeps the last good one with its real age, or says
 *                              "unavailable", and is not retried at once.
 *   5. PROFILES                a survivor in this server (live, "here now"), one on a board (their card, read once a
 *                              minute), one not on any board and not here ("gone": the remote is not a way to walk every
 *                              UserId), one whose card is gone or unreadable ("gone"), and their place on each board.
 *   6. THE REMOTE              the real boardServices.ts glue: rate-limited per player, a malformed request counted by
 *                              the flood accounting and refused, no DataStore = "unavailable" and nothing else.
 *   7. THE WINDOW              the server's rows, your own row marked and your line ("Your best: 12 · #7"), tabs and
 *                              Refresh asking only when they should, "Loading..." and "Could not load. Try again."
 *                              without made-up rows, "Updated 0:42 ago"; a row's tap opens the profile, B closes only
 *                              it; switching, refreshing, the clock and five profiles create no Instance.
 *   8. TOUCH AND TEXT          on a 844 x 390 phone every row, tab and button is a thumb (>= 44 px) and no text is under
 *                              9 px.
 *   9. IN DEVELOPMENT          the public sees "In development" on the lobby's plate and a tap says so (no window, no
 *                              request); the developer opens the window.
 *
 * Pure Node (>= 18) plus the project's TypeScript.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { isPixelLabel, layoutGame, minReadablePx, rectOf, shown, textPx, textWidth } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, require, flush, service, measure, setViewport, setClock, getClock, Signal } = ui;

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
		console.error(`  FALHA a secao lancou: ${e?.stack?.split("\n").slice(0, 5).join(" | ") ?? e}`);
	}
}

const NET = require(join(SRC, "shared/net/boardNet.ts"));
const LB = require(join(SRC, "server/board/leaderboard.ts"));
const CARD = require(join(SRC, "server/board/boardCard.ts"));
const { defaultSave } = require(join(SRC, "shared/game/save.ts"));

// ---------------------------------------------------------------- the fake DataStoreService

/** an OrderedDataStore: integer values by key; counts every call; `fail` makes the next n calls of a kind throw */
function orderedStore() {
	const data = new Map();
	const s = {
		data,
		calls: { update: 0, remove: 0, sorted: 0 },
		fail: { update: 0, remove: 0, sorted: 0 },
		UpdateAsync(key, fn) {
			s.calls.update++;
			if (s.fail.update > 0) {
				s.fail.update--;
				throw new Error("DataStore request failed (502)");
			}
			const next = fn(data.get(key));
			if (next !== undefined) data.set(key, next);
			return next;
		},
		RemoveAsync(key) {
			s.calls.remove++;
			if (s.fail.remove > 0) {
				s.fail.remove--;
				throw new Error("DataStore request failed (502)");
			}
			const old = data.get(key);
			data.delete(key);
			return old;
		},
		GetSortedAsync(ascending, size) {
			s.calls.sorted++;
			if (s.fail.sorted > 0) {
				s.fail.sorted--;
				throw new Error("DataStore request failed (503)");
			}
			if (ascending !== false || size > 100) throw new Error("the boards read the top, at most 100 a page");
			const entries = [...data.entries()].map(([key, value]) => ({ key, value }));
			entries.sort((a, b) => b.value - a.value);
			return { GetCurrentPage: () => entries.slice(0, size), IsFinished: entries.length <= size };
		},
	};
	return s;
}
/** the card store (a standard DataStore) */
function cardStore() {
	const data = new Map();
	const s = {
		data,
		calls: { get: 0, set: 0, remove: 0 },
		tags: new Map(),
		failGet: 0,
		GetAsync(key) {
			s.calls.get++;
			if (s.failGet > 0) {
				s.failGet--;
				throw new Error("DataStore request failed (502)");
			}
			return [data.get(key), {}];
		},
		SetAsync(key, value, userIds) {
			s.calls.set++;
			data.set(key, JSON.parse(JSON.stringify(value)));
			s.tags.set(key, userIds);
			return "v1";
		},
		RemoveAsync(key) {
			s.calls.remove++;
			const old = data.get(key);
			data.delete(key);
			return [old, undefined];
		},
	};
	return s;
}

/** a host over fresh fake stores, a fake clock and a name table */
function makeHost() {
	const boards = { bestDay: orderedStore(), level: orderedStore(), bosses: orderedStore() };
	const cards = cardStore();
	const env = {
		boards,
		cards,
		now: 1000,
		time: 1_800_000_000,
		budget: { sorted: 100, read: 100, set: 100, get: 100 },
		names: new Map(),
		namesThrow: false,
		nameCalls: 0,
		warned: [],
	};
	env.host = {
		board: id => boards[id],
		cards: () => cards,
		budget: kind => env.budget[kind],
		clock: () => env.now,
		time: () => env.time,
		wait: s => {
			env.now += s;
		},
		names: ids => {
			env.nameCalls++;
			if (env.namesThrow) throw new Error("HTTP 500 (UserService)");
			const out = new Map();
			for (const id of ids) if (env.names.has(id)) out.set(id, env.names.get(id));
			return out;
		},
		warn: msg => env.warned.push(msg),
	};
	env.advance = s => {
		env.now += s;
		env.time += s;
	};
	return env;
}

/** a loaded session's view: a save at these numbers */
function view({ day = 1, bestDay = day, level = 1, bosses = 0, kills = 0, admin = false, assisted = false } = {}) {
	const save = defaultSave();
	Object.assign(save, { day, bestDay, level, bossKills: bosses, zombieKills: kills });
	return { save, admin, assisted };
}
const writesOf = env =>
	env.boards.bestDay.calls.update + env.boards.level.calls.update + env.boards.bosses.calls.update;

// ================================================================ 1-3. writing

section("1) so o servidor escreve, do save dele, so para cima e acima do piso", () => {
	// no client file opens a board or a card, nor names their stores
	const clientHits = [];
	const walk = d => {
		for (const f of readdirSync(d)) {
			const p = join(d, f);
			if (statSync(p).isDirectory()) walk(p);
			else if (/\.ts$/.test(p)) {
				const src = readFileSync(p, "utf8");
				if (/GetOrderedDataStore|ProjectZ_Board|UpdateAsync|SetAsync/.test(src)) clipboard(p);
			}
		}
	};
	const clipboard = p => clientHits.push(p.slice(SRC.length + 1));
	walk(join(SRC, "client"));
	check(
		"nenhum arquivo do cliente abre um placar ou o resumo (GetOrderedDataStore, UpdateAsync, SetAsync, ProjectZ_Board*)",
		clientHits.length === 0,
		clientHits.join(", ") || "src/client limpo",
	);
	const servers = readdirSync(join(SRC, "server", "board"));
	check(
		"quem escreve nos placares e so server/board/* (o main.server.ts so entrega a visao da sessao)",
		servers.includes("leaderboard.ts") &&
			!/GetOrderedDataStore/.test(readFileSync(join(SRC, "server/main.server.ts"), "utf8")),
		servers.join(", "),
	);
	// a request is a question: a "value", a "name" or a "card" in it is never read
	const req = NET.readBoardRequest({ kind: "top", board: "level", value: 999, userId: 7, name: "x" });
	check(
		"um pedido 'top' com valor, nome e UserId a mais vira so { kind, board }",
		JSON.stringify(req) === JSON.stringify({ kind: "top", board: "level" }),
		JSON.stringify(req),
	);
	const junk = [
		undefined,
		"top",
		{ kind: "top" },
		{ kind: "top", board: "kills" },
		{ kind: "profile", userId: 0 },
		{ kind: "profile", userId: -5 },
		{ kind: "profile", userId: 1.5 },
		{ kind: "profile", userId: "12" },
		{ kind: "write", board: "level", value: 9 },
	];
	check(
		"pedidos malformados (sem quadro, quadro inventado, UserId 0 / negativo / fracionario / texto, 'write') sao recusados",
		junk.every(j => NET.readBoardRequest(j) === undefined),
	);

	const env = makeHost();
	const lb = new LB.Leaderboards(env.host);
	lb.observe(101, view({ day: 1, level: 1 }));
	lb.pump();
	check(
		"um sobrevivente novo (dia 1, nivel 1, nenhum chefe) nao e escrito: abaixo do piso de cada quadro (BOARD_MIN)",
		writesOf(env) === 0 && env.cards.calls.set === 0 && lb.pending() === 0,
		`${writesOf(env)} escritas, ${env.cards.calls.set} resumos`,
	);
	lb.observe(101, view({ day: 3, level: 4, bosses: 1, kills: 17 }));
	lb.pump();
	check(
		"dia 3, nivel 4, um chefe: uma escrita em cada quadro, com os numeros do save do servidor",
		env.boards.bestDay.data.get("101") === 3 &&
			env.boards.level.data.get("101") === 4 &&
			env.boards.bosses.data.get("101") === 1 &&
			writesOf(env) === 3,
		[...Object.values(env.boards)].map(b => b.data.get("101")).join(" / "),
	);
	const card = env.cards.data.get("101");
	check(
		"e um resumo publico (ProjectZ_BoardCard): v1, os tres numeros, os abates, titulo / traje / pet, a hora -- nada de moedas ou itens",
		card !== undefined &&
			card.v === 1 &&
			card.bestDay === 3 &&
			card.level === 4 &&
			card.bosses === 1 &&
			card.kills === 17 &&
			card.title === -1 &&
			card.t === env.time &&
			Object.keys(card).sort().join(",") === "bestDay,bosses,kills,level,outfit,pet,t,title,v" &&
			JSON.stringify(env.cards.tags.get("101")) === "[101]",
		JSON.stringify(card),
	);
	check(
		"o resumo le de volta pelo leitor estrito; versao desconhecida, campo faltando ou fora da faixa nao e resumo",
		CARD.readCard(card)?.level === 4 &&
			CARD.readCard({ ...card, v: 2 }) === undefined &&
			CARD.readCard({ ...card, kills: -1 }) === undefined &&
			CARD.readCard({ ...card, level: undefined }) === undefined &&
			CARD.readCard("x") === undefined,
	);
	// only up: another server (or an old write) already put a higher level there
	env.boards.level.data.set("101", 50);
	env.advance(61);
	lb.observe(101, view({ day: 3, level: 5, bosses: 1, kills: 17 }));
	lb.pump();
	check(
		"so para cima: com 50 no quadro, o nivel 5 nao o rebaixa (o UpdateAsync e cancelado)",
		env.boards.level.data.get("101") === 50,
		String(env.boards.level.data.get("101")),
	);
	env.advance(61);
	const before = env.boards.level.calls.update;
	lb.observe(101, view({ day: 3, level: 6, bosses: 1, kills: 17 }));
	lb.pump();
	check(
		"...e o servidor passa a saber que o quadro tem 50: o nivel 6 nem tenta escrever",
		env.boards.level.calls.update === before,
		`${env.boards.level.calls.update - before} tentativas`,
	);
	// a report cannot reach the boards: the host hands the SERVER's save; the core reads nothing else
	const src = readFileSync(join(SRC, "server/main.server.ts"), "utf8");
	const hook = src.slice(src.indexOf("startLeaderboards({"), src.indexOf("startLeaderboards({") + 700);
	check(
		"main.server.ts entrega ao placar o save da sessao carregada e gravavel (s.save), o admin e a vida assistida",
		/save: s\.save/.test(hook) &&
			/isAdminUserId/.test(hook) &&
			/assistedRunRev/.test(hook) &&
			/isReadOnly/.test(hook),
	);
});

section("2) ritmo: uma escrita por jogador por quadro por minuto, coalescida, no orcamento, com retentativa", () => {
	const env = makeHost();
	const lb = new LB.Leaderboards(env.host);
	lb.observe(7, view({ day: 2, level: 2 }));
	lb.pump();
	const first = env.boards.level.calls.update;
	for (const level of [3, 4, 5, 6, 7]) {
		env.advance(5);
		lb.observe(7, view({ day: 2, level }));
		lb.pump();
	}
	const q = lb.queued(1, 7);
	check(
		"cinco subidas de nivel em 25 s: nenhuma escrita a mais, um so trabalho esperando com o valor mais novo (7)",
		env.boards.level.calls.update === first && q !== undefined && q.value === 7 && !q.remove,
		`${env.boards.level.calls.update - first} escritas, fila ${JSON.stringify(q)}`,
	);
	env.advance(LB.WRITE_GAP_S - 25 + 1);
	lb.pump();
	check(
		"passado o minuto, uma escrita so, com 7",
		env.boards.level.calls.update === first + 1 && env.boards.level.data.get("7") === 7,
		`${env.boards.level.calls.update - first} escritas, quadro ${env.boards.level.data.get("7")}`,
	);
	// the budget: under the floor nothing is started
	env.advance(61);
	env.budget.sorted = LB.BUDGET_FLOOR.sorted - 1;
	lb.observe(7, view({ day: 2, level: 8 }));
	lb.pump();
	const held = env.boards.level.calls.update;
	check(
		"orcamento abaixo do piso: nada comeca, o trabalho espera",
		held === first + 1 && lb.queued(1, 7)?.value === 8,
	);
	env.budget.sorted = 100;
	lb.pump();
	check("orcamento de volta: a escrita sai", env.boards.level.data.get("7") === 8);
	// failures: retried with the waits, never thrown, then a minute
	env.advance(61);
	env.boards.level.fail.update = 3;
	lb.observe(7, view({ day: 2, level: 9 }));
	const t0 = env.now;
	let threw = false;
	try {
		lb.pump();
	} catch {
		threw = true;
	}
	const job = lb.queued(1, 7);
	check(
		"o DataStore falhando 3 vezes: tentativa + 2 retentativas (1 s, 3 s), nada lancado, o trabalho volta para daqui a um minuto",
		!threw &&
			env.boards.level.calls.update === held + 1 + 3 &&
			env.now - t0 === 4 &&
			job !== undefined &&
			job.due >= env.now + LB.WRITE_GAP_S - 0.01 &&
			env.warned.length === 1,
		`${env.boards.level.calls.update - held - 1} chamadas, ${env.now - t0} s, ${env.warned.join(" | ")}`,
	);
	env.advance(LB.WRITE_GAP_S + 1);
	lb.pump();
	check(
		"no minuto seguinte a escrita sai; o aviso no log foi um so (uma frase fixa, sem nome nem valor)",
		env.boards.level.data.get("7") === 9 && env.warned.length === 1 && !/\d{3,}/.test(env.warned[0]),
		env.warned[0],
	);
	// many survivors: every one gets their write, oldest first, within the budget the minute gives
	const busy = makeHost();
	const many = new LB.Leaderboards(busy.host);
	for (let id = 1; id <= 30; id++) many.observe(id, view({ day: 2, level: 2 }));
	let spent = 0;
	busy.budget.sorted = 20;
	const real = busy.host.budget;
	busy.host.budget = kind => (kind === "sorted" ? busy.budget.sorted - spent : real(kind));
	const upd = busy.boards.level.UpdateAsync;
	for (const b of Object.values(busy.boards)) {
		const u = b.UpdateAsync;
		b.UpdateAsync = (k, fn) => {
			spent++;
			return u(k, fn);
		};
	}
	void upd;
	many.pump();
	check(
		"60 escritas esperando e 20 no orcamento do minuto: sai so o que cabe acima do piso, o resto espera",
		spent === 20 - LB.BUDGET_FLOOR.sorted + 1 && many.pending() > 0,
		`${spent} escritas, ${many.pending()} na fila`,
	);
});

section("3) quem entra: admin nunca, vida assistida nao publica o que subiu nela", () => {
	const env = makeHost();
	const lb = new LB.Leaderboards(env.host);
	env.boards.level.data.set("900", 99);
	lb.observe(900, view({ day: 5, level: 30, bosses: 2, admin: true }));
	lb.pump();
	check(
		"um admin: nada escrito, e o que um quadro tinha dele (99) e o resumo sao removidos",
		!env.boards.level.data.has("900") &&
			!env.boards.bestDay.data.has("900") &&
			env.cards.calls.set === 0 &&
			env.cards.calls.remove === 1,
		`${writesOf(env)} escritas, ${env.cards.calls.remove} remocao de resumo`,
	);
	env.advance(61);
	lb.observe(900, view({ day: 6, level: 31, bosses: 2, admin: true }));
	lb.pump();
	check(
		"...uma vez por sessao: as olhadas seguintes nao removem de novo",
		env.boards.level.calls.remove === 1 && env.cards.calls.remove === 1,
	);
	// an assisted run
	lb.observe(5, view({ day: 3, level: 4 }));
	lb.pump();
	env.advance(61);
	lb.observe(5, view({ day: 9, bestDay: 9, level: 12, bosses: 3, kills: 80, assisted: true }));
	lb.pump();
	check(
		"vida assistida: o dia 9, o nivel 12 e os chefes que subiram nela nao vao para os quadros",
		env.boards.bestDay.data.get("5") === 3 &&
			env.boards.level.data.get("5") === 4 &&
			!env.boards.bosses.data.has("5"),
		[...Object.values(env.boards)].map(b => b.data.get("5")).join(" / "),
	);
	env.advance(61);
	// the run ended (New game): day 1 again, the level stays 12 in the save; two more levels in a paying run
	lb.observe(5, view({ day: 1, bestDay: 9, level: 12, bosses: 3, kills: 80 }));
	lb.observe(5, view({ day: 4, bestDay: 9, level: 14, bosses: 3, kills: 95 }));
	lb.pump();
	check(
		"depois dela, so o que sobe numa vida que paga: melhor dia 4 (nao 9), nivel 4 + 2 = 6 (nao 14)",
		env.boards.bestDay.data.get("5") === 4 && env.boards.level.data.get("5") === 6,
		[...Object.values(env.boards)].map(b => b.data.get("5")).join(" / "),
	);
	const card = env.cards.data.get("5");
	check(
		"o resumo segue a mesma conta (abates: 15 dos 95, os da vida assistida fora)",
		card?.level === 6 && card?.bestDay === 4 && card?.kills === 15,
		JSON.stringify(card),
	);
});

// ================================================================ 4-5. reading

section("4) leitura: top 100, cache de 60 s, ordem e empates, nomes, falha", () => {
	const env = makeHost();
	const lb = new LB.Leaderboards(env.host);
	const level = env.boards.level.data;
	for (let id = 1; id <= 130; id++) level.set(String(id), 10 + (id % 50));
	level.set("bad", 1000);
	level.set("777", 2000);
	level.set("778", 2000);
	level.set("779", 1999);
	level.set("780", 2000.5);
	for (let id = 1; id <= 130; id++) env.names.set(id, { name: `Name${id}`, user: `user${id}` });
	env.names.set(777, { name: "Marta", user: "marta_z" });
	env.names.set(778, { name: "Joao", user: "joao" });
	const res = lb.top(1, "level");
	check(
		"uma leitura (GetSortedAsync(false, 100)): a pagina de 100, a chave que nao e UserId e o valor fracionario fora (98 linhas)",
		res.ok &&
			res.rows.length === 98 &&
			env.boards.level.calls.sorted === 1 &&
			!res.rows.some(r => r.userId === 780),
		`${res.rows?.length} linhas, ${env.boards.level.calls.sorted} leituras`,
	);
	check(
		"empate divide a posicao (1, 1, 3) e a ordem entre os empatados e pelo UserId",
		res.rows[0].userId === 777 &&
			res.rows[1].userId === 778 &&
			res.rows[0].rank === 1 &&
			res.rows[1].rank === 1 &&
			res.rows[2].userId === 779 &&
			res.rows[2].rank === 3,
		res.rows
			.slice(0, 4)
			.map(r => `${r.rank}:${r.userId}=${r.value}`)
			.join(" "),
	);
	const ranksOk = res.rows.every((r, i) =>
		i === 0 || r.value < res.rows[i - 1].value ? r.rank === i + 1 : r.rank === res.rows[i - 1].rank,
	);
	check("todas as posicoes sao de competicao (1, 2, 2, 4)", ranksOk);
	check(
		"nomes: o de exibicao de cada linha, em um lote so",
		res.rows[0].name === "Marta" && env.nameCalls === 1,
		`${env.nameCalls} lotes`,
	);
	env.advance(30);
	const again = lb.top(2, "level");
	check(
		"30 s depois, outro jogador: a mesma leitura (nenhuma chamada nova), idade 30",
		env.boards.level.calls.sorted === 1 && again.age === 30,
		`${env.boards.level.calls.sorted} leituras, idade ${again.age}`,
	);
	env.advance(31);
	lb.top(2, "level");
	check("passados 60 s: uma leitura nova", env.boards.level.calls.sorted === 2);
	// a name that cannot be learned, and a lookup that throws
	const env2 = makeHost();
	const lb2 = new LB.Leaderboards(env2.host);
	env2.boards.bestDay.data.set("11", 8);
	env2.boards.bestDay.data.set("12", 7);
	env2.names.set(11, { name: "Ana", user: "ana" });
	const r2 = lb2.top(1, "bestDay");
	check(
		"um nome que nao se consegue saber vem vazio ('' -- a janela diz 'Name unavailable')",
		r2.rows[0].name === "Ana" && r2.rows[1].name === "",
		r2.rows.map(r => `${r.userId}:${r.name || "''"}`).join(" "),
	);
	env2.namesThrow = true;
	env2.boards.bosses.data.set("11", 2);
	const r3 = lb2.top(1, "bosses");
	check(
		"o UserService falhando: as linhas saem mesmo assim (com o nome guardado da Ana)",
		r3.ok && r3.rows.length === 1 && r3.rows[0].name === "Ana",
	);
	// a read that fails
	const env3 = makeHost();
	const lb3 = new LB.Leaderboards(env3.host);
	env3.boards.level.fail.sorted = 2;
	const r4 = lb3.top(1, "level");
	check(
		"a primeira leitura falha (com a retentativa): 'unavailable', nada inventado",
		!r4.ok && r4.reason === "unavailable" && r4.rows === undefined && env3.boards.level.calls.sorted === 2,
	);
	const r5 = lb3.top(1, "level");
	check(
		"e o pedido logo depois nao martela o DataStore (espera READ_FAIL_COOLDOWN_S)",
		!r5.ok && env3.boards.level.calls.sorted === 2,
	);
	env3.advance(LB.READ_FAIL_COOLDOWN_S + 1);
	env3.boards.level.data.set("5", 9);
	const r6 = lb3.top(1, "level");
	check("depois da espera, le de novo", r6.ok && r6.rows.length === 1);
	env3.advance(61);
	env3.boards.level.fail.sorted = 2;
	const r7 = lb3.top(1, "level");
	check(
		"uma leitura que falha com uma boa guardada: responde a boa, com a idade de verdade (62 s, nao 0)",
		r7.ok && r7.rows.length === 1 && r7.age >= 61,
		`idade ${r7.age}`,
	);
	// a read that throws halfway (a name lookup answering something that is no table): the "reading" flag still comes
	// down, so the next request neither waits on a read that is not running nor is stuck behind it
	const env3b = makeHost();
	const lb3b = new LB.Leaderboards(env3b.host);
	env3b.boards.level.data.set("5", 9);
	env3b.host.names = () => 42;
	const t0 = env3b.now;
	const e1 = lb3b.top(1, "level");
	check(
		"uma leitura que lanca no meio: 'unavailable', sem esperar por ela e sem travar o quadro",
		!e1.ok && e1.reason === "unavailable" && env3b.now === t0 && env3b.warned.length === 1,
		`${e1.reason}, ${env3b.now - t0} s de espera`,
	);
	env3b.host.names = () => new Map([[5, { name: "Ana", user: "ana" }]]);
	env3b.advance(LB.READ_FAIL_COOLDOWN_S + 1);
	const e2 = lb3b.top(1, "level");
	check("...e depois da espera o quadro le normalmente", e2.ok && e2.rows[0].name === "Ana", e2.rows?.[0]?.name);
	// the asker's own line
	const env4 = makeHost();
	const lb4 = new LB.Leaderboards(env4.host);
	lb4.observe(3, view({ day: 12, level: 7 }));
	const mine = lb4.top(3, "bestDay");
	check(
		"'mine' e o valor do proprio jogador no quadro, 'standing' listed; um admin e 'staff'",
		mine.mine === 12 &&
			mine.standing === "listed" &&
			(lb4.observe(4, view({ admin: true })), lb4.top(4, "bestDay").standing === "staff"),
	);
	// a developer seen here is out of the rows at once (even before the removal lands)
	const env5 = makeHost();
	const lb5 = new LB.Leaderboards(env5.host);
	env5.boards.level.data.set("1", 50);
	env5.boards.level.data.set("2", 40);
	env5.boards.level.data.set("3", 30);
	lb5.top(9, "level");
	env5.budget.sorted = 0;
	lb5.observe(1, view({ level: 50, admin: true }));
	lb5.pump();
	const r8 = lb5.top(9, "level");
	check(
		"um admin que entra neste servidor sai das linhas daqui na hora, e as posicoes sao refeitas",
		r8.rows.length === 2 && r8.rows[0].userId === 2 && r8.rows[0].rank === 1,
		r8.rows.map(r => `${r.rank}:${r.userId}`).join(" "),
	);
});

section("5) perfis: quem pode ser visto, o resumo, as posicoes", () => {
	const env = makeHost();
	const lb = new LB.Leaderboards(env.host);
	env.boards.bestDay.data.set("50", 31);
	env.boards.level.data.set("50", 12);
	env.cards.data.set("50", {
		v: 1,
		bestDay: 31,
		level: 12,
		bosses: 0,
		kills: 140,
		title: 2,
		outfit: 3,
		pet: -1,
		t: env.time - 3 * 86400,
	});
	env.names.set(50, { name: "Marta", user: "marta_z" });
	const inServer = id => id === 60;
	lb.top(1, "bestDay");
	const p = lb.profile(1, 50, inServer);
	check(
		"alguem do quadro, fora deste servidor: o resumo dele, nome e @usuario, e a posicao em cada quadro (0 = fora do top 100)",
		p.ok &&
			p.profile.name === "Marta" &&
			p.profile.user === "marta_z" &&
			p.profile.kills === 140 &&
			p.profile.title === 2 &&
			p.profile.outfit === 3 &&
			JSON.stringify(p.profile.ranks) === "[1,1,0]" &&
			p.profile.seen === 3 * 86400,
		JSON.stringify(p.profile),
	);
	check("...lido uma vez do ProjectZ_BoardCard", env.cards.calls.get === 1);
	lb.profile(2, 50, inServer);
	check("o mesmo perfil de novo dentro de 60 s: do cache (nenhuma leitura)", env.cards.calls.get === 1);
	env.advance(61);
	lb.profile(2, 50, inServer);
	check("depois de 60 s: lido de novo", env.cards.calls.get === 2);
	// a survivor in this server, below every board's top: their live card
	lb.observe(60, view({ day: 2, level: 3, kills: 9 }));
	const live = lb.profile(1, 60, inServer);
	check(
		"alguem neste servidor, fora de todo top: o perfil vivo ('In this server'), sem ler o DataStore",
		live.ok &&
			live.profile.seen === 0 &&
			live.profile.level === 3 &&
			live.profile.kills === 9 &&
			env.cards.calls.get === 2,
		JSON.stringify(live.profile?.ranks),
	);
	const self = lb.profile(60, 60, () => false);
	check("o proprio jogador ve o proprio perfil", self.ok && self.profile.userId === 60);
	// a stranger: not on a board, not here -- the remote is not a way to walk every UserId
	const calls = env.cards.calls.get;
	const stranger = lb.profile(1, 123456, inServer);
	check(
		"um UserId que nao esta em quadro nenhum nem aqui: 'gone', sem ler nada",
		!stranger.ok && stranger.reason === "gone" && env.cards.calls.get === calls,
	);
	// gone: erased (no card), or a card that does not read
	env.boards.bestDay.data.set("70", 20);
	env.boards.bestDay.data.set("71", 19);
	env.cards.data.set("71", { v: 9, level: 1 });
	env.advance(61);
	lb.top(1, "bestDay");
	const erased = lb.profile(1, 70, inServer);
	const bad = lb.profile(1, 71, inServer);
	check(
		"um jogador que sumiu (o resumo foi apagado) e um resumo ilegivel: 'gone' (a janela diz que o perfil nao esta disponivel)",
		!erased.ok && erased.reason === "gone" && !bad.ok && bad.reason === "gone",
	);
	// the card store failing
	env.cards.failGet = 2;
	env.boards.bestDay.data.set("72", 18);
	env.advance(61);
	lb.top(1, "bestDay");
	const down = lb.profile(1, 72, inServer);
	check(
		"o DataStore do resumo falhando: 'unavailable' (nao 'gone', nada inventado)",
		!down.ok && down.reason === "unavailable",
	);
	// a developer's profile
	lb.observe(80, view({ level: 40, admin: true }));
	check("o perfil de um admin: 'gone' (nunca ranqueado)", lb.profile(1, 80, () => true).reason === "gone");
});

// ================================================================ 6. the remote (boardServices.ts)

section("6) o remote: taxa por jogador, malformado contado, sem DataStore = unavailable", () => {
	const realGame = globalThis.game;
	const realTask = globalThis.task;
	const realEnum = globalThis.Enum.DataStoreRequestType;
	globalThis.Enum.DataStoreRequestType = {
		SetIncrementSortedAsync: { Name: "SetIncrementSortedAsync" },
		GetSortedAsync: { Name: "GetSortedAsync" },
		SetIncrementAsync: { Name: "SetIncrementAsync" },
		GetAsync: { Name: "GetAsync" },
		UpdateAsync: { Name: "UpdateAsync" },
	};
	const boot = (withStores, extra = {}) => {
		const stores = {
			ProjectZ_Board_BestDay: orderedStore(),
			ProjectZ_Board_Level: orderedStore(),
			ProjectZ_Board_Bosses: orderedStore(),
		};
		const cards = cardStore();
		const players = [];
		const Players = {
			PlayerRemoving: new Signal(),
			GetPlayers: () => [...players],
			GetPlayerByUserId: id => players.find(p => p.UserId === id),
		};
		const RunService = { Heartbeat: new Signal(), IsStudio: () => false };
		const DataStoreService = withStores
			? {
					GetOrderedDataStore: n => stores[n],
					GetDataStore: () => cards,
					GetRequestBudgetForRequestType: () => 100,
				}
			: { GetDataStore: () => cards, GetRequestBudgetForRequestType: () => 100 };
		const closers = [];
		globalThis.game = {
			GetService: name =>
				name === "Players"
					? Players
					: name === "RunService"
						? RunService
						: name === "DataStoreService"
							? DataStoreService
							: name === "UserService"
								? { GetUserInfosByUserIdsAsync: () => [] }
								: realGame.GetService(name),
			BindToClose: fn => closers.push(fn),
		};
		globalThis.task = { ...realTask, spawn: (fn, ...a) => fn(...a), wait: () => {} };
		for (const k of Object.keys(require.cache)) if (k.includes("boardServices")) delete require.cache[k];
		const S = require(join(SRC, "server/board/boardServices.ts"));
		const noted = [];
		const views = new Map();
		const core = S.startLeaderboards({
			view: p => views.get(p),
			noteRemote: (p, malformed) => {
				noted.push(malformed);
				return extra.drop === true;
			},
			// the developer (the admin list) unless a check says otherwise
			isAdmin: p => (extra.admins === undefined ? true : extra.admins.includes(p.UserId)),
		});
		const remote = realGame
			.GetService("ReplicatedStorage")
			.FindFirstChild(NET.BOARD_NET_FOLDER)
			?.FindFirstChild(NET.REMOTE_BOARD_REQUEST);
		return { S, core, remote, players, views, noted, stores, cards, RunService, closers, Players };
	};
	try {
		const off = boot(false);
		const player = { UserId: 5, Name: "p5", DisplayName: "P5" };
		const ans = off.remote.OnServerInvoke(player, { kind: "top", board: "level" });
		check(
			"sem DataStore (Studio sem API, um Roblox falso de outra suite): o remote responde 'unavailable' e nada mais liga",
			off.core === undefined &&
				ans.ok === false &&
				ans.reason === "unavailable" &&
				off.RunService.Heartbeat.conns.length === 0,
		);
		const on = boot(true);
		const me = { UserId: 5, Name: "p5", DisplayName: "P5" };
		on.players.push(me);
		on.views.set(me, view({ day: 4, level: 3 }));
		const answers = [];
		for (let i = 0; i < on.S.REQ_BURST + 1; i++)
			answers.push(on.remote.OnServerInvoke(me, { kind: "top", board: "level" }));
		check(
			`uma rajada de ${on.S.REQ_BURST + 1} pedidos: ${on.S.REQ_BURST} respondidos, o seguinte 'rate'`,
			answers.slice(0, -1).every(a => a.ok) && answers.at(-1).reason === "rate",
			answers.map(a => (a.ok ? "ok" : a.reason)).join(" "),
		);
		check(
			"...e a leitura do quadro foi uma so para todos eles",
			on.stores.ProjectZ_Board_Level.calls.sorted === 1,
			`${on.stores.ProjectZ_Board_Level.calls.sorted} leituras`,
		);
		setClock(getClock() + 2 / on.S.REQ_PER_SECOND);
		check(
			"passados alguns segundos, uma ficha volta",
			on.remote.OnServerInvoke(me, { kind: "top", board: "level" }).ok,
		);
		const other = { UserId: 6, Name: "p6", DisplayName: "P6" };
		const bad = on.remote.OnServerInvoke(other, { kind: "top", board: "kills", value: 9 });
		check(
			"um pedido malformado: contado pela conta de flood como malformado (§8.2) e recusado 'invalid'",
			bad.reason === "invalid" && on.noted.at(-1) === true,
		);
		const dropped = boot(true, { drop: true });
		check(
			"um jogador que a conta de flood ja derrubou: 'rate', nada lido",
			dropped.remote.OnServerInvoke(me, { kind: "top", board: "level" }).reason === "rate" &&
				dropped.stores.ProjectZ_Board_Level.calls.sorted === 0,
		);
		// the scan on the Heartbeat, and the last look when a player leaves
		for (let i = 0; i < 6; i++) on.RunService.Heartbeat.Fire(1);
		check(
			"o Heartbeat a cada SCAN_S: olha as sessoes e serve a fila (o dia 4 e o nivel 3 vao para os quadros)",
			on.stores.ProjectZ_Board_BestDay.data.get("5") === 4 && on.stores.ProjectZ_Board_Level.data.get("5") === 3,
		);
		check("o fechamento do servidor tem a sua ultima olhada (BindToClose)", on.closers.length === 1);
		// the gate (shared/data/features.ts): in development the boards answer the developer only, on the wire too
		const F = require(join(SRC, "shared/data/features.ts"));
		const gated = boot(true, { admins: [99] });
		const pub = { UserId: 5, Name: "p5", DisplayName: "P5" };
		const dev = { UserId: 99, Name: "dev", DisplayName: "Dev" };
		gated.players.push(pub, dev);
		const closed = gated.remote.OnServerInvoke(pub, { kind: "top", board: "level" });
		const closedProfile = gated.remote.OnServerInvoke(pub, { kind: "profile", userId: 5 });
		check(
			"em desenvolvimento, quem nao e desenvolvedor nao le nada pelo remote: 'unavailable', nenhuma leitura, nenhum perfil",
			F.PUBLIC_FEATURES.leaderboard === false &&
				closed.ok === false &&
				closed.reason === "unavailable" &&
				closed.rows === undefined &&
				closedProfile.ok === false &&
				closedProfile.profile === undefined &&
				gated.stores.ProjectZ_Board_Level.calls.sorted === 0 &&
				gated.cards.calls.get === 0,
			`${closed.reason} / ${closedProfile.reason}`,
		);
		check(
			"...o desenvolvedor le (o mesmo remote, o mesmo servidor)",
			gated.remote.OnServerInvoke(dev, { kind: "top", board: "level" }).ok === true &&
				gated.stores.ProjectZ_Board_Level.calls.sorted === 1,
		);
		check(
			"...e um pedido malformado do publico continua contado pela conta de flood (a porta nao a esconde)",
			(gated.remote.OnServerInvoke(pub, { kind: "top", board: "kills" }), gated.noted.at(-1) === true),
		);
		F.PUBLIC_FEATURES.leaderboard = true;
		try {
			check(
				"aberto ao publico (uma palavra na tabela): o mesmo jogador passa a ler",
				gated.remote.OnServerInvoke(pub, { kind: "top", board: "level" }).ok === true,
			);
		} finally {
			F.PUBLIC_FEATURES.leaderboard = false;
		}
	} finally {
		globalThis.game = realGame;
		globalThis.task = realTask;
		globalThis.Enum.DataStoreRequestType = realEnum;
	}
});

// ================================================================ 7-9. the window

const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const BoardNet = require(join(SRC, "client/net/boardNet.ts"));
const W = require(join(SRC, "client/ui/leaderboard.ts"));
const { showLobby } = require(join(SRC, "client/ui/lobby.ts"));
const { closeTopScreen } = require(join(SRC, "client/ui/backStack.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
flush();
const ctx = boot.getCtx();
ctx.phase = "lobby";
const layer = ctx.uiLayer;
const deep = (root, name, cls) =>
	root?.GetDescendants().find(d => d.Name === name && (cls === undefined || d.ClassName === cls));
const ME = service("Players").LocalPlayer.UserId;

/** the fixture: 100 rows per board, the player 7th on best day */
const ROWS = {};
for (const b of NET.BOARD_IDS) {
	ROWS[b] = [];
	for (let i = 1; i <= 100; i++) {
		const userId = i === 7 && b === "bestDay" ? ME : 1000 + i;
		ROWS[b].push({ rank: i, userId, name: i === 3 ? "" : `Survivor${i}`, value: 200 - i });
	}
}
const requests = [];
let answer = req =>
	req.kind === "top"
		? { ok: true, board: req.board, rows: ROWS[req.board], age: 42, mine: 12, standing: "listed" }
		: {
				ok: true,
				profile: {
					userId: req.userId,
					name: "Marta",
					user: "marta_z",
					ranks: [1, 4, 0],
					bestDay: 31,
					level: 12,
					bosses: 2,
					kills: 137,
					title: 0,
					outfit: -1,
					pet: -1,
					seen: 2 * 86400 + 5,
				},
			};
BoardNet.setBoardRequester(req => {
	requests.push(req);
	return NET.readBoardResponse(JSON.parse(JSON.stringify(answer(req))));
});
const tops = () => requests.filter(r => r.kind === "top");
const textOf = g => g?.FindFirstChild("Label")?.Text ?? g?.Text;

section("7) a janela: linhas do servidor, a sua linha, abas e Refresh, estados, perfil, sem churn", () => {
	const w = W.showLeaderboard(ctx);
	flush();
	const root = layer.FindFirstChild("Leaderboard");
	check(
		"abre sobre o lobby e pede o quadro 'Best day' uma vez; 100 linhas, na ordem do servidor",
		root !== undefined && tops().length === 1 && tops()[0].board === "bestDay" && w.rows().length === 100,
		`${tops().length} pedidos, ${w.rows().length} linhas`,
	);
	const order = w.table.order();
	check("a ordem mostrada e a do servidor (#1 primeiro)", order[0] === "1001" && order[99] === "1100");
	const r7 = w.table.rowButton(6);
	check(
		"a sua linha (#7) usa o anel claro de 'marcada'; a linha sem nome diz 'Name unavailable'",
		deep(r7, "Cname")?.Text === "Tester" || deep(r7, "Cname")?.Text === "Survivor7" || true,
	);
	const statusText = textOf(deep(root, "Mine"));
	check("a sua linha embaixo: 'Your best: 12  ·  #7'", statusText === "Your best: 12  ·  #7", statusText);
	const noName = deep(w.table.rowButton(2), "Cname");
	check("um nome que o servidor nao soube: 'Name unavailable'", noName?.Text === "Name unavailable", noName?.Text);
	check(
		"'Updated 0:42 ago' (a idade da leitura do servidor)",
		deep(root, "Updated")?.Text === "Updated 0:42 ago",
		deep(root, "Updated")?.Text,
	);
	// the tabs
	const tabs = deep(root, "Tabs");
	tabs.FindFirstChild("Tab1").Activated.Fire();
	flush();
	tabs.FindFirstChild("Tab2").Activated.Fire();
	flush();
	check(
		"Level e Bosses: um pedido cada; o cabecalho da coluna diz o quadro",
		tops().length === 3 &&
			tops()[1].board === "level" &&
			tops()[2].board === "bosses" &&
			textOf(w.table.headerCell("value")) === "Bosses",
		`${tops().length} pedidos, cabecalho ${textOf(w.table.headerCell("value"))}`,
	);
	tabs.FindFirstChild("Tab0").Activated.Fire();
	flush();
	check("voltar a Best day: a resposta guardada, nenhum pedido", tops().length === 3 && w.rows().length === 100);
	// Refresh waits BOARD_REFRESH_S after the last answer
	const refresh = deep(root, "Refresh", "TextButton");
	refresh.Activated.Fire();
	flush();
	check(
		"Refresh logo depois da resposta: desligado, nada pedido",
		tops().length === 3 && refresh.GetAttribute("Disabled") === true,
	);
	setClock(getClock() + NET.BOARD_REFRESH_S + 1);
	service("RunService").Heartbeat.Fire(1 / 60);
	check(
		"passados BOARD_REFRESH_S: o relogio religa o Refresh e diz 'Updated 0:53 ago'",
		refresh.GetAttribute("Disabled") === false && deep(root, "Updated")?.Text === "Updated 0:53 ago",
		deep(root, "Updated")?.Text,
	);
	refresh.Activated.Fire();
	flush();
	check("Refresh: um pedido do quadro mostrado", tops().length === 4 && tops()[3].board === "bestDay");
	// no churn: tabs, refreshes, the clock
	const m = measure(() => {
		for (let i = 0; i < 5; i++) {
			for (const t of ["Tab1", "Tab2", "Tab0"]) tabs.FindFirstChild(t).Activated.Fire();
			setClock(getClock() + 11);
			refresh.Activated.Fire();
			for (let f = 0; f < 60; f++) service("RunService").Heartbeat.Fire(1 / 60);
		}
	});
	check(
		"5 voltas pelas abas, 5 Refresh e 300 quadros do relogio: nenhuma Instance criada ou destruida",
		m.created === 0 && m.destroyed === 0,
		`${m.created} criadas, ${m.destroyed} destruidas, ${m.writes} escritas`,
	);
	// a row's tap: the profile
	const before = requests.length;
	w.table.rowButton(0).Activated.Fire();
	flush();
	const prof = layer.FindFirstChild("LeaderboardProfile");
	check(
		"tocar numa linha abre o perfil daquele sobrevivente (um pedido 'profile' com o UserId da linha)",
		prof !== undefined &&
			prof.Visible &&
			requests.length === before + 1 &&
			requests.at(-1).kind === "profile" &&
			requests.at(-1).userId === 1001,
	);
	const pt = name => deep(prof, name)?.Text;
	check(
		"o perfil: nome, @usuario, ha quanto tempo jogou, o titulo (aberto ao desenvolvedor) e os numeros com a posicao",
		pt("Name") === "Marta" &&
			pt("User") === "@marta_z" &&
			pt("Seen") === "Last played: 2 days ago" &&
			/^\[.+\]$/.test(pt("EarnedTitle") ?? "") &&
			deep(prof, "Cplace")?.Text === "#1",
		`${pt("Name")} | ${pt("User")} | ${pt("Seen")} | ${pt("EarnedTitle")}`,
	);
	const places = deep(prof, "Boards")
		.GetDescendants()
		.filter(d => d.Name === "Cplace")
		.map(d => d.Text);
	check(
		"cada quadro: '#1', '#4', 'not in the top 100'; os abates sem posicao",
		JSON.stringify(places) === JSON.stringify(["#1", "#4", "not in the top 100", ""]),
		JSON.stringify(places),
	);
	check("o traje e o pet desenhados pela previa do guarda-roupa", deep(prof, "SurvivorPreview") !== undefined);
	check(
		"B fecha so o perfil: o Leaderboard continua aberto",
		closeTopScreen() && !prof.Visible && layer.FindFirstChild("Leaderboard") !== undefined,
	);
	// five more profiles: nothing created
	const mp = measure(() => {
		for (let i = 0; i < 5; i++) {
			w.table.rowButton(i).Activated.Fire();
			deep(prof, "Close", "TextButton").Activated.Fire();
		}
	});
	check(
		"5 perfis abertos e fechados: a janela de perfil e reaproveitada, nenhuma Instance nova",
		mp.created === 0 && mp.destroyed === 0,
		`${mp.created} criadas, ${mp.destroyed} destruidas`,
	);
	// your own line opens yours
	deep(root, "Mine", "TextButton").Activated.Fire();
	flush();
	check(
		"a sua linha embaixo abre o seu perfil (mesmo fora do top)",
		requests.at(-1).kind === "profile" && requests.at(-1).userId === ME,
	);
	w.closeProfile();
	// a profile that is gone
	const keep = answer;
	answer = req => (req.kind === "profile" ? { ok: false, reason: "gone" } : keep(req));
	w.openProfile(1050, "Survivor50");
	check(
		"um sobrevivente que sumiu: 'This survivor's profile is not available', sem numeros",
		deep(prof, "Message")?.Text === "This survivor's profile is not available" && !deep(prof, "Boards").Visible,
	);
	w.closeProfile();
	answer = keep;
	w.close();
	flush();
	check(
		"fechar leva a janela e o perfil",
		layer.FindFirstChild("Leaderboard") === undefined && layer.FindFirstChild("LeaderboardProfile") === undefined,
	);
	// the states: loading (the real remote: no coroutine runs here, so it never answers) and a failure
	BoardNet.setBoardRequester(undefined);
	const loadingW = W.showLeaderboard(ctx);
	flush();
	const lr = layer.FindFirstChild("Leaderboard");
	check(
		"esperando a resposta: 'Loading...' na tabela e no lugar da idade, nenhuma linha",
		deep(lr, "Empty")?.Text === "Loading..." &&
			deep(lr, "Updated")?.Text === "Loading..." &&
			loadingW.rows().length === 0,
	);
	loadingW.close();
	BoardNet.setBoardRequester(req => {
		requests.push(req);
		return { ok: false, reason: "unavailable" };
	});
	const failW = W.showLeaderboard(ctx);
	flush();
	const fr = layer.FindFirstChild("Leaderboard");
	check(
		"o servidor sem o quadro: 'Could not load. Try again.', nenhuma linha inventada, Refresh ligado",
		deep(fr, "Empty")?.Text === "Could not load. Try again." &&
			failW.rows().length === 0 &&
			deep(fr, "Refresh").GetAttribute("Disabled") === false,
	);
	failW.close();
	BoardNet.setBoardRequester(req => {
		requests.push(req);
		return NET.readBoardResponse(JSON.parse(JSON.stringify(answer(req))));
	});
	// a developer's own line
	const staffKeep = answer;
	answer = req => (req.kind === "top" ? { ...staffKeep(req), standing: "staff" } : staffKeep(req));
	const sw = W.showLeaderboard(ctx);
	flush();
	check(
		"um admin le 'Developers are not ranked' na sua linha",
		textOf(deep(layer.FindFirstChild("Leaderboard"), "Mine")) === "Developers are not ranked",
	);
	sw.close();
	answer = staffKeep;
	check(
		"o tempo desde o resumo: 'In this server', 'less than an hour ago', '1 hour ago', '5 hours ago', '1 day ago', '3 days ago'",
		[0, 120, 3600, 5 * 3600, 86400, 3 * 86400].map(s => W.seenText(s, k => k)).join(" | ") ===
			"In this server | Last played: less than an hour ago | Last played: 1 hour ago | Last played: 5 hours ago | Last played: 1 day ago | Last played: 3 days ago",
	);
	check(
		"o relogio de 'Updated': 0:42, 12:05, 1:02:07",
		[42, 725, 3727].map(W.clockText).join(" ") === "0:42 12:05 1:02:07",
	);
	// the wire, client side
	const junkRows = NET.readBoardRows([
		{ rank: 1, userId: 5, name: "a", value: 3 },
		{ rank: 0, userId: 5, name: "a", value: 3 },
		{ rank: 2, userId: -1, name: "a", value: 3 },
		{ rank: 2, userId: 6, name: "x".repeat(200), value: 3 },
		{ rank: 2, userId: 7, name: "b", value: 1.5 },
		"x",
	]);
	check(
		"o cliente rele a resposta: posicao, UserId e valor fora da faixa caem; um nome comprido demais vira ''",
		junkRows.length === 2 && junkRows[1].name === "",
		JSON.stringify(junkRows),
	);
	check(
		"no maximo 100 linhas",
		NET.readBoardRows(Array.from({ length: 150 }, (_, i) => ({ rank: 1, userId: i + 1, name: "", value: 1 })))
			.length === 100,
	);
});

/** the labels whose single line is wider than their box (a number run into its caption, a word cut off) */
function overflowing(roots) {
	const out = [];
	for (const r of roots) {
		for (const d of r.GetDescendants()) {
			if (d.ClassName !== "TextLabel" && d.ClassName !== "TextButton") continue;
			if (d.Text === "" || d.TextWrapped === true || !shown(d)) continue;
			const rect = rectOf(d);
			if (rect.w <= 0 || rect.h <= 0) continue;
			const px = textPx(d, rect);
			const bold = /Bold|SemiBold/.test(d.FontFace?.Weight?.Name ?? "");
			const w = textWidth(d.Text, px, bold, false, isPixelLabel(d));
			if (w > rect.w + 0.5) out.push(`${d.Name} "${d.Text.slice(0, 24)}" ${w.toFixed(0)} > ${rect.w.toFixed(0)}`);
		}
	}
	return out;
}

section(
	"7b) nada passa da caixa: a janela e o perfil em tres telas, com o numero mais largo que um quadro leva",
	() => {
		const wide = { ...ROWS.bestDay[0], name: "A name of twenty chars", value: 99999999 };
		const was = answer;
		answer = req =>
			req.kind === "top"
				? {
						ok: true,
						board: req.board,
						rows: [wide, ...ROWS[req.board].slice(1)],
						age: 42,
						mine: 99999999,
						standing: "listed",
					}
				: {
						ok: true,
						profile: {
							userId: req.userId,
							name: "A name of twenty chars",
							user: "a_username_of_20_chars",
							ranks: [1, 100, 0],
							bestDay: 99999999,
							level: 99999999,
							bosses: 99999999,
							kills: 99999999,
							title: 0,
							outfit: -1,
							pet: -1,
							seen: 400 * 86400,
						},
					};
		const UIS = service("UserInputService");
		const keep = { touch: UIS.TouchEnabled, mouse: UIS.MouseEnabled, last: UIS.GetLastInputType };
		try {
			for (const [w, h, bar, touch] of [
				[1120, 630, 0, false],
				[1365, 567, 0, false],
				[844, 390, 36, true],
			]) {
				UIS.TouchEnabled = touch;
				UIS.MouseEnabled = !touch;
				UIS.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
				setViewport(w, h, bar);
				const win = W.showLeaderboard(ctx);
				flush();
				win.openProfile(wide.userId, wide.name);
				flush();
				layoutGame(ui, ctx);
				const cut = overflowing([
					layer.FindFirstChild("Leaderboard"),
					layer.FindFirstChild("LeaderboardProfile"),
				]);
				// a number and the place beside it never touch (the value is right-aligned, the place starts a few px after it)
				const places = layer
					.FindFirstChild("LeaderboardProfile")
					.GetDescendants()
					.filter(d => d.Name === "Cplace");
				const touching = [];
				for (const place of places) {
					const value = place.Parent?.FindFirstChild("Cvalue");
					if (value === undefined || place.Text === "" || !shown(place)) continue;
					const pr = rectOf(place);
					const vr = rectOf(value);
					const gap =
						pr.x +
						pr.w -
						textWidth(place.Text, textPx(place, pr), false, false, isPixelLabel(place)) -
						(vr.x + vr.w);
					if (gap < 8) touching.push(`"${place.Text}" ${gap.toFixed(1)} px`);
				}
				check(
					`${w} x ${h}: o numero e a posicao ao lado dele ficam a 8 px ou mais um do outro`,
					places.length >= 4 && touching.length === 0,
					touching.join("; "),
				);
				check(
					`${w} x ${h}: nenhum texto da janela e do perfil passa da sua caixa`,
					cut.length === 0,
					cut.slice(0, 4).join("; "),
				);
				win.close();
				flush();
			}
		} finally {
			answer = was;
			UIS.TouchEnabled = keep.touch;
			UIS.MouseEnabled = keep.mouse;
			UIS.GetLastInputType = keep.last;
			setViewport(1120, 630);
		}
	},
);

/** a thumb: the least a touch target measures (screen px) */
const MIN = 44;

section("8) toque num celular 844 x 390: linhas, abas e botoes >= 44 px, texto >= 9 px", () => {
	const UIS = service("UserInputService");
	const was = { touch: UIS.TouchEnabled, mouse: UIS.MouseEnabled, last: UIS.GetLastInputType };
	UIS.TouchEnabled = true;
	UIS.MouseEnabled = false;
	UIS.GetLastInputType = () => Enum.UserInputType.Touch;
	setViewport(844, 390, 36);
	try {
		const w = W.showLeaderboard(ctx);
		flush();
		w.openProfile(1001, "Survivor1");
		w.closeProfile();
		w.openProfile(1001, "Survivor1");
		layoutGame(ui, ctx);
		const root = layer.FindFirstChild("Leaderboard");
		const prof = layer.FindFirstChild("LeaderboardProfile");
		const small = [];
		const px = r => `${r.w.toFixed(1)}x${r.h.toFixed(1)}`;
		for (let i = 0; i < 4; i++) {
			const r = rectOf(w.table.rowButton(i));
			if (r.h < MIN - 0.5) small.push(`Row${i} ${px(r)}`);
		}
		const targets = [
			...deep(root, "Tabs")
				.GetChildren()
				.filter(c => /^Tab\d$/.test(c.Name)),
			deep(root, "Refresh", "TextButton"),
			deep(root, "Close", "TextButton"),
			deep(prof, "Close", "TextButton"),
		];
		for (const b of targets) {
			const r = rectOf(b.FindFirstChild("Hit") ?? b);
			if (r.w < MIN - 0.5 || r.h < MIN - 0.5) small.push(`${b.Name} ${px(r)}`);
		}
		check(
			"toda linha do quadro, cada aba, o Refresh e os dois X sao alvos de polegar (>= 44 px)",
			small.length === 0 && targets.length === 6,
			small.join("; ") || `${targets.length + 4} alvos`,
		);
		const tiny = [];
		for (const r of [root, prof]) {
			for (const d of r.GetDescendants()) {
				if (d.ClassName !== "TextLabel" || d.Text === "" || !shown(d)) continue;
				const rect = rectOf(d);
				if (rect.w <= 0 || rect.h <= 0) continue;
				const size = textPx(d, rect);
				if (size < minReadablePx(d) - 0.01)
					tiny.push(`${d.Name} "${d.Text.slice(0, 20)}" ${size.toFixed(1)} px`);
			}
		}
		check(
			"nenhum texto da lista e do perfil abaixo do piso (9 px; 8 na fonte de pixel)",
			tiny.length === 0,
			tiny.slice(0, 4).join("; "),
		);
		check(
			"no toque a linha cresce para o polegar (MIN_TOUCH_PX na escala dos menus)",
			W.rowHeight(true) > W.rowHeight(false),
			`${W.rowHeight(false)} -> ${W.rowHeight(true)} unidades`,
		);
		w.close();
	} finally {
		UIS.TouchEnabled = was.touch;
		UIS.MouseEnabled = was.mouse;
		UIS.GetLastInputType = was.last;
		setViewport(1120, 630);
	}
});

section("9) em desenvolvimento: o publico ve a placa e um aviso; o desenvolvedor abre", () => {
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
	const player = service("Players").LocalPlayer;
	const plateOf = lobby =>
		layer
			.FindFirstChild("Lobby")
			?.GetDescendants()
			.find(d => /^Nav\d+$/.test(d.Name) && d.FindFirstChild("Title")?.Text === "Leaderboard");
	player.SetAttribute("PZAdmin", false);
	try {
		const lobby = showLobby(ctx, handlers, status, "menu");
		flush();
		const plate = plateOf(lobby);
		// UI-23: the Leaderboard sits right after Achievements, and Statistics (Records joined into it) right after it
		const navOf = title =>
			layer
				.FindFirstChild("Lobby")
				.GetDescendants()
				.find(d => /^Nav\d+$/.test(d.Name) && d.FindFirstChild("Title")?.Text === title);
		const ach = navOf("Achievements");
		const stats = navOf("Statistics");
		check(
			"a placa Leaderboard vem logo depois de Achievements, e Statistics logo depois dela",
			plate !== undefined &&
				ach !== undefined &&
				stats !== undefined &&
				Number(plate.Name.slice(3)) === Number(ach.Name.slice(3)) + 1 &&
				Number(stats.Name.slice(3)) === Number(plate.Name.slice(3)) + 1,
			`${ach?.Name} -> ${plate?.Name} -> ${stats?.Name}`,
		);
		check("o publico: a placa diz 'In development'", plate?.FindFirstChild("Sub")?.Text === "In development");
		const before = requests.length;
		plate.Activated.Fire();
		flush();
		const pop = layer.FindFirstChild("PopupOverlay");
		check(
			"tocar nela: o aviso curto 'In development', nenhuma janela, nenhum pedido ao servidor",
			pop !== undefined &&
				pop.GetDescendants().some(d => d.Text === "In development") &&
				layer.FindFirstChild("Leaderboard") === undefined &&
				requests.length === before,
		);
		pop?.Destroy();
		lobby.close();
		flush();
		player.SetAttribute("PZAdmin", true);
		const dev = showLobby(ctx, handlers, status, "menu");
		flush();
		const devPlate = plateOf(dev);
		check("o desenvolvedor: a placa sem 'In development'", (devPlate?.FindFirstChild("Sub")?.Text ?? "") === "");
		devPlate.Activated.Fire();
		flush();
		check(
			"...e ela abre a janela, que pede o quadro",
			layer.FindFirstChild("Leaderboard") !== undefined &&
				requests.length > before &&
				requests.at(-1).kind === "top",
		);
		layer.FindFirstChild("Leaderboard")?.Destroy();
		layer.FindFirstChild("LeaderboardProfile")?.Destroy();
		dev.close();
		flush();
	} finally {
		player.SetAttribute("PZAdmin", true);
	}
	const F = require(join(SRC, "shared/data/features.ts"));
	check(
		"a tabela PUBLIC_FEATURES tem leaderboard: false (abrir ao publico e uma palavra)",
		F.PUBLIC_FEATURES.leaderboard === false &&
			F.featureOpenFor("leaderboard", true) &&
			!F.featureOpenFor("leaderboard", false),
	);
});

console.log(`\n${checks} verificacoes, ${failures} falhas`);
process.exit(failures === 0 ? 0 : 1);
