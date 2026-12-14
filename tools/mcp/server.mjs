#!/usr/bin/env node
/*
 * The Last Town MCP server (docs/MCP.md): what a session (Claude Code, Claude Desktop, ChatGPT) needs to work on this
 * repository without re-reading ~2 MB of documents or guessing -- the briefing, the rules, the queue, the state of the
 * CI, the checks, and PICTURES of the game drawn by its own code. Zero dependencies (Node's own http and child_process);
 * every tool is read-only: nothing here writes to the repository, publishes, or touches a secret.
 *
 *   node tools/mcp/server.mjs                         stdio (Claude Code, Claude Desktop: .mcp.json at the root)
 *   MCP_TOKEN=... node tools/mcp/server.mjs --http 8787   streamable HTTP on 127.0.0.1 (a tunnel for ChatGPT; the token is
 *                                                     required for any other --host)
 *
 * The protocol is the minimum an MCP client speaks: initialize, notifications/initialized, ping, tools/list, tools/call.
 */
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const VERSION = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
const MAX_TEXT = 60_000;
/** the documents a session may read through this server (never src/, never .env, never the node_modules) */
const READABLE = ["CLAUDE.md", "docs", "design/audio/README.md"];
const PRESETS = [
	"street",
	"downtown",
	"park",
	"school",
	"gas",
	"gas-night",
	"wreck",
	"campus",
	"campus-night",
	"street-night",
	"overview",
];

const clip = (s, n = MAX_TEXT) =>
	s.length > n ? `${s.slice(0, n)}\n... (${s.length - n} more characters: ask for a range)` : s;
const text = s => ({ content: [{ type: "text", text: clip(String(s)) }] });
const fail = s => ({ content: [{ type: "text", text: String(s) }], isError: true });

function run(file, args, timeout = 120_000) {
	return new Promise(res => {
		execFile(file, args, { cwd: ROOT, timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
			res({ ok: !err, out: `${stdout}${stderr}`.trim() });
		});
	});
}

/** a path a session may read: inside READABLE, no traversal, a file */
function readable(p) {
	const abs = resolve(ROOT, String(p));
	const rel = relative(ROOT, abs).split(sep).join("/");
	const ok = READABLE.some(r => rel === r || rel.startsWith(`${r}/`));
	if (!ok || rel.startsWith("..") || !existsSync(abs) || !statSync(abs).isFile()) return undefined;
	return { abs, rel };
}

function docFiles() {
	const out = ["CLAUDE.md"];
	const walk = dir => {
		for (const f of readdirSync(join(ROOT, dir))) {
			const rel = `${dir}/${f}`;
			if (statSync(join(ROOT, rel)).isDirectory()) walk(rel);
			else if (f.endsWith(".md")) out.push(rel);
		}
	};
	walk("docs");
	return out;
}

const TOOLS = [
	{
		name: "project_briefing",
		description:
			"Last Town on one page (docs/BRIEFING.md): the game, authority and network, the world rules, money and ethics, what the research concluded, the queue and how work is done here. Read this first.",
		inputSchema: { type: "object", properties: {} },
		run: async () => text(readFileSync(join(ROOT, "docs/BRIEFING.md"), "utf8")),
	},
	{
		name: "read_doc",
		description:
			"Read a project document (CLAUDE.md, docs/**, design/audio/README.md), optionally a range of lines. Source files are not served: use the repository for code.",
		inputSchema: {
			type: "object",
			properties: { path: { type: "string" }, start: { type: "integer" }, lines: { type: "integer" } },
			required: ["path"],
		},
		run: async a => {
			const f = readable(a.path);
			if (f === undefined) return fail(`not a readable document: ${a.path} (allowed: ${READABLE.join(", ")})`);
			const all = readFileSync(f.abs, "utf8").split("\n");
			const start = Math.max(1, Number(a.start ?? 1));
			const n = Math.min(Math.max(1, Number(a.lines ?? 400)), 2000);
			return text(
				`${f.rel} lines ${start}-${Math.min(all.length, start + n - 1)} of ${all.length}\n${all.slice(start - 1, start - 1 + n).join("\n")}`,
			);
		},
	},
	{
		name: "search_docs",
		description:
			"Case-insensitive search of every project document; returns file:line and the line. Use it before reading a whole document.",
		inputSchema: {
			type: "object",
			properties: { query: { type: "string" }, max: { type: "integer" } },
			required: ["query"],
		},
		run: async a => {
			const q = String(a.query ?? "").toLowerCase();
			if (q.length < 2) return fail("query too short");
			const max = Math.min(Number(a.max ?? 40), 100);
			const hits = [];
			for (const f of docFiles()) {
				readFileSync(join(ROOT, f), "utf8")
					.split("\n")
					.forEach((l, i) => {
						if (hits.length < max && l.toLowerCase().includes(q))
							hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 240)}`);
					});
			}
			return text(hits.length > 0 ? hits.join("\n") : "no match");
		},
	},
	{
		name: "get_rule",
		description:
			"One rule of docs/DESIGN_RULES.md by its id (UI-18, MP-21, SND-04, EDI-09 ...): the whole bullet, and a warning when the id is defined more than once.",
		inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
		run: async a => {
			const id = String(a.id ?? "").trim();
			if (!/^[A-Za-z]{2,5}-\d{1,3}[a-z]?$/.test(id)) return fail("an id looks like UI-18 or MP-21");
			const lines = readFileSync(join(ROOT, "docs/DESIGN_RULES.md"), "utf8").split("\n");
			const heads = [];
			lines.forEach((l, i) => {
				if (new RegExp(`^\\s*- \\*\\*${id} `).test(l)) heads.push(i);
			});
			if (heads.length === 0) return fail(`no rule ${id} in docs/DESIGN_RULES.md`);
			const bullets = heads.map(h => {
				let e = h + 1;
				while (e < lines.length && !/^- \*\*[A-Za-z]{2,5}-\d/.test(lines[e]) && !/^## /.test(lines[e])) e++;
				return lines.slice(h, e).join("\n");
			});
			return text(
				`${heads.length > 1 ? `WARNING: ${id} is defined ${heads.length} times (a contradiction to resolve)\n\n` : ""}${bullets.join("\n\n----\n\n")}`,
			);
		},
	},
	{
		name: "roadmap",
		description:
			"The queue of work (docs/ROADMAP.md, section 0.5 first): what is done, what is next, in order, with the owner's decisions.",
		inputSchema: { type: "object", properties: {} },
		run: async () => text(readFileSync(join(ROOT, "docs/ROADMAP.md"), "utf8")),
	},
	{
		name: "latest_update",
		description: "The newest entry of the player-facing update notes (version, title, date, the section titles).",
		inputSchema: { type: "object", properties: {} },
		run: async () => {
			const r = await run("node", ["tools/trailer/export-update.mjs"]);
			return r.ok ? text(r.out) : fail(r.out);
		},
	},
	{
		name: "feature_flags",
		description:
			"Which parts of the game are open to the public and which read 'In development' (src/shared/data/features.ts PUBLIC_FEATURES); the developer (admin list) sees all of them.",
		inputSchema: { type: "object", properties: {} },
		run: async () => {
			const src = readFileSync(join(ROOT, "src/shared/data/features.ts"), "utf8");
			const m = /PUBLIC_FEATURES[^{]*\{([\s\S]*?)\n\};/.exec(src);
			return text(
				m === undefined || m === null
					? "PUBLIC_FEATURES not found"
					: m[1].replace(/\/\*\*[\s\S]*?\*\//g, "").trim(),
			);
		},
	},
	{
		name: "check_docs",
		description:
			"Run `npm run check:docs`: one version, every file the documents name exists, every suite and workflow listed.",
		inputSchema: { type: "object", properties: {} },
		run: async () => {
			const r = await run("node", ["tools/check-docs.mjs"]);
			return r.ok ? text(r.out) : fail(r.out);
		},
	},
	{
		name: "ci_status",
		description:
			"The CI result of a branch (jobs, failed suites with the end of their output), through the GitHub API (needs `gh` signed in on this machine).",
		inputSchema: { type: "object", properties: { branch: { type: "string" } }, required: ["branch"] },
		run: async a => {
			const b = String(a.branch ?? "");
			if (!/^[A-Za-z0-9._/-]{1,100}$/.test(b)) return fail("not a branch name");
			const r = await run("node", ["tools/ci-status.mjs", b], 60_000);
			return r.ok ? text(r.out) : fail(r.out || "ci:status failed (is `gh` signed in?)");
		},
	},
	{
		name: "validate_world",
		description:
			"Run the world design rules (`npm run validate:world`) on up to 3 town seeds; returns the verdict and the failures.",
		inputSchema: {
			type: "object",
			properties: { seeds: { type: "array", items: { type: "integer" } } },
			required: ["seeds"],
		},
		run: async a => {
			const seeds = (Array.isArray(a.seeds) ? a.seeds : []).slice(0, 3).map(Number);
			if (seeds.length === 0 || seeds.some(s => !Number.isInteger(s) || s <= 0 || s > 2147483646))
				return fail("give 1 to 3 positive integer seeds");
			const r = await run("node", ["tools/validate-world.mjs", ...seeds.map(String)], 180_000);
			const tail = r.out
				.split("\n")
				.filter(l => /FAIL|PASS|^\s+[A-Z]{2,4}-\d|failure/.test(l))
				.slice(-30)
				.join("\n");
			return r.ok ? text(tail || r.out.slice(-1500)) : fail(tail || r.out.slice(-1500));
		},
	},
	{
		name: "render_still",
		description: `A picture of the game drawn by its own code (no Roblox): a preset of the town (${PRESETS.join(", ")}) at an hour, with the zombies and the survivor. Returns a PNG.`,
		inputSchema: {
			type: "object",
			properties: {
				preset: { type: "string", enum: PRESETS },
				hour: { type: "number" },
				seed: { type: "integer" },
			},
			required: ["preset"],
		},
		run: async a => {
			if (!PRESETS.includes(a.preset)) return fail(`preset must be one of ${PRESETS.join(", ")}`);
			const dir = mkdtempSync(join(tmpdir(), "lt-mcp-"));
			try {
				const args = ["tools/render-map.mjs", "--preset", a.preset, "--scale", "1", "--out", dir, "--quiet"];
				if (a.hour !== undefined) args.push("--hour", String(Math.min(24, Math.max(0, Number(a.hour)))));
				if (a.seed !== undefined) args.push("--seed", String(Math.trunc(Number(a.seed))));
				const r = await run("node", args, 120_000);
				const png = readdirSync(dir).find(f => f.endsWith(".png"));
				if (!r.ok || png === undefined) return fail(r.out.slice(-800) || "no picture");
				return {
					content: [
						{ type: "image", data: readFileSync(join(dir, png)).toString("base64"), mimeType: "image/png" },
					],
				};
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		},
	},
];

// ---------------------------------------------------------------- the protocol
async function handle(msg) {
	const { id, method, params } = msg;
	const reply = result => (id === undefined ? undefined : { jsonrpc: "2.0", id, result });
	const error = (code, message) => (id === undefined ? undefined : { jsonrpc: "2.0", id, error: { code, message } });
	if (method === "initialize") {
		return reply({
			protocolVersion: params?.protocolVersion ?? "2025-06-18",
			capabilities: { tools: { listChanged: false } },
			serverInfo: { name: "last-town", version: VERSION },
			instructions:
				"Last Town project tools (read-only). Start with project_briefing; use get_rule / search_docs instead of reading whole documents.",
		});
	}
	if (method === "ping") return reply({});
	if (method === "tools/list")
		return reply({
			tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
		});
	if (method === "tools/call") {
		const tool = TOOLS.find(t => t.name === params?.name);
		if (tool === undefined) return error(-32602, `unknown tool ${params?.name}`);
		try {
			return reply(await tool.run(params?.arguments ?? {}));
		} catch (e) {
			return reply(fail(`tool failed: ${e instanceof Error ? e.message : String(e)}`));
		}
	}
	if (typeof method === "string" && method.startsWith("notifications/")) return undefined;
	return error(-32601, `method not found: ${method}`);
}

export { handle, TOOLS };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const argv = process.argv.slice(2);
	const hi = argv.indexOf("--http");
	if (hi < 0) {
		const rl = createInterface({ input: process.stdin });
		rl.on("line", async line => {
			if (line.trim() === "") return;
			let msg;
			try {
				msg = JSON.parse(line);
			} catch {
				process.stdout.write(
					`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } })}\n`,
				);
				return;
			}
			const out = await handle(msg);
			if (out !== undefined) process.stdout.write(`${JSON.stringify(out)}\n`);
		});
	} else {
		const port = Number(argv[hi + 1] ?? 8787);
		const hostArg = argv.indexOf("--host");
		const host = hostArg >= 0 ? argv[hostArg + 1] : "127.0.0.1";
		const token = process.env.MCP_TOKEN ?? "";
		if (host !== "127.0.0.1" && token === "") {
			console.error("refusing to listen beyond 127.0.0.1 without MCP_TOKEN");
			process.exit(1);
		}
		const server = createServer(async (req, res) => {
			const send = (code, body) => {
				res.writeHead(code, { "content-type": "application/json" });
				res.end(JSON.stringify(body));
			};
			if (token !== "" && req.headers.authorization !== `Bearer ${token}`)
				return send(401, { error: "unauthorized" });
			if (req.method !== "POST" || !(req.url ?? "").startsWith("/mcp")) return send(404, { error: "POST /mcp" });
			let body = "";
			for await (const c of req) {
				body += c;
				if (body.length > 1_000_000) return send(413, { error: "too large" });
			}
			let msg;
			try {
				msg = JSON.parse(body);
			} catch {
				return send(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
			}
			const out = Array.isArray(msg) ? (await Promise.all(msg.map(handle))).filter(Boolean) : await handle(msg);
			if (out === undefined || (Array.isArray(out) && out.length === 0)) {
				res.writeHead(202);
				return res.end();
			}
			send(200, out);
		});
		server.listen(port, host, () =>
			console.error(
				`last-town MCP on http://${host}:${server.address().port}/mcp${token === "" ? " (no token: local only)" : ""}`,
			),
		);
	}
}
