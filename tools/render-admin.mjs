#!/usr/bin/env node
/*
 * The admin panel (client/admin/*) as an admin sees it, in PNG: the REAL panel.ts / sectionPlayers.ts / sectionSpawn.ts /
 * widgets on the counted fake tree (tools/ui-shim.mjs), laid out at a screen size (tools/ui-layout.mjs) and painted
 * (tools/ui-raster.mjs). Nothing is checked here: test:tables and test:admin measure the same screens.
 *
 *   node tools/render-admin.mjs --out <dir>                                    # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-admin.mjs --out <dir>/before # another version, same pictures
 *
 * Writes admin-<screen>-<w>x<h>.png: `players` (the table, the selected survivor, the two rows of buttons: Edit / Heal /
 * Kick / Ban and, since 2026-12-10, Go to / Bring / Bring all / Send to…), `spawn` (the Zombies tab, with "In front of
 * me" for a touch screen) at 1120 x 630 and a phone, 844 x 390.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { encodePNG } from "./png-lite.mjs";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const OUT = outAt >= 0 ? args[outAt + 1] : undefined;
if (OUT === undefined) {
	console.error("usage: node tools/render-admin.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, require, flush, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { AdminPanel } = require(join(SRC, "client/admin/panel.ts"));
const W = require(join(SRC, "client/ui/widgets.ts"));

const ctx = boot.getCtx();
ctx.phase = "playing";

function row(over) {
	return {
		userId: 1,
		name: "Luvitlua",
		displayName: "Luvitlua",
		isAdmin: true,
		accountAge: 582,
		loaded: true,
		status: "ok",
		persist: true,
		readOnly: false,
		dirty: false,
		day: 3,
		bestDay: 31,
		level: 262,
		exp: 10,
		skillPoint: 230,
		money: 19367,
		bossKills: 4,
		deathCount: 2,
		runOver: false,
		lastReportAgo: 3,
		sessionAge: 180,
		patchPending: false,
		inWorld: true,
		dead: false,
		hp: 100,
		hpMax: 100,
		idleS: 2,
		pingMs: 16,
		...over,
	};
}
const players = [
	row({}),
	row({ userId: 20, name: "marta_z", displayName: "Marta", isAdmin: false, level: 12, day: 9, hp: 64, pingMs: 140 }),
	row({ userId: 21, name: "joao", displayName: "Joao", isAdmin: false, level: 3, day: 2, dead: true, hp: 0 }),
	row({ userId: 22, name: "ana", displayName: "Ana", isAdmin: false, level: 5, day: 1, inWorld: false, hp: 0 }),
];

// the sections run their requests in task.spawn; the shim does not run coroutines
globalThis.task.spawn = (fn, ...a) => fn(...a);

const layer = new Instance("Frame");
layer.Name = "AdminLayer";
layer.Size = UDim2.fromScale(1, 1);
layer.BackgroundTransparency = 1;
W.setDesign(layer, 1120, 630);
layer.Parent = ctx.uiLayer;

const world = {
	ready: () => true,
	serverWorld: () => true,
	playerPosition: () => ({ x: 1000, y: 1000 }),
	spawnRange: () => 1650,
	spawnRadius: () => 20,
	freePoint: (x, y) => ({ x, y }),
	structureSize: () => [60, 20],
	gotoPlayer: () => ({ ok: true, message: "Went" }),
	bringPlayer: () => ({ ok: true, message: "Brought" }),
	bringEveryone: () => ({ ok: true, message: "Brought" }),
	movePlayer: () => ({ ok: true, message: "Sent" }),
};
const p = {
	ctx,
	world,
	placement: { begin() {}, active: () => false },
	layer,
	selfUserId: 1,
	target: 1,
	players,
	request: () => ({ ok: true }),
	notify() {},
	goTo() {},
	refreshPlayers() {},
	setStatsCard() {},
	statsCard: () => false,
};
const panel = new AdminPanel(
	p,
	layer,
	"Luvitlua · UserId 8424325451 · F2 toggles · world tools act on the town you play in",
);

const deep = (root, name) => root?.GetDescendants().find(d => d.Name === name);
const SCREENS = [
	{ name: "players", open: () => panel.goTo("players") },
	{ name: "spawn", open: () => panel.goTo("spawn") },
];
const SIZES = [
	[1120, 630, 0],
	[844, 390, 36],
];
for (const sc of SCREENS) {
	for (const [w, h, bar] of SIZES) {
		setViewport(w, h, bar);
		if (panel.isOpen()) panel.toggle();
		sc.open();
		flush();
		p.players = players;
		panel.playersChanged();
		// select the second survivor so the detail lines and the buttons show a real state
		const grid = deep(layer, "Players");
		if (sc.name === "players" && grid !== undefined) {
			const btn = grid.GetDescendants().find(d => d.ClassName === "TextButton" && d.Name.startsWith("Row"));
			btn?.Activated.Fire();
			flush();
		}
		for (let i = 0; i < 3; i++) {
			layoutGame(ui, ctx, 3);
		}
		const view = { x: 0, y: 0, w, h };
		const img = rasterPaint([...paintList(layer)], view, [40, 44, 36], () => undefined);
		const file = join(OUT, `admin-${sc.name}-${w}x${h}.png`);
		writeFileSync(file, encodePNG(img, true));
		console.log(file);
	}
}
