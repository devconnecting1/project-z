#!/usr/bin/env node
/*
 * The set of pictures the previews are made of: the town, the menus, the HUD, the death screens and the wellbeing
 * moments, each drawn by the game's REAL code under Node (the render tools beside this file), into one folder.
 *
 *   node tools/render-previews.mjs --out <dir>                    # this checkout
 *   node tools/render-previews.mjs --out <dir> --src <dir>/src    # another checkout's src (the "before"): PZ_SRC
 *   node tools/render-previews.mjs --out <dir> --only map,hotbar  # some of them
 *
 * One tool failing never stops the others (a preview informs, it does not gate): the failure is printed as a warning
 * and the set goes on. Exit 0 unless nothing at all was drawn. Used by .github/workflows/previews.yml, which renders
 * the base and the change and hands both folders to tools/preview-report.mjs.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const value = name => {
	const i = argv.indexOf(name);
	return i >= 0 ? argv[i + 1] : undefined;
};
const OUT = value("--out");
if (OUT === undefined) {
	console.error("usage: node tools/render-previews.mjs --out <dir> [--src <dir>/src] [--only a,b]");
	process.exit(2);
}
const SRC = value("--src");
const ONLY = value("--only")?.split(",");

/** [name, tool, its arguments after --out <dir>/<name>]: the screenshots the owner would have taken in Studio */
const SET = [
	["map", "render-map.mjs", ["--preset", "all"]],
	["menus", "render-menus.mjs", ["--sizes", "1030x560,844x390"]],
	["hotbar", "render-hotbar.mjs", []],
	["gameover", "render-gameover.mjs", []],
	// the boss bar (UI-24): the HUD's big bar and the thin one over the boss, over the town the game draws
	["bossbar", "render-bossbar.mjs", []],
	// the Giant's bar through ten shots and the quiet after them (IA-12)
	["bossheal", "render-bossheal.mjs", []],
	// the arrows to the friends off the screen (MP-32), round the HUD, over the town
	["arrows", "render-arrows.mjs", []],
	// the level under each zombie and a hurt one's health (IA-11), over a street with a horde
	["enemytags", "render-enemytags.mjs", []],
	["wellbeing", "render-wellbeing.mjs", []],
	["ground-items", "render-ground-items.mjs", []],
	["worldmap", "render-worldmap.mjs", ["--sizes", "1920x1080,844x390"]],
	// the map against the town it maps: the game's own picture and the map's, side by side (docs/DESIGN_RULES.md UI-15)
	["map-fidelity", "compare-worldmap.mjs", []],
];

const env = { ...process.env, ...(SRC !== undefined ? { PZ_SRC: resolve(SRC) } : {}) };
let drawn = 0;
for (const [name, tool, args] of SET) {
	if (ONLY !== undefined && !ONLY.includes(name)) continue;
	const dir = join(OUT, name);
	mkdirSync(dir, { recursive: true });
	const t0 = Date.now();
	const r = spawnSync(process.execPath, [join(TOOLS, tool), "--out", dir, ...args], {
		env,
		encoding: "utf8",
		timeout: 5 * 60_000,
	});
	const count = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".png")).length : 0;
	const secs = ((Date.now() - t0) / 1000).toFixed(0);
	if (r.status === 0 && count > 0) {
		console.log(`render-previews: ${name}: ${count} pictures in ${secs} s`);
		drawn += count;
	} else {
		const why = (r.stderr || r.stdout || r.error?.message || "").trim().split("\n").slice(-3).join(" | ");
		console.log(
			`::warning title=render ${name}::${tool} drew ${count} pictures (exit ${r.status}) ${why.slice(0, 300)}`,
		);
	}
}
console.log(`render-previews: ${drawn} pictures in ${OUT}`);
process.exit(drawn > 0 ? 0 : 1);
