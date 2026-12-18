/*
 * The mansion's roof (DESIGN_RULES EDI-28; owner 2026-12-17: "casas por fora e uma mansão de verdade"). The big house
 * of the town was a bigger box of shingles; a mansion reads from above by its slate, the chimneys at every wing and the
 * dormer windows along the slope that faces the street -- the attic rooms of a house that has rooms to spare.
 *
 * A dormer is a small gable standing out of the slope: its own two slopes (the lit one the roof's lit tone), its ridge
 * running down to the eave, and the glass of its window on the eave's side. Flat sprites at Z.roof + 3..5, drawn with
 * the roof and fading with it (`a`); at Christmas a cap of snow on each. Nothing here is a solid.
 */
import { Z } from "shared/engine/colors";
import { Camera } from "shared/engine/camera";
import { Renderer } from "shared/engine/renderer";
import type { DoorSide } from "shared/game/world";
import { SNOW, SNOW_LIT } from "./seasonArt";

interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

const BLACK = Color3.fromRGB(0, 0, 0);
const WHITE = Color3.fromRGB(255, 255, 255);
/** a dormer's window: dark glass with a white frame, as the house's own (windowStyles.ts HOME) */
const DORMER_GLASS = Color3.fromRGB(52, 66, 84);
const DORMER_FRAME = Color3.fromRGB(232, 230, 222);

/** a dormer's width along the eave, its depth up the slope, and how far its front stands from the eave */
const DORMER_W = 76;
const DORMER_D = 84;
const DORMER_IN = 40;
/** where the dormers stand along the slope (fractions of the gable): clear of the chimneys on the ridge */
const DORMER_AT: ReadonlyArray<number> = [0.2, 0.5, 0.8];

/**
 * The dormers of the mansion's main gable (`gable`, the roof part over the wing its door opens from), on the slope
 * towards the street (`side`). `tones`: the roof's lit, middle and shaded tones and its dark edge. Only when the ridge
 * runs along the street (a gable end towards the street has no slope there).
 */
export function drawDormers(
	r: Renderer,
	cam: Camera,
	gable: Rect,
	side: DoorSide | undefined,
	tones: ReadonlyArray<Color3>,
	a: number,
	snow: boolean,
): void {
	const alongX = gable.w >= gable.h;
	const front = side ?? "top";
	if (alongX !== (front === "top" || front === "bottom")) return;
	for (const k of DORMER_AT) {
		// the dormer's rect and its window strip on the eave's side
		let x: number;
		let y: number;
		let w: number;
		let h: number;
		let gx: number;
		let gy: number;
		let gw: number;
		let gh: number;
		if (alongX) {
			x = gable.x + gable.w * k - DORMER_W / 2;
			w = DORMER_W;
			h = DORMER_D;
			y = front === "top" ? gable.y + DORMER_IN : gable.y + gable.h - DORMER_IN - DORMER_D;
			gw = DORMER_W - 24;
			gh = 14;
			gx = x + DORMER_W / 2;
			gy = front === "top" ? y + 9 : y + h - 9;
		} else {
			y = gable.y + gable.h * k - DORMER_W / 2;
			h = DORMER_W;
			w = DORMER_D;
			x = front === "left" ? gable.x + DORMER_IN : gable.x + gable.w - DORMER_IN - DORMER_D;
			gw = 14;
			gh = DORMER_W - 24;
			gx = front === "left" ? x + 9 : x + w - 9;
			gy = y + DORMER_W / 2;
		}
		const cx = x + w / 2;
		const cy = y + h / 2;
		// its shadow on the slope behind it, short: it stands a little out of the roof
		r.drawRect(cam, cx + 6, cy + 6, { w, h, color: BLACK, alpha: 0.28 * a, zIndex: Z.roof + 3 });
		// its two slopes either side of a ridge that runs down to the eave: lit and shaded
		const ridgeAlongX = !alongX;
		r.drawRect(cam, cx, cy, {
			w,
			h,
			color: tones[1].Lerp(WHITE, 0.12),
			alpha: a,
			stroke: tones[3],
			strokeThickness: 2,
			strokeAlpha: a,
			zIndex: Z.roof + 4,
		});
		r.drawRect(cam, ridgeAlongX ? cx : x + w / 4, ridgeAlongX ? y + h / 4 : cy, {
			w: ridgeAlongX ? w - 4 : w / 2 - 2,
			h: ridgeAlongX ? h / 2 - 2 : h - 4,
			color: tones[0].Lerp(WHITE, 0.22),
			alpha: a,
			zIndex: Z.roof + 4,
		});
		if (snow) {
			// the snow lies on its slopes and leaves the ridge and the eaves bare (TEM-07)
			r.drawRect(cam, cx, cy, {
				w: w - 12,
				h: h - 12,
				color: SNOW,
				alpha: 0.7 * a,
				zIndex: Z.roof + 4,
			});
			r.drawRect(cam, ridgeAlongX ? cx : x + w / 4 + 2, ridgeAlongX ? y + h / 4 + 2 : cy, {
				w: ridgeAlongX ? w - 14 : w / 2 - 8,
				h: ridgeAlongX ? h / 2 - 8 : h - 14,
				color: SNOW_LIT,
				alpha: 0.6 * a,
				zIndex: Z.roof + 4,
			});
		}
		// the ridge
		r.drawRect(cam, cx, cy, {
			w: ridgeAlongX ? w - 6 : 6,
			h: ridgeAlongX ? 6 : h - 6,
			color: tones[1],
			alpha: a,
			zIndex: Z.roof + 5,
		});
		// the window on the eave's side
		r.drawRect(cam, gx, gy, {
			w: gw,
			h: gh,
			color: DORMER_GLASS,
			alpha: a,
			stroke: DORMER_FRAME,
			strokeThickness: 2,
			strokeAlpha: a,
			zIndex: Z.roof + 5,
		});
	}
}
