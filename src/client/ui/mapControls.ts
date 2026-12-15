/*
 * The full-screen map's controls (docs/DESIGN_RULES.md UI-15), over the map at the screen's corners:
 *
 *   top left      "Map"                       a small plate with the title (kept clear of the Roblox bar's buttons)
 *   top right     [ X ]                       closes (B / Backspace too: backStack.ts)
 *   bottom left   [ Legend ]                  opens / closes the legend panel above it: the eight chips, you / allies / camp,
 *                                             the two lines on how to move the map, and the minimap's switch
 *   bottom right  [ Center ] [ - ] [ + ]      back to the survivor, one zoom step out, one in
 *
 * Every control is a thumb: at least 44 px on the screen (MIN_TOUCH_PX), whatever the UI scale. They are laid out in the
 * design units of a frame that covers the WHOLE screen (so a corner is the screen's corner, not the 16:9 design space's),
 * and the sizes of the legend are enlarged on a small screen so a phone reads it (`MIN_MAP_SCALE`).
 *
 * Built once per layout (the screen changed size: `buildMapControls` again); a click creates nothing.
 */
import { MIN_TOUCH_PX } from "shared/engine/input";
import { registerBack } from "./backStack";
import { CHIPS } from "./mapDraw";
import { MAP } from "shared/engine/mapColors";
import { TEXT, THEME, fontOf } from "./theme";
import { TopBar, topBar, underTopBar } from "./skin";
import {
	Button,
	Card,
	autoFocus,
	badgeWidth,
	linkGrid,
	makeFrame,
	makeLabel,
	setButtonEnabled,
	setButtonVariant,
	setDesign,
	setVisible,
	uiScale,
	viewportSize,
} from "./widgets";

const GuiService = game.GetService("GuiService");
const BOLD = fontOf("sans", Enum.FontWeight.Bold);

/** the smallest px per design unit the map's controls and legend are drawn at: a phone's 0,62 would be 9 px text */
export const MIN_MAP_SCALE = 0.85;
/** the legend's text and rows, design units at the map's scale */
const MARGIN = 12;
const GAP = 8;

export interface MapControlsProps {
	tr: (k: string) => string;
	legendOpen: boolean;
	/** the pad's selection goes to the X (the first build of a screen, not a rebuild after a resize) */
	focus: boolean;
	minimapOn: () => boolean;
	onClose: () => void;
	onZoom: (dir: number) => void;
	onCenter: () => void;
	onLegend: (open: boolean) => void;
	onMinimap: () => void;
}

export interface MapControls {
	root: Frame;
	close: TextButton;
	zoomIn: TextButton;
	zoomOut: TextButton;
	center: TextButton;
	legendButton: TextButton;
	minimap: TextButton;
	legend: Frame;
	/** the zoom buttons' state for `level` of `max` */
	setZoom(level: number, max: number): void;
	setLegend(open: boolean): void;
	setMinimapText(): void;
	destroy(): void;
}

/** the size of a control's side in design units: a thumb on the screen, whatever the scale */
export function thumbSide(s: number): number {
	return math.max(44, math.ceil(MIN_TOUCH_PX / s));
}

function label(
	parent: Frame,
	name: string,
	text: string,
	x: number,
	y: number,
	w: number,
	h: number,
	size: number,
	color: Color3,
	z: number,
): TextLabel {
	return makeLabel(parent, name, text, x, y, w, h, size, color, { align: "left", zIndex: z });
}

/** the legend card: the chips in two columns, the key of the markers, how to move, and the minimap's switch */
function buildLegend(
	parent: Frame,
	props: MapControlsProps,
	f: number,
	side: number,
	x: number,
	bottom: number,
): { card: Frame; toggle: TextButton } {
	const { tr } = props;
	const pad = MARGIN * f;
	const row = 22 * f;
	const colW = 112 * f;
	const w = pad * 2 + colW * 2 + GAP * f;
	const line = 16 * f;
	const h = pad + row + 4 * f + row * 4 + 6 * f + row + 6 * f + line * 3 + 8 * f + side + pad;
	const card = Card(parent, "Legend", {
		x,
		y: bottom - h,
		w,
		h,
		variant: "default",
		pad,
		zIndex: 10,
	});
	makeLabel(card, "LegendTitle", tr("Legend"), pad, pad, w - pad * 2, row, TEXT.lg * f, THEME.foreground, {
		align: "left",
		font: BOLD,
		zIndex: 11,
	});
	const chip = 16 * f;
	let y = pad + row + 4 * f;
	for (let i = 0; i < CHIPS.size(); i++) {
		const c = CHIPS[i];
		const cx = pad + (i % 2) * (colW + GAP * f);
		const cy = y + math.floor(i / 2) * row;
		const box = makeFrame(card, "LegendChip", cx, cy + (row - chip) / 2, chip, chip, c.fill, {
			zIndex: 11,
			radius: 3,
			stroke: THEME.background,
		});
		makeLabel(box, "Letter", c.letter, 0, 0, chip, chip, TEXT.xs * f, c.ink, { font: "label", zIndex: 12 });
		label(
			card,
			"LegendName",
			tr(c.label),
			cx + chip + 6 * f,
			cy,
			colW - chip - 6 * f,
			row,
			TEXT.sm * f,
			THEME.foreground,
			11,
		);
	}
	y += row * 4 + 6 * f;
	const keys: Array<[Color3, string]> = [
		[MAP.you, "You"],
		[MAP.ally, "Allies"],
		[MAP.camp, "Camp"],
	];
	const keyW = (w - pad * 2) / 3;
	for (let i = 0; i < keys.size(); i++) {
		const [color, text] = keys[i];
		const kx = pad + i * keyW;
		const dot = 10 * f;
		makeFrame(card, "KeyDot", kx + 2 * f, y + (row - dot) / 2, dot, dot, color, {
			zIndex: 11,
			radius: dot / 2,
			stroke: THEME.background,
		});
		label(
			card,
			"KeyName",
			tr(text),
			kx + dot + 8 * f,
			y,
			keyW - dot - 8 * f,
			row,
			TEXT.sm * f,
			THEME.foreground,
			11,
		);
	}
	y += row + 6 * f;
	for (const hint of ["Drag to look around", "Pinch or scroll to zoom", "North is up"]) {
		label(card, "LegendHint", tr(hint), pad, y, w - pad * 2, line, TEXT.xs * f, THEME.mutedForeground, 11);
		y += line;
	}
	const toggle = Button(card, "MinimapToggle", "", {
		x: pad,
		y: h - pad - side,
		w: w - pad * 2,
		h: side,
		variant: "secondary",
		textSize: TEXT.sm * f,
		onClick: props.onMinimap,
	});
	return { card, toggle };
}

/** builds the controls over a full-screen `parent`, for the screen the viewport has now */
export function buildMapControls(parent: Frame, props: MapControlsProps): MapControls {
	const s = uiScale();
	const f = math.max(1, MIN_MAP_SCALE / s);
	const v = viewportSize();
	const dw = v.X / s;
	const dh = v.Y / s;
	const bar: TopBar = topBar();
	const side = thumbSide(s);
	const m = MARGIN * f;
	const { tr } = props;
	const root = new Instance("Frame");
	root.Name = "Controls";
	root.BackgroundTransparency = 1;
	root.BorderSizePixel = 0;
	root.Size = UDim2.fromScale(1, 1);
	root.ZIndex = 3;
	setDesign(root, dw, dh);
	root.Parent = parent;

	// a row at the top is a Roblox button's place only where its rect would run under one: then it goes below the bar
	const topY = (x: number, w: number): number =>
		underTopBar(bar, x * s, m * s, w * s) ? math.ceil(bar.h / s) + m : m;

	const close = Button(root, "Close", "X", {
		x: dw - m - side,
		y: topY(dw - m - side, side),
		w: side,
		h: side,
		size: "icon",
		variant: "destructive",
		textSize: TEXT.xl * f,
		font: BOLD,
		zIndex: 5,
		onClick: props.onClose,
	});
	registerBack(close, props.onClose);

	// the title: after the Roblox bar's buttons when it sits in the bar's row
	const titleH = 30 * f;
	const titleW = badgeWidth(tr("Map"), TEXT.lg * f, titleH) + 16 * f;
	const titleX = bar.h > 0 ? math.max(m, math.ceil(bar.freeMin / s) + m) : m;
	const title = makeFrame(root, "Title", titleX, topY(titleX, titleW), titleW, titleH, THEME.background, {
		zIndex: 4,
		transparency: 0.25,
		radius: titleH / 2,
	});
	makeLabel(title, "Text", tr("Map"), 0, 0, titleW, titleH, TEXT.lg * f, THEME.foreground, { font: BOLD, zIndex: 5 });

	const yB = dh - m - side;
	const legW = math.max(96 * f, side * 2);
	// what the legend button toggles is built after it: closures read it from here, never from a later local
	const state: { open: boolean; legend?: Frame; button?: TextButton } = { open: props.legendOpen };
	const setLegend = (open: boolean): void => {
		state.open = open;
		if (state.legend !== undefined) setVisible(state.legend, open);
		if (state.button !== undefined) setButtonVariant(state.button, open ? "default" : "secondary");
	};
	const legendButton = Button(root, "LegendButton", tr("Legend"), {
		x: m,
		y: yB,
		w: legW,
		h: side,
		variant: props.legendOpen ? "default" : "secondary",
		textSize: TEXT.sm * f,
		zIndex: 5,
		onClick: () => {
			setLegend(!state.open);
			props.onLegend(state.open);
		},
	});
	state.button = legendButton;
	const zoomIn = Button(root, "ZoomIn", "+", {
		x: dw - m - side,
		y: yB,
		w: side,
		h: side,
		size: "icon",
		variant: "secondary",
		textSize: TEXT.xl2 * f,
		font: BOLD,
		zIndex: 5,
		onClick: () => props.onZoom(1),
	});
	const zoomOut = Button(root, "ZoomOut", "-", {
		x: dw - m - side * 2 - GAP * f,
		y: yB,
		w: side,
		h: side,
		size: "icon",
		variant: "secondary",
		textSize: TEXT.xl2 * f,
		font: BOLD,
		zIndex: 5,
		onClick: () => props.onZoom(-1),
	});
	const cW = math.max(104 * f, side * 2);
	const center = Button(root, "Center", tr("Center"), {
		x: dw - m - side * 2 - GAP * f * 2 - cW,
		y: yB,
		w: cW,
		h: side,
		variant: "secondary",
		textSize: TEXT.sm * f,
		zIndex: 5,
		onClick: props.onCenter,
	});
	linkGrid([legendButton, center, zoomOut, zoomIn], 4);

	const { card: legend, toggle: minimap } = buildLegend(root, props, f, side, m, yB - GAP * f);
	state.legend = legend;
	setVisible(legend, state.open);

	const setMinimapText = (): void => {
		const text = props.minimapOn() ? tr("Minimap: on") : tr("Minimap: off");
		const inner = minimap.FindFirstChild("Label");
		if (inner !== undefined && inner.IsA("TextLabel")) inner.Text = text;
		else minimap.Text = text;
	};
	setMinimapText();

	const api: MapControls = {
		root,
		close,
		zoomIn,
		zoomOut,
		center,
		legendButton,
		minimap,
		legend,
		setZoom(level: number, max: number): void {
			// a disabled button lets go of the pad's selection: hand it to the other zoom button, so the pad keeps its place
			const heldIn = GuiService.SelectedObject === zoomIn;
			const heldOut = GuiService.SelectedObject === zoomOut;
			setButtonEnabled(zoomIn, level < max);
			setButtonEnabled(zoomOut, level > 0);
			if (heldIn && level >= max) GuiService.SelectedObject = zoomOut;
			if (heldOut && level <= 0) GuiService.SelectedObject = zoomIn;
		},
		setLegend(open: boolean): void {
			setLegend(open);
		},
		setMinimapText(): void {
			setMinimapText();
		},
		destroy(): void {
			root.Destroy();
		},
	};
	if (props.focus) autoFocus(close);
	return api;
}
