/*
 * The world map (docs/DESIGN_RULES.md UI-15): the whole town from above, drawn like an atlas, as a FULL-SCREEN map in the
 * way of a GTA's -- relief shading, the forest of the border, the streets and the avenues, the blocks tinted by what they
 * are, every building with the short shadow it throws to the lower right, the civic buildings as lettered chips -- and
 * where you stand (no districts' names: owner, 2026-12-16). Opened with M, or by a tap on the minimap (hudNav.ts), over
 * the run: NOTHING pauses (UI-06), the town goes on behind it and the survivor stands still as with any screen.
 *
 *   ┌ Map ───────────────────────────────────────────────────────────────── X ┐
 *   │                                                                         │
 *   │       the town at 2x, dragged:  [H]  ▒▒▒▒▒▒▒▒  [B]                      │
 *   │       ◆ you   ○ allies   ■ camp                                         │
 *   │ [Legend]                                                  [Center]      │
 *   └──────────────────────────────────────────────────────────────────────────┘
 *
 * It COVERS the screen: the HUD, its touch controls, the minimap and the world's own drawing are switched off while it is up
 * (their ScreenGuis are not drawn), so nothing shows round it and it costs the phone nothing but itself. What the survivor
 * needs to know about a hit is the red flash above every screen (UI-06), which stays.
 *
 *   drag          a finger, the left mouse button, WASD / the arrows, the pad's right stick
 *   zoom          none: the map stays at 2x, the streets round you (owner, 2026-12-16: "O mapa nao vai ter zoom pra
 *                 ampliar, pois amei esse zoom da primeira imagem"); a pinch, the wheel, the + / - keys and R2 / L2 do nothing
 *   Center        back to the survivor
 *   Legend        a collapsible panel: the chips, the markers, how to move, and the minimap's switch
 *   X, M, Esc, B  close it (B / Backspace through the back stack, backStack.ts)
 *
 * What it shows is what a survivor already knows (MP-07, the GPS machine's rule): the streets, the buildings, the civic
 * buildings a roof sign names (ART-07) and the camp they built, and the allies of the co-op (no PvP, so no secret). Never
 * a zombie, never what a building holds. The picture is built ONCE (a frame after it opens, ~3,500 Frames on a PC, ~1,300 on
 * a phone) and a drag only moves one container (mapStage.ts); only the markers move, every frame; all of
 * it is destroyed with the screen.
 */
import { GameContext } from "shared/game/context";
import { MAP } from "shared/engine/mapColors";
import { buildMapModel } from "shared/game/mapModel";
import { WorldData } from "shared/game/world";
import { langGet } from "shared/data/lang";
import { inputDevice } from "./device";
import { MapControls, buildMapControls } from "./mapControls";
import { CHIPS, drawTown, mapHeightFor } from "./mapDraw";
import { MapGestureSink, MapGestures, attachMapGestures } from "./mapGestures";
import { MapStage } from "./mapStage";
import { allyMarks, netActive } from "../net/netClient";
import { makeScreen, onLayoutChange, uiScale, viewportSize } from "./widgets";

export { CHIPS, drawTown, mapHeightFor };

/** where the player, the allies and the camp are, read every frame (the map never holds the world's own lists) */
export interface MapFeed {
	player: () => [number, number];
	/** the friends to draw; left out, every living friend on the server (MP-32: near, or past the interest ring) */
	allies?: () => Array<[number, number]>;
	camp: () => [number, number] | undefined;
	/** the screen closed itself (its X, B / Back): the owner must forget it, or it holds the survivor still for good */
	closed?: () => void;
}

/** the one level the map shows (2x: the streets round you). mapCamera.ts keeps its four steps; the screen uses this one */
export const MAP_LEVEL = 1;
/** whether the legend was left open; with no choice yet, a big screen opens it and a small one does not */
let rememberedLegend: boolean | undefined;

/** the full-screen map over the run; returns what closes it */
export function showWorldMap(ctx: GameContext, world: WorldData, feed: MapFeed): () => void {
	const tr = (k: string): string => langGet(k, ctx.save.settings.langType);
	// with the city going on round the town (MP-33) the map is the window of it round the survivor, the town's size:
	// standing in the town's middle, that is the town
	const [at0, at1] = feed.player();
	const window =
		world.sprawl === undefined
			? undefined
			: {
					x: math.floor(at0 - world.width / 2),
					y: math.floor(at1 - world.height / 2),
					w: world.width,
					h: world.height,
				};
	const model = buildMapModel(world, window);
	// it covers the screen: the HUD (and its touch controls) and the world are not drawn behind it, and take no input
	const hudWas = ctx.hudGui.Enabled;
	const worldWas = ctx.screen.Enabled;
	ctx.hudGui.Enabled = false;
	ctx.screen.Enabled = false;
	// over the run, opaque: the sea is the map's own ground
	const { root } = makeScreen(ctx.uiLayer, "WorldMap", { color: MAP.sea, transparency: 0, zIndex: 260 });
	let closed = false;
	let conn: RBXScriptConnection | undefined;
	let gestures: MapGestures | undefined;
	let controls: MapControls | undefined;

	const view = new Instance("Frame");
	view.Name = "View";
	view.BackgroundTransparency = 1;
	view.BorderSizePixel = 0;
	view.Size = UDim2.fromScale(1, 1);
	view.ClipsDescendants = true;
	view.ZIndex = 1;
	view.Parent = root;
	// what the fingers land on: under the town (whose Frames take no input), over nothing
	const surface = new Instance("TextButton");
	surface.Name = "Surface";
	surface.Size = UDim2.fromScale(1, 1);
	surface.BackgroundTransparency = 1;
	surface.Text = "";
	surface.AutoButtonColor = false;
	surface.Selectable = false;
	surface.ZIndex = 1;
	surface.Parent = view;

	const v = viewportSize();
	// a phone, and the Graphics setting on Low, skip the trees and the shadows (a third of the Frames)
	const detail = ctx.save.settings.graphics !== 2 && inputDevice() !== "touch";
	const stage = new MapStage(view, world, model, tr, detail, v.X, v.Y, MAP_LEVEL);
	const [px, py] = feed.player();
	stage.focus(px, py);
	stage.updateMarkers([px, py], alliesOf(feed), feed.camp());
	// the screen is up at once and the town (thousands of Frames) is drawn the frame after: a tap on the minimap answers on
	// the spot instead of stalling a phone (owner, 2026-12-10: "demora pra abrir"). Everything it draws carries its own
	// ZIndex, so the later frame lands in the right order
	let drawn = false;
	task.defer(() => {
		if (closed) return;
		stage.draw();
		drawn = true;
	});

	const close = (): void => {
		if (closed) return;
		closed = true;
		conn?.Disconnect();
		gestures?.destroy();
		root.Destroy();
		ctx.hudGui.Enabled = hudWas;
		ctx.screen.Enabled = worldWas;
		feed.closed?.();
	};
	const center = (): void => {
		const [x, y] = feed.player();
		stage.focus(x, y);
	};
	const sink: MapGestureSink = {
		drag(dx: number, dy: number): void {
			stage.drag(dx, dy);
		},
		zoom(): void {
			// the zoom is fixed (MAP_LEVEL): a pinch, the wheel, + / - and R2 / L2 leave the map as it is
		},
		center(): void {
			center();
		},
		view(): [number, number] {
			return [stage.sp.vw, stage.sp.vh];
		},
	};
	gestures = attachMapGestures(surface, sink);

	// the controls, and again whenever the screen changes size: their sizes are px
	let key = "";
	let first = true;
	const layoutKey = (): string => {
		const s = viewportSize();
		return `${s.X}x${s.Y}@${uiScale()}`;
	};
	const settings = ctx.save.settings;
	const build = (): void => {
		const s = viewportSize();
		const now = layoutKey();
		if (now !== key) {
			if (key !== "") stage.layout(s.X, s.Y);
			key = now;
		}
		controls?.destroy();
		controls = buildMapControls(root, {
			tr,
			legendOpen: rememberedLegend ?? (s.X >= 1000 && s.Y >= 560),
			focus: first,
			minimapOn: () => settings.minimap,
			onClose: close,
			onCenter: center,
			onLegend: open => {
				rememberedLegend = open;
			},
			onMinimap: () => {
				settings.minimap = !settings.minimap;
				controls?.setMinimapText();
			},
		});
		first = false;
	};
	onLayoutChange(root, build);

	// the marks every frame: at a tenth of a second an ally or you stepped across the map (owner, 2026-12-17: "fluídos ao
	// invés de andarem pulando"); updateMarkers writes only what moved
	conn = game.GetService("RunService").RenderStepped.Connect((dt: number): void => {
		gestures?.step(dt);
		if (drawn) stage.grow();
		stage.updateMarkers(feed.player(), alliesOf(feed), feed.camp());
	});
	return close;
}

/** (MP-32) the friends of the feed, or every living friend the server pins: across town as well as close by */
function alliesOf(feed: { allies?: () => Array<[number, number]> }): Array<[number, number]> {
	if (feed.allies !== undefined) return feed.allies();
	const out = new Array<[number, number]>();
	if (netActive()) for (const a of allyMarks()) out.push([a.x, a.y]);
	return out;
}
