// Gera docs/etapas/ETAPA-N.md a partir do cabeçalho de cada script: nome, tipo, local no Studio, código completo,
// dependências, como testar e resultado esperado. `--check` falha se o que está commitado estiver velho (CI).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const check = process.argv.includes("--check");
const FIELDS = ["nome", "tipo", "local", "etapa", "depende", "testar", "esperado"];

function walk(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? walk(join(dir, entry.name)) : entry.name.endsWith(".luau") ? [join(dir, entry.name)] : [],
	);
}

const scripts = walk(join(root, "src")).map((path) => {
	const code = readFileSync(path, "utf8");
	const header = code.match(/--\[\[\n([\s\S]*?)\]\]/)?.[1] ?? "";
	const info = { path: relative(root, path).replaceAll("\\", "/"), code };
	for (const field of FIELDS) {
		info[field] = header.match(new RegExp(`^@${field} (.+)$`, "m"))?.[1]?.trim();
		if (!info[field]) {
			console.error(`${info.path}: falta @${field} no cabeçalho`);
			process.exit(1);
		}
	}
	return info;
});

const stages = new Map();
for (const script of scripts.sort((a, b) => a.local.localeCompare(b.local))) {
	const stage = stages.get(script.etapa) ?? [];
	stage.push(script);
	stages.set(script.etapa, stage);
}

const out = join(root, "docs", "etapas");
let stale = false;
for (const [stage, list] of [...stages].sort()) {
	let text = `# Etapa ${stage}: scripts\n\nGerado por \`node tools/gen-docs.mjs\`; não edite à mão.\n\n`;
	text += list.map((s, i) => `${i + 1}. ${s.local}`).join("\n") + "\n";
	for (const s of list) {
		text += `\n---\n\n## ${s.nome}\n\n`;
		text += `1. **Nome:** ${s.nome}\n2. **Tipo:** ${s.tipo}\n3. **Local no Roblox Studio:** ${s.local}\n`;
		text += `4. **Código completo** (\`${s.path}\`):\n\n\`\`\`lua\n${s.code.trimEnd()}\n\`\`\`\n\n`;
		text += `5. **Dependências:** ${s.depende}\n6. **Como testar:** ${s.testar}\n7. **Resultado esperado:** ${s.esperado}\n`;
	}
	const file = join(out, `ETAPA-${stage}.md`);
	if (check) {
		if (!existsSync(file) || readFileSync(file, "utf8") !== text) {
			console.error(`docs/etapas/ETAPA-${stage}.md está velho: rode node tools/gen-docs.mjs`);
			stale = true;
		}
	} else {
		mkdirSync(out, { recursive: true });
		writeFileSync(file, text);
		console.log(`docs/etapas/ETAPA-${stage}.md: ${list.length} scripts`);
	}
}
process.exit(stale ? 1 : 0);
