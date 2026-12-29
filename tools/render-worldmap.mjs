#!/usr/bin/env node
/*
 * The full-screen world map (client/ui/worldMap.ts, DESIGN_RULES UI-15) and the HUD's minimap (client/ui/hudNav.ts) as a
 * player sees them, in PNG: the REAL screen and widgets on the counted fake tree (tools/ui-shim.mjs), laid out at a screen
 * size (tools/ui-layout.mjs) and painted (tools/ui-raster.mjs) -- over the town of a seed, with the survivor in the street,
 * two allies and the camp. The text is the 5 x 7 pixel font of tools/pixel-font.mjs (where a label sits, not the engine's font).
 *
 *   node tools/render-worldmap.mjs --out <dir>                      # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-worldmap.mjs --out <dir>/before
 *   node tools/render-worldmap.mjs --out <dir> --seed 7331 --sizes 1920x1080,844x390
 *   node tools/render-worldmap.mjs --out <dir> --at 42000,12000     # the survivor far out in the city (MP-33)
 *
 * Writes, for each size, the states of the map the way a player reaches them -- through the same buttons and the same
 * touches the tests drive (the map has one zoom, 2x: owner, 2026-12-16):
 *   worldmap-open-<w>x<h>.png      as it opens: 2x on the survivor
 *   worldmap-drag-<w>x<h>.png      dragged by a finger (or the mouse) to the next streets over
 *   worldmap-legend-<w>x<h>.png    centred again, the legend open
 * and minimap-<w>x<h>.png. A size narrower than 1000 px is a phone: touch (no trees, no shadows) and the legend folded.
 * Nothing is checked here: test:worldmap measures the same pictures.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, paintList, withUIScale } from "./ui-layout.mjs";
import { rasterPaint } from "./ui-raster.mjs";
import { decodePNG, encodePNG } from "./png-lite.mjs";

const args = process.argv.slice(2);
const arg = name => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : undefined;
};
const OUT = arg("--out");
if (OUT === undefined) {
	console.error("usage: node tools/render-worldmap.mjs --out <dir> [--seed N] [--sizes WxH,...]");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const SEED = Number(arg("--seed") ?? 7331);
/** --theme christmas|normal: the season the maps are drawn in (default: the game's own, MAP_THEME) */
const THEME_ARG = arg("--theme");

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
withUIScale(true);
const { SRC, ROOT, require, flush, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const { showWorldMap } = require(join(SRC, "client/ui/worldMap.ts"));
const { HudNav } = require(join(SRC, "client/ui/hudNav.ts"));
flush();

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

if (THEME_ARG !== undefined) require(join(SRC, "shared/data/theme.ts")).setMapTheme(THEME_ARG);
const ctx = boot.getCtx();
ctx.phase = "playing";
const world = generateTown(SEED);
// the survivor stands on the avenues' crossing (downtown), two allies a street or two away
const av = world.roads.filter(r => r.avenue);
const vx = av.find(r => r.vertical);
const hy = av.find(r => !r.vertical);
const AT = arg("--at")?.split(",").map(Number);
const px = AT?.[0] ?? vx.x + vx.w / 2;
const py = AT?.[1] ?? hy.y + hy.h / 2;
// the city round the survivor, as walking there lays it (the game does it every frame)
if (AT !== undefined && world.sprawl !== undefined) {
	const SP = require(join(SRC, "shared/game/sprawl.ts"));
	SP.growArea(world, px - 3000, py - 3000, px + 3000, py + 3000);
}
// three friends: one close by, one at the minimap's corner (past the interest ring, ~1,650 u) and one across town
const ALLIES = [
	[px + 600, py - 420],
	[px + 1300, py + 1100],
	[px - 5200, py + 3300],
];
let feedAllies = ALLIES;
// the minimap reads its friends off the net client: the bodies a snapshot carries (inside the interest ring) and, on a
// checkout that has them (MP-32), the pins of every friend
{
	const net = require(join(SRC, "client/net/netClient.ts"));
	const { INTEREST_EXIT } = require(join(SRC, "shared/net/mpConfig.ts"));
	const view = ([x, y], slot) => ({ userId: slot, slot, displayName: "Ally", x, y });
	const near = ALLIES.filter(([x, y]) => Math.hypot(x - px, y - py) <= INTEREST_EXIT);
	net.netActive = () => true;
	net.remotePlayers = () => near.map((a, i) => view(a, i + 1));
	// before MP-32 the maps had only the bodies inside the ring
	feedAllies = typeof net.allyMarks === "function" ? ALLIES : near;
	net.allyMarks = () => ALLIES.map(([x, y], i) => ({ slot: i + 1, x, y, near: near.includes(ALLIES[i]) }));
}
const feed = {
	player: () => [px, py],
	allies: () => feedAllies,
	camp: () => [px + 700, py + 500],
};

const SIZES = (arg("--sizes") ?? "1920x1080,844x390").split(",");
const UIS = ui.service("UserInputService");
const press = name =>
	ctx.uiGui
		.GetDescendants()
		.find(d => d.Name === name)
		?.Activated.Fire();
const shoot = (w, h, name) => {
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const img = rasterPaint(
		[...paintList(ctx.screen), ...paintList(ctx.uiGui)],
		{ x: 0, y: 0, w, h },
		[20, 20, 20],
		resolve,
	);
	const file = join(OUT, `${name}-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
};
for (const sz of SIZES) {
	const [w, h] = sz.split("x").map(Number);
	const phone = w < 1000;
	UIS.TouchEnabled = phone;
	UIS.MouseEnabled = !phone;
	setViewport(w, h, phone ? 36 : 58, phone ? 104 : 160);
	// ---- the full-screen map: as it opens, then dragged, then centred with the legend
	const close = showWorldMap(ctx, world, feed);
	flush();
	const find = n => ctx.uiGui.GetDescendants().find(d => d.Name === n);
	// the city's blocks come in over the first frames
	for (let i = 0; i < 400; i++) ui.service("RunService").RenderStepped.Fire(0.03);
	shoot(w, h, "worldmap-open");
	// one drag of a finger (a touch) or the mouse: the town goes up and to the left, the next district over into view
	const surface = find("Surface");
	const t = {
		UserInputType: phone ? Enum.UserInputType.Touch : Enum.UserInputType.MouseButton1,
		KeyCode: Enum.KeyCode.Unknown,
		Position: new Vector3(w * 0.7, h * 0.7, 0),
	};
	surface.InputBegan.Fire(t);
	for (let i = 1; i <= 6; i++) {
		const m = phone
			? t
			: { UserInputType: Enum.UserInputType.MouseMovement, KeyCode: Enum.KeyCode.Unknown, Position: t.Position };
		m.Position = new Vector3(w * (0.7 - 0.07 * i), h * (0.7 - 0.06 * i), 0);
		UIS.InputChanged.Fire(m, false);
	}
	UIS.InputEnded.Fire(t, false);
	shoot(w, h, "worldmap-drag");
	press("Center");
	// the legend folded on a phone: this shot opens it
	const legend = find("Legend");
	if (!legend.Visible) press("LegendButton");
	shoot(w, h, "worldmap-legend");
	// leave the screen as a first opening finds it (it remembers its legend for the session)
	if (legend.Visible === phone) press("LegendButton");
	close();
	flush();
	// ---- the minimap in the HUD corner, with nothing in hand (the setting) and then with the survivor over a camp
	const nav = new HudNav(ctx.hudLayer, k => k, 1);
	flush();
	const save = ctx.save;
	save.settings.minimap = true;
	save.equipHand = -1;
	nav.update(world, px, py, save, 100);
	flush();
	for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
	const img = rasterPaint(
		[...paintList(ctx.screen), ...paintList(ctx.hudGui)],
		{ x: 0, y: 0, w, h },
		[20, 20, 20],
		resolve,
	);
	const file = join(OUT, `minimap-${w}x${h}.png`);
	writeFileSync(file, encodePNG(img, true));
	console.log(file);
	ctx.hudLayer.ClearAllChildren();
	flush();
}
