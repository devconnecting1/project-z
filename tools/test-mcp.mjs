#!/usr/bin/env node
/*
 * The project MCP server (tools/mcp/server.mjs, docs/MCP.md): the protocol, every tool, and the walls around it.
 *
 *   npm run test:mcp
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { handle, TOOLS } from "./mcp/server.mjs";

let failed = 0;
const check = (name, ok, extra = "") => {
	console.log(`  ${ok ? "ok  " : "FALHA"} ${name}${extra === "" ? "" : `  (${extra})`}`);
	if (!ok) failed++;
};
const call = (name, args = {}) =>
	handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }).then(r => r.result);
const textOf = r => r?.content?.[0]?.text ?? "";

console.log("1) o protocolo");
{
	const init = await handle({
		jsonrpc: "2.0",
		id: 1,
		method: "initialize",
		params: { protocolVersion: "2025-06-18" },
	});
	check(
		"initialize diz o nome e as ferramentas",
		init.result.serverInfo.name === "last-town" && init.result.capabilities.tools !== undefined,
	);
	check(
		"notificacao nao tem resposta",
		(await handle({ jsonrpc: "2.0", method: "notifications/initialized" })) === undefined,
	);
	const list = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
	check(
		"todas as ferramentas tem nome, descricao e schema",
		list.result.tools.length === TOOLS.length &&
			list.result.tools.every(t => t.name && t.description && t.inputSchema?.type === "object"),
	);
	check(
		"metodo desconhecido e erro, nao silencio",
		(await handle({ jsonrpc: "2.0", id: 3, method: "nope" })).error.code === -32601,
	);
	check(
		"ferramenta desconhecida e erro",
		(await handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope" } })).error !== undefined,
	);
}

console.log("2) as ferramentas de leitura");
{
	check(
		"project_briefing devolve o mapa do projeto",
		textOf(await call("project_briefing")).includes("Last Town em uma p"),
	);
	const rule = await call("get_rule", { id: "UI-19" });
	check("get_rule acha a regra pelo id", textOf(rule).includes("UI-19") && !rule.isError);
	check("get_rule recusa o que nao e um id", (await call("get_rule", { id: "../../etc" })).isError === true);
	check("get_rule de id inexistente e erro", (await call("get_rule", { id: "ZZ-99" })).isError === true);
	check(
		"search_docs acha pelo texto",
		textOf(await call("search_docs", { query: "PUBLIC_FEATURES" })).includes("docs/"),
	);
	check("search_docs recusa busca curta demais", (await call("search_docs", { query: "a" })).isError === true);
	check(
		"feature_flags lista as funcionalidades em desenvolvimento",
		/shop/.test(textOf(await call("feature_flags"))),
	);
	check("roadmap devolve a fila", textOf(await call("roadmap")).includes("Fila"));
	check("check_docs roda o verificador", textOf(await call("check_docs")).includes("check:docs"));
}

console.log("3) as paredes");
{
	for (const p of [
		"src/shared/game/world.ts",
		"../package.json",
		"/etc/passwd",
		".env",
		"node_modules/x",
		"docs/../src/client/main.client.ts",
	]) {
		check(`read_doc nao serve ${p}`, (await call("read_doc", { path: p })).isError === true);
	}
	check(
		"read_doc serve um documento",
		textOf(await call("read_doc", { path: "docs/BRIEFING.md", lines: 5 })).includes("docs/BRIEFING.md lines 1-5"),
	);
	check(
		"validate_world recusa semente ruim",
		(await call("validate_world", { seeds: ["--sweep"] })).isError === true,
	);
	check(
		"validate_world recusa mais de 3 por vez (corta em 3)",
		(await call("validate_world", { seeds: [] })).isError === true,
	);
	check(
		"ci_status recusa nome de branch com shell",
		(await call("ci_status", { branch: "x; rm -rf /" })).isError === true,
	);
	check(
		"render_still recusa preset fora da lista",
		(await call("render_still", { preset: "../x" })).isError === true,
	);
}

console.log("4) pelo stdio e pelo HTTP com token");
{
	const file = fileURLToPath(new URL("./mcp/server.mjs", import.meta.url));
	const child = spawn("node", [file], { stdio: ["pipe", "pipe", "inherit"] });
	const line = await new Promise(res => {
		child.stdout.once("data", d => res(String(d)));
		child.stdin.write('{"jsonrpc":"2.0","id":9,"method":"tools/list"}\n');
	});
	check("stdio: uma linha de JSON por resposta", JSON.parse(line).id === 9);
	child.kill();
	const http = spawn("node", [file, "--http", "0"], {
		stdio: ["ignore", "ignore", "pipe"],
		env: { ...process.env, MCP_TOKEN: "t0k" },
	});
	const url = await new Promise(res =>
		http.stderr.on("data", d => /http:\/\/\S+/.test(String(d)) && res(/http:\/\/\S+/.exec(String(d))[0])),
	);
	const post = (headers, body) =>
		fetch(url, {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body: JSON.stringify(body),
		});
	check("http: sem token e 401", (await post({}, { jsonrpc: "2.0", id: 1, method: "ping" })).status === 401);
	const ok = await post({ authorization: "Bearer t0k" }, { jsonrpc: "2.0", id: 1, method: "ping" });
	check("http: com token responde", ok.status === 200 && (await ok.json()).id === 1);
	http.kill();
	const open = spawn("node", [file, "--http", "0", "--host", "0.0.0.0"], {
		stdio: ["ignore", "ignore", "pipe"],
		env: { ...process.env, MCP_TOKEN: "" },
	});
	const code = await new Promise(res => open.on("exit", res));
	check("http: nao escuta fora de 127.0.0.1 sem token", code === 1);
}

console.log(failed === 0 ? "\nOK" : `\n${failed} verificacao(oes) falharam`);
process.exit(failed === 0 ? 0 : 1);
