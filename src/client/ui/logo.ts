import { artId, artSize, onWorldArtChange } from "../view/worldArt";
import type { WorldArtName } from "../view/worldArtAssets";
import { motionTween, onLayoutChange, reducedMotion, uiScale } from "./skin";
import { mapTheme } from "shared/data/theme";
import { LOADING_LOOK, SimpleLoading } from "./loadingSimple";
import { GAME, SURFACE, TEXT, THEME, hex } from "./theme";
import { Progress, designOf, fadeText, makeFrame, makeLabel, makeScreen } from "./widgets";

/*
 * The game's name, LAST TOWN (DESIGN_RULES UI-10): the lobby's title and the splash draw the same one.
 *
 * Two drawings of it. The PIXEL WORDMARK is the store art's (docs/promo/logo/last-town-wordmark.png: the bold pixel
 * font of tools/title-font.mjs, a one-pixel outline and a hard shadow), generated with the town's art as the texture
 * `wordmark` (tools/gen-world-art.mjs) and uploaded by CI with it: three greyscale cells stacked -- the ink, the fill
 * of LAST, the fill of TOWN -- each drawn by one ImageLabel tinted with a theme token (THEME.background, GAME.brand,
 * THEME.foreground), so its colours are the theme's (UI-01). It is art, like the item icons: the ink round the
 * letters is part of the picture, not a text outline (UI-04 is about text, and the text below has none).
 *
 * The FLAT WORDMARK is text: "LAST TOWN" in `foreground` with LAST in the brand colour, RichText, no stroke (UI-04),
 * which the scrim of the flyover holds at 4,5:1 (test:contrast). It is what shows while the texture has no id (before
 * CI uploads it, or a refused upload) and once the world art is given up (client/view/worldArt.ts). With an id it is
 * never drawn, not even while the image loads: the text stood BEHIND the art and flashed through it on the way in
 * (owner, 2026-12-10), and a blink of nothing is better than that.
 *
 * The pixel wordmark keeps every texel a WHOLE number of screen pixels (like client/ui/pixelIcon.ts): its size is
 * recomputed when the screen changes, as big as its box allows at up to its design size, never bigger than the box.
 * Built once per box, the first time the texture has an id; switching between the two drawings creates nothing.
 */

/** "LAST TOWN" with LAST in the brand colour: the flat wordmark, for RichText labels */
export const WORDMARK = `<font color="${hex(GAME.brand)}">LAST</font> TOWN`;

/** the texture of the pixel wordmark (design/world-art/wordmark.png) */
const ART = "wordmark";
/** the snow that lies on it at Christmas (design/world-art/wordmarkSnow.png: one cell the size of the wordmark's) */
const SNOW_ART: WorldArtName = "wordmarkSnow";
/** the thinner snow of a small wordmark (the menu's title): a one-texel cap and no drips, so the letters stay clear */
const SNOW_THIN_ART: WorldArtName = "wordmarkSnowThin";

/**
 * its cells, top to bottom: the layer's name and the theme token it is tinted with -- the ink, then the fill of each
 * word (never plain "Town": the lobby's Town section is found by that name)
 */
export const WORDMARK_LAYERS: ReadonlyArray<[string, Color3]> = [
	["Ink", THEME.background],
	["LastFill", GAME.brand],
	["TownFill", THEME.foreground],
];

/** texels of one cell of the texture: the whole wordmark, outline and shadow included */
export function wordmarkTexels(): { w: number; h: number } {
	const size = artSize(ART);
	return { w: size.w, h: size.h / WORDMARK_LAYERS.size() };
}

export interface WordmarkView {
	/** the box: a transparent Frame, placed in the parent's design space under the name the caller gave */
	readonly frame: Frame;
	/** the flat wordmark (text): shown unless the pixel wordmark has loaded */
	readonly text: TextLabel;
	/** true when the pixel wordmark is what shows */
	showsArt(): boolean;
	/** the whole name at `transparency` (0 = opaque), now */
	setTransparency(transparency: number): void;
	/** the whole name to `transparency` over `time` s, through the kit's fade (Reduce Motion: at once) */
	fade(time: number, transparency: number): void;
}

/** every wordmark on screen: a change of the world art (an override, the art given up) repaints them */
const live = new Set<Mark>();
onWorldArtChange(() => {
	for (const m of live) m.refresh();
});

class Mark implements WordmarkView {
	readonly frame: Frame;
	readonly text: TextLabel;
	/** the pixel wordmark's holder (undefined until the texture has an id) and its three layers */
	private art: Frame | undefined;
	private readonly layers: Array<ImageLabel> = [];
	private transparency = 0;
	private readonly w: number;
	private readonly h: number;
	private readonly align: "left" | "center";
	/** the snow layer over the fills (only a wordmark asked for snow, and only once its texture has an id) */
	private snowLayer: ImageLabel | undefined;
	private readonly snow: boolean;
	private readonly snowArt: WorldArtName;

	constructor(
		parent: Instance,
		name: string,
		box: [number, number, number, number],
		size: number,
		align: "left" | "center",
		snow: boolean,
		thinSnow: boolean,
	) {
		this.snow = snow;
		this.snowArt = thinSnow ? SNOW_THIN_ART : SNOW_ART;
		const [x, y, w, h] = box;
		this.w = w;
		this.h = h;
		this.align = align;
		this.frame = makeFrame(parent, name, x, y, w, h, THEME.background, { transparency: 1 });
		this.text = makeLabel(this.frame, "Text", WORDMARK, 0, 0, w, h, size, THEME.foreground, {
			font: "display",
			align,
			rich: true,
		});
		live.add(this);
		this.frame.Destroying.Connect(() => live.delete(this));
		this.refresh();
	}

	showsArt(): boolean {
		return this.art !== undefined && this.art.Visible && !this.text.Visible;
	}

	setTransparency(transparency: number): void {
		this.transparency = transparency;
		this.text.TextTransparency = transparency;
		for (const l of this.layers) l.ImageTransparency = transparency;
		if (this.snowLayer !== undefined) this.snowLayer.ImageTransparency = transparency;
	}

	fade(time: number, transparency: number): void {
		this.transparency = transparency;
		fadeText(this.text, time, transparency);
		for (const l of this.layers) motionTween(l, time, { ImageTransparency: transparency });
		if (this.snowLayer !== undefined) motionTween(this.snowLayer, time, { ImageTransparency: transparency });
	}

	/** the drawing that fits the texture's state: the pixel wordmark once its image is in, the text otherwise */
	refresh(): void {
		const id = artId(ART);
		if (id === undefined) {
			if (this.art !== undefined) this.art.Visible = false;
			this.text.Visible = true;
			return;
		}
		const art = this.art ?? this.build();
		for (const l of this.layers) if (l.Image !== id) l.Image = id;
		art.Visible = true;
		// the snow on the letters: its own texture, so a name with no snow id yet is simply the name
		const snowId = this.snow ? artId(this.snowArt) : undefined;
		if (snowId !== undefined) {
			const snow = this.snowLayer ?? this.buildSnow(art);
			if (snow.Image !== snowId) snow.Image = snowId;
			snow.Visible = true;
		} else if (this.snowLayer !== undefined) {
			this.snowLayer.Visible = false;
		}
		// the flat text NEVER stands behind the pixel art (owner, 2026-12-10: a text "muito rápido" flashes behind the title
		// on the way into the lobby): an image still loading draws nothing, and a blink of nothing is better than a second,
		// white "LAST TOWN" through the red letters. The text is only for a name whose art has no id (none yet, or moderated)
		this.text.Visible = false;
	}

	private buildSnow(art: Frame): ImageLabel {
		const l = new Instance("ImageLabel");
		l.Name = "Snow";
		l.BackgroundTransparency = 1;
		l.BackgroundColor3 = THEME.background;
		l.BorderSizePixel = 0;
		l.Size = UDim2.fromScale(1, 1);
		l.ScaleType = Enum.ScaleType.Stretch;
		l.ResampleMode = Enum.ResamplerMode.Pixelated;
		l.ImageColor3 = THEME.foreground;
		l.ImageTransparency = this.transparency;
		// over the ink and the fills
		l.ZIndex = 3;
		l.Parent = art;
		this.snowLayer = l;
		return l;
	}

	private build(): Frame {
		const cell = wordmarkTexels();
		const art = new Instance("Frame");
		art.Name = "Art";
		art.BackgroundTransparency = 1;
		art.BackgroundColor3 = THEME.background;
		art.BorderSizePixel = 0;
		WORDMARK_LAYERS.forEach(([name, tint], i) => {
			const l = new Instance("ImageLabel");
			l.Name = name;
			l.BackgroundTransparency = 1;
			l.BackgroundColor3 = THEME.background;
			l.BorderSizePixel = 0;
			l.Size = UDim2.fromScale(1, 1);
			l.ScaleType = Enum.ScaleType.Stretch;
			l.ResampleMode = Enum.ResamplerMode.Pixelated;
			l.ImageRectOffset = new Vector2(0, cell.h * i);
			l.ImageRectSize = new Vector2(cell.w, cell.h);
			l.ImageColor3 = tint;
			l.ImageTransparency = this.transparency;
			// the ink under both fills (siblings: the higher ZIndex draws on top)
			l.ZIndex = i === 0 ? 1 : 2;
			l.Parent = art;
			this.layers.push(l);
		});
		// whole screen pixels per texel: up to the design size that fits the box, never over the box on screen
		const design = math.max(1, math.floor(math.min(this.h / cell.h, this.w / cell.w)));
		const ax = this.align === "center" ? 0.5 : 0;
		onLayoutChange(art, () => {
			const s = uiScale();
			const fit = math.floor(math.min((this.h * s) / cell.h, (this.w * s) / cell.w));
			const unit = math.max(1, math.min(math.round(design * s), fit));
			const pw = unit * cell.w;
			const ph = unit * cell.h;
			art.Size = UDim2.fromOffset(pw, ph);
			// whole-pixel offsets from the box's left (or centre) and its middle: no texel straddles two pixels
			art.Position = new UDim2(ax, -math.floor(ax * pw), 0.5, -math.floor(ph / 2));
		});
		art.Parent = this.frame;
		this.art = art;
		return art;
	}
}

/**
 * The game's name in the box (x, y, w, h) of the parent's design space: the pixel wordmark when its texture is in, the
 * flat one (display role, `size`) until then. The splash below and the lobby's title (DESIGN_RULES UI-10) draw it.
 */
export function Wordmark(
	parent: Instance,
	name: string,
	x: number,
	y: number,
	w: number,
	h: number,
	size: number,
	align: "left" | "center" = "left",
	snow = false,
	thinSnow = false,
): WordmarkView {
	return new Mark(parent, name, [x, y, w, h], size, align, snow, thinSnow);
}

/** the splash stays at least this long (the name and its subtitle fade in), and gives up waiting after the cap */
const SPLASH_MIN_S = 1.5;
const SPLASH_CAP_S = 12;
/**
 * The loading screen stays at least this long (the owner, 2026-12-22: "carregar de forma real + 3 segundos extra pra o
 * usuário usufruir do Loading"): a fast device sees the snow, the name and the bar for 5 s, a slow one waits nothing
 * extra (its real loading is longer). The bar never shows more than what has really loaded, and never fills faster
 * than this time, so on a fast device it climbs steadily instead of jumping to 100 % at once
 */
const LOADING_MIN_S = 5;
/** once at 100 %, "Ready" stays this long before the menu opens (inside LOADING_MIN_S on a fast device) */
const READY_HOLD_S = 0.5;

/** what the splash waits for (client/boot/loadGate.ts): a bar, and a line saying what is loading */
export interface SplashLoad {
	fraction: number;
	label: string;
	done: boolean;
}

/**
 * The pace of the loading screen (UI-17), whichever one is drawn: `paint` gets the share the bar shows, what the game is
 * waiting for and the seconds since the last tick, until everything is loaded (never before LOADING_MIN_S, never after
 * SPLASH_CAP_S); then `done`, once.
 */
function followLoading(
	loading: () => SplashLoad,
	paint: (shown: number, state: SplashLoad, dt: number) => void,
	done: () => void,
): void {
	const t0 = os.clock();
	let last = t0;
	let shown = 0;
	let fullAt = -1;
	const tick = (): void => {
		const now = os.clock();
		const waited = now - t0;
		const dt = now - last;
		last = now;
		const s = loading();
		// the bar only ever moves forward, a step at a time (a smooth catch-up, never a jump back), never past what has
		// really loaded, and never faster than LOADING_MIN_S from empty to full
		shown = math.max(shown, math.min(s.fraction, shown + 0.08, waited / LOADING_MIN_S));
		if (shown >= 0.999 && fullAt < 0) fullAt = waited;
		paint(shown, s, dt);
		const ready = s.done && fullAt >= 0 && waited >= LOADING_MIN_S && waited - fullAt >= READY_HOLD_S;
		if (ready || waited >= SPLASH_CAP_S) {
			done();
			return;
		}
		task.delay(0.05, tick);
	};
	task.delay(0.05, tick);
}

/**
 * splash: the game's name on the base background, in `layer`, and "Zombie Survival" under it. The two lines fade in
 * through the kit's fade (skin.ts motionTween), so under Reduce Motion they are simply there. With `loading` it is the
 * LOADING screen instead (DESIGN_RULES UI-17), which goes only when everything is loaded (followLoading): the simple one
 * (client/ui/loadingSimple.ts), or the night one below with the name, a drift and a block bar. Without it, the old
 * fixed time.
 */
export function showLogo(layer: Instance, onDone: () => void, loading?: () => SplashLoad): void {
	if (loading !== undefined && LOADING_LOOK.simple) {
		const view = SimpleLoading(layer);
		followLoading(
			loading,
			(shown, s, dt) => view.step(shown, s.label, dt),
			() => {
				view.destroy();
				onDone();
			},
		);
		return;
	}
	// the loading screen sits on the night sky (the owner asked for another background, 2026-12-22); the old splash
	// keeps the base background
	const { root, body } = makeScreen(layer, "Logo", {
		zIndex: 500,
		color: loading === undefined ? THEME.background : GAME.nightSky,
	});

	// on the loading screen at Christmas the name wears snow (the owner, 2026-12-22), like the drift behind it
	const title = Wordmark(
		body,
		"LogoTitle",
		60,
		loading === undefined ? 230 : 200,
		1000,
		110,
		84,
		"center",
		loading !== undefined && mapTheme() === "christmas",
	);
	title.setTransparency(1);

	const sub = makeLabel(
		body,
		"LogoSub",
		"Zombie Survival",
		60,
		loading === undefined ? 350 : 320,
		1000,
		50,
		TEXT.xl2,
		THEME.mutedForeground,
		{
			font: "label",
			align: "center",
		},
	);
	sub.TextTransparency = 1;

	title.fade(0.9, 0);
	task.delay(0.35, (): void => fadeText(sub, 0.9, 0));

	if (loading === undefined) {
		task.delay(SPLASH_MIN_S, (): void => {
			root.Destroy();
			onDone();
		});
		return;
	}

	// ---- the night loading screen (the owner's "Loading" made better, 2026-12-22; kept, LOADING_LOOK above): a faint drift
	// of pixels behind the name (snow while the town wears Christmas, ash the rest of the year), and a block bar that
	// follows what has loaded with its percentage and the step under it. No town, no moon, no tip
	const drift = makeDrift(body);
	// the bar's groove is the kit's well (the body's own colour): an iron plate behind it shows where the bar ends
	makeFrame(body, "LoadPlate", 304, 404, 512, 36, SURFACE.frame, { zIndex: 2 });
	const bar = Progress(body, "LoadTrack", {
		x: 310,
		y: 410,
		w: 500,
		h: 24,
		label: true,
		textSize: TEXT.sm,
		zIndex: 3,
	});
	bar.fill.Name = "LoadFill";
	const what = makeLabel(
		body,
		"LoadLabel",
		"Loading art and sounds",
		60,
		442,
		1000,
		26,
		TEXT.base,
		THEME.foreground,
		{
			font: "label",
			align: "center",
			zIndex: 3,
		},
	);
	followLoading(
		loading,
		(shown, s, dt) => {
			drift(dt);
			bar.setRatio(shown);
			bar.setText(`${math.floor(shown * 100 + 0.5)}%`);
			if (what.Text !== s.label) what.Text = s.label;
		},
		() => {
			root.Destroy();
			onDone();
		},
	);
}

/** the drift behind the loading screen: how many pixels, and how faint (the owner asked for stronger snow: 0.55-0.65) */
const DRIFT_COUNT = 48;
const DRIFT_TRANSPARENCY = 0.55;

/**
 * A faint drift of square pixels over the whole design space, built once (DRIFT_COUNT Frames, moved every tick, never
 * created again): snow falling with a slow sway while the town wears Christmas (TEM-05), grey ash drifting down and
 * to the right the rest of the year. Each pixel has its own size (6 or 8 units), speed and phase from a fixed
 * seed, so the drift looks the same every time and never clumps. Reduce Motion keeps them still. Colours from the
 * theme only (UI-01). Answers the step: `dt` seconds of drift.
 */
function makeDrift(body: Frame): (dt: number) => void {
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
