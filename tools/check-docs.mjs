#!/usr/bin/env node
/*
 * npm run check:docs -- the documents say what the repository is (owner, 2026-12-14: "sempre verifica se não há
 * contradições, problemas, e se está tudo atualizado"). What a machine can check, it checks, so that nobody (a session,
 * a person) has to re-read ~2 MB of documents to know they still hold:
 *   1. one version: package.json, src/shared/version.ts and the newest entry of the notes agree;
 *   2. every file a main document names exists (a `src/..`, `tools/..`, `docs/..`, `design/..` or `.github/..` path in
 *      backticks) -- a renamed or removed file cannot stay named;
 *   2b. a rule id of DESIGN_RULES.md is defined once;
 *   3. every `test:*` script is named in CLAUDE.md (the list of suites a session reads first);
 *   4. every workflow is named in docs/CI.md.
 * It prints what is wrong, one line each, and exits 1; nothing else is judged here (the meaning of a rule is a person's).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const read = p => readFileSync(join(ROOT, p), "utf8");
const problems = [];

// ---- 1. one version
const pkg = JSON.parse(read("package.json"));
const stamped = /GAME_VERSION = "([^"]+)"/.exec(read("src/shared/version.ts"))?.[1];
const notes = /export const CHANGELOG[^=]*=\s*\[\s*\{\s*id: \d+,\s*version: "([^"]+)"/.exec(
	read("src/shared/data/changelog.ts"),
)?.[1];
if (stamped !== pkg.version)
	problems.push(`version: package.json ${pkg.version} but src/shared/version.ts ${stamped} (npm run stamp)`);
if (notes !== pkg.version)
	problems.push(`version: package.json ${pkg.version} but the newest entry of the notes is ${notes}`);

// ---- 2. the files the main documents name
const DOCS = [
	"CLAUDE.md",
	"docs/CI.md",
	"docs/ROADMAP.md",
	"docs/ROOMS.md",
	"docs/AUDIO_PLAN.md",
	"docs/BRIEFING.md",
	"docs/MCP.md",
];
const PATH = /`((?:src|tools|docs|design|\.github)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)`/g;
for (const doc of DOCS) {
	if (!existsSync(join(ROOT, doc))) {
		problems.push(`${doc}: the document itself is missing`);
		continue;
	}
	const seen = new Set();
	for (const m of read(doc).matchAll(PATH)) {
		const p = m[1];
		if (seen.has(p)) continue;
		seen.add(p);
		if (!existsSync(join(ROOT, p))) problems.push(`${doc}: names ${p}, which does not exist`);
	}
}

// ---- 2b. a rule id is defined once (two rules with one id contradict each other the day somebody cites it)
{
	const defs = new Map();
	read("docs/DESIGN_RULES.md")
		.split("\n")
		.forEach((l, i) => {
			const m = /^- \*\*([A-Za-z]{2,5}-\d{1,3}[a-z]?) /.exec(l);
			if (m !== null) defs.set(m[1], [...(defs.get(m[1]) ?? []), i + 1]);
		});
	for (const [id, at] of defs)
		if (at.length > 1)
			problems.push(`docs/DESIGN_RULES.md: ${id} is defined ${at.length} times (lines ${at.join(", ")})`);
}

// ---- 3. every suite is named where a session looks first
const claude = read("CLAUDE.md");
for (const name of Object.keys(pkg.scripts)) {
	if (!name.startsWith("test:")) continue;
	const short = name.slice(5);
	if (!claude.includes(`\`${short}\``) && !claude.includes(`\`${name}\``)) {
		problems.push(`CLAUDE.md: the suite ${name} is not listed (add it to the list of suites of its area)`);
	}
}

// ---- 4. every workflow is explained
const ci = existsSync(join(ROOT, "docs/CI.md")) ? read("docs/CI.md") : "";
for (const f of readdirSync(join(ROOT, ".github/workflows"))) {
	if (!f.endsWith(".yml")) continue;
	if (!ci.includes(f) && !ci.includes(f.replace(/\.yml$/, "")))
		problems.push(`docs/CI.md: the workflow ${f} is not explained`);
}

if (problems.length > 0) {
	for (const p of problems) console.log(`  ${p}`);
	console.log(`check:docs: ${problems.length} problem(s)`);
	process.exit(1);
}
console.log("check:docs: the documents hold (version, named files, suites, workflows)");
