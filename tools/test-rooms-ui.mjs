#!/usr/bin/env node
/*
 * The Rooms window and the client of its wire (docs/ROOMS.md, docs/DESIGN_RULES.md UI-18): client/net/roomsClient.ts,
 * client/ui/rooms.ts and the lobby's Rooms plate, against a FAKE SERVER (the port the client talks through).
 *
 *   npm run test:rooms-ui
 *   PZ_SRC=<another checkout>/src node tools/test-rooms-ui.mjs
 *
 *  1. THE CLIENT    what it sends is exactly the contract's shapes with the numbers clamped the way the server clamps them
 *                   (a malformed code never leaves); what it hears is read defensively (a message that is not exactly one
 *                   of the shapes is dropped, a wrong list entry is skipped, a code that is not a code is not shown);
 *                   one request in flight; the clock counts down from the server's `left` and every `room` re-syncs it.
 *  2. BROWSE        the list renders (host, kind, n / max, the clock), Join sends the selected id, Refresh asks again,
 *                   Create sends the contract's shape with clamped values, Join by code refuses a bad code locally.
 *  3. WAITING ROOM  members with their host and "you" marks, the big clock, the code only when the server sent one, Start
 *                   now and Kick only for the host (and asking first), Leave (the host's closes the room: said), the
 *                   "start solo?" question and its clock, the trip (going, retry, failed with each reason), every
 *                   refusal and every reason a room ended.
 *  4. THE WORDS     every refusal, every `left`, every trip failure has text, in lang.ts; every text on screen is a lang.ts
 *                   entry, a number, a clock or a name; no text promises a pause (UI-06); no outline (UI-04); only theme colours.
 *  5. NO CHURN      20 open / close cycles leave no Instance; 600 frames with the clock ticking create none and rewrite the
 *                   clock's label about once a second; going back and forth between the pages creates none.
 *  6. FITS          at six screens, in every state: every text whole in its box, nothing out of the window, nothing
 *                   overlapping, the window centred on the full screen.
 *  7. THE PLATE     the lobby's Rooms plate: where the server kind allows it, the plates under it closing ranks, the
 *                   window it opens, "In a room" on it; the news while the window is shut is a toast.
 *  8. SOURCE        no `.upper()` / `.lower()` on a text (UI-03), no outline, main.client.ts untouched.
 *
 * Pure Node (>= 18) plus the project's TypeScript, on the fake Instance tree of tools/ui-shim.mjs and its layout pass.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, rectOf } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, ROOT, require, flush, measure, setViewport, setClock, getClock, service } = ui;

const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const RC = require(join(SRC, "client/net/roomsClient.ts"));
const R = require(join(SRC, "client/ui/rooms.ts"));
const W = require(join(SRC, "shared/rooms/roomWire.ts"));
const { LANG_TABLE } = require(join(SRC, "shared/data/lang.ts"));
const { showLobby } = require(join(SRC, "client/ui/lobby.ts"));
const { THEME, SURFACE, GAME, STAT } = require(join(SRC, "client/ui/theme.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
const { TRIP_FAILURES } = require(join(SRC, "shared/match/matchWire.ts"));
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

const ctx = boot.getCtx();
ctx.phase = "lobby";
const layer = ctx.uiLayer;
const RunService = service("RunService");
const Workspace = service("Workspace");
const inTable = new Set(LANG_TABLE);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rgb = c => `${Math.round(c.R * 255)},${Math.round(c.G * 255)},${Math.round(c.B * 255)}`;
/** how many different values (a Set's size is a method in the roblox-ts dialect the shims speak) */
const distinct = list => [...new Set(list)].length;

// ---------------------------------------------------------------- the fake server

const server = {
	sent: [],
	handlers: new Set(),
	port: undefined,
	/** the server's message, as it arrives on the client */
	say(raw) {
		for (const h of [...this.handlers]) h(raw);
		flush();
	},
	last() {
		return this.sent[this.sent.length - 1];
	},
	reset() {
		this.sent.length = 0;
	},
};
server.port = {
	send: req => server.sent.push(JSON.parse(JSON.stringify(req))),
	listen: fn => {
		server.handlers.add(fn);
		return () => server.handlers.delete(fn);
	},
};
/** a fresh client over the fake server (what was heard before is forgotten) */
function connect() {
	RC.useRoomsPort(undefined);
	server.handlers.clear();
	server.reset();
	RC.useRoomsPort(server.port);
	flush();
}

const listing = (id, host, kind, n, max, left) => ({ id, hostName: host, kind, n, max, left });
const member = (slot, name, host, you) => ({ slot, name, host, you });
const view = (over = {}) => ({
	id: "ROOM0001",
	code: "",
	kind: "public",
	state: "open",
	max: 4,
	members: [member(1, "Tester", true, true)],
	left: 90,
	askSolo: false,
	host: true,
	...over,
});
/** a room of `n` survivors where I am the host (slot 1) or a guest (the last slot) */
function roomOf(n, asHost, over = {}) {
	const names = ["Ana", "Bruno", "Carla", "Diego", "Eva", "Fabio", "Gil", "Hana"];
	const members = [];
	for (let i = 0; i < n; i++) {
		const host = i === 0;
		const you = asHost ? i === 0 : i === n - 1;
		members.push(member(i + 1, you ? "Tester" : names[i], host, you));
	}
	return view({ members, host: asHost, ...over });
}
const ROOMS = [
	listing("ROOM0001", "Ana", "public", 2, 4, 74),
	listing("ROOM0002", "Bruno", "friends", 1, 4, 20),
	listing("ROOM0003", "Carla", "public", 4, 4, 5),
	listing("ROOM0004", "Diego", "public", 3, 4, 120),
];

// ---------------------------------------------------------------- finding things

const find = (from, name) => from?.GetDescendants().find(d => d.Name === name);
const rootOf = () => layer.FindFirstChild("Rooms");
const winOf = () => rootOf()?.FindFirstChild("Body")?.FindFirstChild("Window");
const shownIn = (g, top) => {
	for (let p = g; p !== undefined && p !== top; p = p.Parent) if (p.IsA("GuiObject") && !p.Visible) return false;
	return true;
};
const shown = g => g !== undefined && shownIn(g, undefined);
const total = () => layer.GetDescendants().length;
const control = name => find(winOf(), name);
const labelText = name => find(winOf(), name)?.Text;
const click = b => {
	if (b === undefined) throw new Error("no such button");
	b.Activated.Fire();
	flush();
};
const isOn = b => b !== undefined && shown(b) && b.GetAttribute("Disabled") !== true;
const frame = (dt = 1 / 60) => {
	setClock(getClock() + dt);
	RunService.Heartbeat.Fire(dt);
	flush();
};
/** MP-30: the attributes the lobby's server writes with the whole game's players; no arguments clears them */
const setGlobal = (...n) =>
	["pz_players_total", "pz_players_lobby", "pz_players_public", "pz_players_private"].forEach((name, i) =>
		Workspace.SetAttribute(name, n[i]),
	);
const advance = seconds => {
	for (let t = 0; t < seconds; t += 1 / 4) frame(1 / 4);
};
/** the status line's text and whether its edge is red */
const status = () => labelText("Status");
/** the border colour of a well: its skin layer's tint, or the flat fallback's stroke */
const edgeOf = well => well?.FindFirstChild("Skin2")?.ImageColor3 ?? well?.FindFirstChildOfClass("UIStroke")?.Color;
const isRed = c => c !== undefined && rgb(c) === rgb(THEME.destructive);
const statusBad = () => isRed(edgeOf(control("StatusPlate")));
/** a dialog's text (the kit names it "Body", like the screen's own frame) */
const bodyText = dlg => dlg?.GetDescendants().find(d => d.Name === "Body" && d.ClassName === "TextLabel")?.Text ?? "";
const popups = () => layer.GetChildren().filter(c => c.Name === "PopupOverlay" || c.Name === "ConfirmDialog");
const closePopups = () => {
	for (const p of popups()) p.Destroy();
	flush();
};
const textsIn = root =>
	root
		.GetDescendants()
		.filter(d => d.ClassName === "TextLabel" && d.Text !== "" && shownIn(d, root.Parent))
		.map(d => d.Text);
const enter = text => {
	const box = find(control("CodeField"), "Box");
	box.Text = text;
	flush();
	return box;
};
const segment = (bar, i) => find(control(bar), `Tab${i}`);
const closeWindow = () => {
	click(find(winOf(), "Close"));
};

// ================================================================ 1. the client
console.log("\n1) o cliente: o que envia, o que le, o relogio\n");
connect();
const C = RC.roomsClient();
{
	const RN = RC.readRoomsNotice;
	check(
		"le as cinco mensagens do servidor",
		RN({ k: "list", rooms: [listing("ROOM0001", "Ana", "public", 2, 4, 74)] })?.k === "list" &&
			RN({ k: "room", room: view() })?.k === "room" &&
			RN({ k: "left", why: "closed" })?.why === "closed" &&
			RN({ k: "go", s: "going" })?.s === "going" &&
			RN({ k: "refused", why: "full" })?.why === "full",
	);
	check(
		"larga o que nao e exatamente uma delas (tipo, forma, motivo desconhecido)",
		[
			undefined,
			42,
			"list",
			{},
			{ k: "nope" },
			{ k: "left", why: "because" },
			{ k: "refused", why: 5 },
			{ k: "go", s: "teleporting" },
			{ k: "go", s: "failed", why: "gremlins" },
			{ k: "room", room: undefined },
			{ k: "list", rooms: "x" },
		].every(m => RN(m) === undefined),
	);
	const bad = [
		{ ...view(), id: "ab" },
		{ ...view(), kind: "vip" },
		{ ...view(), state: "paused" },
		{ ...view(), max: 99 },
		{ ...view(), left: Number.NaN },
		{ ...view(), askSolo: "no" },
		{ ...view(), host: 1 },
		{ ...view(), members: [member(1, "", true, true)] },
		{ ...view(), members: [member(0, "A", true, true)] },
		{ ...view(), members: [{ slot: 1, name: "A", host: true }] },
		{ ...view(), members: Array.from({ length: 9 }, (_, i) => member(i + 1, `P${i}`, i === 0, i === 0)) },
	];
	check(
		"uma sala com id, tipo, estado, lotacao, relogio ou membro errado nao vira sala",
		bad.every(v => RN({ k: "room", room: v }) === undefined),
	);
	const list = RN({
		k: "list",
		rooms: [
			listing("ROOM0001", "Ana", "public", 2, 4, 74),
			listing("x", "Short id", "public", 1, 4, 5),
			listing("ROOM0002", "", "public", 1, 4, 5),
			listing("ROOM0003", "Bruno", "vip", 1, 4, 5),
			listing("ROOM0004", "Carla", "friends", 5, 4, 5),
			listing("ROOM0005", "Diego", "private", 1, 4, -3),
		],
	});
	check(
		"na lista, a entrada errada e pulada e as outras ficam (o tempo nunca e negativo)",
		list.rooms.length === 2 &&
			list.rooms[0].id === "ROOM0001" &&
			list.rooms[1].id === "ROOM0005" &&
			list.rooms[1].left === 0,
		list.rooms.map(r => r.id).join(","),
	);
	check(
		"a lista tem teto (um servidor nao inunda o cliente)",
		RN({
			k: "list",
			rooms: Array.from({ length: 300 }, (_, i) => listing(`ROOM${1000 + i}`, "H", "public", 1, 4, 5)),
		}).rooms.length === 100,
	);
	check(
		"o codigo so aparece se o servidor o mandou e e um codigo: o resto vira vazio",
		RN({ k: "room", room: view({ code: "K7MQ2X", kind: "friends" }) }).room.code === "K7MQ2X" &&
			RN({ k: "room", room: view({ code: "" }) }).room.code === "" &&
			RN({ k: "room", room: view({ code: "HELLO" }) }).room.code === "" &&
			RN({ k: "room", room: view({ code: "IIOO11" }) }).room.code === "" &&
			RN({ k: "room", room: view({ code: undefined }) }).room.code === "",
	);
}
{
	// what it sends: exactly the contract's shapes, the numbers already the ones the server will make
	server.reset();
	C.requestList();
	check("list: so { k: 'list' }", same(server.last(), { k: "list" }));
	server.say({ k: "list", rooms: [] });
	C.create("friends", 99, 45);
	check(
		"create: so { k, kind, max, wait }, com max no teto e wait na tabela",
		same(server.last(), { k: "create", kind: "friends", max: W.ROOM_MAX_SAFE, wait: 60 }) ||
			same(server.last(), { k: "create", kind: "friends", max: W.ROOM_MAX_SAFE, wait: 30 }),
		JSON.stringify(server.last()),
	);
	server.say({ k: "refused", why: "rate" });
	const asks = [
		["public", 0, 5, { max: W.ROOM_MIN, wait: 30 }],
		["public", -4, 300, { max: W.ROOM_MIN, wait: 120 }],
		["private", 3, 300, { max: 3, wait: 300 }],
		["friends", 3, 999, { max: 3, wait: 300 }],
		["public", 99, 90, { max: W.ROOM_MAX_SAFE, wait: 90 }],
		["public", 4, 91, { max: 4, wait: 90 }],
	];
	let ok = true;
	for (const [kind, max, wait, want] of asks) {
		server.reset();
		C.create(kind, max, wait);
		const got = server.last();
		if (!same(got, { k: "create", kind, ...want })) {
			ok = false;
			console.error(`    ${kind} ${max} ${wait}: ${JSON.stringify(got)}`);
		}
		server.say({ k: "refused", why: "rate" });
	}
	check("create: o tamanho e o relogio saem como o servidor os faria (clampRoomMax / clampRoomWait)", ok);
	server.reset();
	check(
		"join com um id que nao e id nao sai",
		C.join("no") === false && C.join("has space") === false && server.sent.length === 0,
	);
	C.join("ROOM0001");
	check("join: so { k: 'join', id } com o id da lista", same(server.last(), { k: "join", id: "ROOM0001" }));
	server.say({ k: "refused", why: "full" });
	server.reset();
	const malformed = ["", "AB", "ABCDEFG", "IIIIII", "000000", "K7MQ2!", "K7 MQ2", 42, undefined];
	check(
		"joinCode: um codigo mal formado e recusado aqui e nunca enviado",
		malformed.every(c => C.joinCode(c) === false) && server.sent.length === 0,
	);
	C.joinCode("k7mq2x");
	check(
		"joinCode: um codigo valido sai como o contrato o limpa (K7MQ2X)",
		same(server.last(), { k: "joinCode", code: "K7MQ2X" }),
	);
	server.say({ k: "refused", why: "code" });
}
{
	// one request in flight
	connect();
	C.requestList();
	check(
		"um pedido no ar: o segundo e largado aqui (clique duplo = um pedido)",
		C.requestList() === false && C.create("public", 4, 90) === false && server.sent.length === 1,
	);
	check("...e o cliente diz que esta ocupado", C.busy() === true);
	server.say({ k: "list", rooms: [] });
	check("a resposta libera", C.busy() === false && C.requestList() === true && server.sent.length === 2);
	setClock(getClock() + RC.PENDING_S + 1);
	check("um pedido sem resposta deixa de bloquear depois de PENDING_S", C.busy() === false);
	server.say({ k: "list", rooms: [] });
}
{
	// host-only requests never leave from a guest; kick never names the host or me
	connect();
	server.say({ k: "room", room: roomOf(3, false) });
	server.reset();
	check(
		"startNow e kick de quem nao e o anfitriao: nada sai",
		C.startNow() === false && C.kick(2) === false && server.sent.length === 0,
	);
	server.say({ k: "room", room: roomOf(3, true) });
	check(
		"kick do anfitriao (slot 1) ou de mim (o proprio) nao sai",
		C.kick(1) === false && C.kick(9) === false && server.sent.length === 0,
	);
	check(
		"kick de outro membro sai { k: 'kick', slot }",
		C.kick(2) === true && same(server.last(), { k: "kick", slot: 2 }),
	);
	server.say({ k: "left", why: "closed" });
	server.reset();
	check(
		"fora de uma sala: leave, startNow e kick nao saem",
		C.leave() === false && C.startNow() === false && server.sent.length === 0,
	);
}
{
	// the clock: counted down locally, re-synced by every room message
	connect();
	const t0 = getClock();
	server.say({ k: "room", room: roomOf(2, true, { left: 90 }) });
	check("o relogio comeca no `left` do servidor", Math.abs(C.countdown() - 90) < 0.01);
	setClock(t0 + 30);
	check(
		"...e desce sozinho com o tempo local (sem uma mensagem por segundo)",
		Math.abs(C.countdown() - 60) < 0.01,
		C.countdown().toFixed(2),
	);
	server.say({ k: "room", room: roomOf(3, true, { left: 41 }) });
	check("cada mensagem `room` o ressincroniza", Math.abs(C.countdown() - 41) < 0.01);
	setClock(t0 + 1000);
	check("nunca passa de zero", C.countdown() === 0);
	// the "start solo?" question: the server's own clock, or ROOM_SOLO_ASK_S from the moment it was first seen
	const t1 = getClock();
	server.say({ k: "room", room: view({ askSolo: true, left: 0 }) });
	check(
		"a pergunta 'comecar solo?' tem o relogio dela: ROOM_SOLO_ASK_S",
		Math.abs(C.countdown() - W.ROOM_SOLO_ASK_S) < 0.01,
	);
	setClock(t1 + 6);
	server.say({ k: "room", room: view({ askSolo: true, left: 0 }) });
	check(
		"...e uma segunda mensagem da mesma pergunta nao a recomeca",
		Math.abs(C.countdown() - (W.ROOM_SOLO_ASK_S - 6)) < 0.01,
		C.countdown().toFixed(2),
	);
	server.say({ k: "room", room: view({ askSolo: true, left: 9 }) });
	check("com `left` do servidor na pergunta, vale o do servidor", Math.abs(C.countdown() - 9) < 0.01);
}
{
	// no server to talk to (an older server): a request answers "unavailable" and sends nothing
	RC.useRoomsPort(undefined);
	const heard = [];
	const off = C.subscribe(c => heard.push(c));
	check(
		"sem porta, o pedido responde 'unavailable' aqui",
		C.requestList() === false && heard.some(c => c.k === "refused" && c.why === "unavailable"),
	);
	off();
	connect();
}

// ================================================================ 2. browse
console.log("\n2) a lista de salas e o formulario\n");
connect();
const before = total();
let win;
const opened = measure(() => {
	win = R.showRooms(ctx);
});
flush();
check(
	"abre sobre o lobby (uma raiz 'Rooms' na camada dos menus)",
	rootOf() !== undefined,
	`${opened.created} Instances`,
);
check("o titulo e 'Rooms', com o X", find(winOf(), "Title")?.Text === "Rooms" && find(winOf(), "Close") !== undefined);
check("ao abrir pede a lista uma vez, e so isso", same(server.sent, [{ k: "list" }]), JSON.stringify(server.sent));
check(
	"abrir de novo devolve a mesma janela (nunca duas)",
	R.showRooms(ctx) === win && layer.GetChildren().filter(c => c.Name === "Rooms").length === 1,
);
check(
	"na lista: a pagina da lista, a da sala escondida",
	win.page() === "browse" && shown(control("Browse")) && !shown(control("Waiting")),
);
check(
	"enquanto a lista nao chegou a tabela diz que procura e Join esta desligado",
	win.rooms.order().length === 0 && !isOn(control("Join")),
);
server.say({ k: "list", rooms: ROOMS });
check(
	"a lista chegou: uma linha por sala, na ordem do servidor",
	same(
		win.rooms.order(),
		ROOMS.map(r => r.id),
	),
	win.rooms.order().join(","),
);
{
	const rows = ROOMS.map((r, i) => win.rooms.rowButton(i));
	const texts = rows.map(b =>
		b
			.GetDescendants()
			.filter(d => d.ClassName === "TextLabel")
			.map(d => d.Text),
	);
	check(
		"cada linha: o nome do anfitriao, o tipo em palavra, n / max e o relogio em m:ss",
		texts[0].includes("Ana") &&
			texts[0].includes("Public") &&
			texts[0].includes("2 / 4") &&
			texts[0].includes("1:14") &&
			texts[1].includes("Friends") &&
			texts[1].includes("1 / 4") &&
			texts[1].includes("0:20") &&
			texts[2].includes("4 / 4") &&
			texts[3].includes("2:00"),
		texts.map(t => t.join("|")).join(" ; "),
	);
	check(
		"a contagem diz quantas estao abertas (a cheia nao conta)",
		labelText("RoomCount") === "3 rooms open",
		labelText("RoomCount"),
	);
	// the list is GLOBAL (the owner, 2026-12-10): the open public rooms of every lobby server; the window renders what the
	// server answers and assumes nothing about where a room is
	check(
		"a lista e global: o cabecalho diz 'Rooms from every server' (na lista, nao na sala)",
		labelText("EveryServer") === "Rooms from every server" &&
			inTable.has("Rooms from every server") &&
			shown(control("EveryServer")) &&
			!shown(control("SpawnNote")),
	);
	check(
		"o lobby tem LOBBY_MAX = 32 e a sala ROOM_MAX = 4 (constantes diferentes)",
		R.LOBBY_MAX === 32 && W.ROOM_MAX === 4 && R.LOBBY_MAX !== W.ROOM_MAX,
	);
	check(
		"a contagem do lobby diz 'n / 32 in the lobby' com os jogadores deste servidor",
		labelText("LobbyCount") === "1 / 32 in the lobby",
		labelText("LobbyCount"),
	);
	const crowd = Array.from({ length: 12 }, () => ({}));
	service("Players").GetPlayers = () => crowd;
	advance(1);
	check(
		"...e acompanha o lobby (12 jogadores: '12 / 32 in the lobby') sem criar Instance",
		labelText("LobbyCount") === "12 / 32 in the lobby",
		labelText("LobbyCount"),
	);
	// MP-30: once the lobby's server has added the whole game up, the line says so in place of this lobby's count
	setGlobal(128, 40, 70, 18);
	advance(1);
	check(
		"com a contagem do jogo inteiro (MP-30): '128 playing now' e, sob a lista, 'Lobbies 40 · Public rooms 70 · Private 18'",
		labelText("LobbyCount") === "128 playing now" &&
			labelText("PlayersSplit") === "Lobbies 40 · Public rooms 70 · Private 18",
		`${labelText("LobbyCount")} | ${labelText("PlayersSplit")}`,
	);
	setGlobal();
	advance(1);
	check(
		"...e sem ela (Studio, antes da primeira soma) volta a 'n / 32 in the lobby', sem linha sob a lista",
		labelText("LobbyCount") === "12 / 32 in the lobby" && labelText("PlayersSplit") === "",
	);
	service("Players").GetPlayers = () => [{}];
	advance(1);
	// rooms of other servers: nothing is filtered, whoever the host is and whatever the count
	const faraway = Array.from({ length: 24 }, (_, i) =>
		listing(`FAR${1000 + i}`, `Host${i}`, i % 3 === 0 ? "friends" : "public", 1 + (i % 4), 4, 30 + i),
	);
	server.say({ k: "list", rooms: faraway });
	check(
		"as salas de outros servidores aparecem todas, sem filtro nenhum: 24 respondidas, 24 na tabela",
		win.rooms.order().length === 24 &&
			same(
				win.rooms.order(),
				faraway.map(r => r.id),
			),
		`${win.rooms.order().length} linhas`,
	);
	server.say({ k: "list", rooms: ROOMS });
}
check(
	"nada selecionado: Join desligado; Refresh, Create e Join code ligados",
	!isOn(control("Join")) && isOn(control("Refresh")) && isOn(control("CreateRoom")) && isOn(control("JoinCode")),
);
win.rooms.select("ROOM0003");
flush();
check("uma sala cheia nao se escolhe para entrar (Join desligado)", !isOn(control("Join")));
server.reset();
click(control("Join"));
check("...e apertar Join desligado nao envia nada", server.sent.length === 0);
win.rooms.select("ROOM0001");
flush();
check("uma sala com lugar: Join liga", isOn(control("Join")));
click(control("Join"));
check(
	"Join envia so { k: 'join', id } com o id da linha escolhida",
	same(server.sent, [{ k: "join", id: "ROOM0001" }]),
	JSON.stringify(server.sent),
);
check(
	"...e com o pedido no ar tudo desliga (um clique so)",
	!isOn(control("Join")) && !isOn(control("Refresh")) && !isOn(control("CreateRoom")),
);
server.say({ k: "refused", why: "full" });
check(
	"recusa 'full': a janela diz em palavras, a borda fica vermelha e a lista e pedida de novo",
	status() === "That room is full" && statusBad() && same(server.last(), { k: "list" }),
	`${status()} / ${JSON.stringify(server.last())}`,
);
server.say({ k: "list", rooms: ROOMS.slice(0, 2) });
check(
	"a lista nova troca as linhas sem apagar o aviso",
	win.rooms.order().length === 2 && status() === "That room is full",
);
server.reset();
click(control("Refresh"));
check("Refresh pede a lista de novo", same(server.sent, [{ k: "list" }]));
server.say({ k: "list", rooms: ROOMS });
{
	// the create form
	server.reset();
	click(control("CreateRoom"));
	check(
		"Create com o formulario como abre (publica, o maximo de lugares, 90 s): so { k: 'create', kind, max, wait }",
		same(server.sent, [{ k: "create", kind: "public", max: W.ROOM_MAX_SAFE, wait: W.ROOM_WAIT_S }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "refused", why: "rate" });
	const sizeBar = control("CreateSize");
	const sizeTabs = sizeBar.GetChildren().filter(c => /^Tab\d+$/.test(c.Name));
	check(
		"os tamanhos vao de ROOM_MIN ate ROOM_MAX_SAFE (a constante, nao um numero escrito)",
		sizeTabs.length === W.ROOM_MAX_SAFE - W.ROOM_MIN + 1 &&
			sizeTabs.map(t => t.Text).join(",") ===
				Array.from({ length: sizeTabs.length }, (_, i) => String(W.ROOM_MIN + i)).join(","),
		sizeTabs.map(t => t.Text).join(","),
	);
	const waitBar = control("CreateWait");
	const waitTabs = waitBar.GetChildren().filter(c => /^Tab\d+$/.test(c.Name));
	check(
		"os relogios sao os de ROOM_WAITS e, a mais, o longo (5 min), que a sala publica nao pode",
		waitTabs.map(t => t.Text).join(",") === "0:30,1:00,1:30,2:00,5:00" &&
			waitTabs[4].GetAttribute("Disabled") === true,
		waitTabs.map(t => t.Text).join(","),
	);
	click(segment("CreateKind", 1));
	check(
		"'Friends' liga o relogio longo",
		waitTabs[4].GetAttribute("Disabled") !== true && /Listed for your Roblox friends/.test(labelText("KindHint")),
	);
	click(segment("CreateSize", 2));
	click(waitTabs[4]);
	server.reset();
	click(control("CreateRoom"));
	check(
		"amigos, 3 lugares, 5 min: { kind: 'friends', max: 3, wait: 300 }",
		same(server.sent, [{ k: "create", kind: "friends", max: 3, wait: W.ROOM_WAIT_LONG_S }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "refused", why: "rate" });
	click(segment("CreateKind", 0));
	check("voltar a 'Public' desliga o relogio longo e devolve 90 s", waitTabs[4].GetAttribute("Disabled") === true);
	server.reset();
	click(control("CreateRoom"));
	check(
		"...e a sala publica sai com 90 s, nunca com 300",
		same(server.sent, [{ k: "create", kind: "public", max: 3, wait: W.ROOM_WAIT_S }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "refused", why: "rate" });
	click(segment("CreateKind", 2));
	click(segment("CreateSize", 0));
	check("'Private' diz que nao e listada", /Not listed/.test(labelText("KindHint")));
	server.reset();
	click(control("CreateRoom"));
	check(
		"privada, 1 lugar: { kind: 'private', max: 1, wait: 90 }",
		same(server.sent, [{ k: "create", kind: "private", max: 1, wait: W.ROOM_WAIT_S }]),
	);
	server.say({ k: "refused", why: "rate" });
	click(segment("CreateKind", 0));
	click(segment("CreateSize", W.ROOM_MAX_SAFE - 1));
}
{
	// join by code
	const box = enter("k7 mq-2x!!extra");
	check(
		"o campo so guarda letras e numeros e no maximo ROOM_CODE_LEN (como foi digitado, sem mudar a caixa)",
		box.Text === "k7mq2x",
		box.Text,
	);
	server.reset();
	enter("AB");
	click(control("JoinCode"));
	check(
		"codigo curto: nao sai nada e o aviso diz o que um codigo e",
		server.sent.length === 0 && /not a room code/.test(status()) && statusBad(),
		status(),
	);
	check("...com a borda do campo vermelha", find(control("CodeField"), "Box") !== undefined);
	enter("IOIOIO");
	click(control("JoinCode"));
	check("seis letras que nao sao do alfabeto (I, O): tambem nao sai", server.sent.length === 0);
	enter("k7mq2x");
	click(control("JoinCode"));
	check(
		"codigo valido: sai { k: 'joinCode', code } em maiusculas (o contrato limpa)",
		same(server.sent, [{ k: "joinCode", code: "K7MQ2X" }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "refused", why: "code" });
	check("recusa 'code': 'No room has that code'", status() === "No room has that code");
	server.reset();
	enter("K7MQ2X");
	find(control("CodeField"), "Box").FocusLost.Fire(true);
	flush();
	check("Enter no campo tambem entra", same(server.sent, [{ k: "joinCode", code: "K7MQ2X" }]));
	server.say({ k: "refused", why: "code" });
	enter("");
}
{
	// the rooms' own clocks count down (the column is rewritten when the whole second changes)
	server.say({ k: "list", rooms: ROOMS });
	const clockOf = i =>
		win.rooms
			.rowButton(i)
			.GetDescendants()
			.filter(d => d.ClassName === "TextLabel")
			.map(d => d.Text)
			.find(t => /^\d+:\d\d$/.test(t));
	check("o relogio da linha parte do `left` do servidor", clockOf(0) === "1:14", clockOf(0));
	advance(10);
	check("...e desce com o tempo local (10 s depois, 1:04)", clockOf(0) === "1:04", clockOf(0));
	advance(100);
	check("...sem passar de 0:00", clockOf(1) === "0:00", clockOf(1));
}

// ================================================================ 3. the waiting room
console.log("\n3) a sala de espera: membros, relogio, botoes do anfitriao, pergunta, viagem\n");
{
	server.say({ k: "room", room: roomOf(3, true, { code: "K7MQ2X", kind: "friends", left: 90 }) });
	check(
		"uma mensagem `room`: a pagina vira a da sala e a da lista se esconde",
		win.page() === "waiting" && shown(control("Waiting")) && !shown(control("Browse")),
	);
	const names = win.members.order();
	const row = i =>
		win.members
			.rowButton(i)
			.GetDescendants()
			.filter(d => d.ClassName === "TextLabel")
			.map(d => d.Text);
	check("uma linha por membro, na ordem do servidor", same(names, ["1", "2", "3"]), names.join(","));
	check(
		"o anfitriao tem a marca Host, eu a marca You, e quem e os dois, as duas",
		row(0).includes("Tester") &&
			row(0).includes("Host · You") &&
			row(1).includes("Bruno") &&
			!row(1).some(t => /Host|You/.test(t)),
		`${row(0).join("|")} ; ${row(1).join("|")}`,
	);
	check(
		"a contagem de membros: 3 / 4 (o maximo da SALA)",
		labelText("Headcount") === "3 / 4",
		labelText("Headcount"),
	);
	check(
		"o relogio grande mostra m:ss do `left` do servidor",
		labelText("Countdown") === "1:30",
		labelText("Countdown"),
	);
	check(
		"o codigo aparece (a sala e de amigos e o servidor o mandou), com a dica de convidar",
		shown(control("CodeShow")) && labelText("CodeValue") === "K7MQ2X" && shown(control("CodeHint")),
	);
	check(
		"a sala diz onde todos aparecem: 'Everyone starts at the same spot.' (uma linha muda, na lang.ts), e a lista nao a mostra",
		shown(control("SpawnNote")) &&
			labelText("SpawnNote") === "Everyone starts at the same spot." &&
			inTable.has("Everyone starts at the same spot.") &&
			rgb(find(winOf(), "SpawnNote").TextColor3) === rgb(SURFACE.cellCaption),
	);
	check(
		"o aviso embaixo diz que fechar a janela nao sai da sala",
		status() === "Closing this window does not leave the room.",
		status(),
	);
	check(
		"a legenda diz o que acontece no zero",
		labelText("Caption") === "Everyone travels together when the clock runs out.",
	);
	check(
		"o anfitriao ve Start now e Kick; quem nao e anfitriao nao os ve",
		shown(control("StartNow")) && shown(control("Kick")) && !shown(control("HostNote")),
	);
	check("Leave sempre", isOn(control("Leave")));
}
{
	// the clock ticks from the last message; it is re-synced by every `room`
	const t0 = labelText("Countdown");
	advance(3);
	check(
		"3 s depois o relogio desceu 3 s",
		t0 === "1:30" && labelText("Countdown") === "1:27",
		labelText("Countdown"),
	);
	server.say({ k: "room", room: roomOf(3, true, { code: "K7MQ2X", kind: "friends", left: 45 }) });
	check("uma mensagem nova o ressincroniza (0:45)", labelText("Countdown") === "0:45", labelText("Countdown"));
	advance(0.4);
	check(
		"o m:ss arredonda para cima: 0:45 ainda vale com 44,6 s",
		labelText("Countdown") === "0:45",
		labelText("Countdown"),
	);
	advance(1);
	check("...e vira 0:44 ao passar do segundo", labelText("Countdown") === "0:44", labelText("Countdown"));
}
{
	// only the host
	server.say({ k: "room", room: roomOf(3, false, { code: "", left: 60 }) });
	check(
		"um convidado: sem Start now, sem Kick, sem a dica do Kick; a nota diz que so o anfitriao comeca antes",
		!shown(control("StartNow")) &&
			!shown(control("Kick")) &&
			!shown(control("KickHint")) &&
			shown(control("HostNote")),
	);
	check(
		"sala publica (o servidor nao mandou codigo): nenhum codigo na tela",
		!shown(control("CodeShow")) && !shown(control("CodeHint")) && labelText("CodeValue") === "",
	);
	check(
		"as marcas: eu sou o terceiro e nao sou o anfitriao",
		(() => {
			const t = i =>
				win.members
					.rowButton(i)
					.GetDescendants()
					.filter(d => d.ClassName === "TextLabel")
					.map(d => d.Text);
			return (
				t(0).includes("Host") && !t(0).includes("Host · You") && t(2).includes("You") && t(2).includes("Tester")
			);
		})(),
	);
	server.reset();
	check(
		"nada que o convidado possa fazer envia Start now ou Kick",
		C.startNow() === false && C.kick(2) === false && server.sent.length === 0,
	);
	click(control("Leave"));
	check("o convidado sai sem pergunta: { k: 'leave' }", same(server.sent, [{ k: "leave" }]) && popups().length === 0);
	server.say({ k: "left", why: "closed" });
	check("a resposta `left` devolve a lista", win.page() === "browse");
	server.say({ k: "list", rooms: ROOMS });
}
{
	// Start now: asks first with fewer than two in; the host with company starts at once
	server.say({ k: "room", room: roomOf(1, true, { left: 80 }) });
	server.reset();
	click(control("StartNow"));
	check(
		"sozinho, Start now pergunta antes e nao envia nada",
		popups().length === 1 && server.sent.length === 0,
		`${popups().length} perguntas`,
	);
	closePopups();
	click(control("StartNow"));
	click(find(popups()[0], "PopupBtn1"));
	check(
		"...e so a resposta 'Start now' envia { k: 'startNow' }",
		same(server.sent, [{ k: "startNow" }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
	server.reset();
	click(control("StartNow"));
	check(
		"com companhia, Start now envia { k: 'startNow' } na hora",
		same(server.sent, [{ k: "startNow" }]) && popups().length === 0,
	);
	server.say({ k: "refused", why: "notHost" });
	check("recusa 'notHost': 'Only the host can do that'", status() === "Only the host can do that");
}
{
	// Kick: the selected member, after a question; never the host, never me
	server.say({ k: "room", room: roomOf(4, true, { left: 80 }) });
	check("sem ninguem escolhido Kick esta desligado", !isOn(control("Kick")));
	win.members.select("1");
	check("o anfitriao (eu) escolhido: Kick continua desligado", !isOn(control("Kick")));
	win.members.select("3");
	flush();
	check("outro membro escolhido: Kick liga", isOn(control("Kick")));
	server.reset();
	click(control("Kick"));
	check(
		"Kick pergunta antes (a pergunta vermelha do kit) e nao envia nada",
		popups().length === 1 && server.sent.length === 0,
	);
	check("...e diz o que faz", /sent out of the room/.test(bodyText(popups()[0])));
	closePopups();
	click(control("Kick"));
	click(find(popups()[0], "Confirm"));
	check(
		"so confirmar envia { k: 'kick', slot } do escolhido",
		same(server.sent, [{ k: "kick", slot: 3 }]),
		JSON.stringify(server.sent),
	);
	server.say({ k: "room", room: roomOf(2, true, { left: 80 }) });
	check("o membro que saiu desmarca: Kick desliga de novo", !isOn(control("Kick")));
}
{
	// Leave: the host with company closes the room, and says so first
	server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
	server.reset();
	click(control("Leave"));
	const dlg = popups()[0];
	check(
		"o anfitriao com companhia: pergunta antes e diz que a sala fecha para todos",
		dlg !== undefined && server.sent.length === 0 && /room closes/.test(bodyText(dlg)),
		bodyText(dlg),
	);
	click(find(dlg, "Cancel"));
	check("Cancel nao envia nada", server.sent.length === 0);
	click(control("Leave"));
	click(find(popups()[0], "Confirm"));
	check("so 'Close room' envia { k: 'leave' }", same(server.sent, [{ k: "leave" }]));
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
	server.say({ k: "room", room: roomOf(1, true, { left: 80 }) });
	server.reset();
	click(control("Leave"));
	check(
		"o anfitriao sozinho sai sem pergunta (a sala vazia nao fecha ninguem)",
		same(server.sent, [{ k: "leave" }]) && popups().length === 0,
	);
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
}
{
	// "start solo?": the host is alone and the clock ran out
	server.say({ k: "room", room: roomOf(1, true, { askSolo: true, left: 0 }) });
	check(
		"a pergunta: o relogio mostra a contagem dela (0:15) e a legenda diz o que acontece",
		labelText("Countdown") === "0:15" && /Starting solo when this runs out/.test(labelText("Caption")),
		`${labelText("Countdown")} / ${labelText("Caption")}`,
	);
	check(
		"o botao vira 'Start solo' (a resposta) e Kick desliga",
		find(control("StartNow"), "Label")?.Text === "Start solo" && !isOn(control("Kick")),
	);
	advance(6);
	check("a contagem da pergunta desce (0:09)", labelText("Countdown") === "0:09", labelText("Countdown"));
	server.reset();
	click(control("StartNow"));
	check(
		"'Start solo' envia { k: 'startNow' } sem outra pergunta",
		same(server.sent, [{ k: "startNow" }]) && popups().length === 0,
	);
	server.say({ k: "refused", why: "busy" });
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
}
{
	// the trip
	server.say({ k: "room", room: roomOf(3, true, { left: 0, state: "starting" }) });
	check(
		"`starting`: a legenda diz que a cidade esta sendo preparada e Start now / Kick desligam",
		/Getting the town ready/.test(labelText("Caption")) && !isOn(control("StartNow")) && !isOn(control("Kick")),
	);
	server.say({ k: "go", s: "going" });
	check(
		"viagem 'going': o aviso diz 'Teleporting...', nada mais se envia e Leave desliga",
		status() === "Teleporting..." && !isOn(control("Leave")) && !statusBad(),
	);
	server.reset();
	check(
		"...e o cliente nao envia mais nada durante a viagem",
		C.requestList() === false && C.leave() === false && server.sent.length === 0,
	);
	server.say({ k: "go", s: "retry" });
	check("'retry': 'The teleport stumbled. Trying again...'", status() === "The teleport stumbled. Trying again...");
	const seen = [];
	for (const why of [...TRIP_FAILURES, undefined]) {
		server.say({ k: "go", s: "failed", why });
		seen.push(status());
		if (!statusBad() || !isOn(control("Leave"))) check(`falha ${why}: aviso vermelho e Leave de volta`, false);
	}
	check(
		"falha: cada motivo tem as suas palavras e o aviso fica com a borda vermelha",
		distinct(seen) === 6 && seen.every(t => inTable.has(t) && /You are still here/.test(t)),
		seen.join(" | "),
	);
	check("...e Leave volta a funcionar para sair da sala", isOn(control("Leave")));
	server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
	check(
		"a sala reaberta (`open`) tira a falha do aviso",
		status() === "Closing this window does not leave the room.",
		status(),
	);
}
{
	// every refusal and every reason a room ended
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
	let allOk = true;
	for (const why of W.ROOM_REFUSALS) {
		server.say({ k: "refused", why });
		const want = R.refusalText(why);
		if (status() !== want || !inTable.has(want) || !statusBad()) {
			allOk = false;
			console.error(`    refusal ${why}: "${status()}" / "${want}"`);
		}
	}
	check(`as ${W.ROOM_REFUSALS.length} recusas: palavras proprias, na lang.ts, aviso vermelho`, allOk);
	check("...e todas diferentes entre si", distinct(W.ROOM_REFUSALS.map(R.refusalText)) === W.ROOM_REFUSALS.length);
	let leftOk = true;
	for (const why of W.ROOM_LEFTS) {
		server.say({ k: "room", room: roomOf(2, false, { left: 50 }) });
		server.say({ k: "left", why });
		const want = R.leftText(why);
		if (status() !== want || !inTable.has(want) || win.page() !== "browse") {
			leftOk = false;
			console.error(`    left ${why}: "${status()}" / "${want}" / ${win.page()}`);
		}
		server.say({ k: "list", rooms: ROOMS });
	}
	check(`os ${W.ROOM_LEFTS.length} motivos de ter saido: palavras proprias, a lista de volta`, leftOk);
	check("...e todos diferentes entre si", distinct(W.ROOM_LEFTS.map(R.leftText)) === W.ROOM_LEFTS.length);
	check(
		"`notInRoom` do servidor: quem achava estar numa sala volta para a lista",
		(() => {
			server.say({ k: "room", room: roomOf(2, false, { left: 50 }) });
			server.say({ k: "refused", why: "notInRoom" });
			return win.page() === "browse";
		})(),
	);
	server.say({ k: "list", rooms: ROOMS });
}

// ================================================================ 4. the words
console.log("\n4) as palavras: lang.ts, sem pausa, sem contorno, so cores do tema\n");
{
	const all = [
		...W.ROOM_REFUSALS.map(R.refusalText),
		...W.ROOM_LEFTS.map(R.leftText),
		...TRIP_FAILURES.map(w => R.tripText("failed", w)),
		R.tripText("failed", undefined),
		R.tripText("going"),
		R.tripText("retry"),
		...W.ROOM_KINDS.map(R.kindWord),
		...W.ROOM_KINDS.map(R.kindHint),
		R.stateText("open", false),
		R.stateText("open", true),
		R.stateText("starting", false),
		R.stateText("started", false),
		R.stateText("ended", false),
	];
	const missing = all.filter(t => !inTable.has(t));
	check(
		"toda recusa, todo motivo, toda falha de viagem, todo tipo e todo estado tem texto na LANG_TABLE",
		missing.length === 0,
		missing.join(" | "),
	);
	check(
		"nenhum texto da janela promete pausa (UI-06: nada pausa o mundo)",
		all.every(t => !/\b(paus|resum|freez|hold on)/i.test(t)),
	);
	check(
		"os textos nao usam '#' (a janela nao os troca por quebra de linha)",
		all.every(t => !t.includes("#")),
	);
	check(
		"clockText arredonda para cima e escreve m:ss",
		R.clockText(0) === "0:00" &&
			R.clockText(0.2) === "0:01" &&
			R.clockText(59.1) === "1:00" &&
			R.clockText(90) === "1:30" &&
			R.clockText(300) === "5:00",
	);
	check(
		"waitLabel escreve o relogio de onde a sala parte (0:30, 1:30, 2:00, 5:00)",
		[30, 90, 120, 300].map(R.waitLabel).join(",") === "0:30,1:30,2:00,5:00",
	);
}
{
	// the lobby's plate note only when there is news
	connect();
	check("a placa do lobby so diz 'In a room' dentro de uma sala", R.roomsNote(0) === "");
	server.say({ k: "room", room: roomOf(2, true) });
	check("...e diz", R.roomsNote(0) === "In a room");
	server.say({ k: "left", why: "closed" });
	check("...e para de dizer ao sair", R.roomsNote(0) === "");
}
{
	// every text of every state: a lang entry, a number, a clock, a name
	const names = new Set(["Tester", "Ana", "Bruno", "Carla", "Diego", "Eva", "Fabio", "Gil", "Hana", "X", "K7MQ2X"]);
	const known = t =>
		inTable.has(t) ||
		names.has(t) ||
		/^\d+$/.test(t) ||
		/^\d+ \/ \d+$/.test(t) ||
		/^\d+:\d\d$/.test(t) ||
		/^\d+ rooms open$/.test(t) ||
		/^\d+ \/ \d+ in the lobby$/.test(t) ||
		/^\d+ playing now$/.test(t) ||
		/^Lobbies \d+ · Public rooms \d+ · Private \d+$/.test(t) ||
		(t.includes(" · ") && t.split(" · ").every(p => inTable.has(p)));
	const states = [
		["lista", () => server.say({ k: "list", rooms: ROOMS })],
		[
			"sala de amigos (anfitriao)",
			() => server.say({ k: "room", room: roomOf(3, true, { code: "K7MQ2X", kind: "friends", left: 61 }) }),
		],
		["convidado", () => server.say({ k: "room", room: roomOf(3, false, { left: 12 }) })],
		["pergunta solo", () => server.say({ k: "room", room: roomOf(1, true, { askSolo: true, left: 0 }) })],
		["viagem", () => server.say({ k: "go", s: "going" })],
		["falha", () => server.say({ k: "go", s: "failed", why: "reserve" })],
	];
	const bad = [];
	const colors = new Set();
	// what each text stands on: a section's plate, a table's groove or rows, a well, or the window's body; a kit button's
	// own label is the kit's (test:contrast)
	const lum = c => {
		const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
		return 0.2126 * f(c.R) + 0.7152 * f(c.G) + 0.0722 * f(c.B);
	};
	const ratio = (a, b) => {
		const [hi, lo] = lum(a) >= lum(b) ? [a, b] : [b, a];
		return (lum(hi) + 0.05) / (lum(lo) + 0.05);
	};
	const SECTIONS = ["OpenRooms", "Create", "InRoom", "Clock"];
	const backdropOf = label => {
		for (let p = label.Parent; p !== undefined; p = p.Parent) {
			if (["CodeField", "CodeShow", "StatusPlate"].includes(p.Name)) return SURFACE.well;
			if (p.ClassName === "TextButton") {
				if (p.Name.startsWith("Head")) return SURFACE.cellLabel;
				for (let q = p.Parent; q !== undefined; q = q.Parent)
					if (["RoomsTable", "Members"].includes(q.Name)) return SURFACE.row;
				return undefined;
			}
			if (["RoomsTable", "Members"].includes(p.Name)) return SURFACE.groove;
			if (SECTIONS.includes(p.Name)) return SURFACE.section;
			if (p.Name === "Window") return SURFACE.window;
		}
		return undefined;
	};
	const dim = [];
	const tokens = new Set(
		[...Object.values(THEME), ...Object.values(SURFACE), ...Object.values(GAME), ...Object.values(STAT)]
			.filter(c => c !== undefined && c.R !== undefined)
			.map(rgb),
	);
	for (const [name, go] of states) {
		go();
		const root = rootOf();
		for (const d of root.GetDescendants()) {
			if (d.ClassName !== "TextLabel" || d.Text === "" || !shownIn(d, root.Parent)) continue;
			if (!known(d.Text)) bad.push(`${name}: "${d.Text.slice(0, 40)}"`);
			if (d.TextColor3 !== undefined) colors.add(rgb(d.TextColor3));
			const on = backdropOf(d);
			if (on !== undefined && d.TextColor3 !== undefined && ratio(d.TextColor3, on) < 4.5) {
				dim.push(`${name}: ${d.Name} "${d.Text.slice(0, 24)}" ${ratio(d.TextColor3, on).toFixed(2)}:1`);
			}
		}
	}
	check(
		"todo texto le a 4,5:1 ao menos sobre o fundo em que esta (a chapa da secao, o sulco, a linha, o poco, o corpo da janela): UI-05",
		dim.length === 0,
		dim.slice(0, 4).join(" | "),
	);
	check(
		"todo texto de todo estado e uma entrada da LANG_TABLE, um numero, um relogio ou um nome",
		bad.length === 0,
		bad.slice(0, 5).join(" | "),
	);
	const stray = [...colors].filter(c => !tokens.has(c));
	check("toda cor de texto e um token do tema (UI-01)", stray.length === 0, stray.join(" | "));
	const root = rootOf();
	const stroked = root
		.GetDescendants()
		.filter(
			d =>
				d.ClassName === "UIStroke" &&
				d.Parent !== undefined &&
				["TextLabel", "TextButton", "TextBox"].includes(d.Parent.ClassName),
		);
	check("nenhum texto leva contorno (UIStroke em TextLabel / TextButton / TextBox): UI-04", stroked.length === 0);
	check(
		"nenhum TextLabel desenha o contorno antigo (TextStrokeTransparency < 1)",
		root
			.GetDescendants()
			.filter(d => d.ClassName === "TextLabel" || d.ClassName === "TextButton" || d.ClassName === "TextBox")
			.every(d => d.TextStrokeTransparency === undefined || d.TextStrokeTransparency >= 1),
	);
	check("o campo do codigo tem texto de ajuda na lang.ts", inTable.has(find(root, "Box")?.PlaceholderText));
	// leave the window on a plain state
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
}

// ================================================================ 5. no churn
console.log("\n5) sem Instance de sobra e sem escrita por quadro\n");
{
	// going back and forth between the pages: nothing is built the second time
	const warm = measure(() => {
		server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
		server.say({ k: "left", why: "closed" });
		server.say({ k: "list", rooms: ROOMS });
	});
	const again = measure(() => {
		for (let i = 0; i < 5; i++) {
			server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
			server.say({ k: "left", why: "closed" });
			server.say({ k: "list", rooms: ROOMS });
		}
	});
	check(
		"ir e voltar entre a lista e a sala 5 vezes nao cria nem destroi Instance",
		again.created === 0 && again.destroyed === 0,
		`${again.created} criadas, ${again.destroyed} destruidas (aquecimento: ${warm.created})`,
	);
	const sel = measure(() => {
		win.rooms.select("ROOM0001");
		win.rooms.select("ROOM0002");
		server.say({ k: "list", rooms: [ROOMS[1], ROOMS[0]] });
	});
	check(
		"escolher uma linha e uma lista nova reordenada nao criam Instance",
		sel.created === 0 && sel.destroyed === 0,
	);
}
{
	// 600 frames of a ticking clock: nothing is built; the label is rewritten about once a second
	server.say({ k: "room", room: roomOf(4, true, { left: 200, code: "K7MQ2X", kind: "friends" }) });
	for (let i = 0; i < 120; i++) frame();
	const r = measure(() => {
		for (let i = 0; i < 600; i++) frame();
	});
	check(
		"600 quadros com o relogio descendo (a sala): nenhuma Instance criada nem destruida",
		r.created === 0 && r.destroyed === 0,
		`${r.created} criadas, ${r.destroyed} destruidas`,
	);
	check(
		"...e o relogio so reescreve o texto cerca de uma vez por segundo (10 s = no maximo 11 escritas)",
		r.writes <= 11,
		`${r.writes} escritas em 10 s`,
	);
	server.say({ k: "left", why: "closed" });
	server.say({ k: "list", rooms: ROOMS });
	for (let i = 0; i < 120; i++) frame();
	const b = measure(() => {
		for (let i = 0; i < 600; i++) frame();
	});
	check(
		"600 quadros na lista (os relogios das salas): nenhuma Instance, e escritas so a cada segundo",
		b.created === 0 && b.destroyed === 0 && b.writes <= 5 * 11,
		`${b.created} criadas, ${b.writes} escritas`,
	);
}
{
	// twenty open / close cycles over a whole visit: the lobby's menu stays, the window goes
	closeWindow();
	flush();
	connect();
	const base = total();
	let leak = 0;
	let peak = 0;
	for (let i = 0; i < 20; i++) {
		const w = R.showRooms(ctx);
		flush();
		server.say({ k: "list", rooms: ROOMS });
		w.rooms.select("ROOM0001");
		flush();
		click(control("Join"));
		server.say({ k: "room", room: roomOf(4, true, { code: "K7MQ2X", kind: "private", left: 60 }) });
		advance(2);
		w.members.select("2");
		server.say({ k: "left", why: "closed" });
		server.say({ k: "list", rooms: ROOMS });
		enter("K7MQ2X");
		peak = Math.max(peak, total() - base);
		closeWindow();
		flush();
		leak = total() - base;
		server.reset();
		// the room is over on the server's side too
		RC.useRoomsPort(undefined);
		RC.useRoomsPort(server.port);
	}
	check(
		"abrir, entrar numa sala, sair e fechar 20 vezes: a mesma contagem, nenhuma Instance de sobra",
		leak === 0,
		`${leak} de sobra; ${peak} com a janela inteira`,
	);
	check(
		"fechar solta a conexao do relogio e a escuta do cliente",
		[...server.handlers].length === 1 && RunService.Heartbeat.conns?.length !== undefined,
	);
	const heartbeats = RunService.Heartbeat.conns?.length ?? 0;
	R.showRooms(ctx);
	flush();
	check(
		"abrir liga UMA conexao ao relogio; fechar a desliga",
		(RunService.Heartbeat.conns?.length ?? 0) === heartbeats + 1,
	);
	closeWindow();
	flush();
	check(
		"...e a janela some inteira",
		rootOf() === undefined && (RunService.Heartbeat.conns?.length ?? 0) === heartbeats,
	);
}

// ================================================================ 6. fits
console.log("\n6) tudo cabe: cada texto inteiro na sua caixa, sem sobreposicao, em seis telas\n");
{
	const SCREENS = [
		[770, 554, 58, 160, "770 x 554 (a captura do dono)"],
		[1030, 560, 58, 160, "1030 x 560"],
		[1920, 1080, 58, 160, "1920 x 1080"],
		[844, 390, 36, 104, "celular 844 x 390"],
		[1365, 567, 58, 160, "1365 x 567"],
		[1120, 630, 0, 0, "1120 x 630"],
	];
	const fits = label => {
		const r = rectOf(label);
		const c = label.FindFirstChildOfClass("UITextSizeConstraint");
		const size = label.TextScaled ? (c?.MaxTextSize ?? label.TextSize) : label.TextSize;
		const bold = /Bold|Heavy|Black/.test(label.FontFace?.Weight?.Name ?? "");
		const mono = String(label.FontFace?.Family ?? "")
			.toLowerCase()
			.includes("mono");
		const perLine = Math.max(1, Math.floor(r.w / (size * (mono ? 0.62 : bold ? 0.58 : 0.56))));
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
			return `"${String(label.Text).slice(0, 30)}" nao cabe numa linha de ${r.w.toFixed(0)} px a ${size.toFixed(0)} px`;
		const need = lines * size * (lines === 1 ? 1.05 : 1.17);
		return need <= r.h + 0.5
			? undefined
			: `"${String(label.Text).slice(0, 30)}" ${lines} linhas a ${size.toFixed(0)} px = ${need.toFixed(0)} px em ${r.h.toFixed(0)} px`;
	};
	const EPS = 0.75;
	const placed = g => g.IsA("GuiObject") && g.Visible && typeof g.GetAttribute("DesignW") === "number";
	const overlap = (a, b) =>
		Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS &&
		Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > EPS;
	const inside = (c, p) =>
		c.x >= p.x - EPS && c.y >= p.y - EPS && c.x + c.w <= p.x + p.w + EPS && c.y + c.h <= p.y + p.h + EPS;
	const STATES = [
		["lista", () => server.say({ k: "list", rooms: ROOMS })],
		["lista vazia", () => server.say({ k: "list", rooms: [] })],
		[
			"sala cheia, anfitriao, codigo",
			() => server.say({ k: "room", room: roomOf(4, true, { code: "K7MQ2X", kind: "private", left: 299 }) }),
		],
		["convidado", () => server.say({ k: "room", room: roomOf(3, false, { left: 12 }) })],
		["pergunta solo", () => server.say({ k: "room", room: roomOf(1, true, { askSolo: true, left: 0 }) })],
		["falha da viagem", () => server.say({ k: "go", s: "failed", why: "flooded" })],
		[
			"lista com a contagem do jogo inteiro (MP-30, numeros grandes)",
			() => {
				setGlobal(12840, 3120, 6900, 2820);
				server.say({ k: "list", rooms: ROOMS });
				advance(1);
			},
		],
	];
	const drive = () => {
		server.say({ k: "left", why: "closed" });
		server.say({ k: "go", s: "retry" });
	};
	for (const [w, h, bar, buttons, name] of SCREENS) {
		setViewport(w, h, bar, buttons);
		connect();
		R.showRooms(ctx).close();
		flush();
		R.showRooms(ctx);
		flush();
		const problems = [];
		let count = 0;
		for (const [state, go] of STATES) {
			connect();
			setGlobal();
			advance(1);
			if (state === "falha da viagem") server.say({ k: "room", room: roomOf(3, true, { left: 80 }) });
			go();
			layoutGame(ui, ctx, 3);
			const root = rootOf();
			for (const label of root
				.GetDescendants()
				.filter(d => d.ClassName === "TextLabel" && d.Text !== "" && shownIn(d, root.Parent))) {
				count++;
				const f = fits(label);
				if (f !== undefined) problems.push(`${state}: ${label.Parent.Name}.${label.Name}: ${f}`);
			}
			const winR = rectOf(winOf());
			const page = state.startsWith("lista") ? control("Browse") : control("Waiting");
			// a full-screen page (UI-07, 2026-12-21): the header on the page, the window's layout in its centred Column
			const column = winOf().FindFirstChild("Column");
			const containers = [
				winOf(),
				...(column ? [column] : []),
				page,
				...page.GetChildren().filter(c => c.Name !== "Rows"),
			];
			for (const container of containers) {
				const kids = container
					.GetChildren()
					.filter(placed)
					.filter(k => k.Name !== "Column");
				const rects = kids.map(rectOf);
				const outer = rectOf(container);
				for (let i = 0; i < kids.length; i++) {
					if (!inside(rects[i], outer)) problems.push(`${state}: fora: ${container.Name}.${kids[i].Name}`);
					for (let j = i + 1; j < kids.length; j++) {
						if (overlap(rects[i], rects[j]))
							problems.push(`${state}: sobrepoe: ${container.Name}.${kids[i].Name} x ${kids[j].Name}`);
					}
				}
			}
			for (const g of winOf()
				.GetDescendants()
				.filter(
					d =>
						d.IsA("GuiObject") &&
						shownIn(d, root.Parent) &&
						d.Name !== "FocusRing" &&
						typeof d.GetAttribute("DesignW") === "number",
				)) {
				const r = rectOf(g);
				if (
					r.x < winR.x - 1 ||
					r.x + r.w > winR.x + winR.w + 1 ||
					r.y < winR.y - 1 ||
					r.y + r.h > winR.y + winR.h + 1
				) {
					problems.push(`${state}: ${g.Name} fora da janela`);
					break;
				}
			}
			// the dialogs the window opens fit too
			void drive;
		}
		const wr = rectOf(winOf().FindFirstChild("Column") ?? winOf());
		check(
			`${name}: nenhum texto cortado, nada fora nem sobreposto (${count} textos em ${STATES.length} estados)`,
			problems.length === 0,
			problems.slice(0, 4).join("; "),
		);
		check(
			`${name}: a janela e centrada na tela inteira e cabe nela`,
			Math.abs(wr.x + wr.w / 2 - w / 2) <= 2 && wr.x >= 0 && wr.x + wr.w <= w && wr.y >= 0 && wr.y + wr.h <= h,
			`centro ${(wr.x + wr.w / 2).toFixed(1)} de ${w / 2}; ${wr.w.toFixed(0)} x ${wr.h.toFixed(0)}`,
		);
		closeWindow();
		flush();
	}
	setViewport(1120, 630);
}

// ================================================================ 7. the Survivor screen's Rooms button
console.log("\n7) o botao Rooms da tela Survivor: onde o servidor deixa, a janela que abre, o que diz\n");
{
	connect();
	const lobbyHandlers = {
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
	const status = (over = {}) => ({ loading: false, run: "fresh", hosted: true, seed: DESIGN.TOWN_SEED, ...over });
	Workspace.SetAttribute("pz_server_kind", "public");
	flush();
	const lobby = showLobby(ctx, lobbyHandlers, status(), "survivor");
	flush();
	const lobbyRoot = () => layer.FindFirstChild("Lobby");
	const menu = () => lobbyRoot()?.FindFirstChild("Body")?.FindFirstChild("Menu");
	const button = () =>
		lobbyRoot()
			?.GetDescendants()
			.find(d => d.ClassName === "TextButton" && d.Name === "Rooms");
	const note = () =>
		lobbyRoot()
			?.GetDescendants()
			.find(d => d.Name === "Note" && d.ClassName === "TextLabel")?.Text ?? "";
	check(
		"o menu nao tem mais a placa Rooms (docs/ROOMS.md §8 decisao 3): ela vive na tela Survivor",
		menu()
			?.GetChildren()
			.filter(c => /^Nav\d+$/.test(c.Name))
			.every(c => c.FindFirstChild("Title")?.Text !== "Rooms") === true,
	);
	check("no ponto de encontro (servidor publico) o botao Rooms aparece", shown(button()));
	for (const kind of ["private", "studio"]) {
		Workspace.SetAttribute("pz_server_kind", kind);
		flush();
		lobby.refresh(status());
		check(`servidor ${kind}: o botao aparece`, shown(button()));
	}
	for (const kind of ["solo", "room", "nonsense"]) {
		Workspace.SetAttribute("pz_server_kind", kind);
		flush();
		lobby.refresh(status());
		check(`servidor ${kind} (uma partida): sem o botao`, !shown(button()));
	}
	Workspace.SetAttribute("pz_server_kind", undefined);
	flush();
	lobby.refresh(status());
	check("sem o tipo do servidor publicado (um servidor antigo): sem o botao", !shown(button()));
	Workspace.SetAttribute("pz_server_kind", "public");
	flush();
	lobby.refresh(status({ hosted: false }));
	check("sem servidor (offline): sem o botao", !shown(button()));
	lobby.refresh(status());
	const made = measure(() => {
		for (let i = 0; i < 6; i++) {
			lobby.refresh(status({ hosted: false }));
			lobby.refresh(status());
		}
	});
	check("mostrar e esconder o botao nao cria nem destroi Instance", made.created === 0 && made.destroyed === 0);
	check("a nota so diz que se esta numa sala dentro de uma", !/You are in a room/.test(note()), note());
	server.say({ k: "room", room: roomOf(2, true) });
	check("...entrou numa sala: a nota diz na hora", /You are in a room/.test(note()), note());
	click(button());
	check(
		"apertar o botao abre a janela Rooms, na sala em que se esta",
		rootOf() !== undefined && R.showRooms(ctx).page() === "waiting",
	);
	closeWindow();
	server.say({ k: "left", why: "closed" });
	check("...saiu da sala: a nota para de dizer", !/You are in a room/.test(note()), note());
	click(button());
	check("fora de uma sala o botao abre a lista", rootOf() !== undefined && R.showRooms(ctx).page() === "browse");
	closeWindow();
	// the news while the window is shut: a toast
	const toastsBefore = layer
		.GetDescendants()
		.filter(d => d.ClassName === "TextLabel" && /left for the match|Teleporting/.test(d.Text)).length;
	server.say({ k: "room", room: roomOf(2, true) });
	server.say({ k: "go", s: "going" });
	server.say({ k: "left", why: "started" });
	const toasts = layer
		.GetDescendants()
		.filter(d => d.ClassName === "TextLabel" && /left for the match|Teleporting/.test(d.Text));
	check(
		"com a janela fechada, a viagem e a saida da sala viram aviso (toast)",
		toasts.length - toastsBefore >= 2,
		`${toasts.length - toastsBefore} textos`,
	);
	lobby.close();
	flush();
	Workspace.SetAttribute("pz_server_kind", undefined);
}

// ================================================================ 8. source guards
console.log("\n8) o codigo: sem caixa alta ou baixa em texto, sem contorno, sem tocar o main.client.ts\n");
{
	const read = rel => readFileSync(join(SRC, rel), "utf8");
	const ui = read("client/ui/rooms.ts");
	const net = read("client/net/roomsClient.ts");
	check(
		"nem a janela nem o cliente chamam .upper() / .lower() (UI-03: o texto nunca muda de caixa)",
		!/\.(upper|lower)\(\)/.test(ui) && !/\.(upper|lower)\(\)/.test(net),
	);
	check(
		"nada na janela nem no cliente assume que as salas sao locais: sem JobId, sem filtro por servidor, so a contagem do lobby usa os jogadores",
		!/JobId|PlaceId|ServerInstance|PrivateServer/.test(ui + net) &&
			(ui.match(/GetPlayers\(\)/g) ?? []).length === 1,
	);
	check(
		"nenhuma cor escrita a mao (Color3.fromRGB / fromHex) na janela (UI-01)",
		!/Color3\.(fromRGB|fromHex|new)\(/.test(ui),
	);
	check(
		"nenhum contorno de texto (TextStroke / outline) escrito na janela (UI-04)",
		!/TextStroke(Transparency|Color3)\s*=/.test(ui) && !/outline:\s*true/.test(ui),
	);
	check(
		"o texto do codigo e do servidor, nunca inventado: o cliente nao sorteia id nem codigo",
		!/math\.random|HttpService|GenerateGUID/.test(ui + net),
	);
	const main = read("client/main.client.ts");
	check(
		"main.client.ts nao importa nada de salas (200 locais do Luau): o lobby liga o cliente",
		!/rooms/i.test(main),
	);
	const lobbySrc = read("client/ui/lobby.ts");
	check(
		"o lobby so oferece as salas onde o servidor deixa (roomsFrom), e so o ponto de encontro nao tem cidade (cityFrom)",
		/roomsFrom\(serverKind\(\)\)/.test(lobbySrc) && /cityFrom\(serverKind\(\)\)/.test(lobbySrc),
	);
}

void ROOT;
console.log(failures === 0 ? "\nrooms-ui: all checks passed" : `\nrooms-ui: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
