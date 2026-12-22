#!/usr/bin/env node
/*
 * The Statistics window (client/ui/statistics.ts, DESIGN_RULES UI-23) as the developer sees it, in PNG: the REAL window
 * on the counted fake tree (tools/ui-shim.mjs), laid out at a screen size (tools/ui-layout.mjs) and painted
 * (tools/ui-raster.mjs). Nothing is checked here: tools/test-stats.mjs measures the same screens.
 *
 *   node tools/render-stats.mjs --out <dir>
 *   PZ_SRC=<another checkout>/src node tools/render-stats.mjs --out <dir>/before
 *
 * Writes stats-<screen>-<w>x<h>.png: `top` (the highlights, the Collection and the table from This life on), `bottom`
 * (scrolled to Combat and Loot), `search` (what typing "shots" leaves), `picked` (a row picked: the footer explains it)
 * and `public` (a player without the `stats` feature: This life alone) at 1365 x 567 (a wide PC window), and `phone`
 * (the same window on touch, under the Roblox bar) at 844 x 390.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList, withUIScale } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const OUT = outAt >= 0 ? args[outAt + 1] : undefined;
if (OUT === undefined) {
	console.error("usage: node tools/render-stats.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
withUIScale(true);
const { SRC, ROOT, require, flush, service, setViewport, setClock } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const W = require(join(SRC, "client/ui/statistics.ts"));
const { PlayStat: PS } = require(join(SRC, "shared/data/stats.ts"));
const { TitleStat } = require(join(SRC, "shared/data/titles.ts"));

// ---- the images behind the ids (the window's skin): rbxassetid -> PNG, as tools/render-menus.mjs
const files = new Map();
for (const dir of ["ui-skin", "world-art"]) {
	const table = JSON.parse(readFileSync(join(ROOT, "design", dir, "assets.json"), "utf8"));
	for (const [name, id] of Object.entries(table.ids ?? {})) {
		if (typeof id === "string" && id !== "") files.set(id, join(ROOT, "design", dir, `${name}.png`));
	}
}
const decoded = new Map();
const resolve = id => {
	if (decoded.has(id)) return decoded.get(id);
	const file = files.get(id);
	let img;
	try {
		img = file === undefined ? undefined : decodePNG(readFileSync(file));
	} catch {
		img = undefined;
	}
	decoded.set(id, img);
	return img;
};

const ctx = boot.getCtx();
ctx.phase = "lobby";

// ---- the fixture: a survivor with a few weeks behind them
setClock(1_800_000_000);
const s = ctx.save.stats;
s[PS.PlaySeconds] = 41 * 3600 + 12 * 60 + 8;
s[PS.LastSeen] = os.time() - (2 * 86400 + 3600);
s[PS.NewLives] = 2;
s[PS.Distance] = 187420;
s[PS.DamageDealt] = 2418330;
s[PS.DamageTaken] = 31204;
s[PS.ShotsFired] = 5120;
s[PS.ShotsHit] = 3466;
s[PS.ItemsLooted] = 1873;
s[PS.MedicinesUsed] = 64;
s[PS.HealthRestored] = 28450;
s[PS.Deaths] = 7;
s[PS.BestNight] = 88;
ctx.save.titleStats[TitleStat.NightsSurvived] = 63;
ctx.save.titleStats[TitleStat.Crafts] = 212;
ctx.save.titleStats[TitleStat.Builds] = 47;
ctx.save.zombieKills = 6120;
ctx.save.bossKills = 9;
ctx.save.bestDay = 44;
ctx.save.day = 17;
ctx.save.lifeNights = 16;
ctx.save.deathCount = 1;
ctx.save.level = 23;
for (const i of [0, 1, 2, 3, 5, 9]) ctx.save.titles[i] = 1;
for (const i of [0, 3, 4]) ctx.save.costumes[i] = 1;
for (const i of [0, 1, 2, 3, 4, 6, 7, 8, 12]) ctx.save.achievements[i] = 1000;

const UIS = service("UserInputService");
const SHOTS = [
	{ name: "top", size: [1365, 567, 0, false], query: "", scroll: 0 },
	{ name: "bottom", size: [1365, 567, 0, false], query: "", scroll: 1e5 },
	{ name: "search", size: [1365, 567, 0, false], query: "shots", scroll: 0 },
	{ name: "picked", size: [1365, 567, 0, false], query: "", scroll: 0, pick: "playTime" },
	{ name: "public", size: [1365, 567, 0, false], query: "", scroll: 0, publicView: true },
	{ name: "phone", size: [844, 390, 36, true], query: "", scroll: 0 },
];
for (const sc of SHOTS) {
	const [w, h, bar, touch] = sc.size;
	UIS.TouchEnabled = touch;
	UIS.MouseEnabled = !touch;
	UIS.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
	setViewport(w, h, bar);
	service("Players").LocalPlayer.SetAttribute("PZAdmin", sc.publicView !== true);
	const win = W.showStatistics(ctx);
	flush();
	if (sc.query !== "") win.search(sc.query);
	if (sc.pick !== undefined) win.table.select(sc.pick);
	flush();
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	if (sc.scroll > 0) {
		const frame = win.table.list.frame;
		const max = Math.max(0, (frame.AbsoluteCanvasSize?.Y ?? frame.CanvasSize.Y.Offset) - frame.AbsoluteSize.Y);
		frame.CanvasPosition = new Vector2(0, max > 0 ? max : sc.scroll);
		flush();
		for (let i = 0; i < 2; i++) layoutGame(ui, ctx, 3);
	}
	const view = { x: 0, y: 0, w, h };
	const img = rasterPaint([...paintList(ctx.screen), ...paintList(ctx.uiGui)], view, [20, 20, 20], resolve);
	const file = join(OUT, `stats-${sc.name}-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	win.close();
	flush();
}
