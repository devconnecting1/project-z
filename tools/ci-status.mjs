#!/usr/bin/env node
/*
 * What the CI says about a branch, in a screenful: the newest run, each job with its time, and for a failed job the failed
 * steps and the lines of the log that say why. Only `gh api` (REST), the one GitHub route a cloud session has.
 *
 *   npm run ci:status                       the newest run of the current branch
 *   npm run ci:status -- <branch>           ... of another branch (main, a PR's branch)
 *   npm run ci:status -- --run 123456789    one run
 *   npm run ci:status -- --all              every job, not just the failed ones' logs
 *   npm run ci:status -- --lines 80         more of each failed job's log (default 40)
 *
 * Exit code: 0 when the run succeeded, 1 when it failed, 2 when it is still running (or there is none).
 * The point is to read the answer once, here, instead of writing a `gh api ... --jq` by hand after every push.
 */
import { execFileSync } from "node:child_process";

const argv = process.argv.slice(2);
const flag = name => argv.includes(name);
const value = name => {
	const i = argv.indexOf(name);
	return i >= 0 ? argv[i + 1] : undefined;
};

const gh = path => {
	try {
		return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
	} catch (e) {
		console.error(`gh api ${path} failed: ${String(e.stderr ?? e.message).split("\n")[0]}`);
		process.exit(1);
	}
};
const ghText = path => {
	try {
		return execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
	} catch {
		return "";
	}
};

const origin = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).trim();
const repo = (/github\.com[/:]([^/]+\/[^/.]+)/.exec(origin) ?? [])[1];
if (repo === undefined) {
	console.error(`cannot read owner/repo from the origin remote: ${origin}`);
	process.exit(1);
}
const branch =
	argv.find(a => !a.startsWith("--") && a !== value("--run") && a !== value("--lines")) ??
	execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();

let run;
if (value("--run") !== undefined) run = gh(`repos/${repo}/actions/runs/${value("--run")}`);
else {
	const runs = gh(`repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=10`).workflow_runs ?? [];
	run = runs[0];
	if (run === undefined) {
		console.log(`no run for branch ${branch} yet`);
		process.exit(2);
	}
	// every workflow's newest run of that commit, so a red `Previews` is not hidden behind a green `CI`
	const sha = run.head_sha;
	const sameCommit = runs.filter(r => r.head_sha === sha);
	const seen = new Set();
	for (const r of sameCommit) {
		if (seen.has(r.name)) continue;
		seen.add(r.name);
		console.log(`${(r.conclusion ?? r.status).padEnd(12)} ${r.name} (${r.event}) ${r.html_url}`);
	}
	console.log("");
	run = sameCommit.find(r => r.conclusion === "failure") ?? sameCommit[0];
}

console.log(
	`run ${run.id}: ${run.name} (${run.event}) on ${run.head_branch} @ ${run.head_sha.slice(0, 7)} -- ${run.status}/${run.conclusion ?? "-"}`,
);
console.log(run.html_url);

const jobs = gh(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`).jobs ?? [];
const secs = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 1000) : 0);
for (const j of jobs) {
	console.log(
		`  ${(j.conclusion ?? j.status).padEnd(10)} ${String(secs(j.started_at, j.completed_at)).padStart(5)} s  ${j.name}`,
	);
}

const lines = Number(value("--lines") ?? 40);
const failedJobs = jobs.filter(j => j.conclusion === "failure");
for (const j of flag("--all") ? jobs : failedJobs) {
	const steps = (j.steps ?? []).filter(s => s.conclusion === "failure").map(s => s.name);
	console.log(`\n== ${j.name}${steps.length ? ` -- failed step: ${steps.join(", ")}` : ""}`);
	// a job that never started carries its reason as an annotation (billing, a runner, a bad workflow)
	if (j.conclusion === "failure" && (j.steps ?? []).length === 0) {
		const notes = gh(`repos/${repo}/check-runs/${j.id}/annotations`);
		for (const n of notes) console.log(`   ${n.message}`);
	}
	const log = ghText(`repos/${repo}/actions/jobs/${j.id}/logs`)
		.replace(/\u001b\[[0-9;]*m/g, "")
		.split("\n")
		.map(l => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ""));
	// what says why: errors and failed checks, then the tail of the log
	const why = log.filter(l =>
		/^##\[error\]|::error|\bFAIL\b|\bFAILED\b|Error:|error TS\d+|✖|not ok|AssertionError/.test(l),
	);
	const shown = [...new Set(why)].slice(0, lines);
	if (shown.length > 0) console.log(shown.map(l => `   ${l.slice(0, 220)}`).join("\n"));
	else
		console.log(
			log
				.filter(Boolean)
				.slice(-lines)
				.map(l => `   ${l.slice(0, 220)}`)
				.join("\n"),
		);
}

process.exit(run.conclusion === "success" ? 0 : run.status !== "completed" ? 2 : 1);
