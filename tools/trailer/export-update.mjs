#!/usr/bin/env node
/*
 * The newest update of the game's notes (src/shared/data/changelog.ts), as JSON for the trailer's cards:
 *   node tools/trailer/export-update.mjs [--version 0.1.0] > update.json
 * Only what the notes already say to the players is used (UI-16b): the title, the version and the section titles.
 */
import { join } from "node:path";
const idx = process.argv.indexOf("--version");
const want = idx >= 0 ? process.argv[idx + 1] : undefined;
const { installShims } = await import("../luau-shim.mjs");
const { SRC, require } = installShims({ seed: 1 });
const { CHANGELOG } = require(join(SRC, "shared/data/changelog.ts"));
const entry = (want !== undefined ? CHANGELOG.find(e => e.version === want) : undefined) ?? CHANGELOG[0];
process.stdout.write(
	`${JSON.stringify({
		version: entry.version,
		title: entry.title,
		date: entry.date,
		sections: entry.sections.map(s => ({ kind: s.kind, title: s.title, items: s.items.length })),
	})}\n`,
);
