#!/usr/bin/env node
/*
 * The Leaderboard window and a survivor's profile (client/ui/leaderboard.ts, DESIGN_RULES MON-08) as the developer sees
 * them, in PNG: the REAL window on the counted fake tree (tools/ui-shim.mjs), the server's answers faked at the wire
 * (client/net/boardNet.ts `setBoardRequester`), laid out at a screen size (tools/ui-layout.mjs) and painted
 * (tools/ui-raster.mjs). Nothing is checked here: tools/test-leaderboard.mjs measures the same screens.
 *
 *   node tools/render-leaderboard.mjs --out <dir>                                    # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-leaderboard.mjs --out <dir>/before
 *
 * Writes leaderboard-<screen>-<w>x<h>.png: `window` (the Best day board, the player 7th, their line and Refresh) and
 * `profile` (a survivor's card over it: place on each board, the numbers, the title and the outfit and pet drawn by
 * the wardrobe's preview), at 1365 x 567 (a wide PC window) and 844 x 390 (a phone under the Roblox bar, on touch).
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
	console.error("usage: node tools/render-leaderboard.mjs --out <dir>");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
// the drawings in a drawingBox (the profile's survivor and pet) are sized by a UIScale: draw them at their real size
withUIScale(true);
const { SRC, ROOT, require, flush, service, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const NET = require(join(SRC, "shared/net/boardNet.ts"));
const BoardNet = require(join(SRC, "client/net/boardNet.ts"));
const W = require(join(SRC, "client/ui/leaderboard.ts"));
const { COSTUMES } = require(join(SRC, "shared/data/shop.ts"));

// ---- the images behind the ids (the window's skin, the town's art): rbxassetid -> PNG, as tools/render-menus.mjs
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
const ME = service("Players").LocalPlayer.UserId;
const equipOf = name => COSTUMES.find(c => c.name === name)?.equipId ?? -1;

// ---- the fixture: 100 survivors per board, the player 7th on Best day
const NAMES = [
	"Marta",
	"Joao",
	"Ana",
	"Lucas",
	"Bia",
	"Rafael",
	"Duda",
	"Caio",
	"Nina",
	"Teo",
	"Lia",
	"Davi",
	"Maya",
	"Gabi",
	"Enzo",
	"Alice",
	"Pedro",
	"Clara",
	"Igor",
	"Sofia",
];
const valueAt = (board, i) => {
	// a believable curve with a few ties, best first
	const top = { bestDay: 64, level: 180, bosses: 41 }[board];
	const floor = { bestDay: 2, level: 12, bosses: 1 }[board];
	return Math.max(floor, Math.round(top * Math.pow(1 - i / 112, 1.7)));
};
const nameAt = i => `${NAMES[i % NAMES.length]}${i < NAMES.length ? "" : String(100 + i)}`;
const ROWS = {};
for (const board of NET.BOARD_IDS) {
	ROWS[board] = [];
	let rank = 1;
	for (let i = 0; i < 100; i++) {
		const value = valueAt(board, i);
		if (i > 0 && value !== ROWS[board][i - 1].value) rank = i + 1;
		const userId = i === 6 && board === "bestDay" ? ME : 5000 + i * 3;
		ROWS[board].push({ rank, userId, name: i === 6 && board === "bestDay" ? "You" : nameAt(i), value });
	}
}
const answer = req =>
	req.kind === "top"
		? {
				ok: true,
				board: req.board,
				rows: ROWS[req.board],
				age: 42,
				mine: valueAt("bestDay", 6),
				standing: "listed",
			}
		: {
				ok: true,
				profile: {
					userId: req.userId,
					name: "Marta",
					user: "marta_z",
					ranks: [1, 4, 0],
					bestDay: 64,
					level: 131,
					bosses: 17,
					kills: 4212,
					title: 1,
					outfit: equipOf("Santa"),
					pet: equipOf("Eagle"),
					seen: 3 * 3600,
				},
			};
BoardNet.setBoardRequester(req => NET.readBoardResponse(JSON.parse(JSON.stringify(answer(req)))));

const UIS = service("UserInputService");
const SIZES = [
	[1365, 567, 0, false],
	[844, 390, 36, true],
];
const SCREENS = [
	{ name: "window", profile: false },
	{ name: "profile", profile: true },
];
for (const sc of SCREENS) {
	for (const [w, h, bar, touch] of SIZES) {
		UIS.TouchEnabled = touch;
		UIS.MouseEnabled = !touch;
		UIS.GetLastInputType = () => (touch ? Enum.UserInputType.Touch : Enum.UserInputType.MouseMovement);
		setViewport(w, h, bar);
		const win = W.showLeaderboard(ctx);
		flush();
		if (sc.profile) {
			win.openProfile(ROWS.bestDay[0].userId, ROWS.bestDay[0].name);
			flush();
		}
		for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
		const view = { x: 0, y: 0, w, h };
		const img = rasterPaint([...paintList(ctx.screen), ...paintList(ctx.uiGui)], view, [20, 20, 20], resolve);
		const file = join(OUT, `leaderboard-${sc.name}-${w}x${h}.png`);
		writeFileSync(file, encodePNG(img, true));
		console.log(file);
		win.close();
		flush();
	}
}
