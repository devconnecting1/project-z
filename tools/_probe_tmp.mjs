#!/usr/bin/env node
/*
 * World validator: generates the procedural town for several seeds and checks every [auto] rule of
 * docs/DESIGN_RULES.md. Each failure is printed with its rule ID; the exit code is 1 on any failure.
 *
 *   npm run validate:world                   # DESIGN.TOWN_SEED + 4 fixed seeds
 *   node tools/validate-world.mjs 7331 42    # specific seeds
 *   node tools/validate-world.mjs --all      # every failure (default: the first 12 per rule and seed)
 *   node tools/validate-world.mjs --marks out.json   # also dump failures as [{rule, x, y, seed}]
 *   PZ_SRC=path/to/src node tools/validate-world.mjs  # validate another source tree
 *
 * Besides the [auto] rules, INT-01 checks generator integrity (no overlapping solids, spatial grid in
 * sync, 5 wall segments per building, boss plazas clear); EDI-01 also walks into every door with
 * physics.moveActor.
 *
 * Pure Node (>= 18) + the project's TypeScript (devDependency) to transpile src/shared on the fly,
 * with small shims for the Luau / roblox-ts globals the shared code uses (math, Color3, Array#size...).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(process.env.PZ_SRC ?? join(ROOT, "src"));
const require = createRequire(import.meta.url);
const Module = require("node:module");
const ts = require("typescript");

// ---------------------------------------------------------------- Luau / roblox-ts shims

globalThis.math = {
	floor: Math.floor,
	ceil: Math.ceil,
	abs: Math.abs,
	sqrt: Math.sqrt,
	sin: Math.sin,
	cos: Math.cos,
	tan: Math.tan,
	atan2: Math.atan2,
	asin: Math.asin,
	acos: Math.acos,
	exp: Math.exp,
	pow: Math.pow,
	min: Math.min,
	max: Math.max,
	sign: Math.sign,
	pi: Math.PI,
	huge: Infinity,
	log: (x, b) => (b === undefined ? Math.log(x) : Math.log(x) / Math.log(b)),
	clamp: (v, a, b) => Math.min(Math.max(v, a), b),
	rad: d => (d * Math.PI) / 180,
	deg: r => (r * 180) / Math.PI,
	random: (a, b) =>
		a === undefined
			? Math.random()
			: b === undefined
				? 1 + Math.floor(Math.random() * a)
				: a + Math.floor(Math.random() * (b - a + 1)),
};
globalThis.print = (...a) => console.log(...a);
globalThis.warn = (...a) => console.warn(...a);
class Color3 {
	constructor(r = 0, g = 0, b = 0) {
		this.R = r;
		this.G = g;
		this.B = b;
	}
	static fromRGB(r, g, b) {
		return new Color3(r / 255, g / 255, b / 255);
	}
	static fromHSV(h, s, v) {
		const i = Math.floor(h * 6);
		const f = h * 6 - i;
		const p = v * (1 - s);
		const q = v * (1 - f * s);
		const t = v * (1 - (1 - f) * s);
		const m = [
			[v, t, p],
			[q, v, p],
			[p, v, t],
			[p, q, v],
			[t, p, v],
			[v, p, q],
		][((i % 6) + 6) % 6];
		return new Color3(m[0], m[1], m[2]);
	}
	Lerp(o, k) {
		return new Color3(this.R + (o.R - this.R) * k, this.G + (o.G - this.G) * k, this.B + (o.B - this.B) * k);
	}
}
globalThis.Color3 = Color3;
const AP = Array.prototype;
const shim = (name, fn) => Object.defineProperty(AP, name, { value: fn, configurable: true, writable: true });
shim("size", function () {
	return this.length;
});
shim("remove", function (i) {
	return this.splice(i, 1)[0];
});
shim("unorderedRemove", function (i) {
	const v = this[i];
	const last = this.pop();
	if (i < this.length) this[i] = last;
	return v;
});
shim("clear", function () {
	this.length = 0;
});
const jsSort = AP.sort;
shim("sort", function (cmp) {
	if (!cmp) return jsSort.call(this);
	// roblox-ts comparators return a boolean ("a before b")
	return jsSort.call(this, (a, b) => {
		const r = cmp(a, b);
		if (typeof r !== "boolean") return r;
		return r ? -1 : cmp(b, a) ? 1 : 0;
	});
});

// "shared/x" → SRC/shared/x.ts, transpiled with the project's TypeScript
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
	if (req.startsWith("shared/") || req.startsWith("client/")) return join(SRC, req + ".ts");
	if (req.startsWith(".") && parent?.filename?.endsWith(".ts")) {
		const p = resolve(dirname(parent.filename), req);
		if (existsSync(p + ".ts")) return p + ".ts";
	}
	return resolveFilename.call(this, req, parent, ...rest);
};
Module._extensions[".ts"] = function (m, filename) {
	const out = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
	});
	m._compile(out.outputText, filename);
};

const W = require(join(SRC, "shared/game/world.ts"));
const { DESIGN, TOWN } = require(join(SRC, "shared/engine/constants.ts"));
/** the everyday town's layout module (EDI-19..EDI-23), on a checkout that has it */
const TL_FILE = join(SRC, "shared/game/townLots.ts");
const TL = existsSync(TL_FILE) ? require(TL_FILE) : undefined;
const physics = require(join(SRC, "shared/game/physics.ts"));
const SPAWNS = require(join(SRC, "shared/data/spawns.ts"));
const { BUILDING_SPAWNS, PUMP_LOOT } = SPAWNS;
/** the table a building type searches (spawns.ts `spawnRows`: the everyday town's types are in their own record) */
const spawnRows = t => (SPAWNS.spawnRows !== undefined ? SPAWNS.spawnRows(t) : BUILDING_SPAWNS[t]);
const WINDOWS = require(join(SRC, "shared/game/windows.ts"));
const PERCEPTION = require(join(SRC, "shared/sim/ai/perception.ts"));
const TUNING = require(join(SRC, "shared/sim/ai/zombieTuning.ts"));
const { USABLES } = require(join(SRC, "shared/data/usables.ts"));
const { ETC_ITEMS } = require(join(SRC, "shared/data/etcItems.ts"));
const TREES = require(join(SRC, "shared/data/trees.ts"));
/** the downtown squares (MOB-07): their constants, when this checkout has them */
const TSQ_FILE = join(SRC, "shared/game/townSquares.ts");
const TSQ = existsSync(TSQ_FILE) ? require(TSQ_FILE) : undefined;
/** the campus (EDI-17): its planner, when this checkout has one (an older one, through PZ_SRC, has no campus) */
const CAMPUS_MODULE = join(SRC, "shared/game/campus.ts");
const CAMPUS = existsSync(CAMPUS_MODULE) ? require(CAMPUS_MODULE) : undefined;

const inside = (a, b, eps = 0.01) =>
	a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;
const rectDist = (a, b) =>
	Math.hypot(Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)), Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h)));
const ptRectDist = (x, y, r) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
const cx = s => s.x + s.w / 2;
const cy = s => s.y + s.h / 2;
const alongX = side => side === "top" || side === "bottom";
const NORMAL = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
const fmt = v => Math.round(v);
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function edgeRect(e, u0, u1, v0, v1) {
	const p0 = e.curb + e.inward * v0;
	const p1 = e.curb + e.inward * v1;
	const lo = Math.min(p0, p1);
	const hi = Math.max(p0, p1);
	const a = Math.min(u0, u1);
	const b = Math.max(u0, u1);
	return alongX(e.side) ? { x: a, y: lo, w: b - a, h: hi - lo } : { x: lo, y: a, w: hi - lo, h: b - a };
}
/** (u along, v inward from the curb) of a point relative to an edge */
const edgeUV = (e, x, y) =>
	alongX(e.side) ? { u: x, v: (y - e.curb) * e.inward } : { u: y, v: (x - e.curb) * e.inward };

/** lot edges; derived from lot vs yard when the generator does not export them */
function lotEdges(w, lot) {
	if (lot.edges) return lot.edges;
	const out = [];
	const y = lot.yard;
	const ca = y.x > lot.x;
	const cb = y.x + y.w < lot.x + lot.w;
	const ra = y.y > lot.y;
	const rb = y.y + y.h < lot.y + lot.h;
	if (ra) out.push({ side: "top", curb: lot.y, inward: 1, a: lot.x, b: lot.x + lot.w, cornerA: ca, cornerB: cb });
	if (rb) {
		out.push({
			side: "bottom",
			curb: lot.y + lot.h,
			inward: -1,
			a: lot.x,
			b: lot.x + lot.w,
			cornerA: ca,
			cornerB: cb,
		});
	}
	if (ca) out.push({ side: "left", curb: lot.x, inward: 1, a: lot.y, b: lot.y + lot.h, cornerA: ra, cornerB: rb });
	if (cb) {
		out.push({
			side: "right",
			curb: lot.x + lot.w,
			inward: -1,
			a: lot.y,
			b: lot.y + lot.h,
			cornerA: ra,
			cornerB: rb,
		});
	}
	return out;
}


// CID-07 probe: the biggest square of a block with no solid within REACH of it
const REACH = 128, STEP = 32;
function emptiest(w, lot) {
  const y = lot.yard ?? lot;
  const nx = Math.floor(y.w / STEP), ny = Math.floor(y.h / STEP);
  const used = new Uint8Array(nx * ny);
  for (const s of w.solids) {
    if (s.tags === "border") continue;
    if (s.x > y.x + y.w + REACH || s.x + s.w < y.x - REACH || s.y > y.y + y.h + REACH || s.y + s.h < y.y - REACH) continue;
    const i0 = Math.max(0, Math.floor((s.x - REACH - y.x) / STEP)), i1 = Math.min(nx - 1, Math.floor((s.x + s.w + REACH - y.x) / STEP));
    const j0 = Math.max(0, Math.floor((s.y - REACH - y.y) / STEP)), j1 = Math.min(ny - 1, Math.floor((s.y + s.h + REACH - y.y) / STEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) used[j * nx + i] = 1;
  }
  // largest all-free square (dp)
  const dp = new Uint16Array(nx * ny); let best = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (used[j * nx + i]) continue;
    const v = (i && j) ? 1 + Math.min(dp[(j-1)*nx+i], dp[j*nx+i-1], dp[(j-1)*nx+i-1]) : 1;
    dp[j*nx+i] = v; if (v > best) best = v;
  }
  return best * STEP;
}
const seeds = process.argv.slice(2).map(Number);
const worst = {};
for (const seed of seeds) {
  const w = W.generateTown(seed);
  for (const lot of w.lots) {
    const k = lot.kind === "block" ? (lot.program ?? lot.zone) : lot.kind;
    const e = emptiest(w, lot);
    if (!worst[k] || e > worst[k].e) worst[k] = { e, seed, x: lot.x, y: lot.y, w: lot.w, h: lot.h };
  }
}
console.log(JSON.stringify(worst, null, 1));
