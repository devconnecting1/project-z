// Publica o place do Eclipse Dungeon pelo Open Cloud (Assets API, PATCH /assets/v1/assets/{place}).
// Recusa os ids do Last Town: este jogo tem experiência própria. A chave nunca é impressa.
import { readFileSync } from "node:fs";

const API = "https://apis.roblox.com";
const env = process.env;

function fail(message) {
	console.log(`::error title=Publicar o Eclipse Dungeon::${message}`);
	process.exit(1);
}

const universe = (env.ECLIPSE_UNIVERSE_ID ?? "").trim();
const place = (env.ECLIPSE_PLACE_ID ?? "").trim();
const key = (env.ECLIPSE_PUBLISH_API_KEY ?? "").trim();
const live = env.SAVE_ONLY !== "true";
const file = process.argv[2];

if (!universe || !place) fail("faltam as variáveis ECLIPSE_UNIVERSE_ID e ECLIPSE_PLACE_ID (docs/PUBLICAR.md)");
if (!key) fail("falta o secret ECLIPSE_PUBLISH_API_KEY (docs/PUBLICAR.md)");
if (!/^\d+$/.test(universe) || !/^\d+$/.test(place)) fail("os ids são só números");
for (const [name, mine, theirs] of [
	["universo", universe, (env.LAST_TOWN_UNIVERSE_ID ?? "").trim()],
	["lugar", place, (env.LAST_TOWN_PLACE_ID ?? "").trim()],
]) {
	if (theirs && mine === theirs) fail(`o ${name} é o do Last Town: nada foi enviado`);
}

const bytes = readFileSync(file);
if (bytes.subarray(0, 8).toString("latin1") !== "<roblox!") fail(`${file} não é um place .rbxl`);

async function call(url, options) {
	const response = await fetch(url, { ...options, headers: { "x-api-key": key, ...(options?.headers ?? {}) } });
	const text = await response.text();
	let data = {};
	try {
		data = JSON.parse(text);
	} catch {
		// resposta sem JSON: fica o texto
	}
	return { ok: response.ok, status: response.status, data, text };
}

const form = new FormData();
form.append("request", JSON.stringify({ assetId: Number(place), assetType: "Place", published: live }));
form.append("fileContent", new Blob([bytes], { type: "application/octet-stream" }), "EclipseDungeon.rbxl");
console.log(`enviando ${(bytes.length / 1024).toFixed(0)} kB (${live ? "ao vivo" : "só salvar"})...`);
let result = await call(`${API}/assets/v1/assets/${place}`, { method: "PATCH", body: form });
if (!result.ok) {
	const hint = result.status === 403 ? " (a chave precisa de acesso a ESTA experiência: docs/PUBLICAR.md)" : "";
	fail(`o Roblox respondeu ${result.status}${hint}: ${result.text.slice(0, 300)}`);
}

let operation = result.data;
const id = operation.operationId ?? operation.path?.split("/").pop();
for (let attempt = 0; attempt < 60 && !operation.done && id; attempt++) {
	await new Promise((resolve) => setTimeout(resolve, 2000));
	result = await call(`${API}/assets/v1/operations/${encodeURIComponent(id)}`);
	if (!result.ok) fail(`a consulta da operação falhou (${result.status}): confira no Creator Hub antes de tentar de novo`);
	operation = result.data;
}
if (!operation.done) fail("o Roblox não terminou a tempo: confira as versões no Creator Hub antes de tentar de novo");
if (operation.error?.message) fail(`a operação falhou: ${operation.error.message}`);
if (live && operation.response?.isPublished !== true) fail("a versão foi salva mas não publicada: publique pelo Creator Hub");
console.log(`ok: versão ${operation.response?.revisionId ?? "?"} ${live ? "publicada" : "salva"}`);

if (live) {
	const restart = await call(`${API}/cloud/v2/universes/${universe}:restartServers`, {
		method: "POST",
		body: JSON.stringify({ closeAllVersions: false }),
		headers: { "content-type": "application/json" },
	});
	if (restart.ok) console.log("servidores de versão antiga vão reiniciar");
	else console.log(`::warning::publicado, mas o reinício falhou (${restart.status}): reinicie pelo Creator Hub`);
}
