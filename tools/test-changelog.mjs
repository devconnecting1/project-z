#!/usr/bin/env node
/*
 * The patch notes and the Updates window (docs/DESIGN_RULES.md UI-16): shared/data/changelog.ts, client/ui/updates.ts, the
 * lobby's Updates plate and the one line in main.client.ts that announces an update.
 *
 *   npm run test:changelog
 *   PZ_SRC=<another checkout>/src node tools/test-changelog.mjs
 *
 *  1. THE NOTES     ids unique and falling, the newest entry is the package's version (so a version bump without an entry
 *                   fails here: "every update adds an entry at the TOP"), versions and dates well formed and never
 *                   going back, no empty section, only the seven kinds, no text over 700 characters, every string in
 *                   LANG_TABLE (the window's own words too) and the generated version stamp agrees with package.json.
 *  2. THE ESTIMATE  the height a wrapped text is given: the lines of a text at a width, words kept whole, a word longer
 *                   than a line broken over several.
 *  3. THE WINDOW    opens over the lobby with the newest entry (its title, its version and date, its summary, every
 *                   section's chip in the word of its kind and every item of it), a rail row per entry with the NEW chip on
 *                   the unread ones, the kinds told apart by word AND colour (seven theme tokens, readable on the groove),
 *                   choosing another entry shows it and hides the first, and going back creates nothing.
 *  4. READING IT    closing writes `seenUpdate` = the newest id and asks the server to save, once; opening and closing it
 *                   again saves nothing; the lobby's plate stops saying NEW.
 *  5. NO LEAKS      twenty open / close cycles, each choosing the other entry, leave the tree as it was; no text carries
 *                   a contour (UI-04); every text is a LANG_TABLE entry, a number or a version.
 *  6. FITS          at six screens, every text of every entry is whole in its row (the wrap the window estimates, 0,56 em
 *                   a character, against the rect the layout pass gave it, a line 1,17 em tall) and no row is wider
 *                   than its list.
 *  7. ANNOUNCING    `announceUpdate`: once per session; not for a brand-new survivor (only marked as seen, silently); not
 *                   when already seen; not over the save the lobby shows BEFORE the server's arrives; main.client.ts
 *                   calls it once, in goLobby, on the menu page.
 *
 * Pure Node (>= 18) plus the project's TypeScript, on the fake Instance tree of tools/ui-shim.mjs and its layout pass.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, rectOf } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, ROOT, require, flush, measure, setViewport } = ui;

const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
const saves = [];
saveClient.requestSave = reason => {
	saves.push(reason);
	return true;
};
let ready = true;
saveClient.sessionReady = () => ready;
const { CHANGELOG, changelogStrings, newestUpdate } = require(join(SRC, "shared/data/changelog.ts"));
const { LANG_TABLE } = require(join(SRC, "shared/data/lang.ts"));
const { GAME_VERSION } = require(join(SRC, "shared/version.ts"));
const updatesPath = require.resolve(join(SRC, "client/ui/updates.ts"));
const U = require(updatesPath);
const { showLobby } = require(join(SRC, "client/ui/lobby.ts"));
const { THEME, SURFACE, GAME, STAT, TEXT } = require(join(SRC, "client/ui/theme.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
flush();

let failures = 0;
function check(name, ok, detail) {
	const tail = detail === undefined || detail === "" ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${name}${tail}`);
	else {
		console.error(`  FALHA ${name}${tail}`);
		failures++;
	}
}
const lum = c => {
	const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	return 0.2126 * f(c.R) + 0.7152 * f(c.G) + 0.0722 * f(c.B);
};
const ratio = (a, b) => {
	const [hi, lo] = lum(a) >= lum(b) ? [a, b] : [b, a];
	return (lum(hi) + 0.05) / (lum(lo) + 0.05);
};
const rgb = c => `${Math.round(c.R * 255)},${Math.round(c.G * 255)},${Math.round(c.B * 255)}`;
const inTable = new Set(LANG_TABLE);
/** how many different values (a Set's size is a method in the roblox-ts dialect the shims speak) */
const distinct = list => [...new Set(list)].length;

// ---------------------------------------------------------------- 1. the notes
console.log("\n1) as notas: ids, versao, secoes, textos e a lang.ts\n");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const KINDS = ["new", "changed", "fixed", "removed", "balance", "known", "behind"];
check("ha ao menos uma entrada", CHANGELOG.length >= 1, `${CHANGELOG.length} entradas`);
check(
	"os ids sao unicos e decrescentes (a mais nova primeiro), de N ate 1 sem buracos",
	CHANGELOG.every((e, i) => e.id === CHANGELOG.length - i && Number.isInteger(e.id)),
	CHANGELOG.map(e => e.id).join(", "),
);
check("a entrada do topo e a atualizacao mais nova: newestUpdate() e o id dela", newestUpdate() === CHANGELOG[0].id);
check(
	"a versao da entrada do topo e a versao do package.json (toda atualizacao poe uma entrada NO TOPO)",
	CHANGELOG[0].version === pkg.version,
	`${CHANGELOG[0].version} / package.json ${pkg.version}`,
);
check("o carimbo gerado (shared/version.ts) diz a mesma versao: rode `npm run stamp`", GAME_VERSION === pkg.version);
const semver = v => v.split(".").map(Number);
const newer = (a, b) => {
	const [x, y] = [semver(a), semver(b)];
	for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
	return false;
};
check(
	"versoes x.y.z, todas diferentes, cada uma mais nova que a de baixo",
	CHANGELOG.every(
		(e, i) =>
			/^\d+\.\d+\.\d+$/.test(e.version) &&
			(i === CHANGELOG.length - 1 || newer(e.version, CHANGELOG[i + 1].version)),
	),
	CHANGELOG.map(e => e.version).join(" > "),
);
check(
	"datas AAAA-MM-DD, nunca voltando no tempo",
	CHANGELOG.every(
		(e, i) =>
			/^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
			!Number.isNaN(Date.parse(e.date)) &&
			(i === CHANGELOG.length - 1 || e.date >= CHANGELOG[i + 1].date),
	),
	CHANGELOG.map(e => e.date).join(", "),
);
check(
	"cada entrada tem titulo, resumo e ao menos uma secao",
	CHANGELOG.every(e => e.title.trim() !== "" && e.summary.trim() !== "" && e.sections.length > 0),
);
const allSections = CHANGELOG.flatMap(e => e.sections.map(s => ({ e, s })));
const empty = allSections.filter(({ s }) => s.items.length === 0 || s.title.trim() === "");
check(
	"nenhuma secao vazia nem sem titulo",
	empty.length === 0,
	empty.map(({ e, s }) => `${e.version}: ${s.title}`).join("; "),
);
const badKind = allSections.filter(({ s }) => !KINDS.includes(s.kind));
check("so os sete tipos de secao", badKind.length === 0, badKind.map(({ s }) => s.kind).join(", "));
const texts = changelogStrings();
check(
	"changelogStrings() lista cada titulo, resumo, titulo de secao e item uma vez so",
	texts.length === distinct(texts) &&
		CHANGELOG.every(
			e =>
				texts.includes(e.title) &&
				texts.includes(e.summary) &&
				e.sections.every(s => texts.includes(s.title) && s.items.every(i => texts.includes(i))),
		),
	`${texts.length} textos`,
);
const missing = texts.filter(t => !inTable.has(t));
check("todo texto das notas esta na LANG_TABLE", missing.length === 0, missing.map(t => t.slice(0, 40)).join(" | "));
{
	// the localization table Roblox imports (npm run locale) holds the notes too: lang.ts appends them to LANG_TABLE at
	// run time, and the CSV generator reads them from the changelog; a "#" would not be a line break here (the window does
	// not run its texts through `nl`), so none is allowed
	const csv = readFileSync(join(ROOT, "design/locale/LastTown.csv"), "utf8");
	const cell = v => (/[",\n\r]/.test(v) ? `"${v.split('"').join('""')}"` : v);
	const absent = texts.filter(t => !csv.includes(`,${cell(t)}\n`));
	check(
		"o CSV da localizacao (design/locale/LastTown.csv) tem cada texto das notas: rode `npm run locale`",
		absent.length === 0,
		absent.map(t => t.slice(0, 40)).join(" | "),
	);
	check(
		"nenhum texto das notas usa '#' (a janela nao o troca por quebra de linha)",
		texts.every(t => !t.includes("#")),
	);
}
const longest = Math.max(...texts.map(t => Array.from(t).length));
check("nenhum item, resumo ou titulo passa de 700 caracteres", longest <= 700, `o maior: ${longest}`);
check(
	"nenhum texto com espaco sobrando nas pontas, quebra de linha ou espaco duplo (o quebra-linha e do tamanho, nao do texto)",
	texts.every(t => t === t.trim() && !t.includes("\n") && !t.includes("  ")),
	texts
		.filter(t => t !== t.trim() || t.includes("\n") || t.includes("  "))
		.map(t => t.slice(0, 40))
		.join(" | "),
);
const words = [
	"Updates",
	"New",
	"Changed",
	"Fixed",
	"Removed",
	"Balance",
	"Known issues",
	"Behind the scenes",
	"NEW",
	"Version",
];
check(
	"as palavras da janela (a janela, os sete tipos, NEW, Version) estao na LANG_TABLE",
	words.every(w => inTable.has(w)),
	words.filter(w => !inTable.has(w)).join(", "),
);
check(
	"as palavras das entradas do titulo da trilha cabem: titulo de ate 20 caracteres (a trilha o corta com reticencias)",
	CHANGELOG.every(e => Array.from(e.title).length <= 20),
	CHANGELOG.map(e => `${e.title} (${Array.from(e.title).length})`).join(", "),
);

// ---------------------------------------------------------------- 2. the estimate
console.log("\n2) a estimativa de altura de um texto quebrado\n");
check("um texto curto e uma linha", U.estimateLines("Hello world", 400, 16) === 1);
check("o texto vazio e uma linha", U.estimateLines("", 400, 16) === 1);
{
	// 160 units at 16 holds floor(160 / 8.96) = 17 characters a line
	check("17 caracteres cabem numa linha de 160 a 16", U.estimateLines("a".repeat(17), 160, 16) === 1);
	check("18 caracteres de uma palavra so quebram em duas linhas", U.estimateLines("a".repeat(18), 160, 16) === 2);
	check(
		"as palavras ficam inteiras: a que nao cabe vai para a linha de baixo",
		U.estimateLines("aaaaaaaaaa bbbbbbbbbb", 160, 16) === 2 && U.estimateLines("aaaaaaaa bbbbbbbb", 160, 16) === 1,
	);
	check(
		"uma palavra de 100 caracteres numa linha de 17 ocupa 6 linhas",
		U.estimateLines("a".repeat(100), 160, 16) === 6,
	);
	check(
		"o negrito e mais largo: o mesmo texto pode pedir uma linha a mais",
		U.estimateLines("a".repeat(17), 160, 16, true) === 2 && U.estimateLines("a".repeat(17), 160, 16) === 1,
	);
	const h = U.textHeight("a".repeat(18), 160, 16);
	check(
		"a altura e as linhas vezes o texto vezes 1,2, arredondada para cima",
		h === Math.ceil(2 * 16 * 1.2),
		String(h),
	);
}

// ---------------------------------------------------------------- 3. the window
console.log("\n3) a janela: a entrada mais nova, a trilha, os tipos e a troca de entrada\n");
const ctx = boot.getCtx();
ctx.phase = "lobby";
const layer = ctx.uiLayer;
const settings = () => ctx.save.settings;
const root = () => layer.FindFirstChild("Updates");
const find = (from, name) => from?.GetDescendants().find(d => d.Name === name);
const winOf = () => root()?.FindFirstChild("Body")?.FindFirstChild("Window");
const visibleIn = (g, top) => {
	for (let p = g; p !== undefined && p !== top; p = p.Parent) if (p.IsA("GuiObject") && !p.Visible) return false;
	return true;
};
const total = () => layer.GetDescendants().length;
const notesList = () => find(root(), "Notes")?.FindFirstChild("List");
/** the rows of one entry (a row's LayoutOrder is index * 10000 + n) */
const rowsOf = index =>
	notesList()
		?.GetChildren()
		.filter(c => c.IsA("GuiObject") && Math.floor(c.LayoutOrder / 10000) === index) ?? [];
const shownRows = () => (notesList()?.GetChildren() ?? []).filter(c => c.IsA("GuiObject") && c.Visible);
const textOf = row => row.FindFirstChild("Text")?.Text;
const railRow = id => find(root(), `Update${id}`);
const newest = CHANGELOG[0];
const older = CHANGELOG[CHANGELOG.length - 1];
/** the oldest entry's position in the rail (a row's LayoutOrder is position * 10000 + n) */
const olderAt = CHANGELOG.length - 1;
const itemsOf = e => e.sections.flatMap(s => s.items);

settings().seenUpdate = 0;
ctx.save.tutorialDone = true;
saves.length = 0;
setViewport(1120, 630);
const before = total();
const opened = measure(() => U.showUpdates(ctx));
const close = opened.result ?? undefined;
flush();
check(
	"a janela abre sobre o lobby (uma raiz 'Updates' na camada dos menus)",
	root() !== undefined,
	`${total() - before} Instances`,
);
check(
	"o titulo da janela e 'Updates', com o X em relevo",
	find(winOf(), "Title")?.Text === "Updates" && find(winOf(), "Close") !== undefined,
);
const closeButton = () => find(winOf(), "Close");
check(
	"uma linha na trilha por entrada, a mais nova primeiro, com a versao, o titulo e a data",
	CHANGELOG.every((e, i) => {
		const r = railRow(e.id);
		return (
			r !== undefined &&
			r.FindFirstChild("Version")?.Text === `v${e.version}` &&
			r.FindFirstChild("Title")?.Text === e.title &&
			r.FindFirstChild("Date")?.Text === e.date &&
			r.LayoutOrder === i
		);
	}),
);
check(
	"sem nada lido, toda entrada tem o selo NEW",
	CHANGELOG.every(e => railRow(e.id)?.FindFirstChild("New") !== undefined),
);
check(
	"a mais nova abre escolhida: o titulo, a versao e a data dela no selo, o resumo",
	textOf(find(notesList(), "Title")) === newest.title &&
		find(find(notesList(), "Version"), "Text")?.Text === `Version ${newest.version}` &&
		find(find(notesList(), "Date"), "Text")?.Text === newest.date &&
		textOf(find(notesList(), "Summary")) === newest.summary,
);
const itemRows = rowsOf(0).filter(r => /^Item\d+$/.test(r.Name));
const heads = rowsOf(0).filter(r => /^Head\d+$/.test(r.Name));
check(
	"cada item da entrada e uma linha com o seu texto, na ordem",
	itemRows.length === itemsOf(newest).length && itemRows.every((r, i) => textOf(r) === itemsOf(newest)[i]),
	`${itemRows.length} itens`,
);
check(
	"cada secao tem a sua faixa: o selo com a palavra do tipo e o titulo da secao",
	heads.length === newest.sections.length &&
		heads.every((h, i) => {
			const s = newest.sections[i];
			const word = U.KIND_LOOK[s.kind].label;
			return find(find(h, "Kind"), "Text")?.Text === word && h.FindFirstChild("Title")?.Text === s.title;
		}),
);
check(
	"so as linhas da entrada escolhida aparecem (a outra nem foi montada ainda)",
	shownRows().length === rowsOf(0).length && rowsOf(1).length === 0,
	`${shownRows().length} linhas`,
);
check(
	"o texto de toda linha esta em ordem de leitura: o titulo, o selo, o resumo, depois as secoes",
	(() => {
		const names = rowsOf(0)
			.sort((a, b) => a.LayoutOrder - b.LayoutOrder)
			.map(r => r.Name);
		return names[0] === "Title" && names[1] === "Seal" && names[2] === "Summary" && names[3] === "Head0";
	})(),
);

// the kinds: a word and a colour, seven different tokens that read on the groove
const palette = KINDS.map(k => U.KIND_LOOK[k]);
check(
	"os sete tipos tem uma palavra cada (todas na LANG_TABLE), todas diferentes",
	palette.every(p => inTable.has(p.label)) && distinct(palette.map(p => p.label)) === 7,
	palette.map(p => p.label).join(", "),
);
check(
	"...e uma cor cada, sete diferentes",
	distinct(palette.map(p => rgb(p.color))) === 7,
	palette.map(p => rgb(p.color)).join(" | "),
);
const tokens = new Set(
	[...Object.values(THEME), ...Object.values(GAME), ...Object.values(STAT)]
		.filter(c => c !== undefined && c.R !== undefined)
		.map(rgb),
);
check(
	"toda cor de tipo e um token do tema (THEME / GAME / STAT), nunca uma cor escrita a mao (UI-01)",
	palette.every(p => tokens.has(rgb(p.color))),
);
const worst = Math.min(...palette.map(p => ratio(p.color, SURFACE.groove)));
check("o marcador de cada tipo le sobre o sulco escuro a 4,5:1 ao menos", worst >= 4.5, `${worst.toFixed(2)}:1`);
check(
	"o texto de todo selo e o `foreground` sobre o poco: 4,5:1 e muito mais",
	ratio(THEME.foreground, SURFACE.well) >= 4.5 &&
		ratio(THEME.foreground, SURFACE.groove) >= 4.5 &&
		ratio(THEME.foreground, SURFACE.row) >= 4.5,
);
check(
	"o texto das notas (foreground) e a data (cellCaption) leem a 4,5:1 sobre o sulco e sobre a linha da trilha",
	ratio(THEME.foreground, SURFACE.groove) >= 4.5 && ratio(SURFACE.cellCaption, SURFACE.row) >= 4.5,
);
const bullets = itemRows.map(r => r.FindFirstChild("Bullet"));
// the notes are for the players (owner, 2026-12-10: "muita coisa de GitHub, Workflows e Claude no Update"): nothing about how the game is built or tested
{
	const TECH =
		/github|workflow|claude|\bCI\b|open cloud|pull request|\bnpm\b|\bsuites?\b|shard|dependabot|actionlint|\.rbxl|\.mjs|\.ts\b|admin tools?|developer notes/i;
	const bad = [];
	for (const e of CHANGELOG) {
		const texts = [e.title, e.summary];
		for (const s of e.sections) texts.push(s.title, ...s.items);
		for (const x of texts) if (TECH.test(x)) bad.push(`${e.version}: ${x.slice(0, 60)}`);
	}
	check(
		"as notas sao para os jogadores: nada de GitHub, workflows, Claude, CI, testes, ferramentas ou arquivos",
		bad.length === 0,
		bad.join(" | "),
	);
}
check(
	"o marcador de cada item tem a cor do tipo da sua secao",
	(() => {
		let n = 0;
		for (const s of newest.sections) {
			for (let k = 0; k < s.items.length; k++, n++) {
				const c = bullets[n]?.TextColor3;
				if (c === undefined || rgb(c) !== rgb(U.KIND_LOOK[s.kind].color)) return false;
			}
		}
		return n === itemRows.length;
	})(),
);

// choosing the other entry (with a single entry -- one Beta update that keeps growing -- there is no other one to choose)
const MULTI = CHANGELOG.length > 1;
const countBefore = total();
const chose = measure(() => railRow(older.id).Activated.Fire());
flush();
check(
	"escolher outra entrada mostra a dela (titulo, itens) e esconde a primeira",
	!MULTI ||
		(textOf(find(notesList(), "Title")) !== undefined &&
			rowsOf(0).every(r => !r.Visible) &&
			rowsOf(olderAt).length > 0 &&
			rowsOf(olderAt).every(r => r.Visible) &&
			textOf(rowsOf(olderAt).find(r => r.Name === "Title")) === older.title &&
			rowsOf(olderAt).filter(r => /^Item\d+$/.test(r.Name)).length === itemsOf(older).length),
	`${chose.created} Instances montadas`,
);
check("...e a rolagem volta ao topo", notesList().CanvasPosition.Y === 0 && notesList().CanvasPosition.X === 0);
const backAndForth = measure(() => {
	railRow(newest.id).Activated.Fire();
	flush();
	railRow(older.id).Activated.Fire();
	flush();
	railRow(newest.id).Activated.Fire();
	flush();
});
check(
	"voltar a uma entrada ja vista nao cria nem destroi Instance",
	backAndForth.created === 0 && backAndForth.destroyed === 0,
	`${backAndForth.created} criadas, ${backAndForth.destroyed} destruidas`,
);
check(
	"a entrada escolhida tem o anel azul na trilha; a outra, o ferro",
	!MULTI ||
		(() => {
			const ring = id => railRow(id)?.FindFirstChild("PlateBand")?.BackgroundColor3;
			const same = (a, b) => a !== undefined && b !== undefined && rgb(a) === rgb(b);
			return same(ring(newest.id), THEME.tabActive) && !same(ring(older.id), THEME.tabActive);
		})(),
);
void countBefore;
// the pad: the rail is a chain, the X goes down into it and the first row comes back up to it
{
	const first = railRow(CHANGELOG[0].id);
	const last = railRow(CHANGELOG[CHANGELOG.length - 1].id);
	check(
		"controle: cada linha da trilha e uma parada encadeada, o X desce para a primeira e a primeira sobe para o X",
		CHANGELOG.every(e => railRow(e.id).Selectable === true) &&
			first.NextSelectionUp === closeButton() &&
			closeButton().NextSelectionDown === first &&
			(CHANGELOG.length === 1 || first.NextSelectionDown === railRow(CHANGELOG[1].id)) &&
			last.NextSelectionDown === undefined,
	);
}

// ---------------------------------------------------------------- 4. reading it
console.log("\n4) ler e fechar: seenUpdate, o pedido de gravacao e a placa do lobby\n");
saves.length = 0;
settings().seenUpdate = 0;
closeButton().Activated.Fire();
flush();
check(
	"fechar grava seenUpdate = o id da mais nova e pede para o servidor guardar, uma vez",
	settings().seenUpdate === newestUpdate() && saves.length === 1 && saves[0] === "menu",
	`seenUpdate ${settings().seenUpdate}, pedidos: ${saves.join(",")}`,
);
check("a janela some inteira", root() === undefined && total() === before, `${total() - before} de sobra`);
{
	// a survivor who had read the older update: only the newest keeps the NEW chip
	settings().seenUpdate = older.id;
	saves.length = 0;
	U.showUpdates(ctx);
	flush();
	check(
		"com a anterior ja lida, so a nova tem o selo NEW",
		!MULTI ||
			(railRow(newest.id)?.FindFirstChild("New") !== undefined &&
				railRow(older.id)?.FindFirstChild("New") === undefined),
	);
	closeButton().Activated.Fire();
	flush();
	check("...e ler grava de novo", !MULTI || (settings().seenUpdate === newestUpdate() && saves.length === 1));
	saves.length = 0;
	U.showUpdates(ctx);
	flush();
	check(
		"reaberta, nenhuma entrada tem o selo NEW",
		CHANGELOG.every(e => railRow(e.id)?.FindFirstChild("New") === undefined),
	);
	closeButton().Activated.Fire();
	flush();
	check(
		"...e fechar de novo nao pede gravacao nenhuma (nada mudou)",
		saves.length === 0 && settings().seenUpdate === newestUpdate(),
	);
}
{
	// the lobby's plate: NEW until it is read, and it stops saying it when the window closes
	settings().seenUpdate = 0;
	const status = { loading: false, run: "fresh", hosted: false, seed: DESIGN.TOWN_SEED };
	const handlers = {
		onPlay: () => {},
		onRebirth: () => {},
		onWaitDawn: () => {},
		onNewRun: () => {},
		onShop: () => {},
		onWardrobe: () => {},
		onSettings: () => {},
		onCredits: () => {},
		onTutorial: () => {},
		onPage: () => {},
	};
	const lobby = showLobby(ctx, handlers, status, "menu");
	flush();
	// the Updates plate, by its title (its place in the column moves when a plate is added: MON-08's Leaderboard)
	const plate = layer
		.FindFirstChild("Lobby")
		?.GetDescendants()
		.find(d => /^Nav\d+$/.test(d.Name) && d.FindFirstChild("Title")?.Text === "Updates");
	const sub = () => plate?.FindFirstChild("Sub")?.Text;
	check(
		"a placa Updates do lobby diz NEW e abre a janela",
		plate?.FindFirstChild("Title")?.Text === "Updates" && sub() === "NEW",
	);
	plate.Activated.Fire();
	flush();
	check("...a mesma janela (a mais nova escolhida)", textOf(find(notesList(), "Title")) === newest.title);
	closeButton().Activated.Fire();
	flush();
	check(
		"ler a janela tira o NEW da placa na hora",
		sub() === "" && settings().seenUpdate === newestUpdate(),
		String(sub()),
	);
	lobby.close();
	flush();
}

// ---------------------------------------------------------------- 5. no leaks, no contour, only known texts
console.log("\n5) sem sobra, sem contorno, so textos conhecidos\n");
{
	const base = total();
	let leak = 0;
	let made = 0;
	for (let i = 0; i < 20; i++) {
		settings().seenUpdate = 0;
		U.showUpdates(ctx);
		flush();
		railRow(older.id).Activated.Fire();
		flush();
		made = Math.max(made, total() - base);
		railRow(newest.id).Activated.Fire();
		flush();
		closeButton().Activated.Fire();
		flush();
		leak = total() - base;
	}
	check(
		"abrir, trocar de entrada e fechar 20 vezes: a mesma contagem, nenhuma Instance de sobra",
		leak === 0,
		`${leak} de sobra; ${made} com as duas entradas montadas`,
	);
}
{
	settings().seenUpdate = 0;
	U.showUpdates(ctx);
	flush();
	for (const e of CHANGELOG) {
		railRow(e.id).Activated.Fire();
		flush();
	}
	railRow(newest.id).Activated.Fire();
	flush();
	const all = root().GetDescendants();
	const stroked = all.filter(
		d =>
			d.ClassName === "UIStroke" &&
			d.Parent !== undefined &&
			(d.Parent.ClassName === "TextLabel" || d.Parent.ClassName === "TextButton"),
	);
	check("nenhum texto leva contorno (UIStroke em TextLabel / TextButton): UI-04", stroked.length === 0);
	const labels = all.filter(d => d.ClassName === "TextLabel" || d.ClassName === "TextButton");
	check(
		"nenhum TextLabel desenha o contorno antigo (TextStrokeTransparency < 1 com cor de contorno visivel)",
		labels.every(d => d.TextStrokeTransparency === undefined || d.TextStrokeTransparency >= 1),
	);
	const shownTexts = [...new Set(labels.map(d => d.Text).filter(t => t !== undefined && t !== ""))];
	const known = t =>
		inTable.has(t) ||
		/^v\d+\.\d+\.\d+$/.test(t) ||
		/^\d{4}-\d{2}-\d{2}$/.test(t) ||
		t === "•" ||
		t === "X" ||
		/^Version \d+\.\d+\.\d+$/.test(t);
	const unknown = shownTexts.filter(t => !known(t));
	check(
		"todo texto da janela e uma entrada da LANG_TABLE, um numero de versao, uma data, o marcador ou o X",
		unknown.length === 0,
		unknown.map(t => t.slice(0, 40)).join(" | "),
	);
	const colours = labels.filter(d => d.TextColor3 !== undefined && d.Text !== "•" && d.Text !== "X");
	check(
		"todo texto e escrito numa cor do tema: foreground, cellCaption ou o X do botao",
		colours.every(d =>
			[THEME.foreground, SURFACE.cellCaption, THEME.destructiveForeground, THEME.mutedForeground].some(
				c => rgb(c) === rgb(d.TextColor3),
			),
		),
		[...new Set(colours.map(d => rgb(d.TextColor3)))].join(" | "),
	);
	root().Destroy();
	flush();
}

// ---------------------------------------------------------------- 6. fits
console.log("\n6) tudo cabe: cada texto inteiro na sua linha, em seis telas\n");
{
	const SCREENS = [
		[770, 554, 58, 160, "770 x 554 (a captura do dono)"],
		[1030, 560, 58, 160, "1030 x 560"],
		[1920, 1080, 58, 160, "1920 x 1080"],
		[844, 390, 36, 104, "celular 844 x 390"],
		[1365, 567, 58, 160, "1365 x 567"],
		[1120, 630, 0, 0, "1120 x 630"],
	];
	/**
	 * does `label`'s text fit its rect? The wrap the window estimates (0,56 em a character, 0,58 bold, words whole) against
	 * the rect the layout pass really gave it, a line being 1,05 em tall alone and 1,17 em (Roboto's own) with leading -- so a row too
	 * short for its text, or a list narrower than the rows assumed, shows here
	 */
	const fits = label => {
		const r = rectOf(label);
		const c = label.FindFirstChildOfClass("UITextSizeConstraint");
		const size = label.TextScaled ? (c?.MaxTextSize ?? label.TextSize) : label.TextSize;
		const bold = /Bold|Heavy|Black/.test(label.FontFace?.Weight?.Name ?? "");
		const perLine = Math.max(1, Math.floor(r.w / (size * (bold ? 0.58 : 0.56))));
		let lines = 1;
		let used = 0;
		for (const word of String(label.Text).split(" ")) {
			const n = Array.from(word).length;
			if (used === 0) used = n;
			else if (used + 1 + n <= perLine) used += 1 + n;
			else {
				lines++;
				used = n;
			}
			while (used > perLine) {
				lines++;
				used -= perLine;
			}
		}
		if (!label.TextWrapped && lines > 1)
			return {
				ok: false,
				detail: `"${String(label.Text).slice(0, 30)}" nao cabe numa linha de ${r.w.toFixed(0)} px a ${size.toFixed(0)} px`,
			};
		const need = lines * size * (lines === 1 ? 1.05 : 1.17);
		return need <= r.h + 0.5
			? { ok: true }
			: {
					ok: false,
					detail: `"${String(label.Text).slice(0, 30)}" ${lines} linhas a ${size.toFixed(0)} px = ${need.toFixed(0)} px em ${r.h.toFixed(0)} px`,
				};
	};
	for (const [w, h, bar, buttons, name] of SCREENS) {
		setViewport(w, h, bar, buttons);
		settings().seenUpdate = 0;
		U.showUpdates(ctx);
		flush();
		const bad = [];
		let count = 0;
		let wide = 0;
		for (const e of CHANGELOG) {
			railRow(e.id).Activated.Fire();
			flush();
			layoutGame(ui, ctx, 3);
			const list = notesList();
			const listR = rectOf(list);
			const labels = list
				.GetDescendants()
				.filter(d => d.ClassName === "TextLabel" && d.Text !== "" && visibleIn(d, root()));
			for (const label of labels) {
				count++;
				const f = fits(label);
				if (!f.ok) bad.push(`${e.version} ${label.Parent.Name}.${label.Name}: ${f.detail}`);
			}
			for (const row of shownRows()) {
				const r = rectOf(row);
				if (r.x < listR.x - 1 || r.x + r.w > listR.x + listR.w + 1) wide++;
			}
		}
		// the rail: one line each, never cut
		for (const label of find(root(), "Rail")
			.GetDescendants()
			.filter(d => d.ClassName === "TextLabel" && d.Text !== "" && d.Name !== "Text")) {
			count++;
			const f = fits(label);
			if (!f.ok) bad.push(`trilha ${label.Parent.Name}.${label.Name}: ${f.detail}`);
		}
		const winR = rectOf(winOf());
		const inside = (g, win) => {
			const r = rectOf(g);
			return r.x >= win.x - 1 && r.x + r.w <= win.x + win.w + 1;
		};
		const outside = find(root(), "Rail")
			.GetDescendants()
			.filter(d => d.IsA("GuiObject") && d.Visible && d.Name !== "FocusRing" && !inside(d, winR));
		if (outside.length > 0) bad.push(`${outside.length} pecas da trilha fora da janela`);
		check(
			`${name}: nenhum texto cortado e nenhuma linha mais larga que a lista (${count} textos, as duas entradas)`,
			bad.length === 0 && wide === 0,
			[...bad.slice(0, 4), wide > 0 ? `${wide} linhas largas` : ""].filter(x => x !== "").join("; "),
		);
		const win = winOf();
		const wr = rectOf(win);
		check(
			`${name}: a janela e centrada na tela inteira`,
			Math.abs(wr.x + wr.w / 2 - w / 2) <= 2,
			`centro ${(wr.x + wr.w / 2).toFixed(1)} de ${w / 2}`,
		);
		root().Destroy();
		flush();
	}
	setViewport(1120, 630);
}

// ---------------------------------------------------------------- 7. announcing
console.log("\n7) avisar uma vez por atualizacao: so o sobrevivente que ja jogou, uma vez por sessao\n");
{
	// each scenario is a new session: a fresh copy of the module (its once-per-session variable starts over)
	const fresh = () => {
		delete require.cache[updatesPath];
		return require(updatesPath);
	};
	const open = () => root() !== undefined;
	const reset = (seen, tutorialDone) => {
		root()?.Destroy();
		flush();
		settings().seenUpdate = seen;
		ctx.save.tutorialDone = tutorialDone;
		saves.length = 0;
		ready = true;
	};

	reset(0, false);
	let A = fresh();
	A.announceUpdate(ctx);
	flush();
	check(
		"um sobrevivente novo (nada lido, tutorial por fazer): nada abre, e a atualizacao fica como vista, em silencio",
		!open() && settings().seenUpdate === newestUpdate() && saves.length === 1,
		`seenUpdate ${settings().seenUpdate}`,
	);

	reset(0, true);
	A = fresh();
	A.announceUpdate(ctx);
	flush();
	check("quem ja jogou e nunca viu as notas: a janela abre", open());
	closeButton().Activated.Fire();
	flush();
	check("...fechar le: seenUpdate e o da mais nova", !open() && settings().seenUpdate === newestUpdate());
	settings().seenUpdate = 0;
	A.announceUpdate(ctx);
	flush();
	check("chamar de novo na mesma sessao nao abre outra vez (nem com seenUpdate de volta a 0)", !open());

	reset(older.id, true);
	A = fresh();
	A.announceUpdate(ctx);
	flush();
	check("quem leu a anterior e ainda nao a nova: a janela abre", !MULTI || open());
	A.announceUpdate(ctx);
	flush();
	check(
		"...e chamar com ela aberta nao abre uma segunda",
		!MULTI || layer.GetChildren().filter(c => c.Name === "Updates").length === 1,
	);
	root()?.Destroy();
	flush();

	reset(newestUpdate(), true);
	A = fresh();
	A.announceUpdate(ctx);
	flush();
	check("quem ja viu a mais nova: nada abre, nada e gravado", !open() && saves.length === 0);

	// the lobby is built once over the save that stands in until the server's arrives (the defaults)
	reset(0, false);
	ready = false;
	A = fresh();
	A.announceUpdate(ctx);
	flush();
	check(
		"sem o save do servidor ainda (o lobby de antes do LoadAck): nada abre e nada e marcado como visto",
		!open() && settings().seenUpdate === 0 && saves.length === 0,
	);
	ready = true;
	settings().seenUpdate = 0;
	ctx.save.tutorialDone = true;
	A.announceUpdate(ctx);
	flush();
	check("...e a chamada com o save carregado ainda tem a sua vez: abre", open());
	root()?.Destroy();
	flush();

	ready = true;
	settings().seenUpdate = 0;
	ctx.save.tutorialDone = false;

	const main = readFileSync(join(SRC, "client/main.client.ts"), "utf8");
	const calls = main.match(/announceUpdate\(/g) ?? [];
	const start = main.indexOf("function goLobby(");
	const end = main.indexOf("\n}\n", start);
	const body = main.slice(start, end);
	check(
		"main.client.ts chama announceUpdate uma vez, no goLobby, so quando a pagina e o menu",
		calls.length === 1 && start > 0 && /if \(page === "menu"\) announceUpdate\(ctx\)/.test(body),
	);
	check(
		"main.client.ts so importa o que precisa (nao cria funcao nova: 200 locais do Luau)",
		/import \{ announceUpdate \} from "\.\/ui\/updates";/.test(main),
	);
}

void TEXT;
console.log(failures === 0 ? "\nchangelog: all checks passed" : `\nchangelog: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
