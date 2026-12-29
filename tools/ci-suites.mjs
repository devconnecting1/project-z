/*
 * The Node suites of the CI, in shards that run side by side (.github/workflows/ci.yml, job `suites`).
 *
 *   node tools/ci-suites.mjs --shard 2        run the suites of shard 2: several at once (one per core but one), then the
 *                                             ones marked `alone` (their checks compare wall-clock times: ai,
 *                                             server-sim, replication, input, zombie-motion, world, power, save) one by
 *                                             one with nothing else running
 *   node tools/ci-suites.mjs --shard 2 --only body,reset     only those (by name, comma-separated)
 *   node tools/ci-suites.mjs --shard all     every shard in one go (the PC; the CI runs them side by side)
 *   node tools/ci-suites.mjs --check          every `test:*` script of package.json is wired exactly once (a suite
 *                                             split in parts: every part, once), or is in OUTSIDE with the reason
 *   node tools/ci-suites.mjs --list           the shards and what each holds
 *
 * Why shards: the suites are ~20 minutes of work in one job; three jobs, each running several suites at once, make the
 * same work ~3 minutes of waiting. A suite that is long on its own (body) is cut in parts: PZ_SUITE_PART="k/n" runs
 * every n-th section of its file, so the parts together run every section once. Why a runner and not one workflow step
 * per suite: it does NOT stop at the first failure -- every suite of the shard runs, and one run lists every red suite
 * (with the tail of its output), where one step per suite showed the first and made the next fix wait for the next
 * run. Exit 1 when any suite failed.
 *
 * The seconds below are measured on the CI's runner; keep the shards about the same length when a suite is added: the
 * slowest shard is the wait.
 */
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * [name, what it holds, seconds on the CI's runner, options]; `npm run test:<name>`. Options: `part: "k/n"` runs that part
 * of the suite only (PZ_SUITE_PART); `alone: true` runs it with no other suite on the machine (it times itself).
 */
export const SHARDS = {
	1: [
		[
			"body",
			"The body is the server's (Leave/Enter, reconnect, Rebirth, New game, daybreak, the world wipe)",
			90,
			{ part: "1/4" },
		],
		["reset", "The world ends when everyone is dead (MP-22: a new town on day 1; New game is a new life)", 165],
		["world-art", "The town's pixel art (no id = the flat town, textures, no churn, LEG-03, the render tools)", 85],
		[
			"analytics",
			"Analytics (onboarding funnel once and in order, economy balances, no per-kill event, rate cap)",
			43,
		],
		["lobby", "Lobby and Survivor screen (UI-10; the town behind them without creating Instances once warm)", 39],
		[
			"waves",
			"Night waves end to end (queue -> real spawner -> zombie, the sterile world, the daybreak revive)",
			30,
		],
		[
			"items",
			"Every item row by row (weapons, equipment, usables, recipes, skills, loot, shop; known bugs listed)",
			24,
		],
	],
	2: [
		["seed", "One seed, one town everywhere (server = client, sliced = whole, any libm)", 130],
		[
			"body",
			"The body is the server's (Leave/Enter, reconnect, Rebirth, New game, daybreak, the world wipe)",
			94,
			{ part: "3/4" },
		],
		[
			"body",
			"The body is the server's (Leave/Enter, reconnect, Rebirth, New game, daybreak, the world wipe)",
			72,
			{ part: "2/4" },
		],
		[
			"admin",
			"Admin world tools on the server (auth, validation, every op, audit, flood kick, reset body, panel)",
			65,
		],
		[
			"match",
			"Where a survivor plays (fresh-town offer, Play solo's reserved town, TeleportData, matchmaking)",
			64,
		],
		[
			"assets-ci",
			"CI asset uploads (skip without secrets, moderation, rejection, partial success, rebase, the workflow)",
			55,
		],
	],
	3: [
		[
			"body",
			"The body is the server's (Leave/Enter, reconnect, Rebirth, New game, daybreak, the world wipe)",
			70,
			{ part: "4/4" },
		],
		["cache", "The lobby's town goes to the match (sliced generation, zero regeneration, preload plan)", 18],
		["audio", "Audio (catalogue, world sounds on the wire, loops that always end, no spam, our SFX banks)", 18],
		["shop", "The shop end to end (shown = charged, bought = unlocked, the economy model's price bands)", 17],
		["light", "Night light map (cost per frame, High looks the same, lightAt agrees, Low never tears, Auto)", 15],
		["hud", "The HUD console (600 frames without creating an Instance, hotbar = keys 1-5, click = key)", 15],
		["clock", "Match clock and night waves (one server clock, lossy client, the original headcount)", 14],
		[
			"screens",
			"Menu screens (centred clear of the Roblox buttons; the town flyover pinned behind every menu)",
			10,
		],
		["contrast", "Colour contrast (WCAG 4,5:1 for text, 3:1 for outlines and bars)", 1],
		["backpack", "The Bag is built once (tab switches and actions create no Instances)", 4],
		["menus", "No menu pauses the world (Bag open, the horde, the clock and the damage go on)", 5],
		["cosmetics", "Cosmetics are drawn (outfits, pets that follow, the wardrobe preview; MON-04)", 2],
		["awareness", "Zombie awareness marks (shape + colour, LEG-03 contrast, never over a survivor, no churn)", 4],
		["flinch", "A struck tree or car stops shaking (every client-side flinch is aged by one clock)", 3],
		["settings", "Settings do what they say (audio, HUD size, touch layout, every SCHEMES key, Defaults)", 5],
		["nav", "Menus and strings (open / close / focus without leaks, the pad, lang.ts and the locale CSV)", 7],
		[
			"tables",
			"Tables and forms (row pools without churn, nothing sent while a field is wrong, the scoreboard)",
			5,
		],
		["titles", "Earned titles and the Supporter mark (each trigger once, only titles.ts grants, assisted run)", 3],
		["icons", "Item icon atlas (cell = the Frames drawing, no id = the same Frames, with an id one image)", 2],
		["pool", "Renderer pool (same draw order, a birth or death costs O(1), no ZIndex writes, warm-up)", 6],
		["vehicles", "Vehicles (top speeds, handling, riding on the server, the odometer, drawn without churn)", 4],
		["serverlist", "The Servers list (who publishes, the list, the join checks, the MemoryStore quota)", 3],
		[
			"playercount",
			"The game's player count in the public lobby (who publishes, the lobby adding up, paging, the quota)",
			1,
		],
		["footsteps", "Footstep cadence (the walk cycle drives the sound)", 1],
		["smoothness", "Remote smoothing (an ally is drawn continuously, not in snapshot steps)", 2],
		["chat", "Proximity chat (earshot, presence and the bubble stack)", 1],
		["arrows", "The arrows to friends off the screen (MP-32: on the line, clear of the HUD, no churn)", 3],
		["worldmap", "The maps (the world map window, the HUD minimap, the districts; UI-15), without churn", 7],
		[
			"changelog",
			"The patch notes and the Updates window (UI-16: entries in order, every string in lang.ts, once per update, no leaks)",
			5,
		],
		[
			"rooms-ui",
			"The Rooms window and its client (UI-18: the wire's shapes, the clock, the host's buttons, every refusal, no churn, nothing cut)",
			4,
		],
		[
			"publish",
			"Publishing the place (Assets API, restart servers, the key, deploy.yml), on the fake Open Cloud",
			1,
		],
		["mcp", "The project MCP server (docs/MCP.md): the protocol, every tool, the walls around it", 1],
		["life", "World day vs life day, the daybreak wait and the runRev retry (MP-13, MP-20, MP-21)", 2],
		[
			"stats",
			"The Statistics window and the numbers behind it (save v9, the server's counters and their per-minute ceiling, the search, nothing cut; UI-23)",
			4,
		],
		[
			"rooms",
			"Rooms (a global list, joins across servers, the race for a seat, the start, the match's whitelist, the gathering)",
			5,
		],
		[
			"leaderboard",
			"The global leaderboards (only the server writes, one write a minute, admins out, cached reads, profiles, the window without churn; MON-08)",
			2,
		],
		["predict", "Client prediction (divergence under latency, loss and reordering)", 7],
		["sim", "Simulation determinism (client prediction must match the server)", 5],
		["net", "Net protocol tests (round-trip, limits, fuzz)", 2],
		["combat", "Authoritative combat (hit validation, rewind, cadence, server-side progress)", 2],
		["ai", "Zombie AI (perception, alert, flanking, pace director, cost)", 27, { alone: true }],
		["server-sim", "Server simulation (authority, input abuse, hostile payloads)", 15, { alone: true }],
		[
			"replication",
			"Replication (three clients, one horde; interest, bandwidth and tick cost)",
			11,
			{ alone: true },
		],
		[
			"zombie-motion",
			"The horde as drawn (server -> wire -> client -> camera -> pixel; clean link, WAN, Studio frames)",
			9,
			{ alone: true },
		],
		[
			"input",
			"Input queue (how often the server's queue runs dry with the real sender over a jittery link)",
			2,
			{ alone: true },
		],
		[
			"world",
			"World on the server (items, doors, building, loot, the outbox and its audiences; F3)",
			9,
			{ alone: true },
		],
		[
			"power",
			"Power and defence (every machine a build, the grid, turrets and lamps on the server)",
			4,
			{ alone: true },
		],
		["save", "Save v3 (migration from v2, rollback, and every field survives copySaveInto)", 4, { alone: true }],
	],
};

/** suites wired somewhere else than a shard, with the reason (none today) */
export const OUTSIDE = {};

/** `body`, or `body (part 2/4)` */
const label = (name, opts) => (opts?.part === undefined ? name : `${name} (part ${opts.part})`);

/** every entry of every shard: { shard, name, what, seconds, opts } */
const entries = () =>
	Object.entries(SHARDS).flatMap(([shard, list]) =>
		list.map(([name, what, seconds, opts = {}]) => ({ shard, name, what, seconds, opts })),
	);

function check() {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const scripts = Object.keys(pkg.scripts)
		.filter(k => k.startsWith("test:"))
		.map(k => k.slice(5));
	const problems = [];
	const all = entries();
	for (const name of scripts) {
		const mine = all.filter(e => e.name === name);
		const outside = Object.hasOwn(OUTSIDE, name);
		if (mine.length === 0 && !outside) problems.push(`test:${name} is in no shard (add it to tools/ci-suites.mjs)`);
		if (mine.length > 0 && outside) problems.push(`test:${name} is both in a shard and in OUTSIDE`);
		const parts = mine.map(e => e.opts.part);
		if (parts.every(p => p === undefined)) {
			if (mine.length > 1) problems.push(`test:${name} is wired ${mine.length} times`);
			continue;
		}
		// a suite cut in parts: k/n for every k of one n, each once, and its file must read PZ_SUITE_PART
		const n = Number(String(parts[0]).split("/")[1]);
		const expected = Array.from({ length: n }, (_, k) => `${k + 1}/${n}`).join(", ");
		if ([...parts].map(String).sort().join(", ") !== expected)
			problems.push(`test:${name} is cut in parts ${parts.join(", ")}: expected exactly ${expected}`);
		const file = pkg.scripts[`test:${name}`].split(" ").find(word => word.endsWith(".mjs"));
		if (file === undefined || !readFileSync(join(ROOT, file), "utf8").includes("PZ_SUITE_PART"))
			problems.push(`test:${name} is cut in parts but its file does not read PZ_SUITE_PART`);
	}
	for (const { name } of all)
		if (!scripts.includes(name)) problems.push(`shard entry "${name}" has no test:${name} script`);
	for (const name of Object.keys(OUTSIDE))
		if (!scripts.includes(name)) problems.push(`OUTSIDE "${name}" has no test:${name} script`);
	if (problems.length > 0) {
		for (const p of problems) console.log(`::error title=CI suites::${p}`);
		console.log(problems.join("\n"));
		process.exit(1);
	}
	console.log(
		`ci-suites: ${scripts.length} suites in ${Object.keys(SHARDS).length} shards; every test:* script is wired`,
	);
}

function list() {
	for (const [k, suites] of Object.entries(SHARDS)) {
		const seconds = suites.reduce((n, [, , s]) => n + s, 0);
		console.log(`shard ${k}: ${suites.length} entries, ~${seconds} s of work`);
		for (const [name, what, s, opts] of suites)
			console.log(
				`  ${label(name, opts).padEnd(18)} ${String(s).padStart(4)} s${opts?.alone ? " alone" : ""}  ${what}`,
			);
	}
}

/**
 * runs `npm run test:<name>`; resolves { ok, seconds, output, tail }: the whole output, printed in one piece when the
 * suite ends (several run at once, so their lines must not mix), and its last lines, for a failure
 */
function runSuite({ name, opts }) {
	return new Promise(done => {
		const t0 = Date.now();
		const env = { ...process.env };
		if (opts.part !== undefined) env.PZ_SUITE_PART = opts.part;
		const child = spawn("npm", ["run", `test:${name}`], { cwd: ROOT, env, timeout: 12 * 60_000 });
		const chunks = [];
		const take = chunk => chunks.push(chunk);
		child.stdout.on("data", take);
		child.stderr.on("data", take);
		const finish = (ok, note) => {
			const output = Buffer.concat(chunks).toString() + (note === undefined ? "" : `${note}\n`);
			const tail = output
				.split("\n")
				.filter(line => line.trim() !== "")
				.slice(-40);
			done({ ok, seconds: (Date.now() - t0) / 1000, output, tail });
		};
		child.on("error", e => finish(false, String(e)));
		child.on("close", (code, signal) =>
			finish(code === 0, signal === null ? undefined : `killed by ${signal} (longer than 12 minutes)`),
		);
	});
}

async function runShard(k, only) {
	const all = k === "all";
	if (!all && SHARDS[k] === undefined) {
		console.log(`::error title=CI suites::there is no shard ${k}`);
		process.exit(1);
	}
	const suites = entries().filter(e => (all || e.shard === k) && (only === undefined || only.includes(e.name)));
	const lanes = Math.max(1, availableParallelism() - 1);
	const started = Date.now();
	const rows = [];
	const run = async suite => {
		const title = label(suite.name, suite.opts);
		const r = await runSuite(suite);
		console.log(`::group::test:${title} -- ${suite.what} (${r.seconds.toFixed(0)} s)`);
		process.stdout.write(r.output);
		console.log("::endgroup::");
		rows.push({ title, what: suite.what, ...r });
		if (!r.ok) {
			// outside the group, so the failure is readable without opening anything
			console.log(`::error title=test:${title}::failed after ${r.seconds.toFixed(0)} s -- ${suite.what}`);
			console.log(`---- test:${title}: the last lines ----\n${r.tail.join("\n")}\n----`);
		}
	};
	// side by side, the longest first, so the lanes finish together
	const queue = suites.filter(e => !e.opts.alone).sort((a, b) => b.seconds - a.seconds);
	console.log(`shard ${k}: ${suites.length} entries, ${lanes} at a time`);
	await Promise.all(
		Array.from({ length: lanes }, async () => {
			while (queue.length > 0) await run(queue.shift());
		}),
	);
	// then the ones that time themselves, with the machine to themselves
	for (const suite of suites.filter(e => e.opts.alone)) await run(suite);
	const failed = rows.filter(r => !r.ok);
	const waited = (Date.now() - started) / 1000;
	const lines = [
		`### Shard ${k}: ${failed.length === 0 ? "all green" : `${failed.length} FAILED`} (${rows.length} entries, ${waited.toFixed(0)} s)`,
		"",
		"| suite | result | seconds |",
		"| --- | --- | ---: |",
		...rows.map(r => `| \`test:${r.title}\` | ${r.ok ? "ok" : "**FAILED**"} | ${r.seconds.toFixed(0)} |`),
	];
	for (const r of failed)
		lines.push(
			"",
			`<details><summary><code>test:${r.title}</code> -- the last lines</summary>`,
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
		`\nshard ${k}: ${rows.length - failed.length}/${rows.length} passed in ${waited.toFixed(0)} s${failed.length > 0 ? `; FAILED: ${failed.map(r => r.title).join(", ")}` : ""}`,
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
