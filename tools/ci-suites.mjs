#!/usr/bin/env node
/*
 * The Node suites of the CI, in shards that run side by side (.github/workflows/ci.yml, job `suites`).
 *
 *   node tools/ci-suites.mjs --shard 2        run the suites of shard 2, one after the other (never two at once: the
 *                                             timing suites -- ai, server-sim, replication, input, zombie-motion --
 *                                             measure against the clock and must not share a core)
 *   node tools/ci-suites.mjs --shard 2 --only body,reset     only those (by name, comma-separated)
 *   node tools/ci-suites.mjs --shard all     every shard in one go (the PC; the CI runs them side by side)
 *   node tools/ci-suites.mjs --check          every `test:*` script of package.json is in exactly one shard (or in
 *                                             OUTSIDE, with the reason): a suite added and not wired fails here
 *   node tools/ci-suites.mjs --list           the shards and what each holds
 *
 * Why shards: the suites are ~20 minutes of work in one job; four jobs make the same work ~6 minutes of waiting. Why a
 * runner and not one workflow step per suite: it does NOT stop at the first failure -- every suite of the shard runs,
 * and one run lists every red suite (with the tail of its output), where one step per suite showed the first and made
 * the next fix wait for the next run. Exit 1 when any suite failed.
 *
 * The seconds below are measured on the CI's runner (a private repo's 2 vCPU); keep the shards about the same length
 * when a suite is added: the slowest shard is the wait.
 */
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** [name, what it holds, seconds on the CI's runner]; `npm run test:<name>` */
export const SHARDS = {
	1: [
		["mcp", "The project MCP server (docs/MCP.md): the protocol, every tool, the walls around it", 6],
		["body", "The body is the server's (Leave/Enter, reconnect, Rebirth, New game, daybreak, the world wipe)", 326],
	],
	2: [
		["reset", "The world ends when everyone is dead (MP-22: a new town on day 1; New game is a new life)", 164],
		[
			"match",
			"Where a survivor plays (fresh-town offer, Play solo's reserved town, TeleportData, matchmaking)",
			66,
		],
		["seed", "One seed, one town everywhere (server = client, sliced = whole, any libm)", 65],
		["life", "World day vs life day, the daybreak wait and the runRev retry (MP-13, MP-20, MP-21)", 2],
		[
			"stats",
			"The Statistics window and the numbers behind it (save v9, the server's counters and their per-minute ceiling, the search, nothing cut; UI-23)",
			12,
		],
	],
	3: [
		[
			"admin",
			"Admin world tools on the server (auth, validation, every op, audit, flood kick, reset body, panel)",
			93,
		],
		[
			"analytics",
			"Analytics (onboarding funnel once and in order, economy balances, no per-kill event, rate cap)",
			64,
		],
		[
			"waves",
			"Night waves end to end (queue -> real spawner -> zombie, the sterile world, the daybreak revive)",
			43,
		],
		[
			"items",
			"Every item row by row (weapons, equipment, usables, recipes, skills, loot, shop; known bugs listed)",
			35,
		],
		["shop", "The shop end to end (shown = charged, bought = unlocked, the economy model's price bands)", 29],
		[
			"rooms",
			"Rooms (a global list, joins across servers, the race for a seat, the start, the match's whitelist, the gathering)",
			10,
		],
		["clock", "Match clock and night waves (one server clock, lossy client, the original headcount)", 23],
		[
			"creatures",
			"The five non-zombies (docs/ENEMIES.md F1: data, wire note 28, surrender, separate credit, the ceilings, the night)",
			4,
		],
		[
			"leaderboard",
			"The global leaderboards (only the server writes, one write a minute, admins out, cached reads, profiles, the window without churn; MON-08)",
			10,
		],
	],
	4: [
		// the timing suites, one after the other
		["ai", "Zombie AI (perception, alert, flanking, pace director, cost)", 27],
		["server-sim", "Server simulation (authority, input abuse, hostile payloads)", 15],
		["replication", "Replication (three clients, one horde; interest, bandwidth and tick cost)", 11],
		[
			"zombie-motion",
			"The horde as drawn (server -> wire -> client -> camera -> pixel; clean link, WAN, Studio frames)",
			12,
		],
		["input", "Input queue (how often the server's queue runs dry with the real sender over a jittery link)", 3],
		["predict", "Client prediction (divergence under latency, loss and reordering)", 7],
		["sim", "Simulation determinism (client prediction must match the server)", 4],
		["net", "Net protocol tests (round-trip, limits, fuzz)", 3],
		["combat", "Authoritative combat (hit validation, rewind, cadence, server-side progress)", 4],
		// the UI
		["contrast", "Colour contrast (WCAG 4,5:1 for text, 3:1 for outlines and bars)", 1],
		["backpack", "The Bag is built once (tab switches and actions create no Instances)", 6],
		["hud", "The HUD console (600 frames without creating an Instance, hotbar = keys 1-5, click = key)", 13],
		["menus", "No menu pauses the world (Bag open, the horde, the clock and the damage go on)", 6],
		["cosmetics", "Cosmetics are drawn (outfits, pets that follow, the wardrobe preview; MON-04)", 2],
		["awareness", "Zombie awareness marks (shape + colour, LEG-03 contrast, never over a survivor, no churn)", 5],
		["light", "Night light map (cost per frame, High looks the same, lightAt agrees, Low never tears, Auto)", 16],
		["flinch", "A struck tree or car stops shaking (every client-side flinch is aged by one clock)", 5],
		["screens", "Menu screens (centred clear of the Roblox buttons; the town flyover pinned behind every menu)", 8],
		["lobby", "Lobby and Survivor screen (UI-10; the town behind them without creating Instances once warm)", 19],
		["settings", "Settings do what they say (audio, HUD size, touch layout, every SCHEMES key, Defaults)", 6],
		["nav", "Menus and strings (open / close / focus without leaks, the pad, lang.ts and the locale CSV)", 7],
		[
			"tables",
			"Tables and forms (row pools without churn, nothing sent while a field is wrong, the scoreboard)",
			6,
		],
		["titles", "Earned titles and the Supporter mark (each trigger once, only titles.ts grants, assisted run)", 4],
		["icons", "Item icon atlas (cell = the Frames drawing, no id = the same Frames, with an id one image)", 3],
		["pool", "Renderer pool (same draw order, a birth or death costs O(1), no ZIndex writes, warm-up)", 7],
		// the world, the save, the sound
		["world", "World on the server (items, doors, building, loot, the outbox and its audiences; F3)", 8],
		["vehicles", "Vehicles (top speeds, handling, riding on the server, the odometer, drawn without churn)", 5],
		["power", "Power and defence (every machine a build, the grid, turrets and lamps on the server)", 6],
		["cache", "The lobby's town goes to the match (sliced generation, zero regeneration, preload plan)", 15],
		["serverlist", "The Servers list (who publishes, the list, the join checks, the MemoryStore quota)", 4],
		["save", "Save v3 (migration from v2, rollback, and every field survives copySaveInto)", 5],
		["footsteps", "Footstep cadence (the walk cycle drives the sound)", 1],
		["audio", "Audio (catalogue, world sounds on the wire, loops that always end, no spam, our SFX banks)", 10],
		["smoothness", "Remote smoothing (an ally is drawn continuously, not in snapshot steps)", 3],
		["chat", "Proximity chat (earshot, presence and the bubble stack)", 1],
		["worldmap", "The maps (the world map window, the HUD minimap, the districts; UI-15), without churn", 4],
		[
			"changelog",
			"The patch notes and the Updates window (UI-16: entries in order, every string in lang.ts, once per update, no leaks)",
			3,
		],
		[
			"rooms-ui",
			"The Rooms window and its client (UI-18: the wire's shapes, the clock, the host's buttons, every refusal, no churn, nothing cut)",
			3,
		],
		[
			"publish",
			"Publishing the place (Assets API, restart servers, the key, deploy.yml), on the fake Open Cloud",
			5,
		],
	],
};

/** the suites `build` runs itself, and why (they need what only that job has) */
export const OUTSIDE = {
	"world-art": "runs in `build` right after the art generator (needs the regenerated art and its drift check)",
	"assets-ci": "runs in `build`: tools/test-assets-ci.mjs reads ci.yml's `build` job",
};

const shardOf = name =>
	Object.entries(SHARDS)
		.filter(([, list]) => list.some(([n]) => n === name))
		.map(([k]) => k);

function check() {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const scripts = Object.keys(pkg.scripts)
		.filter(k => k.startsWith("test:"))
		.map(k => k.slice(5));
	const problems = [];
	for (const name of scripts) {
		const where = shardOf(name);
		const outside = Object.hasOwn(OUTSIDE, name);
		if (where.length === 0 && !outside)
			problems.push(`test:${name} is in no shard (add it to tools/ci-suites.mjs)`);
		if (where.length > 1) problems.push(`test:${name} is in several shards (${where.join(", ")})`);
		if (where.length > 0 && outside) problems.push(`test:${name} is both in a shard and in OUTSIDE`);
	}
	for (const list of Object.values(SHARDS)) {
		for (const [name] of list)
			if (!scripts.includes(name)) problems.push(`shard entry "${name}" has no test:${name} script`);
	}
	for (const name of Object.keys(OUTSIDE))
		if (!scripts.includes(name)) problems.push(`OUTSIDE "${name}" has no test:${name} script`);
	const total = Object.values(SHARDS).flat().length;
	if (problems.length > 0) {
		for (const p of problems) console.log(`::error title=CI suites::${p}`);
		console.log(problems.join("\n"));
		process.exit(1);
	}
	console.log(
		`ci-suites: ${total} suites in ${Object.keys(SHARDS).length} shards + ${Object.keys(OUTSIDE).length} in build; every test:* script is wired`,
	);
}

function list() {
	for (const [k, suites] of Object.entries(SHARDS)) {
		const seconds = suites.reduce((n, [, , s]) => n + s, 0);
		console.log(`shard ${k}: ${suites.length} suites, ~${seconds} s`);
		for (const [name, what, s] of suites) console.log(`  ${name.padEnd(14)} ${String(s).padStart(4)} s  ${what}`);
	}
}

/** runs `npm run test:<name>`; resolves { ok, seconds, tail } (the last lines of its output, for a failure) */
function runSuite(name) {
	return new Promise(done => {
		const t0 = Date.now();
		const child = spawn("npm", ["run", `test:${name}`], { cwd: ROOT, env: process.env, timeout: 12 * 60_000 });
		const tail = [];
		const take = chunk => {
			process.stdout.write(chunk);
			for (const line of chunk.toString().split("\n")) {
				if (line.trim() === "") continue;
				tail.push(line);
				if (tail.length > 40) tail.shift();
			}
		};
		child.stdout.on("data", take);
		child.stderr.on("data", take);
		child.on("error", e => {
			tail.push(String(e));
			done({ ok: false, seconds: (Date.now() - t0) / 1000, tail });
		});
		child.on("close", (code, signal) => {
			if (signal !== null) tail.push(`killed by ${signal} (the suite took longer than 12 minutes)`);
			done({ ok: code === 0, seconds: (Date.now() - t0) / 1000, tail });
		});
	});
}

async function runShard(k, only) {
	const all = k === "all";
	const suites = (all ? Object.values(SHARDS).flat() : (SHARDS[k] ?? [])).filter(
		([name]) => only === undefined || only.includes(name),
	);
	if (!all && SHARDS[k] === undefined) {
		console.log(`::error title=CI suites::there is no shard ${k}`);
		process.exit(1);
	}
	const rows = [];
	for (const [name, what] of suites) {
		console.log(`::group::test:${name} -- ${what}`);
		const r = await runSuite(name);
		console.log("::endgroup::");
		rows.push({ name, what, ...r });
		if (!r.ok) {
			// outside the group, so the failure is readable without opening anything
			console.log(`::error title=test:${name}::failed after ${r.seconds.toFixed(0)} s -- ${what}`);
			console.log(`---- test:${name}: the last lines ----\n${r.tail.join("\n")}\n----`);
		}
	}
	const failed = rows.filter(r => !r.ok);
	const total = rows.reduce((n, r) => n + r.seconds, 0);
	const lines = [
		`### Shard ${k}: ${failed.length === 0 ? "all green" : `${failed.length} FAILED`} (${rows.length} suites, ${total.toFixed(0)} s)`,
		"",
		"| suite | result | seconds |",
		"| --- | --- | ---: |",
		...rows.map(r => `| \`test:${r.name}\` | ${r.ok ? "ok" : "**FAILED**"} | ${r.seconds.toFixed(0)} |`),
	];
	for (const r of failed)
		lines.push(
			"",
			`<details><summary><code>test:${r.name}</code> -- the last lines</summary>`,
			"",
			"```",
			...r.tail,
			"```",
			"",
			"</details>",
		);
	const summary = process.env.GITHUB_STEP_SUMMARY;
	if (summary) appendFileSync(summary, `${lines.join("\n")}\n`);
	console.log(
		`\nshard ${k}: ${rows.length - failed.length}/${rows.length} suites passed in ${total.toFixed(0)} s${failed.length > 0 ? `; FAILED: ${failed.map(r => r.name).join(", ")}` : ""}`,
	);
	process.exit(failed.length === 0 ? 0 : 1);
}

const argv = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
	const value = name => {
		const i = argv.indexOf(name);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	if (argv.includes("--check")) check();
	else if (argv.includes("--list")) list();
	else if (value("--shard") !== undefined) {
		const only = value("--only")?.split(",").filter(Boolean);
		await runShard(value("--shard"), only);
	} else {
		console.log("usage: node tools/ci-suites.mjs --shard <n> [--only a,b] | --check | --list");
		process.exit(2);
	}
}
