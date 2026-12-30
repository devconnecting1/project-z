#!/usr/bin/env node
/*
 * Publishing the place to Roblox, offline (tools/cloud.mjs `publish` and `restart-servers`, the CI workflow
 * .github/workflows/deploy.yml), against the fake Open Cloud (tools/fake-open-cloud.mjs) -- no network, no real key.
 *
 *   node tools/test-publish.mjs
 *
 * What is held:
 *   1. --dry-run reads no key and sends nothing; a file that is not a place is refused before any request.
 *   2. The Assets API way (the place-publishing guide): PATCH /assets/v1/assets/{place}, a multipart form with
 *      assetType Place, the numeric place id and `published` (true only with --live), the right content type for
 *      .rbxl and .rbxlx; the operation is polled until Roblox names the version; a version that exists but was not
 *      published is an error, as is an operation that fails or a 403 (which says which scope the key lacks).
 *   3. The publish key (ROBLOX_PUBLISH_API_KEY) wins over the general one; without either the command stops.
 *   4. restart-servers: POST universes/{id}:restartServers; only the older versions by default, --all-versions,
 *      --bleed minutes (1-60, checked); --live --restart does the publish first and the restart after it, and a
 *      refused restart fails the command with the way out (the Creator Hub button).
 *   5. --legacy is still the older POST .../versions?versionType=.
 *   6. The key is never printed (only in ::add-mask::), nor written to the step summary.
 *   7. The workflow: .github/workflows/deploy.yml takes its place from a verified CI run on main only, runs behind a
 *      GitHub environment, keeps the key in that environment's secret, and passes no input into a script.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TOOLS, "..");
const FAKE = join(TOOLS, "fake-open-cloud.mjs");
const CLOUD = join(TOOLS, "cloud.mjs");
const TMP = mkdtempSync(join(tmpdir(), "pz-publish-"));

let failures = 0;
function check(ok, what, detail) {
	console.log(`  ${ok ? "ok  " : "FAIL"} ${what}${detail !== undefined ? `  (${detail})` : ""}`);
	if (!ok) failures++;
	return ok;
}
const section = title => console.log(`\n${title}`);

const sha1 = bytes => createHash("sha1").update(bytes).digest("hex");
const keyHash = k => createHash("sha256").update(k).digest("hex").slice(0, 12);
const PUBLISH_KEY = "sk-test-PUBLISH-never-print-0123456789";
const GENERAL_KEY = "sk-test-GENERAL-never-print-9876543210";
const UNIVERSE = "5555000111";
const PLACE = "7777000222";

/** the parent's environment without anything that could carry a real credential or steer the child */
const baseEnv = Object.fromEntries(
	Object.entries(process.env).filter(([k]) => !/^(ROBLOX_|GITHUB_|PZ_|RUNNER_)/.test(k) && k !== "CI"),
);

// a binary place (what `rojo build -o x.rbxl` writes starts with "<roblox!") and an XML one
const rbxl = join(TMP, "LastTown-ci.rbxl");
const rbxlx = join(TMP, "LastTown-ci.rbxlx");
const notAPlace = join(TMP, "notes.rbxl");
const rbxlBytes = Buffer.concat([
	Buffer.from("<roblox!"),
	Buffer.from([0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a]),
	Buffer.from("the rest of a place, pretend"),
]);
writeFileSync(rbxl, rbxlBytes);
writeFileSync(rbxlx, Buffer.from('<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime"><Item/></roblox>'));
writeFileSync(notAPlace, "just some notes");

const fakeCloudPath = join(TMP, "cloud-state.json");
const fakeAssetsPath = join(TMP, "assets-state.json");
const summaryPath = join(TMP, "summary.md");

/** one `node tools/cloud.mjs ...` under the fake; `env` adds to (or, with undefined, removes from) the base */
function cloud(args, { env = {}, keys = { ROBLOX_PUBLISH_API_KEY: PUBLISH_KEY } } = {}) {
	for (const f of [fakeAssetsPath, summaryPath]) if (existsSync(f)) rmSync(f);
	writeFileSync(fakeCloudPath, "{}");
	writeFileSync(summaryPath, "");
	const full = {
		...baseEnv,
		PZ_CLOUD_ENV: join(TMP, "missing.env"),
		PZ_FAKE_CLOUD_STATE: fakeCloudPath,
		PZ_FAKE_ASSETS_STATE: fakeAssetsPath,
		GITHUB_STEP_SUMMARY: summaryPath,
		GITHUB_ACTIONS: "true",
		ROBLOX_UNIVERSE_ID: UNIVERSE,
		ROBLOX_PLACE_ID: PLACE,
		...keys,
		...env,
	};
	for (const [k, v] of Object.entries(full)) if (v === undefined) delete full[k];
	const r = spawnSync(process.execPath, ["--import", FAKE, CLOUD, ...args], {
		encoding: "utf8",
		env: full,
		timeout: 60_000,
	});
	const requests = JSON.parse(readFileSync(fakeCloudPath, "utf8")).requests ?? [];
	const places = existsSync(fakeAssetsPath) ? JSON.parse(readFileSync(fakeAssetsPath, "utf8")).places : undefined;
	return {
		status: r.status,
		stdout: r.stdout ?? "",
		out: `${r.stdout}\n${r.stderr}`,
		requests,
		versions: places?.versions ?? [],
		restarts: places?.restarts ?? [],
		summary: readFileSync(summaryPath, "utf8"),
	};
}

/** the key's text only in the ::add-mask:: line of stdout: nowhere else of the output, nor in the summary */
function keyContained(r, key) {
	const rest = r.stdout
		.split("\n")
		.filter(l => !l.startsWith("::add-mask::"))
		.join("\n");
	return !r.out.replace(`::add-mask::${key}`, "").includes(key) && !rest.includes(key) && !r.summary.includes(key);
}

try {
	// ================================================================ 1. dry run and the file check
	section("1) --dry-run reads no key; a file that is not a place never reaches the API");
	{
		const r = cloud(["publish", "--file", rbxl, "--dry-run", "--live"], {
			keys: { ROBLOX_PUBLISH_API_KEY: undefined },
			env: { ROBLOX_UNIVERSE_ID: undefined, ROBLOX_PLACE_ID: undefined },
		});
		check(
			r.status === 0 && /--dry-run/.test(r.stdout) && /Published/.test(r.stdout),
			"--dry-run: exit 0 with no key and no ids",
		);
		check(r.requests.length === 0, "--dry-run sends nothing");
		const bad = cloud(["publish", "--file", notAPlace]);
		check(
			bad.status === 1 && /não parece um place/.test(bad.out) && bad.requests.length === 0,
			"a text file is refused before any request",
		);
		const missing = cloud(["publish", "--file", join(TMP, "nope.rbxl")]);
		check(missing.status === 1 && /não achei o arquivo/.test(missing.out), "a missing file is refused");
		const noPath = cloud(["publish", "--file"]);
		check(noPath.status === 1 && /--file pede o caminho/.test(noPath.out), "--file without a path is refused");
	}

	// ================================================================ 2. the Assets API way
	section("2) the Assets API (PATCH /assets/v1/assets/{place}): saved, live, XML, polling, the failures");
	{
		const saved = cloud(["publish", "--file", rbxl, "--ci"]);
		const v = saved.versions[0];
		check(
			saved.status === 0 && saved.versions.length === 1,
			"a saved version: exit 0, one version made",
			saved.out.trim().split("\n").pop(),
		);
		check(v?.published === false, "without --live `published` is false (a saved version, not players)");
		check(
			v?.placeId === PLACE && v?.contentType === "application/octet-stream" && v?.sha1 === sha1(rbxlBytes),
			"the place id of the path, the binary content type and the exact bytes",
		);
		check(/versão 1 \(salva\)/.test(saved.stdout), "it says which version Roblox made");
		const patch = saved.requests.find(q => q.method === "PATCH");
		check(
			patch?.path === `/assets/v1/assets/${PLACE}` && patch.keyHash === keyHash(PUBLISH_KEY),
			"PATCH on the place's asset, with the publish key",
		);
		check(
			saved.requests.some(q => q.method === "GET" && /^\/assets\/v1\/operations\//.test(q.path)),
			"the operation is polled",
		);
		check(!saved.requests.some(q => /universes\/v1/.test(q.path)), "the older endpoint is not touched");

		const live = cloud(["publish", "--file", rbxl, "--live", "--ci"]);
		check(live.status === 0 && live.versions[0]?.published === true, "--live sends published=true");
		check(
			/publicado/.test(live.summary) && /Place publicado: versão/.test(live.summary),
			"the step summary names the version",
		);
		check(
			keyContained(live, PUBLISH_KEY) && live.stdout.includes(`::add-mask::${PUBLISH_KEY}`),
			"the key appears only in ::add-mask::",
		);

		const xml = cloud(["publish", "--file", rbxlx, "--live", "--ci"]);
		check(xml.status === 0 && xml.versions[0]?.contentType === "application/xml", ".rbxlx goes as application/xml");

		const slow = cloud(["publish", "--file", rbxl, "--live", "--ci"], { env: { PZ_FAKE_PLACE: "op:3" } });
		const polls = slow.requests.filter(
			q => q.method === "GET" && /^\/assets\/v1\/operations\//.test(q.path),
		).length;
		check(slow.status === 0 && polls === 4, "an operation still running is polled until done", `${polls} polls`);

		const denied = cloud(["publish", "--file", rbxl, "--live", "--ci"], { env: { PZ_FAKE_PLACE: "denied" } });
		check(
			denied.status === 1 && /universe:publish/.test(denied.out) && /conta de usuário/.test(denied.out),
			"403 on a live publish names universe:publish and the user-account rule",
		);
		const deniedSaved = cloud(["publish", "--file", rbxl, "--ci"], { env: { PZ_FAKE_PLACE: "denied" } });
		check(
			deniedSaved.status === 1 && /universe-places:write/.test(deniedSaved.out),
			"403 on a saved version names universe-places:write",
		);
		check(denied.versions.length === 0, "nothing was made by the refused publish");

		const failed = cloud(["publish", "--file", rbxl, "--live", "--ci"], { env: { PZ_FAKE_PLACE: "error" } });
		check(failed.status === 1 && /a operação falhou/.test(failed.out), "an operation that fails fails the command");
		const unpublished = cloud(["publish", "--file", rbxl, "--live", "--ci"], {
			env: { PZ_FAKE_PLACE: "unpublished" },
		});
		check(
			unpublished.status === 1 && /NÃO publicada/.test(unpublished.out),
			"a version made but not published fails a --live publish",
		);
		check(keyContained(denied, PUBLISH_KEY) && keyContained(failed, PUBLISH_KEY), "failures never print the key");
	}

	// ================================================================ 3. which key
	section("3) the publish key wins over the general one; without either the command stops");
	{
		const both = cloud(["publish", "--file", rbxl, "--ci"], {
			keys: { ROBLOX_PUBLISH_API_KEY: PUBLISH_KEY, ROBLOX_API_KEY: GENERAL_KEY },
		});
		check(
			both.status === 0 && both.requests.every(q => q.keyHash === keyHash(PUBLISH_KEY)),
			"ROBLOX_PUBLISH_API_KEY is the one sent",
		);
		check(keyContained(both, GENERAL_KEY), "the general key is not printed either");
		const fallback = cloud(["publish", "--file", rbxl, "--ci"], { keys: { ROBLOX_API_KEY: GENERAL_KEY } });
		check(
			fallback.status === 0 &&
				/usando ROBLOX_API_KEY/.test(fallback.out) &&
				fallback.requests.every(q => q.keyHash === keyHash(GENERAL_KEY)),
			"without it, ROBLOX_API_KEY is used and the log says so",
		);
		const none = cloud(["publish", "--file", rbxl, "--ci"], { keys: {} });
		check(
			none.status === 1 && /falta ROBLOX_PUBLISH_API_KEY/.test(none.out) && none.requests.length === 0,
			"no key at all: stops before any request",
		);
		const noIds = cloud(["publish", "--file", rbxl, "--ci"], { env: { ROBLOX_PLACE_ID: undefined } });
		check(
			noIds.status === 1 && /não achei o \.env/.test(noIds.out) && noIds.requests.length === 0,
			"no place id: stops before any request",
		);
	}

	// ================================================================ 4. restart-servers
	section("4) restart-servers: older versions by default, --all-versions, --bleed, and after a live publish");
	{
		const plain = cloud(["restart-servers", "--ci"]);
		const q = plain.requests.find(r => r.method === "POST");
		check(
			plain.status === 0 && q?.path === `/cloud/v2/universes/${UNIVERSE}:restartServers`,
			"POST universes/{id}:restartServers",
		);
		check(
			plain.restarts[0]?.closeAllVersions === false &&
				plain.restarts[0]?.bleedOffServers === undefined &&
				plain.restarts[0]?.contentType === "application/json",
			"by default only the servers of older versions, no bleed-off",
		);
		const all = cloud(["restart-servers", "--all-versions", "--bleed", "5", "--ci"]);
		check(
			all.restarts[0]?.closeAllVersions === true &&
				all.restarts[0]?.bleedOffServers === true &&
				all.restarts[0]?.bleedOffDurationMinutes === 5,
			"--all-versions and --bleed 5 reach the body",
		);
		for (const bad of ["0", "61", "abc", "2.5"]) {
			const r = cloud(["restart-servers", "--bleed", bad, "--ci"]);
			check(
				r.status === 1 && /1 a 60/.test(r.out) && r.requests.length === 0,
				`--bleed ${bad} is refused before any request`,
			);
		}
		const noMinutes = cloud(["restart-servers", "--bleed", "--ci"]);
		check(noMinutes.status === 1 && /1 a 60/.test(noMinutes.out), "--bleed without minutes is refused");

		const both = cloud(["publish", "--file", rbxl, "--live", "--restart", "--ci"]);
		const order = both.requests.map(
			r => `${r.method} ${r.path.includes("restartServers") ? "restart" : r.path.split("/")[1]}`,
		);
		check(
			both.status === 0 && both.versions.length === 1 && both.restarts.length === 1,
			"--live --restart: published, then restarted",
		);
		check(
			order.indexOf("PATCH assets") < order.indexOf("POST restart"),
			"the publish comes before the restart",
			order.join(", "),
		);
		const savedRestart = cloud(["publish", "--file", rbxl, "--restart", "--ci"]);
		check(
			savedRestart.status === 0 &&
				savedRestart.restarts.length === 0 &&
				/só faz sentido com --live/.test(savedRestart.out),
			"a saved version never restarts servers",
		);
		const refused = cloud(["publish", "--file", rbxl, "--live", "--restart", "--ci"], {
			env: { PZ_FAKE_RESTART: "denied" },
		});
		check(
			refused.status === 1 &&
				/universe:write/.test(refused.out) &&
				/Restart servers/.test(refused.out) &&
				refused.versions.length === 1,
			"a refused restart fails the command, says the scope and the Creator Hub way out, and the publish stands",
		);
		check(keyContained(refused, PUBLISH_KEY), "no key in the failure");
	}

	// ================================================================ 5. legacy
	section("5) --legacy is the older POST /universes/v1/.../versions");
	{
		const r = cloud(["publish", "--file", rbxl, "--live", "--legacy", "--ci"]);
		const v = r.versions[0];
		check(
			r.status === 0 && v?.legacy === true && v.published === true && v.placeId === PLACE,
			"Published through the older endpoint",
		);
		check(
			r.requests.some(
				q => q.method === "POST" && q.path === `/universes/v1/${UNIVERSE}/places/${PLACE}/versions`,
			) && !r.requests.some(q => q.method === "PATCH"),
			"no Assets API call on the legacy path",
		);
		const saved = cloud(["publish", "--file", rbxl, "--legacy", "--ci"]);
		check(saved.status === 0 && saved.versions[0]?.published === false, "Saved through the older endpoint");
	}

	// ================================================================ 6. the workflow
	section("6) .github/workflows/deploy.yml: a verified main run, an environment, the secret in one place");
	{
		const path = join(ROOT, ".github", "workflows", "deploy.yml");
		if (!existsSync(path)) check(false, "deploy.yml exists");
		else {
			const text = readFileSync(path, "utf8");
			check(!/pull_request/.test(text), "no pull_request trigger: a PR never reaches the key");
			check(
				/environment:/.test(text) &&
					/ROBLOX_PUBLISH_API_KEY: \$\{\{ secrets\.ROBLOX_PUBLISH_API_KEY \}\}/.test(text),
				"the key is the environment's secret, in the env of the publish step",
			);
			// the key (and the fallback to the assets key the repository already has) only in the env of the publish step;
			// the two ids are not credentials, so a secret of the same name may stand in for the variable
			const mentions = [...text.matchAll(/secrets\.([A-Z_]+)/g)].map(m => m[1]).sort();
			check(
				JSON.stringify(mentions) ===
					JSON.stringify([
						"ECLIPSE_PUBLISH_API_KEY",
						"ROBLOX_API_KEY",
						"ROBLOX_PLACE_ID",
						"ROBLOX_PUBLISH_API_KEY",
						"ROBLOX_UNIVERSE_ID",
					]),
				"the only secrets named are the two keys, Eclipse's own key and the two ids, once each",
				mentions.join(","),
			);
			const keyLines = text.split("\n").filter(l => /secrets\.ROBLOX_(PUBLISH_)?API_KEY/.test(l));
			check(
				keyLines.length === 2 && keyLines.every(l => /^ {10}ROBLOX_(PUBLISH_)?API_KEY: /.test(l)),
				"each key is read in the env of the one publish step (ten spaces deep), never in a job-level env",
			);
			check(
				/AUTO_PUBLISH/.test(text) && /\*\) echo .*automatic publishing is off/.test(text),
				"an automatic run does nothing until AUTO_PUBLISH says saved or live",
			);
			// an input or an event field reaches a step only as the VALUE of a key (an env entry, an `if`, a `with`), never
			// as text of a script (that is a shell injection)
			const exprLines = text.split("\n").filter(l => /\$\{\{[^}]*(inputs\.|github\.event\.)/.test(l));
			check(
				exprLines.every(l => /^\s*(-\s+)?(?!run:)[A-Za-z_][\w-]*:\s/.test(l)),
				"no input or event field inside a `run:` script (only env, if, with values)",
				`${exprLines.length} uses`,
			);
			check(
				/head_branch == 'main'/.test(text) || /event\.workflow_run\.head_branch/.test(text),
				"only a CI run of main is deployed",
			);
			check(
				/options: \[Last Town, Eclipse Dungeon\]\n\s+default: Last Town/.test(text),
				"two games to choose from, Last Town unless the owner picks Eclipse",
			);
			check(
				/eclipse_live:[\s\S]{0,240}?default: false/.test(text),
				"Eclipse is only saved unless its own live box is ticked",
			);
			check(
				/BRANCH: \$\{\{ inputs\.game == 'Eclipse Dungeon' && 'eclipse-dungeon' \|\| 'main' \}\}/.test(text) &&
					/r\.head_branch !== process\.env\.BRANCH/.test(text),
				"each game is taken from a CI run of its own branch",
			);
			check(
				/concurrency:/.test(text) && /cancel-in-progress: false/.test(text),
				"one publish at a time, never cancelled midway",
			);
			check(/persist-credentials: false/.test(text), "the checkout leaves no token on disk");
			check(
				/cloud\.mjs publish/.test(text) && /--file/.test(text) && /--ci/.test(text),
				"it calls `cloud publish --file ... --ci`",
			);
		}
	}
} finally {
	rmSync(TMP, { recursive: true, force: true });
}

console.log(failures === 0 ? "\npublish: all checks passed" : `\npublish: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
