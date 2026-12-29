/*
 * The big seed sweep (MP-22, MP-33): every [auto] rule of the world (tools/validate-world.mjs) over 10,000
 * seeds, in shards, for .github/workflows/seed-sweep.yml.
 *
 *   node tools/seed-sweep.mjs --total 10000 --shards 16 --shard 0 [--base 20261228] [--out sweep-0.json]
 *   node tools/seed-sweep.mjs --report <dir with the shards' json> [--expected 10000]
 *
 * The seeds are one MINSTD stream from --base over 1 ... 2^31 - 2, the range a world reset draws from: its period is
 * the whole range, so no seed comes twice, and shard k takes the k-th slice of it by jumping ahead. The validator runs
 * in children of --batch seeds. A batch that dies or hangs is run again one seed at a time, so the report names the
 * seed. A failure repeats with `npm run validate:world -- <seed>`.
 *
 * The validator's "over the run" rules are shares of one batch of 100 towns: with a hundred batches a share strays
 * past its tolerance by chance now and then, so they fail the sweep only past OVER_RUN_LIMIT of the batches.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VALIDATOR = join(dirname(fileURLToPath(import.meta.url)), "validate-world.mjs");
const OVER_RUN_LIMIT = 0.01;
const M = 2147483647n;
const A = 48271n;

const args = process.argv.slice(2);
const opt = (name, fallback) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : fallback;
};
const whole = (name, fallback) => {
	const v = Number(opt(name, fallback));
	if (!Number.isInteger(v) || v < 0) {
		console.error(`--${name} must be a whole number`);
		process.exit(2);
	}
	return v;
};

/** seeds `from` .. `from + count - 1` of the stream that starts at `base` */
export function seedSlice(base, from, count) {
	let start = BigInt(base) % M;
	if (start === 0n) start = 1n;
	// A^from mod M, by squaring
	let jump = 1n;
	for (let b = A, e = BigInt(from); e > 0n; e >>= 1n, b = (b * b) % M) if (e & 1n) jump = (jump * b) % M;
	let st = (start * jump) % M;
	const out = [];
	for (let i = 0; i < count; i++) {
		st = (st * A) % M;
		out.push(Number(st));
	}
	return out;
}

function runValidator(seeds, timeoutMs) {
	return new Promise(resolve => {
		const child = spawn(process.execPath, [VALIDATOR, ...seeds.map(String)], { stdio: ["ignore", "pipe", "pipe"] });
		let out = "";
		let err = "";
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill("SIGKILL");
		}, timeoutMs);
		child.stdout.on("data", d => (out += d));
		child.stderr.on("data", d => (err = (err + d).slice(-4000)));
		child.on("close", code => {
			clearTimeout(timer);
			resolve({ out, err, code, timedOut, done: /^(PASS|FAIL): /m.test(out) });
		});
	});
}

/** the failing seeds, their broken rules and the "over the run" failures of one validator output */
function readOutput(out) {
	const checked = [];
	const failed = [];
	const overRun = [];
	let current;
	for (const line of out.split("\n")) {
		let m;
		if ((m = /^seed (\d+): (OK|(\d+) failure)/.exec(line))) {
			checked.push(Number(m[1]));
			current = m[3] === undefined ? undefined : { seed: Number(m[1]), rules: {}, examples: [] };
			if (current) failed.push(current);
		} else if ((m = /^ {2}([A-Z]+-\d+) \(run\) (.*)$/.exec(line))) {
			overRun.push({ rule: m[1], message: m[2] });
			current = undefined;
		} else if (current && (m = /^ {2}([A-Z]+-\d+): (\d+)$/.exec(line))) {
			current.rules[m[1]] = Number(m[2]);
		} else if (current && (m = /^ {4}([A-Z]+-\d+) (.*)$/.exec(line))) {
			if (current.examples.length < 3) current.examples.push(`${m[1]} ${m[2]}`);
		}
	}
	return { checked, failed, overRun };
}

async function sweep() {
	const total = whole("total", 10000);
	const shards = Math.max(1, whole("shards", 1));
	const shard = whole("shard", 0);
	const base = whole("base", 20260923);
	const batch = Math.max(1, whole("batch", 100));
	const jobs = Math.max(1, whole("jobs", availableParallelism()));
	const each = Math.ceil(total / shards);
	const seeds = seedSlice(base, shard * each, Math.max(0, Math.min(each, total - shard * each)));
	const result = { base, shard, shards, expected: seeds.length, checked: 0, failed: [], overRun: [], broken: [] };
	const batches = [];
	for (let i = 0; i < seeds.length; i += batch) batches.push(seeds.slice(i, i + batch));
	result.batches = batches.length;
	const out = opt("out", `sweep-${shard}.json`);
	mkdirSync(dirname(out), { recursive: true });
	const t0 = Date.now();
	let next = 0;
	let finished = 0;
	const take = read => {
		result.checked += read.checked.length;
		result.failed.push(...read.failed);
		// in the log as it goes: a cancelled run keeps no result file
		for (const f of read.failed)
			console.log(`seed ${f.seed}: ${Object.keys(f.rules).join(" ")} | ${f.examples[0] ?? ""}`);
		result.overRun.push(...read.overRun);
	};
	const worker = async () => {
		while (next < batches.length) {
			const part = batches[next++];
			const run = await runValidator(part, 120000 + part.length * 20000);
			if (run.done) {
				take(readOutput(run.out));
			} else {
				// it died or hung: one seed at a time finds which
				for (const seed of part) {
					const one = await runValidator([seed], 180000);
					if (one.done) {
						take(readOutput(one.out));
					} else {
						result.checked++;
						result.broken.push({
							seed,
							why: one.timedOut ? "hung (killed after 180 s)" : `crashed (exit ${one.code})`,
							error: one.err.split("\n").slice(-12).join("\n"),
						});
						console.log(`seed ${seed}: ${one.timedOut ? "HUNG" : "CRASHED"}`);
					}
				}
			}
			finished++;
			console.log(
				`batch ${finished}/${batches.length}: ${result.checked}/${seeds.length} seeds, ` +
					`${result.failed.length + result.broken.length} bad, ${result.overRun.length} over-run, ` +
					`${Math.round((Date.now() - t0) / 1000)} s`,
			);
			writeFileSync(out, JSON.stringify(result));
		}
	};
	await Promise.all(Array.from({ length: jobs }, worker));
	writeFileSync(out, JSON.stringify(result));
	const ok = result.failed.length === 0 && result.broken.length === 0 && result.checked === result.expected;
	console.log(`${ok ? "PASS" : "FAIL"}: shard ${shard}, ${result.checked} seeds`);
	process.exit(ok ? 0 : 1);
}

function jsonFiles(dir) {
	return readdirSync(dir).flatMap(name => {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) return jsonFiles(p);
		return name.endsWith(".json") ? [p] : [];
	});
}

/** every shard's result as one Markdown summary, with what to do next */
function report(dir) {
	const parts = jsonFiles(dir).map(f => JSON.parse(readFileSync(f, "utf8")));
	const expected = whole("expected", 0) || parts.reduce((n, p) => n + p.expected, 0);
	const checked = parts.reduce((n, p) => n + p.checked, 0);
	const failed = parts.flatMap(p => p.failed);
	const broken = parts.flatMap(p => p.broken);
	const overRun = parts.flatMap(p => p.overRun);
	const batches = parts.reduce((n, p) => n + p.batches, 0);
	const drifted = overRun.length > Math.max(1, OVER_RUN_LIMIT * batches);
	const byRule = new Map();
	for (const f of failed) {
		for (const rule of Object.keys(f.rules)) {
			if (!byRule.has(rule)) byRule.set(rule, []);
			byRule.get(rule).push(f);
		}
	}
	const rules = [...byRule].sort((a, b) => b[1].length - a[1].length);
	const bad = failed.length + broken.length;
	const complete = checked >= expected && checked > 0;
	const ok = complete && bad === 0 && !drifted;
	const lines = [
		`## Seed sweep: ${ok ? "PASS" : "FAIL"}`,
		"",
		`- Seeds checked: **${checked}** of ${expected} (base ${parts[0]?.base ?? "?"}, ${parts.length} shards)`,
		`- Seeds with a broken rule: **${failed.length}** (${checked > 0 ? ((100 * failed.length) / checked).toFixed(3) : 0}%)`,
		`- Seeds that crashed or hung: **${broken.length}**`,
		`- "Over the run" failures: **${overRun.length}** in ${batches} batches (fails past ${OVER_RUN_LIMIT * 100}%)`,
		"",
	];
	if (rules.length > 0) {
		lines.push("### By rule", "", "| Rule | Seeds | First seed | Example |", "| --- | --- | --- | --- |");
		for (const [rule, list] of rules) {
			const example = list[0].examples.find(e => e.startsWith(rule)) ?? "";
			lines.push(`| ${rule} | ${list.length} | ${list[0].seed} | ${example.replaceAll("|", "/")} |`);
		}
		lines.push("");
	}
	if (broken.length > 0) {
		lines.push("### Crashed or hung", "");
		for (const b of broken.slice(0, 20)) lines.push(`- seed ${b.seed}: ${b.why}`);
		lines.push("");
	}
	if (overRun.length > 0) {
		lines.push("### Over the run", "");
		for (const f of overRun.slice(0, 20)) lines.push(`- ${f.rule} ${f.message}`);
		lines.push("");
	}
	lines.push("### What to do", "");
	if (!complete) lines.push("- Some shards did not finish: run the sweep again before trusting the result.");
	if (broken.length > 0) {
		lines.push("- Fix the crashes and hangs first: a world reset on such a seed would break the server.");
	}
	if (rules.length > 0) {
		lines.push(
			`- Start with ${rules[0][0]} (${rules[0][1].length} seeds): repeat with \`npm run validate:world -- ${rules[0][1][0].seed}\`.`,
			"- After the fix, add that seed to the fixed spreads of `ci.yml` so it stays fixed.",
		);
	}
	if (drifted) lines.push("- A share of the whole world drifted past its rule: look at the rule's numbers above.");
	else if (overRun.length > 0) lines.push("- The few over-the-run failures are within chance for this many batches.");
	if (ok) lines.push("- Nothing to fix. Run it again before publishing a change to the world generator.");
	console.log(lines.join("\n"));
	process.exit(ok ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	if (args.includes("--report")) report(opt("report", "."));
	else sweep();
}
