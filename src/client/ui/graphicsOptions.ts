/*
 * The Graphics tab's switches that need a loop of their own (Settings › Graphics, docs/DESIGN_RULES.md UI-21), started once
 * at boot (client/ui/serverNotices.ts). The others read the save where they draw: Weather effects and Screen shake in
 * client/gameLoop.ts, the quality tier in client/view/quality.ts.
 *
 *   Shadows    kept in client/view/quality.ts every frame, from the save: the run's renderer and the menus' flyover read it
 *              there, so a switch is on screen at the next frame -- over a run, and on the lobby's town behind the window
 *   Show FPS   a small chip with the frames per second, drawn only while the switch is on (nothing is built before the
 *              first time it is): "60 FPS", the mean of the last half second, written when the number changes
 *
 * Where the chip is: in the Roblox top bar at the right end of its free stretch (GuiService.TopbarInset, skin.ts `topBar`)
 * -- the strip of the screen the HUD never uses (UI-02 / UI-09) and no menu needs, so it is the same place in the lobby and
 * in a run; the save indicator keeps the left end. With no room there (no bar, or one the chip does not fit) it sits in
 * the top right corner. It takes no input and covers nothing a player aims at. Colours from the theme (UI-01), the text
 * without contour (UI-04), built once: afterwards it rewrites a text, a colour, a position or Visible -- never an
 * Instance (UI-09).
 */
import { GameContext } from "shared/game/context";
import { langGet } from "shared/data/lang";
import { setShadows } from "../view/quality";
import { topBar } from "./skin";
import { TEXT, THEME } from "./theme";
import { makeLabel, makeSurface, onLayoutChange, setDesign, uiScale, viewportSize } from "./widgets";

const RunService = game.GetService("RunService");

/** over the menus (250) and the popups (300), under the save indicator (900) and the toasts (1000) */
const FPS_Z = 890;
/** the chip in design units */
export const FPS_W = 78;
export const FPS_H = 26;
/** from the bar's buttons, or the screen's edge, design units */
const GAP = 8;
/** how long the frames are averaged before the number is written (s) */
export const FPS_WINDOW_S = 0.5;
/** under this many frames per second the number is drawn in the warning colour */
export const FPS_LOW = 30;

export class FpsCounter {
	private readonly layer: Instance;
	private readonly enabled: () => boolean;
	private readonly lang: () => number;
	private root: Frame | undefined;
	private label: TextLabel | undefined;
	private frames = 0;
	private time = 0;
	/** the number on the chip (0 = none yet) */
	private shownFps = 0;
	private low = false;

	constructor(layer: Instance, enabled: () => boolean, lang: () => number) {
		this.layer = layer;
		this.enabled = enabled;
		this.lang = lang;
	}

	/** one frame of `dt` seconds: counted while the switch is on; the chip is built the first time, hidden when it goes off */
	step(dt: number): void {
		if (!this.enabled()) {
			if (this.root !== undefined && this.root.Visible) this.root.Visible = false;
			// the window starts over when it comes on again: the first number is of the frames since, never a stale one
			this.frames = 0;
			this.time = 0;
			this.shownFps = 0;
			return;
		}
		this.frames += 1;
		this.time += dt;
		if (this.time < FPS_WINDOW_S) return;
		const fps = math.floor(this.frames / this.time + 0.5);
		this.frames = 0;
		this.time = 0;
		this.build();
		const root = this.root!;
		if (!root.Visible) root.Visible = true;
		if (fps === this.shownFps) return;
		this.shownFps = fps;
		const label = this.label!;
		label.Text = `${fps} ${langGet("FPS", this.lang())}`;
		const low = fps < FPS_LOW;
		if (low !== this.low) {
			this.low = low;
			label.TextColor3 = low ? THEME.destructive : THEME.foreground;
		}
	}

	/** what is on screen (tests): "60 FPS", or undefined while the chip is hidden or not built */
	shown(): string | undefined {
		return this.root !== undefined && this.root.Visible ? this.label?.Text : undefined;
	}

	/** the chip's root (tests) */
	frame(): Frame | undefined {
		return this.root;
	}

	private build(): void {
		if (this.root !== undefined) return;
		const root = new Instance("Frame");
		root.Name = "FpsCounter";
		root.BackgroundTransparency = 1;
		root.BackgroundColor3 = THEME.background;
		root.BorderSizePixel = 0;
		root.Active = false;
		root.Selectable = false;
		root.Visible = false;
		root.ZIndex = FPS_Z;
		setDesign(root, FPS_W, FPS_H);
		makeSurface(root, "Chip", 0, 0, FPS_W, FPS_H, "well", { zIndex: FPS_Z });
		this.label = makeLabel(root, "Text", "", 0, 0, FPS_W, FPS_H, TEXT.sm, THEME.foreground, {
			font: "label",
			zIndex: FPS_Z + 1,
		});
		this.root = root;
		onLayoutChange(root, () => this.layout());
		root.Parent = this.layer;
	}

	/** at the right end of the top bar's free stretch, or in the top right corner when it has no room (see the header) */
	private layout(): void {
		const root = this.root;
		if (root === undefined) return;
		const s = uiScale();
		const bar = topBar();
		const v = viewportSize();
		const w = math.round(FPS_W * s);
		const h = math.round(FPS_H * s);
		const gap = math.max(2, math.round(GAP * s));
		let x = v.X - w - gap;
		let y = gap;
		if (bar.h > 0) {
			const inBar = h <= bar.h - 2 && bar.freeMax - bar.freeMin >= w + gap * 2;
			if (inBar) {
				x = bar.freeMax - w - gap;
				y = math.floor((bar.h - h) / 2);
			} else {
				y = bar.h + gap;
			}
		}
		root.Position = UDim2.fromOffset(x, y);
		root.Size = UDim2.fromOffset(w, h);
	}
}

/** keeps the Graphics tab's loop-driven switches for the rest of the session (call once, at boot) */
export function startGraphicsOptions(ctx: GameContext): FpsCounter {
	const counter = new FpsCounter(
		ctx.uiLayer,
		() => ctx.save.settings.showFps,
		() => ctx.save.settings.langType,
	);
	RunService.Heartbeat.Connect(dt => {
		setShadows(ctx.save.settings.shadows);
		counter.step(dt);
	});
	return counter;
}
