#!/usr/bin/env node
/*
 * The lobby's menu (and the columns behind two of its words: `lobby-records`, `lobby-more`), its Achievements and Updates windows (UI-16: `updates`, `updates-end`, `updates-first`), the Shop
 * (Packs, Earn coins), the Wardrobe's Outfits grid (`wardrobe-outfits`, and scrolled to its end) and the Settings window (UI-21: `settings-general`, `settings-graphics`, `settings-touch`) as a
 * player sees them, in PNG: the REAL lobby.ts /
 * shop.ts / widgets.ts / window.ts / plate.ts / skin.ts on the counted fake tree (tools/ui-shim.mjs), with the town
 * flyover behind the menus (client/view/townFlyover.ts), laid out at a screen size (tools/ui-layout.mjs) and painted
 * (tools/ui-raster.mjs) with the real skin textures (design/ui-skin), the town's art and the item-icon atlas
 * (design/world-art) behind their uploaded ids.
 *
 *   node tools/render-menus.mjs --out <dir>                                     # this checkout
 *   PZ_SRC=<another checkout>/src node tools/render-menus.mjs --out <dir>/before # another version, same pictures
 *   node tools/render-menus.mjs --out <dir> --only shop-packs --sizes 1030x560
 *
 * Writes <screen>-<w>x<h>.png for every screen and size: the owner's screenshots (770 x 554, the achievements; 1030 x
 * 560, the shop), 1920 x 1080 and an 844 x 390 phone. The save is the one of those screenshots: 20 coins, best day 1,
 * no boss, Arrival done and three counters on the way (Street Sweeper 17 / 500, Close Quarters 17 / 1,000, Woodpile 2 /
 * 100); `--rich` adds a second, later save (more coins, a pack waiting, more unlocked). The text is the 5 x 7 pixel
 * font of tools/pixel-font.mjs (where a legend sits, not the engine's font). Nothing is checked here: test:screens,
 * test:nav and test:contrast measure the same screens.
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
	console.error("usage: node tools/render-menus.mjs --out <dir> [--only <screen,...>] [--sizes WxH,...] [--rich]");
	process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const ONLY = arg("--only")?.split(",");
const RICH = args.includes("--rich");

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
// the drawings in a drawingBox (the pets, the lobby's survivor) are sized by a UIScale: draw them at their real size
withUIScale(true);
const { SRC, ROOT, require, flush, service, setViewport } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const saveClient = require(join(SRC, "client/systems/saveClient.ts"));
saveClient.requestSave = () => true;
const { showLobby } = require(join(SRC, "client/ui/lobby.ts"));
const { showLogo } = require(join(SRC, "client/ui/logo.ts"));
const { showShop } = require(join(SRC, "client/ui/shop.ts"));
const { showSettings } = require(join(SRC, "client/ui/settings.ts"));
const { showWardrobe } = require(join(SRC, "client/ui/wardrobe.ts"));
const Fly = require(join(SRC, "client/view/townFlyover.ts"));
const { DESIGN } = require(join(SRC, "shared/engine/constants.ts"));
// the Rooms window (UI-18) exists only in the versions that have it: a before / after render of an older checkout skips its screens
let RoomsNet;
let RoomsUI;
try {
	RoomsNet = require(join(SRC, "client/net/roomsClient.ts"));
	RoomsUI = require(join(SRC, "client/ui/rooms.ts"));
} catch {
	RoomsNet = undefined;
	RoomsUI = undefined;
}
// the start of a room's match (MP-34), only in the versions that have it
let MatchStartUI;
try {
	MatchStartUI = require(join(SRC, "client/ui/matchStart.ts"));
} catch {
	MatchStartUI = undefined;
}
flush();

// ---------------------------------------------------------------- the images behind the ids

/** rbxassetid -> PNG file, from the two asset tables the game's ids come from */
const files = new Map();
for (const dir of ["ui-skin", "world-art"]) {
	const table = JSON.parse(readFileSync(join(ROOT, "design", dir, "assets.json"), "utf8"));
	for (const [name, id] of Object.entries(table.ids ?? {})) {
		if (typeof id === "string" && id !== "") files.set(id, join(ROOT, "design", dir, `${name}.png`));
	}
}
// a texture generated but not uploaded yet (no id in the table): the picture draws it from its local PNG all the same,
// under an id of its own, so a change to the art shows before CI uploads it
{
	const WA = require(join(SRC, "client/view/worldArt.ts"));
	const { WORLD_ART } = require(join(SRC, "client/view/worldArtAssets.ts"));
	const ids = {};
	let pending = 0;
	for (const [name, art] of Object.entries(WORLD_ART)) {
		if (art.id !== undefined && art.id !== "") {
			ids[name] = art.id;
			continue;
		}
		const local = `rbxassetid://local-${name}`;
		ids[name] = local;
		files.set(local, join(ROOT, "design", "world-art", `${name}.png`));
		pending++;
	}
	if (pending > 0) WA.overrideWorldArt(ids);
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

// ---------------------------------------------------------------- the save of the owner's screenshots

const ctx = boot.getCtx();
ctx.phase = "lobby";
const save = ctx.save;
const RunService = service("RunService");
function ownerSave() {
	save.money = 20;
	save.bestDay = 1;
	save.day = 1;
	save.bossKills = 0;
	save.achievements.fill(0);
	save.achievements[0] = 1; // Arrival
	save.achievements[12] = 17; // Street Sweeper
	save.achievements[2] = 17; // Close Quarters
	save.achievements[14] = 2; // Woodpile
	save.packsBought.fill(0);
	save.packsOpened.fill(0);
}
function richSave() {
	ownerSave();
	save.money = 1843;
	save.bestDay = 12;
	save.day = 7;
	save.bossKills = 2;
	save.achievements[15] = 1; // First Sunrise
	save.achievements[10] = 1; // Giant Down
	save.achievements[12] = 500; // Street Sweeper, done
	save.achievements[17] = 6; // Deathless
	save.achievements[5] = 40; // Camp Cook
	save.packsBought[3] = 2; // Builder's Basics x2, waiting
}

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
const lobbyStatus = { loading: false, run: "fresh", hosted: false, seed: DESIGN.TOWN_SEED };

const frame = (dt = 1 / 60) => {
	RunService.RenderStepped.Fire(dt);
	flush();
	// the engine reports a loaded image (ImageLabel.IsLoaded) once its texture is in: the pixel wordmark's three layers
	// are in by the time a player looks, so the plain text that stands in for them goes (client/ui/logo.ts); the fake
	// tree never says it on its own, and the preview would show that text behind the red letters
	for (const d of ctx.uiLayer.GetDescendants()) {
		if (d.ClassName === "ImageLabel" && d.IsLoaded !== true) d.IsLoaded = true;
	}
};

/** a button of `root` whose text (its own, or its Label's) is `text` */
function buttonWithText(root, text) {
	return root
		?.GetDescendants()
		.find(
			d =>
				(d.ClassName === "TextButton" && d.Text === text) ||
				(d.ClassName === "TextButton" && d.FindFirstChild("Label")?.Text === text),
		);
}

/**
 * The lobby's entry titled `title` (its place in the column may move: the screens ask by name). Case apart, so the same
 * ask finds the base's plate ("Updates") and the change's word ("UPDATES") when Previews draws both with these tools.
 */
function plateWithTitle(title) {
	return ctx.uiLayer
		.FindFirstChild("Lobby")
		?.GetDescendants()
		.find(
			d =>
				d.ClassName === "TextButton" &&
				/^Nav\d+$/.test(d.Name) &&
				d.FindFirstChild("Title")?.Text.toUpperCase() === title.toUpperCase(),
		);
}

/** the lobby's menu with the column behind its entry `name` up (UI-10); null where this src has no such entry */
function openColumn(name) {
	const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
	flush();
	const entry = ctx.uiLayer
		.FindFirstChild("Lobby")
		?.GetDescendants()
		.find(d => d.ClassName === "TextButton" && d.Name === name);
	if (entry === undefined) {
		lobby.close();
		flush();
		return null;
	}
	entry.Activated.Fire();
	flush();
	return () => lobby.close();
}

/**
 * The rasteriser draws a label on ONE line unless its text has a "\n" (tools/ui-raster.mjs has no word wrap), so a wrapped
 * paragraph would show as a tiny clipped line. For a screen of long texts (the Updates window) give every wrapped label the
 * line breaks the engine's own wrap would make -- the label's laid-out width, its text size at the cap, about 0,52 em a
 * character (0,57 bold), words whole -- and the pixel font then shrinks to the longest line. The breaks are the picture's
 * only: nothing but the Text of a label of a screen that is destroyed right after is written.
 */
function breakWrappedText(root) {
	for (const d of root?.GetDescendants() ?? []) {
		if (d.ClassName !== "TextLabel" || d.TextWrapped !== true || d.Text.includes("\n")) continue;
		const cap = d.FindFirstChildOfClass("UITextSizeConstraint")?.MaxTextSize ?? d.TextSize;
		const bold = /Bold|SemiBold|ExtraBold|Heavy/.test(d.FontFace?.Weight?.Name ?? "");
		const perLine = Math.max(1, Math.floor(d.AbsoluteSize.X / (cap * (bold ? 0.57 : 0.52))));
		const lines = [];
		let line = "";
		for (const word of d.Text.split(" ")) {
			if (line === "") line = word;
			else if (line.length + 1 + word.length <= perLine) line += ` ${word}`;
			else {
				lines.push(line);
				line = word;
			}
		}
		lines.push(line);
		if (lines.length > 1) d.Text = lines.join("\n");
	}
}

const UIS = service("UserInputService");

/**
 * The Settings window over the lobby, on the tab labelled `label`. `opts.ownerSliders`: the four touch sliders where the
 * owner's phone screenshots had them (Stick size 5%, Stick height 0%, Aim pad size 0%, Aim pad height 0%).
 * `opts.onlyWhenTab`: nothing is drawn by a version that has no such tab (the Graphics tab is newer than the
 * baseline's General row). Returns the closer, or null for no picture.
 */
function openSettings(label, opts = {}) {
	const s = ctx.save.settings;
	Object.assign(s, {
		soundEffect: 0.5,
		bgm: 0.5,
		uiSize: 0.5,
		leftSize: 0.5,
		leftPos: 0.5,
		rightSize: 0.5,
		rightPos: 0.5,
	});
	if (opts.ownerSliders === true) Object.assign(s, { leftSize: 0.05, leftPos: 0, rightSize: 0, rightPos: 0 });
	const close = showSettings(
		ctx,
		() => {},
		() => {},
	);
	flush();
	const tabs = ctx.uiLayer
		.FindFirstChild("Settings")
		?.GetDescendants()
		.find(d => d.Name === "Tabs");
	const tab = tabs
		?.GetChildren()
		.find(d => /^Tab\d+$/.test(d.Name) && (d.Text === label || d.FindFirstChild("Label")?.Text === label));
	const closer = () => {
		close();
		flush();
	};
	if (tab === undefined) {
		if (opts.onlyWhenTab === true) {
			closer();
			return null;
		}
		return closer;
	}
	tab.Activated.Fire();
	flush();
	// a Switch flipped in the picture (UI-21: the plate says "Unsaved changes"); a version without that row skips it
	if (opts.toggle !== undefined) {
		ctx.uiLayer
			.FindFirstChild("Settings")
			?.GetDescendants()
			.find(d => d.Name === opts.toggle && d.ClassName === "TextButton")
			?.Activated.Fire();
		flush();
	}
	return closer;
}

/** the screens: how each one is opened over the lobby's town, and how it is closed */
const SCREENS = [
	{
		// Settings (UI-07 / UI-21): General's audio and interface rows
		name: "settings-general",
		open: () => openSettings("General", { toggle: "Minimap" }),
	},
	{
		// the Graphics tab (UI-21); a version without it draws nothing
		name: "settings-graphics",
		open: () => openSettings("Graphics", { onlyWhenTab: true }),
	},
	{
		// the touch controls on a touch device, the sliders where the owner's screenshots had them
		name: "settings-touch",
		touch: true,
		wrapText: true,
		wrapRoot: "Settings",
		open: () => openSettings("Touch controls", { ownerSliders: true }),
	},
	{
		name: "achievements",
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			plateWithTitle("Achievements")?.Activated.Fire();
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Achievements")?.Destroy();
				lobby.close();
			};
		},
	},
	{
		// the same window scrolled to the end of its list: the not-started rows, their pictures in grey
		name: "achievements-end",
		scrollEnd: true,
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			plateWithTitle("Achievements")?.Activated.Fire();
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Achievements")?.Destroy();
				lobby.close();
			};
		},
	},
	{
		// the loading screen (UI-17): the title with its bar and the line saying what the game is waiting for, 60% in
		name: "loading",
		open: () => {
			const timers = [];
			const realDelay = globalThis.task.delay;
			globalThis.task.delay = (s, fn) => {
				timers.push(fn);
			};
			showLogo(
				ctx.uiLayer,
				() => {},
				() => ({ fraction: 0.62, label: "Building the town", done: false }),
			);
			flush();
			// the bar's own ticks (task.delay does not run in the fake tree): enough of them for it to catch up
			// the game's clock goes on between them (8 s in all: the bar is paced by it)
			for (let i = 0; i < 40; i++) {
				ui.setClock(ui.getClock() + 0.2);
				for (const fn of timers.splice(0)) fn();
			}
			globalThis.task.delay = realDelay;
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Logo")?.Destroy();
				loadingGui()?.Destroy();
			};
		},
		// the simple loading screen (2026-12-28) has a ScreenGui of its own, over the menus'
		extra: () => loadingGui(),
	},
	{
		// the lobby's menu itself (UI-10): the name, START and the column of words over the town, with what is new marked
		name: "lobby",
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			return () => lobby.close();
		},
	},
	// the columns behind two of its words, swapped in place
	{ name: "lobby-records", open: () => openColumn("Records") },
	{ name: "lobby-more", open: () => openColumn("More") },
	{
		// MP-30 on a hosted public lobby (the meeting point): the whole game's players over the name, the lobby's seats
		// as the place's Max Players says (50 here), not a town's six bodies
		name: "lobby-public",
		open: () => {
			const Workspace = service("Workspace");
			Workspace.SetAttribute("pz_server_kind", "public");
			for (const [name, n] of [
				["pz_players_total", 46],
				["pz_players_lobby", 12],
				["pz_players_public", 26],
				["pz_players_private", 8],
			])
				Workspace.SetAttribute(name, n);
			service("Players").MaxPlayers = 50;
			const lobby = showLobby(ctx, lobbyHandlers, { ...lobbyStatus, hosted: true }, "menu");
			flush();
			return () => {
				lobby.close();
				for (const name of ["pz_players_total", "pz_players_lobby", "pz_players_public", "pz_players_private"])
					Workspace.SetAttribute(name, undefined);
				Workspace.SetAttribute("pz_server_kind", undefined);
			};
		},
	},
	{
		// the Updates window (UI-16): the lobby's Updates plate opens the patch notes, the newest entry chosen
		name: "updates",
		wrapText: true,
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			plateWithTitle("Updates")?.Activated.Fire();
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Updates")?.Destroy();
				lobby.close();
			};
		},
	},
	{
		// the same window scrolled to the end of its notes: the last sections, "Behind the scenes" among them
		name: "updates-end",
		wrapText: true,
		scrollEnd: true,
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			plateWithTitle("Updates")?.Activated.Fire();
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Updates")?.Destroy();
				lobby.close();
			};
		},
	},
	{
		// the first update's notes, chosen from the rail
		name: "updates-first",
		wrapText: true,
		open: () => {
			const lobby = showLobby(ctx, lobbyHandlers, lobbyStatus, "menu");
			flush();
			plateWithTitle("Updates")?.Activated.Fire();
			flush();
			const rows = ctx.uiLayer
				.FindFirstChild("Updates")
				?.GetDescendants()
				.filter(d => /^Update\d+$/.test(d.Name));
			rows?.[rows.length - 1]?.Activated.Fire();
			flush();
			return () => {
				ctx.uiLayer.FindFirstChild("Updates")?.Destroy();
				lobby.close();
			};
		},
	},
	{
		name: "shop-packs",
		open: () => {
			ctx.phase = "shop";
			const close = showShop(
				ctx,
				() => {},
				() => {},
			);
			flush();
			return close;
		},
	},
	{
		name: "shop-earn",
		open: () => {
			ctx.phase = "shop";
			const close = showShop(
				ctx,
				() => {},
				() => {},
			);
			flush();
			buttonWithText(ctx.uiLayer.FindFirstChild("Shop"), "Earn coins")?.Activated.Fire();
			flush();
			return close;
		},
	},
	{
		// the Wardrobe on its Outfits tab: every outfit on sale, the grid inside the window (UI-07)
		name: "wardrobe-outfits",
		wrapText: true,
		wrapRoot: "Wardrobe",
		open: () => {
			const close = showWardrobe(ctx, { onBack: () => {}, onEquip: () => {}, onUnequip: () => {} });
			flush();
			return () => {
				if (typeof close === "function") close();
				ctx.uiLayer.FindFirstChild("Wardrobe")?.Destroy();
			};
		},
	},
	{
		// the same grid scrolled to its end: the last outfits, reachable by a finger
		name: "wardrobe-outfits-end",
		scrollEnd: true,
		wrapText: true,
		wrapRoot: "Wardrobe",
		open: () => {
			const close = showWardrobe(ctx, { onBack: () => {}, onEquip: () => {}, onUnequip: () => {} });
			flush();
			return () => {
				if (typeof close === "function") close();
				ctx.uiLayer.FindFirstChild("Wardrobe")?.Destroy();
			};
		},
	},
	{
		// the Wardrobe on its Titles tab (MON-05): the ladder of rows from common up, every one earned by playing
		name: "wardrobe-titles",
		wrapText: true,
		wrapRoot: "Wardrobe",
		open: () => {
			const close = showWardrobe(ctx, { onBack: () => {}, onEquip: () => {}, onUnequip: () => {} });
			flush();
			buttonWithText(ctx.uiLayer.FindFirstChild("Wardrobe"), "Titles")?.Activated.Fire();
			flush();
			return () => {
				if (typeof close === "function") close();
				ctx.uiLayer.FindFirstChild("Wardrobe")?.Destroy();
			};
		},
	},
	{
		// the same list scrolled to its end: the legendary titles, reachable by a finger
		name: "wardrobe-titles-end",
		scrollEnd: true,
		wrapText: true,
		wrapRoot: "Wardrobe",
		open: () => {
			const close = showWardrobe(ctx, { onBack: () => {}, onEquip: () => {}, onUnequip: () => {} });
			flush();
			buttonWithText(ctx.uiLayer.FindFirstChild("Wardrobe"), "Titles")?.Activated.Fire();
			flush();
			return () => {
				if (typeof close === "function") close();
				ctx.uiLayer.FindFirstChild("Wardrobe")?.Destroy();
			};
		},
	},
];

// ---------------------------------------------------------------- the Rooms window (UI-18), over a fake server

const roomsHeard = new Set();
/** the lobby of a hosted public server (the meeting point), the Rooms window open, and a fake server to talk to: `say` is what it sends */
function openRooms(setup) {
	const Workspace = service("Workspace");
	Workspace.SetAttribute("pz_server_kind", "public");
	// MP-30: no count of the game's players unless a screen sets one (rooms-browse does)
	for (const name of ["pz_players_total", "pz_players_lobby", "pz_players_public", "pz_players_private"])
		Workspace.SetAttribute(name, undefined);
	const lobby = showLobby(ctx, lobbyHandlers, { ...lobbyStatus, hosted: true }, "menu");
	flush();
	roomsHeard.clear();
	RoomsNet.useRoomsPort({
		send: () => {},
		listen: fn => {
			roomsHeard.add(fn);
			return () => roomsHeard.delete(fn);
		},
	});
	const say = raw => {
		for (const h of [...roomsHeard]) h(raw);
		flush();
	};
	// before 16 Dec 2026 the menu had a Rooms plate; now the Survivor screen's Rooms button opens the same window
	plateWithTitle("Rooms")?.Activated.Fire();
	flush();
	setup(say, RoomsUI.showRooms(ctx));
	return () => {
		RoomsUI.showRooms(ctx).close();
		lobby.close();
		RoomsNet.useRoomsPort(undefined);
		Workspace.SetAttribute("pz_server_kind", undefined);
	};
}
const demoRooms = [
	{ id: "RMAB0001", hostName: "Brackenmere", kind: "public", n: 3, max: 8, left: 74 },
	{ id: "RMAB0002", hostName: "Ploverstead", kind: "friends", n: 1, max: 4, left: 205 },
	{ id: "RMAB0003", hostName: "Wrenvale", kind: "public", n: 6, max: 6, left: 12 },
	{ id: "RMAB0004", hostName: "Marlowe", kind: "public", n: 2, max: 8, left: 118 },
	{ id: "RMAB0005", hostName: "Hollowby", kind: "public", n: 5, max: 8, left: 41 },
];
const crew = ["Marlowe", "Wrenvale", "Hollowby", "Ploverstead", "Dunmere", "Tester", "Ashby", "Quill"];
/** a room of `n` survivors, the host first (me, or somebody else) */
function demoView(n, asHost, over = {}) {
	const members = [];
	for (let i = 0; i < n; i++) {
		const you = asHost ? i === 0 : i === n - 1;
		members.push({ slot: i + 1, name: you ? "Tester" : crew[i], host: i === 0, you });
	}
	return {
		id: "RMAB0001",
		code: "K7MQ2X",
		kind: "friends",
		state: "open",
		max: 8,
		members,
		left: 64,
		askSolo: false,
		host: asHost,
		...over,
	};
}
if (MatchStartUI !== undefined) {
	// what a survivor arriving from a room sees instead of the title screen: the wait, then the countdown
	const card = (state, left) => () => {
		const view = MatchStartUI.showMatchStart(ctx);
		view.show(state, left);
		flush();
		return () => view.destroy();
	};
	SCREENS.push(
		{ name: "match-waiting", open: card({ phase: "wait", ready: 2, members: 3, at: 0 }, 32) },
		{ name: "match-countdown", open: card({ phase: "count", ready: 3, members: 3, at: 0 }, 5) },
	);
}

if (RoomsUI !== undefined) {
	SCREENS.push(
		{
			// the list of open rooms, one chosen, the create form as it opens
			name: "rooms-browse",
			wrapRoot: "Rooms",
			wrapText: true,
			open: () =>
				openRooms((say, win) => {
					// MP-30: the whole game's players, as the lobby's server writes them (a version without it ignores them)
					for (const [name, n] of [
						["pz_players_total", 46],
						["pz_players_lobby", 12],
						["pz_players_public", 26],
						["pz_players_private", 8],
					])
						service("Workspace").SetAttribute(name, n);
					say({ k: "list", rooms: demoRooms });
					win.rooms.select("RMAB0001");
					flush();
				}),
		},
		{
			// the form filled in (friends, four seats, five minutes) and a code typed wrong
			name: "rooms-create",
			wrapRoot: "Rooms",
			wrapText: true,
			open: () =>
				openRooms((say, win) => {
					say({ k: "list", rooms: demoRooms });
					const root = ctx.uiLayer.FindFirstChild("Rooms");
					const tab = (bar, i) =>
						root
							.GetDescendants()
							.find(d => d.Name === bar)
							?.FindFirstChild(`Tab${i}`);
					tab("CreateKind", 1).Activated.Fire();
					tab("CreateSize", 3).Activated.Fire();
					tab("CreateWait", 4).Activated.Fire();
					root
						.GetDescendants()
						.find(d => d.Name === "CodeField")
						.FindFirstChild("Box").Text = "k7m";
					flush();
					root.GetDescendants()
						.find(d => d.Name === "JoinCode")
						.Activated.Fire();
					flush();
					void win;
				}),
		},
		{
			// the host's waiting room: a friends room with five in it, the code, a survivor chosen to Kick
			name: "rooms-waiting",
			wrapRoot: "Rooms",
			wrapText: true,
			open: () =>
				openRooms((say, win) => {
					say({ k: "room", room: demoView(5, true) });
					win.members.select("3");
					flush();
				}),
		},
		{
			// the clock ran out with only the host in: "start solo?" with its own clock
			name: "rooms-solo",
			wrapRoot: "Rooms",
			wrapText: true,
			open: () =>
				openRooms(say => {
					say({ k: "room", room: demoView(1, true, { askSolo: true, left: 11, code: "", kind: "public" }) });
				}),
		},
		{
			// the trip failed: the reason in words, the red edge, the room still there
			name: "rooms-failed",
			wrapRoot: "Rooms",
			wrapText: true,
			open: () =>
				openRooms(say => {
					say({ k: "room", room: demoView(4, false, { left: 0, state: "started", code: "" }) });
					say({ k: "go", s: "failed", why: "reserve" });
				}),
		},
	);
}

/** the simple loading screen's ScreenGui, when this checkout draws one (client/ui/loadingSimple.ts) */
function loadingGui() {
	return service("Players").LocalPlayer.FindFirstChildOfClass("PlayerGui")?.FindFirstChild("LoadingScreen");
}

const SIZES = (arg("--sizes") ?? "770x554,1030x560,1920x1080,844x390").split(",").map(s => {
	const [w, h] = s.split("x").map(Number);
	// the Roblox bar: 58 px with its buttons over the left 160 px on a desktop, 36 px on a phone (test:screens' cases)
	return w <= 900 && h <= 400 ? [w, h, 36, 104] : [w, h, 58, 160];
});

// the town behind the menus, pinned where main.client.ts pins it, and gliding a little so the shot shows a street
Fly.pinFlyover(ctx.backdropLayer, DESIGN.TOWN_SEED);
flush();
for (let i = 0; i < 240; i++) frame(1 / 30);

for (const rich of RICH ? [false, true] : [false]) {
	for (const sc of SCREENS) {
		if (ONLY !== undefined && !ONLY.includes(sc.name)) continue;
		for (const [w, h, bar, buttons] of SIZES) {
			if (rich) richSave();
			else ownerSave();
			setViewport(w, h, bar, buttons);
			ctx.phase = "lobby";
			// a screen of the touch controls is seen by a player with a touch screen and no mouse
			UIS.TouchEnabled = sc.touch === true;
			UIS.MouseEnabled = sc.touch !== true;
			const close = sc.open();
			if (close === null) continue;
			for (let i = 0; i < 3; i++) {
				frame();
				layoutGame(ui, ctx, 3);
			}
			if (sc.wrapText === true) breakWrappedText(ctx.uiLayer.FindFirstChild(sc.wrapRoot ?? "Updates"));
			// a list scrolled to its end (the achievements' not-started rows), when the screen asks for it
			if (sc.scrollEnd === true) {
				for (const d of ctx.uiLayer.GetDescendants()) {
					if (d.ClassName !== "ScrollingFrame" || d.AbsoluteCanvasSize === undefined) continue;
					const end = Math.max(0, d.AbsoluteCanvasSize.Y - d.AbsoluteSize.Y);
					if (end > 0) d.CanvasPosition = new Vector2(0, end);
				}
				layoutGame(ui, ctx, 3);
			}
			const view = { x: 0, y: 0, w, h };
			const over = sc.extra?.();
			if (over !== undefined) layoutGame(ui, { screen: ctx.screen, hudGui: ctx.hudGui, uiGui: over }, 3);
			const list = [...paintList(ctx.screen), ...paintList(ctx.uiGui), ...(over ? paintList(over) : [])];
			const img = rasterPaint(list, view, [20, 20, 20], resolve);
			const file = join(OUT, `${sc.name}${rich ? "-rich" : ""}-${w}x${h}.png`);
			writeFileSync(file, encodePNG(img, true));
			console.log(file);
			close?.();
			flush();
		}
	}
}
UIS.TouchEnabled = false;
UIS.MouseEnabled = true;
