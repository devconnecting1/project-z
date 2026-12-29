/*
 * The simple loading screen (DESIGN_RULES UI-17; the owner, 2026-12-28, with a picture: "Desenvolve uma tela de
 * carregamento simples dessa forma"). The screen's base colour, a small turning arc and one line at the bottom left, and
 * a thin white bar along the bottom edge. Nothing else: no name, no drift, no percentage.
 *
 * It has a ScreenGui of its own over the WHOLE screen (ScreenInsets None), like the first screen
 * (src/first/boot.client.ts), so nothing moves when one takes the other's place. That file imports nothing and writes the
 * same numbers out; `npm run test:lobby` holds the two equal.
 *
 * The screen of 2026-12-22 (the night sky, the name, the drift and the block bar) is KEPT, in client/ui/logo.ts: set
 * `LOADING_LOOK.simple` here and `SIMPLE` in src/first/boot.client.ts to false and it is the game's again.
 */
import { reducedMotion } from "./skin";
import { TEXT, THEME, fontOf } from "./theme";

const Players = game.GetService("Players");

/** which loading screen the game shows */
export const LOADING_LOOK = { simple: true };

/** the screen's ScreenGui in the PlayerGui */
export const LOADING_GUI = "LoadingScreen";
/** just under the first screen (1000), over the menus' and the admin's */
const DISPLAY_ORDER = 999;

/** the turning arc: its box, its square dots, how much of the circle they cover and how fast it turns (px, degrees) */
export const SPINNER = { x: 24, y: 22, size: 16, dot: 3, dots: 16, arc: 270, degreesPerSecond: 320 };
/** where the line starts, from the left edge, and its height */
export const STATUS = { x: 42, height: 20 };
/** the bar along the bottom edge */
export const BAR_HEIGHT = 4;
/** how faint the arc stays once everything has loaded */
const SPINNER_DONE_TRANSPARENCY = 0.75;

export interface SimpleLoadingView {
	/** the bar at `shown` (0..1), the line for the step `label`, and the arc `dt` seconds further round */
	step(shown: number, label: string, dt: number): void;
	destroy(): void;
}

function frame(parent: Instance, name: string, color: Color3, transparency = 0): Frame {
	const f = new Instance("Frame");
	f.Name = name;
	f.BorderSizePixel = 0;
	f.BackgroundColor3 = color;
	f.BackgroundTransparency = transparency;
	f.Parent = parent;
	return f;
}

/** the screen, built once; `fallback` holds it when the player has no PlayerGui (never in the game) */
export function SimpleLoading(fallback: Instance): SimpleLoadingView {
	const gui = new Instance("ScreenGui");
	gui.Name = LOADING_GUI;
	gui.ResetOnSpawn = false;
	gui.IgnoreGuiInset = true;
	gui.ScreenInsets = Enum.ScreenInsets.None;
	gui.ClipToDeviceSafeArea = false;
	gui.SafeAreaCompatibility = Enum.SafeAreaCompatibility.None;
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling;
	gui.DisplayOrder = DISPLAY_ORDER;

	const back = frame(gui, "Back", THEME.background);
	back.Size = UDim2.fromScale(1, 1);
	// swallows taps meant for whatever is behind the screen
	back.Active = true;

	const spinner = frame(back, "Spinner", THEME.background, 1);
	spinner.AnchorPoint = new Vector2(0.5, 0.5);
	spinner.Position = new UDim2(0, SPINNER.x, 1, -SPINNER.y);
	spinner.Size = UDim2.fromOffset(SPINNER.size, SPINNER.size);
	const dots = new Array<Frame>();
	for (let i = 0; i < SPINNER.dots; i++) {
		const d = frame(spinner, `Dot${i}`, THEME.mutedForeground);
		d.AnchorPoint = new Vector2(0.5, 0.5);
		d.Size = UDim2.fromOffset(SPINNER.dot, SPINNER.dot);
		dots.push(d);
	}

	const line = new Instance("TextLabel");
	line.Name = "Loading";
	line.BackgroundTransparency = 1;
	line.BackgroundColor3 = THEME.background;
	line.BorderSizePixel = 0;
	line.AnchorPoint = new Vector2(0, 0.5);
	line.Position = new UDim2(0, STATUS.x, 1, -SPINNER.y);
	line.Size = new UDim2(1, -STATUS.x * 2, 0, STATUS.height);
	line.FontFace = fontOf("sans", Enum.FontWeight.Bold);
	line.TextSize = TEXT.sm;
	line.TextColor3 = THEME.foreground;
	line.TextXAlignment = Enum.TextXAlignment.Left;
	line.Text = "Loading";
	line.Parent = back;

	const track = frame(back, "Bar", THEME.background, 1);
	track.AnchorPoint = new Vector2(0, 1);
	track.Position = UDim2.fromScale(0, 1);
	track.Size = new UDim2(1, 0, 0, BAR_HEIGHT);
	const fill = frame(track, "Fill", THEME.foreground);
	fill.Size = UDim2.fromScale(0, 1);

	let turn = 0;
	const place = (): void => {
		// the dots' centres on a circle that keeps them inside the box
		const r = (SPINNER.size - SPINNER.dot) / 2;
		for (let i = 0; i < SPINNER.dots; i++) {
			const a = math.rad(turn + (i * SPINNER.arc) / (SPINNER.dots - 1));
			dots[i].Position = new UDim2(0.5, math.cos(a) * r, 0.5, math.sin(a) * r);
		}
	};
	place();

	gui.Parent = Players.LocalPlayer?.FindFirstChildOfClass("PlayerGui") ?? fallback;

	let faded = false;
	return {
		step(shown: number, label: string, dt: number): void {
			fill.Size = UDim2.fromScale(math.clamp(shown, 0, 1), 1);
			const full = shown >= 0.999;
			// "Ready" comes before the bar has caught up on a fast device: the line says it only with the bar full
			const text = label !== "Ready" ? label : full ? "Loading complete" : "Loading";
			if (line.Text !== text) line.Text = text;
			if (full && label === "Ready") {
				if (!faded) {
					faded = true;
					for (const d of dots) d.BackgroundTransparency = SPINNER_DONE_TRANSPARENCY;
				}
			}
			if (reducedMotion()) return;
			turn = (turn + SPINNER.degreesPerSecond * dt) % 360;
			place();
		},
		destroy(): void {
			gui.Destroy();
		},
	};
}
