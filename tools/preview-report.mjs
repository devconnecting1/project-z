#!/usr/bin/env node
/*
 * What a change did to the pictures the game draws: two folders of PNGs (the renders of the base and of the change,
 * tools/render-previews.mjs), compared pixel by pixel; the pictures that DIFFER are stacked, the base above the change,
 * and written with a Markdown report for the pull request's comment (.github/workflows/previews.yml).
 *
 *   node tools/preview-report.mjs --before <dir> --after <dir> --out <dir> [--base-url <url>] [--max 8] [--label <text>]
 *
 * Writes into --out:
 *   changed/<name>.png   the base above the change, each under a label bar (only what differs)
 *   new/<name>.png       a picture the base does not have (a copy)
 *   report.md            the comment: the counts, then the pictures (embedded when --base-url says where the files
 *                        will be served: <base-url>/changed/<name>.png)
 *   summary.json         { changed, new, removed, same, total }
 * Nothing is judged here: a picture that changed is not wrong (it is what the change was FOR); the point is that the
 * owner, who has no Studio at hand, sees it. Unchanged pictures are only counted: a comment with 60 identical images
 * hides the one that moved.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { decodePNG, encodePNG } from "./png-lite.mjs";
import { drawText } from "./pixel-font.mjs";

const argv = process.argv.slice(2);
const value = (name, fallback) => {
	const i = argv.indexOf(name);
	return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};
const BEFORE = value("--before");
const AFTER = value("--after");
const OUT = value("--out");
if (BEFORE === undefined || AFTER === undefined || OUT === undefined) {
	console.error(
		"usage: node tools/preview-report.mjs --before <dir> --after <dir> --out <dir> [--base-url <url>] [--max 8]",
	);
	process.exit(2);
}
const BASE_URL = value("--base-url", "");
const MAX = Number(value("--max", 8));
const LABEL = value("--label", "this change");

/** every .png under `dir`, as paths relative to it ("map/street.png"), sorted */
function pngs(dir) {
	if (!existsSync(dir)) return [];
	const out = [];
	const walk = d => {
		for (const name of readdirSync(d).sort()) {
			const full = join(d, name);
			if (statSync(full).isDirectory()) walk(full);
			else if (name.toLowerCase().endsWith(".png")) out.push(relative(dir, full).split("\\").join("/"));
		}
	};
	walk(dir);
	return out;
}

/** a file name for a relative path: "map/street.png" -> "map__street.png" */
const flat = rel => rel.split("/").join("__");

/** how many pixels differ (RGBA), or -1 when the sizes differ */
function differing(a, b) {
	if (a.w !== b.w || a.h !== b.h) return -1;
	let n = 0;
	for (let i = 0; i < a.data.length; i += 4) {
		if (
			a.data[i] !== b.data[i] ||
			a.data[i + 1] !== b.data[i + 1] ||
			a.data[i + 2] !== b.data[i + 2] ||
			a.data[i + 3] !== b.data[i + 3]
		)
			n++;
	}
	return n;
}

/** the base above the change, each under a label bar, on a dark ground */
function stack(a, b, labelB) {
	const bar = 18;
	const gap = 6;
	const w = Math.max(a.w, b.w, 320);
	const h = bar + a.h + gap + bar + b.h;
	const img = { w, h, data: new Uint8Array(w * h * 4) };
	for (let i = 0; i < img.data.length; i += 4) {
		img.data[i] = 24;
		img.data[i + 1] = 24;
		img.data[i + 2] = 28;
		img.data[i + 3] = 255;
	}
	const blit = (src, y0) => {
		for (let y = 0; y < src.h; y++) {
			img.data.set(src.data.subarray(y * src.w * 4, (y + 1) * src.w * 4), (y0 + y) * w * 4);
		}
	};
	drawText(img, "BEFORE MAIN", 4, 4, 1, [200, 200, 210]);
	blit(a, bar);
	drawText(img, `AFTER ${labelB}`, 4, bar + a.h + gap + 4, 1, [140, 230, 160]);
	blit(b, bar + a.h + gap + bar);
	return img;
}

const before = new Set(pngs(BEFORE));
const after = pngs(AFTER);
const changed = [];
const added = [];
let same = 0;
for (const rel of after) {
	if (!before.has(rel)) {
		added.push(rel);
		continue;
	}
	const a = decodePNG(readFileSync(join(BEFORE, rel)));
	const b = decodePNG(readFileSync(join(AFTER, rel)));
	const n = differing(a, b);
	if (n === 0) same++;
	else changed.push({ rel, a, b, n, share: n < 0 ? 1 : n / (b.w * b.h) });
}
const removed = [...before].filter(rel => !after.includes(rel));
changed.sort((x, y) => y.share - x.share);

mkdirSync(join(OUT, "changed"), { recursive: true });
mkdirSync(join(OUT, "new"), { recursive: true });
const shown = [];
for (const c of changed.slice(0, MAX)) {
	const file = flat(c.rel);
	writeFileSync(join(OUT, "changed", file), encodePNG(stack(c.a, c.b, LABEL)));
	shown.push({ kind: "changed", rel: c.rel, file, share: c.share, resized: c.n < 0 });
}
for (const rel of added.slice(0, Math.max(0, MAX - shown.length))) {
	const file = flat(rel);
	mkdirSync(dirname(join(OUT, "new", file)), { recursive: true });
	copyFileSync(join(AFTER, rel), join(OUT, "new", file));
	shown.push({ kind: "new", rel, file });
}

const summary = { changed: changed.length, new: added.length, removed: removed.length, same, total: after.length };
writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 2));

const pct = s => (s >= 0.1 ? `${(s * 100).toFixed(0)}%` : s >= 0.001 ? `${(s * 100).toFixed(1)}%` : "<0.1%");
const lines = ["<!-- last-town-previews -->", "## Visual preview", ""];
lines.push(
	"Rendered by the game's own drawing code (the same functions the client calls every frame), base `main` against " +
		`${LABEL}; nothing here needed Roblox Studio.`,
	"",
);
if (after.length === 0) {
	lines.push("**No picture was rendered** (every render tool failed: see the job's log).", "");
} else if (changed.length === 0 && added.length === 0 && removed.length === 0) {
	lines.push(
		`**No picture changed** (${same} compared, all identical): this change does not touch what the game draws.`,
		"",
	);
} else {
	lines.push(
		`**${changed.length} changed**, ${added.length} new, ${removed.length} removed, ${same} identical (of ${after.length} pictures).`,
		"",
	);
	for (const s of shown) {
		const title =
			s.kind === "changed"
				? `${s.rel} -- ${s.resized ? "size changed" : `${pct(s.share)} of the pixels differ`}`
				: `${s.rel} -- new`;
		lines.push(`<details${shown.indexOf(s) < 3 ? " open" : ""}><summary>${title}</summary>`, "");
		if (BASE_URL !== "") lines.push(`![${s.rel}](${BASE_URL}/${s.kind}/${encodeURIComponent(s.file)}?raw=true)`);
		else lines.push(`(in the \`previews\` artifact: \`${s.kind}/${s.file}\`)`);
		lines.push("", "</details>", "");
	}
	const hidden = changed.length + added.length - shown.length;
	if (hidden > 0)
		lines.push(`${hidden} more not shown (the \`previews\` artifact of the run has the full renders).`, "");
	if (removed.length > 0)
		lines.push(
			`Removed: ${removed
				.slice(0, 12)
				.map(r => `\`${r}\``)
				.join(", ")}${removed.length > 12 ? ", ..." : ""}`,
			"",
		);
}
writeFileSync(join(OUT, "report.md"), `${lines.join("\n")}\n`);
console.log(
	`preview-report: ${changed.length} changed, ${added.length} new, ${removed.length} removed, ${same} identical (${after.length} pictures)`,
);
