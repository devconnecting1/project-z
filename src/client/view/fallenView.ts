/*
 * MP-29, the fallen survivor (the owner, 2026-12-16: "faz sentido aparecer meu boneco ao morrer? Porquê não aparece
 * o boneco morto? E tem que aparecer um texto em cima do boneco dizendo que vai surgir no dia seguinte").
 *
 * A survivor who dies stays where they fell, lying still and darkened (client/view/survivorView.ts `look.dead`), for
 * everybody -- their own screen included -- until daybreak or a Rebirth stands them up. Over the body, under their
 * name, one line says when: "Wakes at daybreak in 3:06" by night, "Wakes in 3:06" by day (a death in daylight waits
 * one whole night, UI-13). The body has no light, blocks nobody and is never a zombie's target: all of that was
 * already the server's rule for the dead (shared/sim/playerMove.ts, server/sim/life.ts); this only draws it.
 *
 * The count is the client's estimate, by the very rule the server arms its own (`daybreakWaitSeconds`): from the
 * moment this client first saw that survivor dead, the wait the clock gave then, and never past the next daybreak.
 * By night it is exact (the world clock); by day it is exact for a death seen as it happened, and at most one night
 * long for a body that was already lying there when this client arrived. The wire carries nothing new.
 *
 * Nothing is built inside a frame: one `WakeTag` per plate, built the first time its survivor falls.
 */
import { daybreakWaitSeconds } from "shared/sim/clock";
import { langGet } from "shared/data/lang";
import { RADIUS, TEXT, THEME, TRANSPARENCY, fontOf, space } from "../ui/theme";
import { addStroke, onLayoutChange, uiScale } from "../ui/widgets";

/** what the wake line needs from the world clock this frame (client/systems/daynight.ts) */
export interface WakeClock {
	dayTime: number;
	/** real seconds until 06:00 by the world clock */
	untilDaybreak: number;
	night: boolean;
}

/** M:SS, never negative (the same count as the death screen's, client/onboarding/gameOver.ts `countdown`) */
function mss(seconds: number): string {
	const total = math.max(0, math.ceil(seconds));
	return string.format("%d:%02d", math.floor(total / 60), total % 60);
}

/** the line over a fallen body: "Wakes at daybreak in 3:06" by night, "Wakes in 3:06" by day */
export function wakeText(seconds: number, night: boolean): string {
	return `${langGet(night ? "Wakes at daybreak in" : "Wakes in", 0)} ${mss(seconds)}`;
}

/**
 * Per survivor (by userId), when this client first saw them dead and the wait the clock gave then. `left` answers
 * the seconds still to go; `keep` forgets whoever is no longer dead, so the next death starts a new count.
 */
export class WakeEstimate {
	private readonly since = new Map<number, { at: number; budget: number }>();
	private readonly live = new Set<number>();

	/** seconds until this survivor wakes, by the server's own rule; `clock` is any steady seconds clock */
	left(userId: number, clock: number, wc: WakeClock): number {
		this.live.add(userId);
		let e = this.since.get(userId);
		if (e === undefined) {
			e = { at: clock, budget: daybreakWaitSeconds(wc.dayTime) };
			this.since.set(userId, e);
		}
		return math.max(0, math.min(wc.untilDaybreak, e.budget - (clock - e.at)));
	}

	/** once a frame, after every `left`: whoever was not asked about is standing (or gone) */
	keep(): void {
		const gone = new Array<number>();
		for (const [id] of this.since) if (!this.live.has(id)) gone.push(id);
		for (const id of gone) this.since.delete(id);
		this.live.clear();
	}
}

/** design sizes (screen px before the UI scale) */
const TAG_TEXT = TEXT.xs;
const TAG_PAD_X = 6;
const TAG_PAD_Y = 2;

/**
 * The wake line itself: a small dark tag that sits on top of the nameplate, where a hurt survivor's bar would be
 * (the dead have no bar). Same layer as the plates, so it stays readable in the dark (MP-08).
 */
export class WakeTag {
	private readonly label: TextLabel;
	private scale = 1;
	private shown = false;
	private lastText = "";
	private lastX = math.huge;
	private lastY = math.huge;

	constructor(parent: GuiObject, zIndex: number) {
		const label = new Instance("TextLabel");
		label.Name = "Wake";
		label.AnchorPoint = new Vector2(0.5, 1);
		label.AutomaticSize = Enum.AutomaticSize.XY;
		label.Size = UDim2.fromOffset(0, 0);
		label.BackgroundColor3 = THEME.popover;
		label.BackgroundTransparency = TRANSPARENCY.nameplate;
		label.BorderSizePixel = 0;
		label.TextColor3 = THEME.foreground;
		label.FontFace = fontOf("mono", Enum.FontWeight.Bold);
		// the line is built from two translated halves and a count: Roblox's own pass would see a new string a second
		label.AutoLocalize = false;
		label.Text = "";
		label.Visible = false;
		label.ZIndex = zIndex;
		const corner = new Instance("UICorner");
		corner.Parent = label;
		addStroke(label, THEME.border);
		const pad = new Instance("UIPadding");
		pad.Parent = label;
		label.Parent = parent;
		onLayoutChange(label, () => {
			const s = uiScale();
			this.scale = s;
			const px = (v: number): number => math.max(1, math.round(v * s));
			label.TextSize = px(TAG_TEXT);
			corner.CornerRadius = new UDim(0, px(RADIUS.sm));
			pad.PaddingLeft = new UDim(0, px(TAG_PAD_X));
			pad.PaddingRight = new UDim(0, px(TAG_PAD_X));
			pad.PaddingTop = new UDim(0, px(TAG_PAD_Y));
			pad.PaddingBottom = new UDim(0, px(TAG_PAD_Y));
			this.lastY = math.huge;
		});
		this.label = label;
	}

	/** `x, y`: the screen point the nameplate hangs from; the tag sits just above it */
	show(x: number, y: number, text: string): void {
		if (!this.shown) {
			this.shown = true;
			this.label.Visible = true;
		}
		if (text !== this.lastText) {
			this.lastText = text;
			this.label.Text = text;
		}
		const ty = y - math.max(1, math.round(space(0.5) * this.scale));
		if (x !== this.lastX || ty !== this.lastY) {
			this.lastX = x;
			this.lastY = ty;
			this.label.Position = UDim2.fromOffset(x, ty);
		}
	}

	hide(): void {
		if (!this.shown) return;
		this.shown = false;
		this.label.Visible = false;
	}

	destroy(): void {
		this.label.Destroy();
	}
}
