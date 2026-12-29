/*
 * The drift of square pixels behind a screen (DESIGN_RULES UI-17, UI-10): snow while the town wears Christmas, ash
 * the rest of the year. The night loading screen (client/ui/logo.ts) and the home menu (client/ui/lobbyHome.ts) use it.
 */
import { mapTheme } from "shared/data/theme";
import { reducedMotion } from "./skin";
import { THEME } from "./theme";
import { designOf, makeFrame } from "./widgets";

/** how many pixels, and how faint (the owner asked for stronger snow: 0.55-0.65) */
const DRIFT_COUNT = 48;
const DRIFT_TRANSPARENCY = 0.55;

/**
 * A faint drift of square pixels over the whole design space of `body`, built once (DRIFT_COUNT Frames, moved every
 * tick, never created again): snow falling with a slow sway while the town wears Christmas (TEM-05), grey ash
 * drifting down and to the right the rest of the year. Each pixel has its own size (6 or 8 units), speed and phase
 * from a fixed seed, so the drift looks the same every time and never clumps. Reduce Motion keeps them still. Colours
 * from the theme only (UI-01). Answers the step: `dt` seconds of drift.
 */
export function makeDrift(body: Frame): (dt: number) => void {
	const snow = mapTheme() === "christmas";
	const color = snow ? THEME.foreground : THEME.mutedForeground;
	// a fixed seed (a little LCG: the same drift every time, in Luau and in the Node tests alike)
	let seed = 20261222;
	const rand = (): number => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return seed / 2147483648;
	};
	const [W, H] = designOf(body);
	const flakes = new Array<{ f: Frame; x: number; y: number; vx: number; vy: number; phase: number; size: number }>();
	for (let i = 0; i < DRIFT_COUNT; i++) {
		const size = (rand() < 0.5 ? 3 : 4) * 2;
		const x = rand() * W;
		const y = rand() * H;
		// ZIndex 0: under the name, the line and the bar (all 1 or more), whatever order they were made in -- at 1 the
		// flakes, made last, drew over the letters (the owner's picture, 2026-12-22)
		const f = makeFrame(body, `Drift${i}`, x, y, size, size, color, {
			zIndex: 0,
			transparency: DRIFT_TRANSPARENCY + rand() * 0.1,
		});
		flakes.push({
			f,
			x,
			y,
			// snow falls 14-26 units a second; ash drifts slower, a little sideways
			vx: snow ? 0 : 6 + rand() * 6,
			vy: snow ? 14 + rand() * 12 : 8 + rand() * 8,
			phase: rand() * math.pi * 2,
			size,
		});
	}
	let t = 0;
	return (dt: number): void => {
		if (reducedMotion()) return;
		t += dt;
		for (const p of flakes) {
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			if (p.y > H) p.y -= H + p.size;
			if (p.x > W) p.x -= W + p.size;
			// the sway: a snowflake rocks a few units side to side, ash barely
			const sway = math.sin(t * 0.8 + p.phase) * (snow ? 6 : 2);
			p.f.Position = UDim2.fromScale((p.x + sway) / W, p.y / H);
		}
	};
}
