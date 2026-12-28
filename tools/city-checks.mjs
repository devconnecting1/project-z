/*
 * The city round the town (docs/DESIGN_RULES.md MP-33), checked for one seed: a sample of its blocks is laid into the
 * town's world as a walking survivor would lay them (shared/game/sprawl.ts) and held to the rules that matter there.
 * Used by validate-world.mjs (so every seed it walks, and the seed sweep, check the city too).
 *
 * The sample: the blocks along one side of the town and across one of its corners (where the city meets the ring
 * streets), a patch far out (its own districts) and the nearest big park outside the town.
 */

const CORNER = 200;
const BODY_R = 18;
const CELL = 16;

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const inside = (a, b, eps = 0.01) =>
	a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;
const rectDist = (a, b) =>
	Math.hypot(Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)), Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h)));
const NORMAL = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };

/** what a block's solids stand like, for telling two builds of it apart */
const fingerprint = data =>
	data.solids.map(s => `${s.kind}:${s.tags}:${s.x},${s.y},${s.w},${s.h}`).join(";") +
	`|${data.lot.x},${data.lot.y},${data.lot.w},${data.lot.h}`;

/** the areas of the sample, as world rects */
function sampleAreas(CP, plan, seed) {
	const cell = (c, r) => {
		const [x0, x1] = CP.cellSpan(plan, true, c);
		const [y0, y1] = CP.cellSpan(plan, false, r);
		return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
	};
	const span = (c0, r0, c1, r1) => {
		const a = cell(c0, r0);
		const b = cell(c1, r1);
		return { x: a.x + 1, y: a.y + 1, w: b.x + b.w - a.x - 2, h: b.y + b.h - a.y - 2 };
	};
	const nx = CP.townCells(plan, true);
	const ny = CP.townCells(plan, false);
	const mid = seed % Math.max(1, ny - 3);
	const areas = [
		// along the east ring street, and across the north-west corner
		span(nx, mid, nx + 1, mid + 2),
		span(-2, -2, 0, -1),
		// far out
		span(-40 - (seed % 17), 25 + (seed % 23), -38 - (seed % 17), 26 + (seed % 23)),
	];
	// the nearest big park outside the town, ring by ring
	park: for (let ring = 1; ring <= 30; ring++) {
		for (let c = -ring; c <= nx + ring; c++) {
			for (const r of [-ring, ny + ring]) {
				if (CP.blockOf(plan, c, r).park) {
					areas.push(span(c, r, c, r));
					break park;
				}
			}
		}
	}
	return areas;
}

/** walking from the block's north street: which cells of its ground are reached */
function reach(W, data, solids, ground) {
	const cols = Math.ceil(ground.w / CELL);
	const rows = Math.ceil(ground.h / CELL);
	const blocked = new Uint8Array(cols * rows);
	for (const s of solids) {
		if (!W.isBlocking(s) || s.tags === "townDoor" || !overlap(s, ground)) continue;
		const c0 = Math.max(0, Math.ceil((s.x - BODY_R - ground.x) / CELL - 0.5));
		const c1 = Math.min(cols - 1, Math.floor((s.x + s.w + BODY_R - ground.x) / CELL - 0.5));
		const r0 = Math.max(0, Math.ceil((s.y - BODY_R - ground.y) / CELL - 0.5));
		const r1 = Math.min(rows - 1, Math.floor((s.y + s.h + BODY_R - ground.y) / CELL - 0.5));
		for (let j = r0; j <= r1; j++) blocked.fill(1, j * cols + c0, j * cols + c1 + 1);
	}
	const seen = new Uint8Array(cols * rows);
	const queue = new Int32Array(cols * rows);
	let head = 0;
	let tail = 0;
	const push = i => {
		if (seen[i] === 0 && blocked[i] === 0) {
			seen[i] = 1;
			queue[tail++] = i;
		}
	};
	// every free cell of the ground's edge is the street side
	for (let i = 0; i < cols; i++) {
		push(i);
		push((rows - 1) * cols + i);
	}
	for (let j = 0; j < rows; j++) {
		push(j * cols);
		push(j * cols + cols - 1);
	}
	while (head < tail) {
		const i = queue[head++];
		const c = i % cols;
		if (c > 0) push(i - 1);
		if (c < cols - 1) push(i + 1);
		if (i >= cols) push(i - cols);
		if (i < cols * (rows - 1)) push(i + cols);
	}
	/** is any cell within `r` of (x, y) reached? */
	return (x, y, r = 40) => {
		for (let j = Math.floor((y - r - ground.y) / CELL); j <= Math.floor((y + r - ground.y) / CELL); j++) {
			for (let i = Math.floor((x - r - ground.x) / CELL); i <= Math.floor((x + r - ground.x) / CELL); i++) {
				if (i >= 0 && j >= 0 && i < cols && j < rows && seen[j * cols + i] === 1) return true;
			}
		}
		return false;
	};
}

/**
 * Checks the city round `w` (a town just generated from `seed`; blocks are added to it). `fail(rule, msg, x, y)` hears
 * each fault; answers how much was looked at.
 */
export function checkCity({ W, CP, SP }, w, seed, fail) {
	const f = w.sprawl;
	if (f === undefined) {
		fail("MP-33", "the town has no city round it", 0, 0);
		return { blocks: 0, solids: 0, parks: 0 };
	}
	const townIds = new Set(w.solids.map(s => s.id));
	for (const a of sampleAreas(CP, f.plan, seed)) SP.growArea(w, a.x, a.y, a.x + a.w, a.y + a.h);
	const blocks = [...f.blocks.values()];
	let solids = 0;
	let parks = 0;
	const ids = new Set(townIds);
	const cx = s => s.x + s.w / 2;
	const cy = s => s.y + s.h / 2;
	const bad = (rule, msg, s) => fail(rule, `city: ${msg}`, cx(s), cy(s));

	for (const block of blocks) {
		const { data, slot } = block;
		const lot = data.lot;
		solids += data.solids.length;
		if (lot.program === "central") parks++;
		if (data.solids.length >= SP.IDS_PER_BLOCK) bad("MP-33", `a block of ${data.solids.length} solids`, lot);
		for (const s of data.solids) {
			if (ids.has(s.id)) bad("MP-33", `two solids with id ${s.id}`, s);
			ids.add(s.id);
		}
		// the streets on all four sides and their crossings, laid or not (a neighbour lays the south and east ones)
		const [c, r] = [
			Math.floor(slot / (CP.CELL_REACH * 2)) - CP.CELL_REACH,
			(slot % (CP.CELL_REACH * 2)) - CP.CELL_REACH,
		];
		const b = CP.blockOf(f.plan, c, r);
		const roads = [
			...w.roads,
			CP.roadRun(f.plan, false, b.r0, b.c0, b.c1),
			CP.roadRun(f.plan, false, b.r1 + 1, b.c0, b.c1),
			CP.roadRun(f.plan, true, b.c0, b.r0, b.r1),
			CP.roadRun(f.plan, true, b.c1 + 1, b.r0, b.r1),
		];
		const junctions = [...w.junctions];
		for (let k = b.c0; k <= b.c1 + 1; k++) {
			for (let j = b.r0; j <= b.r1 + 1; j++) {
				const side = k === b.c0 || k === b.c1 + 1 || j === b.r0 || j === b.r1 + 1;
				if (side && CP.junctionAt(f.plan, k, j)) junctions.push(CP.junctionRect(f.plan, k, j));
			}
		}
		const m = 800;
		const ground = { x: lot.x - m, y: lot.y - m, w: lot.w + m * 2, h: lot.h + m * 2 };
		// its own place: the lot and the streets beside it, never a neighbour's lot
		for (const other of w.lots) {
			if (other === lot || !overlap(other, ground)) continue;
			if (overlap(other, lot)) bad("MP-33", `two lots overlap`, lot);
			for (const s of data.solids) {
				if (overlap(s, other)) bad("MP-33", `${s.kind}/${s.tags} on the next block's lot`, s);
			}
		}
		// what lies round the block: its neighbours' and the town's solids too
		const around = w.solids.filter(s => overlap(s, ground));
		const whole = data.solids.filter(s => s.parentId === undefined && s.kind !== "building");
		const builds = around.filter(s => s.kind === "building");
		for (const s of whole) {
			// cars, trees and fixtures stand clear of every building and of each other
			for (const b of builds) {
				if (
					b.id !== s.doorOf &&
					b.id !== s.bankId &&
					overlap(s, b) &&
					s.kind !== "canopy" &&
					s.doorOf === undefined
				) {
					bad("COL-02", `${s.kind}/${s.tags} inside ${b.tags} #${b.id}`, s);
				}
			}
			if (s.kind === "car") {
				for (const o of around) {
					if (o !== s && o.kind === "car" && overlap(s, o)) bad("VEI-02", `two cars in one place`, s);
				}
				const lotCar = w.lots.some(l => inside(s, l));
				if (!lotCar && !roads.some(q => inside(s, q))) bad("VEI-02", `car off the road`, s);
				if (!lotCar) {
					for (const j of junctions) {
						if (rectDist(s, j) < CORNER) {
							bad("CID-03", `car ${Math.round(rectDist(s, j))} u from an intersection`, s);
							break;
						}
					}
				}
			}
			if (s.kind === "tree") {
				for (const j of junctions) {
					const d = Math.hypot(
						Math.max(j.x - cx(s), 0, cx(s) - j.x - j.w),
						Math.max(j.y - cy(s), 0, cy(s) - j.y - j.h),
					);
					if (d < CORNER) {
						bad("VEG-01", `tree ${Math.round(d)} u from a street corner`, s);
						break;
					}
				}
			}
		}
		for (const b of data.solids) {
			if (b.kind !== "building") continue;
			for (const r of w.roads) if (overlap(b, r)) bad("EDI-05", `${b.tags} on a road`, b);
			for (const o of builds) if (o !== b && overlap(o, b)) bad("COL-02", `${b.tags} overlaps ${o.tags}`, b);
		}
		// every door is walked to from the street
		const at = reach(W, data, around, ground);
		for (const b of data.solids) {
			if (b.kind !== "building" || b.doorSide === undefined) continue;
			const n = NORMAL[b.doorSide];
			if (!at(b.doorX + n[0] * 48, b.doorY + n[1] * 48)) {
				bad("CID-05", `${b.tags}'s door cannot be reached from the street`, b);
			}
		}
		// the same block, laid again on its own, is the same block (MP-26)
		if (block === blocks[0] || lot.program === "central") {
			const before = fingerprint(data);
			const again = f.build(f.plan, CP.blockOf(f.plan, c, r));
			if (fingerprint(again) !== before) bad("MP-26", `the block of cell ${c},${r} is not the same twice`, lot);
		}
	}
	return { blocks: blocks.length, solids, parks };
}
