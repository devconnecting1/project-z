/*
 * Where a shot leaves the gun (docs/DESIGN_RULES.md ART-21; the owner, 2026-12-19: "a bala sai do corpo do jogador ao
 * invés de sair na ponta da arma"). The survivor holds a gun 12 u in front of the body, `gunLength` long and 3 u to
 * the right of the aim (client/view/survivorView.ts draws it there), and a bow 26 u out: the tracer, the flash, the
 * arrow and the flamethrower's fire start at that tip, on every bearing.
 *
 * What a shot HITS is still decided from the body's centre (server/sim/combat.ts traces from it): this moves where the
 * shot is SEEN to start, and where a projectile is born. A tip that would stand past a wall -- the survivor pressed
 * against it, the barrel through it -- is pulled back to the near side of that wall (`muzzlePoint` casts from the
 * body), so nothing starts on the far side of anything that stops a bullet.
 */
import { WeaponKind } from "shared/data/kinds";
import { DESIGN } from "shared/engine/constants";
import { blocksShots, raycast } from "shared/game/physics";
import type { WorldData } from "shared/game/world";

/** how long a gun of this kind is drawn in the hands (client/view/charSheets.ts reads it from here) */
export function gunLength(kind: number): number {
	if (kind === WeaponKind.Pistol) return 22;
	if (kind === WeaponKind.Shotgun) return 40;
	if (kind === WeaponKind.MG) return 50;
	if (kind === WeaponKind.Sniper) return 56;
	return 42;
}

/** where a gun's grip starts in front of the body, and how far to the right of the aim it is held */
export const GUN_GRIP = 12;
export const GUN_SIDE = 3;
/** the bow is held 26 u out, on the aim (survivorView.ts `Grip.Bow`): the arrow leaves from it */
export const BOW_REACH = 26;
/** a tip pulled back from a wall stops this far short of it */
const WALL_GAP = 2;

/** the muzzle's distance in front of the body's centre, along the aim, for a weapon of this kind */
export function muzzleForward(kind: number): number {
	if (kind === WeaponKind.Bow) return BOW_REACH;
	if (kind === WeaponKind.Melee) return DESIGN.PLAYER_ARM;
	return GUN_GRIP + gunLength(kind);
}

/** ...and its distance to the right of the aim */
export function muzzleSide(kind: number): number {
	return kind === WeaponKind.Bow || kind === WeaponKind.Melee ? 0 : GUN_SIDE;
}

export interface MuzzlePoint {
	x: number;
	y: number;
	/** how far the (possibly pulled back) tip is from the body's centre */
	dist: number;
}

/**
 * The tip of the weapon of kind `kind` held by a body at (x, y) aiming at `aim`, written into `out`. With a world, a
 * tip past something that stops a shot is pulled back to the near side of it (never through a wall).
 */
export function muzzlePoint(
	world: WorldData | undefined,
	x: number,
	y: number,
	aim: number,
	kind: number,
	out: MuzzlePoint,
): MuzzlePoint {
	const f = muzzleForward(kind);
	const s = muzzleSide(kind);
	const c = math.cos(aim);
	const n = math.sin(aim);
	const tx = c * f - n * s;
	const ty = n * f + c * s;
	let d = math.sqrt(tx * tx + ty * ty);
	if (world !== undefined && d > 0) {
		const hit = raycast(world, x, y, math.atan2(ty, tx), d, blocksShots);
		if (hit.solid !== undefined) d = math.max(0, hit.dist - WALL_GAP);
	}
	const len = math.sqrt(tx * tx + ty * ty);
	const k = len > 0 ? d / len : 0;
	out.x = x + tx * k;
	out.y = y + ty * k;
	out.dist = d;
	return out;
}
