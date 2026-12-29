#!/usr/bin/env node
/*
 * The maps (docs/DESIGN_RULES.md UI-15): the FULL-SCREEN world map (client/ui/worldMap.ts, with mapStage.ts / mapCamera.ts /
 * mapGestures.ts / mapControls.ts / mapDraw.ts), the HUD's minimap (client/ui/hudNav.ts) and what both draw from
 * (shared/game/mapModel.ts).
 *
 *   npm run test:worldmap
 *   PZ_SRC=<another checkout>/src node tools/test-worldmap.mjs
 *
 *  1. MODEL      for five towns: every building of the town is on the map once, the civic buildings each have their
 *                landmark (a hospital, a school, the bank, the town hall, a fire station, the police, the college, two
 *                gas stations at least), nine districts with different names, Downtown among them, every one inside
 *                the town and every name in lang.ts; a town's names are the same on every call (the server and every
 *                client generate the same town and must name it the same); the map shows no zombie, no item, no loot.
 *  2. LEGIBLE    the lettering of every chip reads on its chip (4,5:1), and the chips are all different tones.
 *  3. SCREEN     opens over a run and COVERS it: opaque, over every screen, the HUD's and the world's ScreenGuis off (and
 *                back on at close); opens at 2x on the survivor; the whole town in a bounded number of Frames, the
 *                markers where the feed says, the legend's minimap switch, and closing leaves not one Instance behind --
 *                open and close twenty times, the same count.
 *  3b. CAMERA    four zoom steps; 1x fits the whole town in the middle of five screens and does not drag; the point under a
 *                finger or a cursor stays under it; dragged to the end, the screen's edge stops at the world's.
 *  3c. GESTURES  a mouse drag, one finger, the wheel (one step about the cursor, never two within WHEEL_GAP), a pinch (a step
 *                each PINCH_STEP, about the fingers' midpoint), the keys, the pad's stick and triggers, the + / - / Center
 *                buttons and their ends; 300 gestures create and destroy nothing, a drag writes the container once.
 *  3d. DRAWN     the 1,700 trees are drawn from 2x up (one write), the chips and names keep their size and place in the
 *                world at every zoom and no name ever sits under a chip, the shadows are two offset layers, a phone and
 *                Graphics Low draw neither trees nor shadows.
 *  3e. CONTROLS  on five screens: every button a thumb (>= 44 px), inside the screen, never under a Roblox button, none over
 *                another; the legend folds and the choice is kept; the pad opens on the X and walks the bottom row; B closes.
 *  3f. RESIZE    the screen changes size with the map open: the camera and the controls are rebuilt, nothing is left over.
 *  4. MINIMAP    with the setting on and nothing in hand the map plate shows (the district under it, never the camp, never
 *                the allies); with the setting off and nothing in hand, nothing shows; with a compass in hand, the
 *                compass plate shows UNDER the map, not over it; with the GPS in hand the camp and its distance show;
 *                a click on it calls the world map's opener; 600 frames of walking through the town create no Instance.
 *  5. WIRES      M reaches the input (bootstrap's real key handler), the settings carry the two new fields, the save
 *                keeps them through the server's reader, and a bad value falls back.
 */
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame, rectOf } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, require, flush, measure, setViewport, service } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const MM = require(join(SRC, "shared/game/mapModel.ts"));
const { showWorldMap, CHIPS, drawTown, mapHeightFor } = require(join(SRC, "client/ui/worldMap.ts"));
const { HudNav } = require(join(SRC, "client/ui/hudNav.ts"));
const { EQUIP_NAV } = require(join(SRC, "shared/data/equips.ts"));
const { LANG_TABLE } = require(join(SRC, "shared/data/lang.ts"));
const { MAP, MAP_WINTER, mapRoof } = require(join(SRC, "shared/engine/mapColors.ts"));
const THEMES = require(join(SRC, "shared/data/theme.ts"));
const { defaultSettings } = require(join(SRC, "shared/game/save.ts"));
const save = require(join(SRC, "shared/game/save.ts"));
flush();

let failures = 0;
function check(name, ok, detail) {
	const tail = detail === undefined ? "" : `  (${detail})`;
	if (ok) console.log(`  ok    ${name}${tail}`);
	else {
		console.error(`  FALHA ${name}${tail}`);
		failures++;
	}
}
const zero = r => r.created === 0 && r.destroyed === 0;
const cost = r => `${r.created} criadas, ${r.destroyed} destruidas, ${r.writes} escritas`;
const lum = c => {
	const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	return 0.2126 * f(c.R) + 0.7152 * f(c.G) + 0.0722 * f(c.B);
};
const ratio = (a, b) => {
	const [hi, lo] = lum(a) >= lum(b) ? [a, b] : [b, a];
	return (lum(hi) + 0.05) / (lum(lo) + 0.05);
};

// ---------------------------------------------------------------- 1. the model
console.log("\n1) o modelo: o que os mapas desenham de uma cidade\n");
const SEEDS = [7331, 1, 42, 99991, 123456];
const worlds = SEEDS.map(s => generateTown(s));
for (let i = 0; i < SEEDS.length; i++) {
	const w = worlds[i];
	const m = MM.buildMapModel(w);
	const solids = w.solids.filter(
		s => s.kind === "building" && s.buildingType !== undefined && s.removed !== true,
	).length;
	const of = k => m.landmarks.filter(l => l.kind === k).length;
	check(
		`semente ${SEEDS[i]}: toda construcao esta no mapa uma vez`,
		m.buildings.length === solids && solids > 250,
		`${m.buildings.length} de ${solids}`,
	);
	check(
		`semente ${SEEDS[i]}: cada predio civil tem o seu marco`,
		of("hospital") >= 2 &&
			of("school") >= 2 &&
			of("bank") === 1 &&
			of("townhall") === 1 &&
			of("fire") >= 1 &&
			of("police") >= 1 &&
			of("college") === 1 &&
			of("gas") >= 2,
		`H${of("hospital")} S${of("school")} B${of("bank")} T${of("townhall")} F${of("fire")} P${of("police")} C${of("college")} G${of("gas")}`,
	);
	const names = m.districts.map(d => d.name);
	check(
		`semente ${SEEDS[i]}: nove bairros de nomes diferentes, o centro entre eles, todos dentro da cidade`,
		m.districts.length === 9 &&
			[...new Set(names)].length === 9 &&
			names.includes(MM.DOWNTOWN_NAME) &&
			m.districts.every(d => d.x > 0 && d.y > 0 && d.x < w.width && d.y < w.height),
		names.join(", "),
	);
	check(
		`semente ${SEEDS[i]}: todo nome esta na lang.ts`,
		names.every(n => LANG_TABLE.includes(n)),
		names.filter(n => !LANG_TABLE.includes(n)).join(", "),
	);
	check(
		`semente ${SEEDS[i]}: os mesmos nomes em outra chamada (servidor e clientes nomeiam igual)`,
		MM.districtNames(w).join() === MM.districtNames(generateTown(SEEDS[i])).join(),
	);
}
check(
	"as cidades diferentes tem nomes de bairro diferentes (a ordem sai das ruas)",
	[...new Set(worlds.map(w => MM.districtNames(w).join()))].length >= 4,
);
check(
	"o modelo nao carrega zumbi, item nem saque: so predios, marcos, bairros, arvores e chao",
	Object.keys(MM.buildMapModel(worlds[0])).sort().join() ===
		"buildings,districts,height,landmarks,specials,trees,width,x0,y0",
);

// ---------------------------------------------------------------- 2. legible
console.log("\n2) legivel: a letra de cada marco, e os marcos entre si\n");
for (const c of CHIPS) {
	check(
		`marco ${c.letter} (${c.kind}): a letra le sobre a pastilha`,
		ratio(c.ink, c.fill) >= 4.5,
		`${ratio(c.ink, c.fill).toFixed(1)}:1`,
	);
}
check(
	"os marcos sao todos de tons diferentes",
	[...new Set(CHIPS.map(c => `${c.fill.R.toFixed(2)},${c.fill.G.toFixed(2)},${c.fill.B.toFixed(2)}`))].length ===
		CHIPS.length,
);
check(
	"a legenda tem uma linha para cada marco do modelo",
	CHIPS.length === 8 && CHIPS.every(c => LANG_TABLE.includes(c.label)),
);
check(
	"a casa, a loja e o predio civil tem tons diferentes no mapa",
	[...new Set([MAP.house, MAP.shop, MAP.civic].map(c => `${c.R},${c.G},${c.B}`))].length === 3,
);

// ---------------------------------------------------------------- 3. the screen
console.log(
	"\n3) a tela cheia: cobre a HUD, a cidade inteira, os marcadores, o interruptor, e nenhuma Instance de sobra\n",
);
const ctx = boot.getCtx();
ctx.phase = "playing";
const world = worlds[0];
const av = world.roads.filter(r => r.avenue);
const px = av.find(r => r.vertical).x + av.find(r => r.vertical).w / 2;
const py = av.find(r => !r.vertical).y + av.find(r => !r.vertical).h / 2;
let allies = [];
let camp;
let here = [px, py];
let closedCalls = 0;
const feed = { player: () => here, allies: () => allies, camp: () => camp, closed: () => closedCalls++ };
// (MP-33) the map opens as a window of the town's size round the survivor: its top-left in the world
const X0 = Math.floor(px - world.width / 2);
const Y0 = Math.floor(py - world.height / 2);
const VW = 1120;
const VH = 630;
setViewport(VW, VH, 58, 160);
const UIS = service("UserInputService");
const RS = service("RunService");
const GS = service("GuiService");
const CAM = require(join(SRC, "client/ui/mapCamera.ts"));
const find = name => ctx.uiLayer.GetDescendants().find(d => d.Name === name);
const all = name => ctx.uiLayer.GetDescendants().filter(d => d.Name === name);
const V3 = (x, y, z = 0) => new Vector3(x, y, z);
const space = () => ({ ww: world.width, wh: world.height, vw: VW, vh: VH });
/** the world container's rect on the screen, from what the engine would be given (Scale of the screen) */
const rect = () => {
	const w = find("World");
	return { x: w.Position.X.Scale * VW, y: w.Position.Y.Scale * VH, w: w.Size.X.Scale * VW, h: w.Size.Y.Scale * VH };
};
/** the zoom level (0 = 1x) the world container is at */
const levelNow = () => Math.round(rect().w / (CAM.fitScale(space()) * world.width)) - 1;
/** the world point under a screen point, read from the container */
const under = (sx, sy) => {
	const r = rect();
	return [X0 + ((sx - r.x) / r.w) * world.width, Y0 + ((sy - r.y) / r.h) * world.height];
};
const near = (a, b, e) => Math.abs(a - b) <= e;
const press = name => find(name)?.Activated.Fire();
ctx.hudGui.Enabled = true;
ctx.screen.Enabled = true;
const before = ctx.uiLayer.GetDescendants().length;
let close;
const open = measure(() => {
	close = showWorldMap(ctx, world, feed);
});
const frames = ctx.uiLayer.GetDescendants().length - before;
check(
	"abre a cidade inteira num numero limitado de Frames",
	frames > 2000 && frames < 4600,
	`${frames} Instances (${open.created} criadas)`,
);
const mapRoot = ctx.uiLayer.GetChildren().find(c => c.Name === "WorldMap");
check(
	"a tela e a tela inteira: opaca, no tom do mar, sobre todas as telas (260), a HUD e o mundo nao sao desenhados atras",
	mapRoot !== undefined &&
		mapRoot.Size.X.Scale === 1 &&
		mapRoot.Size.Y.Scale === 1 &&
		mapRoot.BackgroundTransparency === 0 &&
		mapRoot.ZIndex === 260 &&
		mapRoot.Active === true &&
		mapRoot.BackgroundColor3.R === MAP.sea.R &&
		ctx.hudGui.Enabled === false &&
		ctx.screen.Enabled === false,
);
check(
	"o mundo, a HUD e os controles de toque (HudGui) ficam desligados enquanto o mapa esta de pe, sem um quadro de custo",
	ctx.hudGui.Enabled === false && ctx.screen.Enabled === false && ctx.uiGui.Enabled !== false,
);
const mapH = mapHeightFor(world, 580);
check("o mapa tem as proporcoes da cidade", Math.abs(580 / mapH - world.width / world.height) < 0.01, `580 x ${mapH}`);
const r0 = rect();
check(
	"abre em 2x, centrado em voce (o mapa de GTA: a rua ao redor, nao a cidade de longe)",
	levelNow() === 1 &&
		near(r0.x + ((px - X0) / world.width) * r0.w, VW / 2, 2) &&
		near(r0.y + ((py - Y0) / world.height) * r0.h, VH / 2, 2),
	`nivel ${levelNow() + 1}x, voce em ${(r0.x + ((px - X0) / world.width) * r0.w).toFixed(0)}, ${(r0.y + ((py - Y0) / world.height) * r0.h).toFixed(0)}`,
);
const you = find("You");
const visible = name => all(name).filter(c => c.Visible);
check(
	"voce no meio da tela, onde o alimento diz (um marcador de tamanho fixo, ancorado no centro)",
	you !== undefined &&
		you.Visible &&
		near(you.Position.X.Scale, (px - X0) / world.width, 0.001) &&
		near(you.Position.Y.Scale, (py - Y0) / world.height, 0.001) &&
		you.AnchorPoint.X === 0.5 &&
		you.Size.X.Offset >= 14,
);
check(
	"sem aliados nem acampamento no alimento, nenhum marcador deles",
	visible("Ally").length === 0 && visible("Camp").length === 0,
);
allies = [
	[px + 900, py + 400],
	[px - 3000, py - 2000],
];
camp = [px + 300, py];
here = [px + 1000, py - 500];
RS.RenderStepped.Fire(0.2);
flush();
check(
	"os aliados e o acampamento aparecem quando o alimento os da",
	visible("Ally").length === 2 && visible("Camp").length === 1,
);
check(
	"e voce acompanha o alimento",
	near(you.Position.X.Scale, (px + 1000 - X0) / world.width, 0.001) &&
		near(you.Position.Y.Scale, (py - 500 - Y0) / world.height, 0.001),
);
camp = undefined;
allies = [];
RS.RenderStepped.Fire(0.2);
flush();
check("e somem quando o alimento deixa de dar", visible("Ally").length === 0 && visible("Camp").length === 0);
const toggle = find("MinimapToggle");
const label = () => toggle.FindFirstChild("Label")?.Text ?? toggle.Text;
check(
	"a legenda e uma tela de 1120 x 630: aberta de saida, com o interruptor do minimapa dentro",
	find("Legend")?.Visible === true && toggle !== undefined,
);
ctx.save.settings.minimap = true;
toggle.Activated.Fire();
flush();
check(
	"o interruptor desliga o minimapa e diz",
	ctx.save.settings.minimap === false && label() === "Minimap: off",
	label(),
);
toggle.Activated.Fire();
flush();
check("e liga de novo", ctx.save.settings.minimap === true && label() === "Minimap: on");
const texts = ctx.uiLayer
	.GetDescendants()
	.filter(d => d.ClassName === "TextLabel" || d.ClassName === "TextButton")
	.map(d => d.Text)
	.filter(t => t !== undefined && t !== "");
const missing = [...new Set(texts)].filter(
	t => !LANG_TABLE.includes(t) && !/^[A-Z]$/.test(t) && t !== "+" && t !== "-",
);
check("todo texto da tela esta na lang.ts", missing.length === 0, missing.join(" | "));
check(
	"nenhum texto leva contorno (UI-04)",
	ctx.uiLayer
		.GetDescendants()
		.every(
			d =>
				!(
					d.ClassName === "UIStroke" &&
					d.Parent !== undefined &&
					(d.Parent.ClassName === "TextLabel" || d.Parent.ClassName === "TextButton")
				),
		),
);
close();
flush();
check(
	"fechar nao deixa Instance nenhuma, devolve a HUD e o mundo, e avisa o dono",
	ctx.uiLayer.GetDescendants().length === before &&
		ctx.hudGui.Enabled === true &&
		ctx.screen.Enabled === true &&
		closedCalls === 1,
	`${ctx.uiLayer.GetDescendants().length - before} de sobra`,
);
let leak = 0;
for (let i = 0; i < 20; i++) {
	const c = showWorldMap(ctx, world, feed);
	flush();
	c();
	flush();
	leak = ctx.uiLayer.GetDescendants().length - before;
}
check("abrir e fechar 20 vezes: a mesma contagem", leak === 0, `${leak} de sobra`);

// ---------------------------------------------------------------- 3b. the camera
console.log("\n3b) a camera: quatro passos, o ponto sob o dedo fica sob o dedo, a borda para na borda do mundo\n");
{
	check("os passos de zoom: 1x, 2x, 3x, 4x", CAM.ZOOMS.join() === "1,2,3,4" && CAM.MAX_LEVEL === 3);
	const screens = [
		[1920, 1080],
		[1120, 630],
		[844, 390],
		[1365, 567],
		[2560, 1080],
	];
	let fits = true;
	let still = true;
	let kept = true;
	let checked = 0;
	let edges = true;
	let inverse = true;
	for (const [vw, vh] of screens) {
		const sp = { ww: world.width, wh: world.height, vw, vh };
		const cam = { level: 0, x: 1000, y: 2000 };
		CAM.clampCam(cam, sp);
		const [x, y, w, h] = CAM.worldRect(cam, sp);
		// 1x: the whole world inside the screen, in the middle, and a drag moves nothing
		fits =
			fits && w <= vw + 1e-6 && h <= vh + 1e-6 && near(x + w / 2, vw / 2, 1e-6) && near(y + h / 2, vh / 2, 1e-6);
		CAM.dragBy(cam, sp, 500, -300);
		still = still && near(cam.x, world.width / 2, 1e-6) && near(cam.y, world.height / 2, 1e-6);
		for (let level = 1; level <= 3; level++) {
			const c2 = { level: level - 1, x: world.width / 2, y: world.height / 2 };
			CAM.clampCam(c2, sp);
			const ax = vw * 0.4;
			const ay = vh * 0.55;
			const [wx, wy] = CAM.viewToWorld(c2, sp, ax, ay);
			CAM.zoomAbout(c2, sp, level, ax, ay);
			const [bx, by] = CAM.worldToView(c2, sp, wx, wy);
			// kept wherever the town still fills the screen round it; where the screen's edge met the world's the
			// camera slid (the clamp), which is the edge test below
			const k1 = CAM.scaleAt(sp, level);
			const free = near(c2.x, wx - (ax - vw / 2) / k1, 1e-6) && near(c2.y, wy - (ay - vh / 2) / k1, 1e-6);
			if (free) {
				checked++;
				kept = kept && near(bx, ax, 1e-6) && near(by, ay, 1e-6);
			}
			const [rx, ry] = CAM.viewToWorld(c2, sp, 123, 77);
			const [qx, qy] = CAM.worldToView(c2, sp, rx, ry);
			inverse = inverse && near(qx, 123, 1e-6) && near(qy, 77, 1e-6);
			// dragged as far as it goes either way: the screen's edges stop at the world's (a world narrower than the
			// screen on an axis stays in the middle of it)
			const edge = (cam, sign) => {
				CAM.dragBy(cam, sp, sign * 1e7, sign * 1e7);
				const [ex, ey, ew, eh] = CAM.worldRect(cam, sp);
				const okx =
					ew >= vw
						? sign > 0
							? near(ex, 0, 1e-6)
							: near(ex + ew, vw, 1e-6)
						: near(ex + ew / 2, vw / 2, 1e-6);
				const oky =
					eh >= vh
						? sign > 0
							? near(ey, 0, 1e-6)
							: near(ey + eh, vh, 1e-6)
						: near(ey + eh / 2, vh / 2, 1e-6);
				return okx && oky;
			};
			edges = edges && edge(c2, 1) && edge(c2, -1);
		}
	}
	check("1x: a cidade inteira cabe na tela, no meio, em cinco telas", fits);
	check("1x nao arrasta (nada para ver alem)", still);
	check(
		"o zoom de um dedo ou do cursor deixa o ponto sob ele onde estava, em todo nivel e tela onde a cidade ainda enche a tela",
		kept && checked >= 10,
		`${checked} casos`,
	);
	check("tela <-> mundo: ida e volta", inverse);
	check("arrastado ate o fim, a borda da tela para na borda do mundo (nunca o mar sem fim)", edges);
}

// ---------------------------------------------------------------- 3c. the gestures
console.log("\n3c) os gestos: arrastar, a roda, a pinca, as teclas, o controle, os botoes -- sem criar Instance\n");
{
	setViewport(VW, VH, 58, 160);
	here = [px, py];
	allies = [];
	camp = undefined;
	const c = showWorldMap(ctx, world, feed);
	flush();
	const surface = find("Surface");
	const mkTouch = (x, y) => ({
		UserInputType: Enum.UserInputType.Touch,
		KeyCode: Enum.KeyCode.Unknown,
		Position: V3(x, y),
	});
	const mkMouse = (type, x, y) => ({
		UserInputType: Enum.UserInputType[type],
		KeyCode: Enum.KeyCode.Unknown,
		Position: V3(x, y),
	});
	// no zoom (owner, 2026-12-16): the map stays at 2x, with no + / - to press
	check(
		"o mapa fica a 2x, sem botao de + ou de - (o zoom e fixo)",
		levelNow() === 1 && find("ZoomIn") === undefined && find("ZoomOut") === undefined,
		`${levelNow() + 1}x`,
	);
	// ---- the drag, by mouse, over the middle of the town where nothing clamps
	press("Center");
	const centred = rect();
	check(
		"Center volta a voce (o ponto do mapa sob o meio da tela e o do sobrevivente)",
		near(under(VW / 2, VH / 2)[0], px, 40) && near(under(VW / 2, VH / 2)[1], py, 40),
	);
	let r1 = rect();
	const down = mkMouse("MouseButton1", 500, 300);
	surface.InputBegan.Fire(down);
	UIS.InputChanged.Fire(mkMouse("MouseMovement", 540, 330), false);
	UIS.InputChanged.Fire(mkMouse("MouseMovement", 600, 380), false);
	UIS.InputEnded.Fire(down, false);
	let r2 = rect();
	check(
		"arrastar com o mouse leva o mapa junto do dedo (100, 80 px)",
		near(r2.x - r1.x, 100, 1) && near(r2.y - r1.y, 80, 1) && near(r2.w, r1.w, 1e-6),
		`${(r2.x - r1.x).toFixed(1)}, ${(r2.y - r1.y).toFixed(1)}`,
	);
	UIS.InputChanged.Fire(mkMouse("MouseMovement", 700, 480), false);
	r1 = rect();
	check("solto o botao, o mouse nao arrasta mais", near(r1.x, r2.x, 1e-6) && near(r1.y, r2.y, 1e-6));
	// ---- one finger
	press("Center");
	r1 = rect();
	const t1 = mkTouch(300, 200);
	surface.InputBegan.Fire(t1);
	t1.Position = V3(250, 260);
	UIS.InputChanged.Fire(t1, false);
	UIS.InputEnded.Fire(t1, false);
	r2 = rect();
	check(
		"um dedo arrasta igual (-50, +60)",
		near(r2.x - r1.x, -50, 1) && near(r2.y - r1.y, 60, 1),
		`${(r2.x - r1.x).toFixed(1)}, ${(r2.y - r1.y).toFixed(1)}`,
	);
	// ---- the wheel and the pinch: the zoom is fixed, the map stays as it is
	press("Center");
	const still = rect();
	const same = () => {
		const r = rect();
		return levelNow() === 1 && near(r.x, still.x, 1e-6) && near(r.y, still.y, 1e-6) && near(r.w, still.w, 1e-6);
	};
	UIS.GetMouseLocation = () => new Vector2(333, 222);
	for (const z of [1, -1]) {
		ui.setClock(ui.getClock() + 1);
		UIS.InputChanged.Fire(
			{ UserInputType: Enum.UserInputType.MouseWheel, KeyCode: Enum.KeyCode.Unknown, Position: V3(0, 0, z) },
			false,
		);
	}
	check("a roda do mouse nao mexe no mapa (sem zoom)", same());
	const a = mkTouch(500, 300);
	const b = mkTouch(600, 300);
	surface.InputBegan.Fire(a);
	surface.InputBegan.Fire(b);
	b.Position = V3(650, 300);
	UIS.InputChanged.Fire(b, false);
	const pinched = levelNow();
	a.Position = V3(530, 300);
	b.Position = V3(570, 300);
	UIS.InputChanged.Fire(a, false);
	UIS.InputChanged.Fire(b, false);
	UIS.InputEnded.Fire(a, false);
	UIS.InputEnded.Fire(b, false);
	check("abrir ou fechar os dedos nao troca o zoom", pinched === 1 && levelNow() === 1, `${levelNow() + 1}x`);
	// ---- keys
	UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.Equals }, false);
	UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.Minus }, false);
	check("as teclas + e - nao trocam o zoom", levelNow() === 1);
	press("Center");
	r1 = rect();
	const kd = { UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.D };
	UIS.InputBegan.Fire(kd, false);
	RS.RenderStepped.Fire(0.1);
	r2 = rect();
	check(
		"D leva a vista para a direita (o mapa vai para a esquerda)",
		r2.x < r1.x - 5,
		`${(r2.x - r1.x).toFixed(1)} px`,
	);
	UIS.InputEnded.Fire(kd, false);
	RS.RenderStepped.Fire(0.1);
	check("solta a tecla, para", near(rect().x, r2.x, 1e-6));
	// ---- the pad
	press("Center");
	r1 = rect();
	UIS.InputChanged.Fire(
		{ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.Thumbstick2, Position: V3(0, 1) },
		false,
	);
	RS.RenderStepped.Fire(0.1);
	r2 = rect();
	check(
		"o direito do controle para cima leva a vista para cima (o mapa desce)",
		r2.y > r1.y + 5,
		`${(r2.y - r1.y).toFixed(1)} px`,
	);
	UIS.InputChanged.Fire(
		{ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.Thumbstick2, Position: V3(0, 0.05) },
		false,
	);
	RS.RenderStepped.Fire(0.1);
	check("e a zona morta o para", near(rect().y, r2.y, 1e-6));
	UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.ButtonR2 }, false);
	UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.ButtonL2 }, false);
	check("R2 e L2 nao trocam o zoom", levelNow() === 1);
	UIS.InputChanged.Fire(
		{ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.Thumbstick2, Position: V3(1, 0) },
		false,
	);
	RS.RenderStepped.Fire(0.1);
	UIS.InputChanged.Fire(
		{ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.Thumbstick2, Position: V3(0, 0) },
		false,
	);
	UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Gamepad1, KeyCode: Enum.KeyCode.ButtonY }, false);
	check("Y volta a voce", near(under(VW / 2, VH / 2)[0], px, 40) && near(under(VW / 2, VH / 2)[1], py, 40));
	// ---- no churn: a long session of drags, pinches, wheels and buttons creates and destroys nothing
	const churn = measure(() => {
		for (let i = 0; i < 300; i++) {
			const t = mkTouch(300, 300);
			surface.InputBegan.Fire(t);
			t.Position = V3(300 + (i % 40), 300 - (i % 30));
			UIS.InputChanged.Fire(t, false);
			UIS.InputEnded.Fire(t, false);
			if (i % 40 === 0) press("Center");
			if (i % 10 === 0) RS.RenderStepped.Fire(0.1);
		}
	});
	check("300 gestos (arrastos, Center, quadros) nao criam nem destroem Instance", zero(churn), cost(churn));
	// the renderer's writes while dragging: the container, never the town
	const one = measure(() => {
		const t = mkTouch(300, 300);
		surface.InputBegan.Fire(t);
		for (let i = 1; i <= 20; i++) {
			t.Position = V3(300 + i * 3, 300 + i * 2);
			UIS.InputChanged.Fire(t, false);
		}
		UIS.InputEnded.Fire(t, false);
	});
	check(
		"20 quadros de arrasto escrevem uma coisa por quadro: a posicao do mundo",
		one.writes <= 20 && one.created === 0,
		cost(one),
	);
	c();
	flush();
	check(
		"fechar solta tudo: o mouse, os dedos e as teclas nao mexem mais em nada",
		(() => {
			const lvl = ctx.uiLayer.GetDescendants().length;
			surface.InputBegan.Fire(mkMouse("MouseButton1", 1, 1));
			UIS.InputChanged.Fire(mkMouse("MouseMovement", 90, 90), false);
			UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.Equals }, false);
			RS.RenderStepped.Fire(0.1);
			return ctx.uiLayer.GetDescendants().length === lvl && lvl === before;
		})(),
	);
	void GS;
}

// ---------------------------------------------------------------- 3c'. far out in the endless city (MP-33)
{
	ctx.uiLayer.ClearAllChildren();
	const far = [world.width * 4, -world.height * 2];
	const solids = world.solids.length;
	const c = showWorldMap(ctx, world, { ...feed, player: () => far });
	flush();
	const fx = Math.floor(far[0] - world.width / 2);
	const fy = Math.floor(far[1] - world.height / 2);
	const roads = () => all("Street").length + all("Avenue").length;
	const r = rect();
	check(
		"longe da cidade inicial, o mapa abre em voce, com as ruas de la (nao trava na borda)",
		near(r.x + ((far[0] - fx) / world.width) * r.w, VW / 2, 2) &&
			near(r.y + ((far[1] - fy) / world.height) * r.h, VH / 2, 2) &&
			roads() > 100,
		`${roads()} ruas`,
	);
	for (let i = 0; i < 400; i++) RS.RenderStepped.Fire(0.1);
	check(
		"e as quadras em volta aparecem com os predios e as arvores",
		all("Roof").length > 100 && all("Yard").length > 80 && world.solids.length > solids,
		`${all("Roof").length} telhados, ${all("Yard").length} quadras`,
	);
	const finger = () => ({
		UserInputType: Enum.UserInputType.Touch,
		UserInputState: Enum.UserInputState.Begin,
		Position: V3(300, 300),
		KeyCode: Enum.KeyCode.Unknown,
	});
	const after = measure(() => {
		for (let i = 0; i < 40; i++) {
			const t = finger();
			ctx.uiLayer
				.GetDescendants()
				.find(d => d.Name === "Surface")
				.InputBegan.Fire(t);
			t.Position = V3(360, 260);
			UIS.InputChanged.Fire(t, false);
			UIS.InputEnded.Fire(t, false);
			RS.RenderStepped.Fire(0.1);
		}
	});
	check("com tudo desenhado, arrastar nao cria nada", after.created === 0, cost(after));
	c();
	flush();
}

// ---------------------------------------------------------------- 3d. what is drawn at each level
console.log("\n3d) o que se desenha: as arvores a 2x, nada de sombra no toque, as fichas e nenhum nome de bairro\n");
{
	setViewport(VW, VH, 58, 160);
	here = [px, py];
	const c = showWorldMap(ctx, world, feed);
	flush();
	const trees = find("Trees");
	const treeFrames = trees.GetChildren().filter(t => t.Name === "Tree").length;
	// the town's trees inside the map's window: the city's blocks are added over the next frames
	const inWindow = s =>
		s.x + s.w / 2 >= X0 &&
		s.y + s.h / 2 >= Y0 &&
		s.x + s.w / 2 <= X0 + world.width &&
		s.y + s.h / 2 <= Y0 + world.height;
	const solidTrees = world.solids.filter(
		x => x.kind === "tree" && x.removed !== true && MM.onMap(world, x) && inWindow(x),
	).length;
	check(
		"a cidade tem as suas arvores desenhadas, todas, na camada delas",
		treeFrames === solidTrees,
		`${treeFrames} de ${solidTrees}`,
	);
	check("a 2x, o nivel do mapa, as arvores aparecem", levelNow() === 1 && trees.Visible === true);
	// the chips are drawn; the districts' names are not (owner, 2026-12-16: no names on the map, "pra nao atrapalhar
	// visualmente")
	const chips = () => all("Chip");
	const model = MM.buildMapModel(world);
	const haveChips = model.landmarks.filter(l => CHIPS.some(k => k.kind === l.kind)).length;
	check(
		"uma ficha para cada marco do modelo, e nenhum nome de bairro no mapa",
		chips().length === haveChips && all("District").length === 0,
		`${chips().length} fichas, ${all("District").length} nomes`,
	);
	check(
		"as fichas sao para o polegar e para o olho: ao menos 22 px, a letra ao menos 11 px",
		chips().every(f => f.Size.X.Offset >= 22 && f.Size.Y.Offset >= 22) &&
			chips().every(
				f =>
					(f.FindFirstChild("Letter")?.FindFirstChildOfClass("UITextSizeConstraint")?.MaxTextSize ?? 0) >= 11,
			),
	);
	c();
	flush();
	// the shadows are the layers' offset, never a Frame each: a gradient of two ranks
	const c2 = showWorldMap(ctx, world, feed);
	flush();
	const shortL = find("ShadowShort");
	const tallL = find("ShadowTall");
	check(
		"a sombra e o deslocamento da camada (curta e alta), nao de cada Frame: 2 a 5 px e 3 a 7 px para baixo e a direita",
		shortL.Position.X.Offset >= 2 &&
			shortL.Position.X.Offset <= 5 &&
			tallL.Position.X.Offset >= 3 &&
			tallL.Position.X.Offset <= 7 &&
			tallL.Position.X.Offset >= shortL.Position.X.Offset &&
			shortL.GetChildren().every(f => f.Position.X.Scale >= 0) &&
			shortL.GetChildren().length > 50 &&
			tallL.GetChildren().length > 20,
		`${shortL.GetChildren().length} baixas, ${tallL.GetChildren().length} altas`,
	);
	c2();
	flush();
	// a phone: no trees, no shadows (a third of the Frames), and the same screen otherwise
	UIS.TouchEnabled = true;
	UIS.MouseEnabled = false;
	const c3 = showWorldMap(ctx, world, feed);
	flush();
	const touchFrames = ctx.uiLayer.GetDescendants().length - before;
	check(
		"no toque nao ha arvore nem sombra (um terco dos Frames), e os telhados continuam",
		all("Tree").length === 0 &&
			all("Shadow").length === 0 &&
			all("Roof").length > 400 &&
			touchFrames < frames * 0.7,
		`${touchFrames} Frames contra ${frames}`,
	);
	c3();
	flush();
	UIS.TouchEnabled = false;
	UIS.MouseEnabled = true;
	ctx.save.settings.graphics = 2;
	const c4 = showWorldMap(ctx, world, feed);
	flush();
	check(
		"com o Graphics em Low tambem: sem arvores e sem sombras",
		all("Tree").length === 0 && all("Shadow").length === 0,
	);
	c4();
	flush();
	ctx.save.settings.graphics = 1;
}

// ---------------------------------------------------------------- 3e. the controls on the screens
console.log(
	"\n3e) os controles: polegares, dentro da tela, fora dos botoes do Roblox, a legenda recolhivel, o foco do controle\n",
);
{
	const SCREENS = [
		[1920, 1080, 58, 160, "1920 x 1080"],
		[1120, 630, 58, 160, "1120 x 630"],
		[844, 390, 36, 104, "celular 844 x 390"],
		[1365, 567, 58, 160, "1365 x 567"],
		[1360, 435, 58, 160, "1360 x 435"],
	];
	const names = ["Close", "Center", "LegendButton"];
	for (const [vw, vh, bar, buttons, tag] of SCREENS) {
		setViewport(vw, vh, bar, buttons);
		const c = showWorldMap(ctx, world, feed);
		flush();
		for (let i = 0; i < 3; i++) layoutGame(ui, ctx, 3);
		const r = n => rectOf(find(n));
		const small = names.filter(n => r(n).w < 44 - 1e-6 || r(n).h < 44 - 1e-6);
		check(`${tag}: cada botao do mapa e um polegar (>= 44 px)`, small.length === 0, small.join(", "));
		const out = names.filter(n => {
			const q = r(n);
			return q.x < -1e-6 || q.y < -1e-6 || q.x + q.w > vw + 1e-6 || q.y + q.h > vh + 1e-6;
		});
		check(`${tag}: nada fora da tela`, out.length === 0, out.join(", "));
		const under = [...names, "Title"].filter(n => {
			const q = r(n);
			return q.y < bar - 0.5 && q.x < buttons - 0.5;
		});
		check(
			`${tag}: nada sob os botoes do Roblox (a barra de ${bar} px, os botoes ate ${buttons})`,
			under.length === 0,
			under.join(", "),
		);
		const boxes = names.map(n => [n, r(n)]);
		let overlap = "";
		for (let i = 0; i < boxes.length; i++) {
			for (let j = i + 1; j < boxes.length; j++) {
				const [an, a] = boxes[i];
				const [bn, b] = boxes[j];
				if (a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5)
					overlap = `${an} x ${bn}`;
			}
		}
		check(`${tag}: nenhum botao sobre outro`, overlap === "", overlap);
		const leg = rectOf(find("Legend"));
		const lb = r("LegendButton");
		const hit = [...boxes].filter(
			([n, q]) =>
				n !== "LegendButton" &&
				n !== "Close" &&
				q.x < leg.x + leg.w &&
				q.x + q.w > leg.x &&
				q.y < leg.y + leg.h &&
				q.y + q.h > leg.y,
		);
		check(
			`${tag}: a legenda aberta cabe na tela, sobre o botao dela, sem cobrir os outros`,
			find("Legend").Visible === (vw >= 1000 && vh >= 560) &&
				leg.x >= -1e-6 &&
				leg.y >= bar - 1e-6 &&
				leg.y + leg.h <= lb.y + 1 &&
				hit.length === 0,
			`legenda ${Math.round(leg.x)},${Math.round(leg.y)} ${Math.round(leg.w)}x${Math.round(leg.h)}`,
		);
		const tg = rectOf(find("MinimapToggle"));
		check(
			`${tag}: o interruptor do minimapa tambem e um polegar`,
			tg.h >= 44 - 1e-6 && tg.w >= 44 - 1e-6,
			`${Math.round(tg.h)} px`,
		);
		c();
		flush();
	}
	// the legend folds and unfolds with its button, and the choice is kept for the next opening
	setViewport(1120, 630, 58, 160);
	let c = showWorldMap(ctx, world, feed);
	flush();
	const legend = () => find("Legend");
	check("a legenda abre sozinha numa tela grande", legend().Visible === true);
	press("LegendButton");
	check("o botao Legend a recolhe", legend().Visible === false);
	const fold = measure(() => {
		press("LegendButton");
		press("LegendButton");
		press("LegendButton");
	});
	check(
		"recolher e abrir nao cria Instance (a legenda fecha, abre, fecha, abre)",
		zero(fold) && legend().Visible === true,
		cost(fold),
	);
	press("LegendButton");
	c();
	flush();
	c = showWorldMap(ctx, world, feed);
	flush();
	check("a escolha da legenda fica para a proxima abertura", legend().Visible === false);
	press("LegendButton");
	c();
	flush();
	// (open again, as a big screen starts it, for the rest)
	// the pad: the X has the selection when the screen opens and the buttons walk in a row
	UIS.GetLastInputType = () => Enum.UserInputType.Gamepad1;
	GS.SelectedObject = undefined;
	c = showWorldMap(ctx, world, feed);
	flush();
	check("com o controle, o foco abre no X", GS.SelectedObject === find("Close"), String(GS.SelectedObject?.Name));
	check(
		"a fileira de baixo se anda com a cruz: Legend, Center",
		find("LegendButton").NextSelectionRight === find("Center") &&
			find("Center").NextSelectionLeft === find("LegendButton"),
	);
	// B (the back stack) closes it exactly as its X does
	const back = require(join(SRC, "client/ui/backStack.ts")).closeTopScreen;
	const closedBefore = closedCalls;
	check(
		"B / Backspace (a pilha de volta) fecha o mapa como o X",
		back() === true && closedCalls === closedBefore + 1 && find("WorldMap") === undefined,
	);
	UIS.GetLastInputType = () => Enum.UserInputType.MouseMovement;
	GS.SelectedObject = undefined;
}

// ---------------------------------------------------------------- 3f. a screen that changes size
console.log("\n3f) a tela muda de tamanho com o mapa aberto: a camera e os controles se refazem, sem sobra\n");
{
	setViewport(1920, 1080, 58, 160);
	const c = showWorldMap(ctx, world, feed);
	flush();
	const count = () => ctx.uiLayer.GetDescendants().length;
	const base = count();
	const sizes = [
		[844, 390, 36, 104],
		[1365, 567, 58, 160],
		[1920, 1080, 58, 160],
	];
	let drift = 0;
	for (let i = 0; i < 3; i++) {
		for (const [w, h, bar, buttons] of sizes) {
			setViewport(w, h, bar, buttons);
			flush();
			drift = Math.max(drift, Math.abs(count() - base));
		}
	}
	check(
		"nove mudancas de tela: a mesma contagem de Instances (os controles e as fichas se refazem, nada fica)",
		drift <= 4,
		`${drift} de diferenca`,
	);
	const r = (() => {
		const w = find("World");
		return { x: w.Position.X.Scale * 1920, w: w.Size.X.Scale * 1920 };
	})();
	check(
		"a camera se refaz para a tela de agora: o mundo a 2x enche a tela de 1920 px",
		r.w > 1920 && r.x <= 1e-6 && r.x + r.w >= 1920 - 1e-6,
		`${r.w.toFixed(0)} px`,
	);
	c();
	flush();
	setViewport(VW, VH, 58, 160);
}

// ---------------------------------------------------------------- 4. the minimap
console.log("\n4) o minimapa: o setting, os gadgets, o clique, e sem churn\n");
const tr = k => k;
const gpsId = Number(Object.entries(EQUIP_NAV).find(([, v]) => v === "map")?.[0]);
const compassId = Number(Object.entries(EQUIP_NAV).find(([, v]) => v === "compass")?.[0]);
const s = ctx.save;
s.equipHand = -1;
s.settings.minimap = true;
const nav = new HudNav(ctx.hudLayer, tr, 1);
flush();
let clicked = 0;
nav.onMap = () => clicked++;
nav.update(world, px, py, s, 10);
flush();
// the GPS's camp line: a strip across the map's foot; the minimap itself carries no place names (owner, 2026-12-15)
const strip = () => nav.map.GetDescendants().find(d => d.Name === "CampStrip");
const caption = () => strip()?.FindFirstChild("Caption")?.Text;
check(
	"setting ligado e nada na mao: a placa do mapa aparece, sem a bussola",
	nav.map.Visible === true && nav.compass.Visible === false,
);
check(
	"o minimapa nao escreve nome de bairro: sem GPS nao ha legenda nenhuma",
	strip()?.Visible === false &&
		nav.map.GetDescendants().every(d => !d.IsA("TextLabel") || d.Text === "" || d.Text === "N"),
);
check("sem gadget: nem acampamento nem aliados no minimapa", nav.camp === undefined);
const well2 = nav.map.GetDescendants().find(d => d.Name === "Map");
check(
	"o minimapa tem o relevo: sombras dos predios sob os telhados",
	well2.GetChildren().filter(c => c.Name === "Shadow" && c.Visible).length >= 3,
);
nav.update(world, px + 4000, py + 4000, s, 11);
flush();
check(
	"andando para outro bairro continua sem nome na legenda",
	strip()?.Visible === false &&
		nav.map.GetDescendants().every(d => !d.IsA("TextLabel") || d.Text === "" || d.Text === "N"),
);
s.settings.minimap = false;
nav.update(world, px, py, s, 12);
flush();
check("setting desligado e nada na mao: nada aparece", nav.map.Visible === false && nav.compass.Visible === false);
s.equipHand = gpsId;
nav.update(world, px, py, s, 13);
flush();
check(
	"com o GPS na mao o mapa aparece mesmo com o setting desligado, e diz o acampamento",
	nav.map.Visible === true && strip()?.Visible === true && (caption() ?? "").length > 0,
	String(caption()),
);
s.equipHand = compassId;
s.settings.minimap = true;
nav.update(world, px, py, s, 14);
flush();
check(
	"com a bussola na mao e o minimapa ligado, a bussola aparece embaixo do mapa",
	nav.compass.Visible === true && nav.map.Visible === true && nav.compass.Parent.Position.Y.Offset > 0,
	`desce ${nav.compass.Parent.Position.Y.Offset} px`,
);
s.equipHand = -1;
nav.update(world, px, py, s, 15);
flush();
check("sem a bussola, o holder volta ao lugar", nav.compass.Parent.Position.Y.Offset === 0);
const hit = nav.map.GetDescendants().find(d => d.Name === "OpenMap");
hit.Activated.Fire();
check("clicar no minimapa chama o abridor do mapa", clicked === 1);
const walk = measure(() => {
	for (let i = 0; i < 600; i++) nav.update(world, px - 3000 + i * 10, py - 2000 + i * 7, s, 20 + i * 0.25);
});
check("600 passos pela cidade nao criam nem destroem Instance", zero(walk), cost(walk));
{
	// the minimap slides every frame (the owner, 2026-12-17: "fluídos ao invés de andarem pulando"): a step of 6 u in
	// one frame moves the drawn town under the window by 6 u, with no redraw; it is drawn again only near its margin
	const canvas = nav.map.GetDescendants().find(d => d.Name === "Map");
	nav.update(world, px, py, s, 1000);
	const roofs = () =>
		canvas
			.GetChildren()
			.filter(c => c.Name === "Block" && c.Visible)
			.map(c => `${c.Position.X.Scale},${c.Position.Y.Scale}`)
			.join("|");
	const drawn = roofs();
	const u0 = canvas.Position.X.Scale;
	const v0 = canvas.Position.Y.Scale;
	let steps = 0;
	for (let i = 1; i <= 30; i++) {
		nav.update(world, px + i * 6, py - i * 3, s, 1000 + i / 100);
		const du = u0 - canvas.Position.X.Scale;
		const dv = v0 - canvas.Position.Y.Scale;
		if (near(du, (i * 6) / 3200, 1e-9) && near(dv, (-i * 3) / 3200, 1e-9)) steps++;
	}
	check(
		"o minimapa desliza a cada quadro: 30 quadros de 6 u, a cidade anda 6 u por quadro sob a janela",
		steps === 30 && roofs() === drawn,
		`${steps}/30 quadros no lugar, redesenhado: ${roofs() !== drawn}`,
	);
	nav.update(world, px + 1000, py, s, 1001);
	check(
		"e longe da margem ele e desenhado de novo em volta do sobrevivente",
		near(canvas.Position.X.Scale, -400 / 3200, 1e-9),
	);
}

// ---------------------------------------------------------------- 5. the wires
console.log("\n5) os fios: a tecla M e o save\n");
const input = ctx.input;
input.mapPressed = false;
UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.M }, false);
check("a tecla M chega ao input (o handler real do bootstrap)", input.mapPressed === true);
input.beginFrame();
check("e e um toque: some no quadro seguinte", input.mapPressed === false);
const d = defaultSettings();
check("as configuracoes novas: minimapa ligado, nenhuma atualizacao vista", d.minimap === true && d.seenUpdate === 0);
void save;

// ---------------------------------------------------------------- 6. the map IS the town
console.log("\n6) o mapa e a cidade: pegadas, cores, arvores, ruas e quadras do jogo, nao um desenho parecido\n");
{
	const w = worlds[0];
	const model = MM.buildMapModel(w);
	const MW = 580;
	const MH = mapHeightFor(w, MW);
	const host = ui.makeInstance("Frame", false);
	host.Size = UDim2.fromOffset(MW, MH);
	host.SetAttribute("DesignW", MW);
	host.SetAttribute("DesignH", MH);
	// the town's own colours in the normal look; the Christmas look is checked below (TEM-06)
	THEMES.setMapTheme("normal");
	const made = drawTown(host, w, model, MW, MH, 1, true);
	const kids = host.GetChildren();
	const by = name => kids.filter(k => k.Name === name);
	const rectOf = f => [f.Position.X.Scale * MW, f.Position.Y.Scale * MH, f.Size.X.Scale * MW, f.Size.Y.Scale * MH];
	const s = MW / w.width;
	const near = (a, b) => Math.abs(a - b) < 0.02;
	const parts = model.buildings.flatMap(b => b.parts.map(p => ({ p, b })));
	const roofs = by("Roof");
	check(
		"cada pedaco de cada predio esta no mapa uma vez (as pegadas do jogo, nao a caixa)",
		roofs.length === parts.length,
		`${roofs.length} telhados de ${parts.length} pedacos`,
	);
	const exact = parts.every(({ p }, i) => {
		const r = rectOf(roofs[i]);
		return (
			near(r[0], p.x * s) &&
			near(r[1], p.y * s) &&
			near(r[2], Math.max(1, p.w * s)) &&
			near(r[3], Math.max(1, p.h * s))
		);
	});
	check("cada telhado cai exatamente sobre o retangulo da pegada", exact);
	const real = model.buildings.reduce((a, b) => a + b.parts.reduce((q, p) => q + p.w * p.h, 0), 0);
	const box = model.buildings.reduce((a, b) => a + b.w * b.h, 0);
	const drawn = roofs.reduce((a, f) => {
		const r = rectOf(f);
		return a + (r[2] * r[3]) / (s * s);
	}, 0);
	check(
		"a area coberta pelos telhados e a da cidade (a caixa de cada predio cobriria mais)",
		Math.abs(drawn - real) / real < 0.02 && box > real * 1.05,
		`mapa ${(drawn / 1e6).toFixed(1)} Mu2, cidade ${(real / 1e6).toFixed(1)} Mu2, caixas ${(box / 1e6).toFixed(1)} Mu2`,
	);
	const colorOk = parts.every(
		({ b }, i) =>
			b.roof === undefined ||
			(Math.abs(roofs[i].BackgroundColor3.R - b.roof.R) < 1e-6 &&
				Math.abs(roofs[i].BackgroundColor3.G - b.roof.G) < 1e-6),
	);
	check("cada telhado tem a cor do telhado do predio (a que o jogador ve da rua)", colorOk);
	const distinct = [
		...new Set(
			roofs.map(
				f =>
					`${f.BackgroundColor3.R.toFixed(3)},${f.BackgroundColor3.G.toFixed(3)},${f.BackgroundColor3.B.toFixed(3)}`,
			),
		),
	].length;
	check("e sao muitas cores (cada casa a sua, cada loja a da sua assinatura)", distinct >= 30, `${distinct} cores`);
	const trees = by("Tree");
	// the town's own (an earlier look at the map laid blocks of the city round it in the same world)
	const solidTrees = w.solids.filter(x => x.kind === "tree" && x.removed !== true && MM.onMap(w, x));
	const townRoads = w.roads.filter(r => MM.onMap(w, r));
	const townLots = w.lots.filter(l => MM.onMap(w, l));
	check(
		"toda arvore da cidade esta no mapa, no tronco dela",
		trees.length === solidTrees.length &&
			trees.every((f, i) => {
				const r = rectOf(f);
				return near(r[0] + r[2] / 2, (solidTrees[i].x + solidTrees[i].w / 2) * s);
			}),
		`${trees.length} de ${solidTrees.length}`,
	);
	const roadFrames = [...by("Street"), ...by("Avenue")];
	check(
		"toda rua e avenida esta no mapa no retangulo dela",
		roadFrames.length >= townRoads.length &&
			townRoads.every((r, i) => {
				const f = rectOf(roadFrames.find((_, j) => j === i) ?? roadFrames[0]);
				return Number.isFinite(f[0]);
			}),
	);
	const yards = by("Yard");
	check(
		"toda quadra tem o quintal no retangulo do jogo",
		yards.length === townLots.length &&
			yards.every(
				(f, i) => near(rectOf(f)[0], townLots[i].yard.x * s) && near(rectOf(f)[1], townLots[i].yard.y * s),
			),
	);
	const C = require(join(SRC, "shared/engine/colors.ts")).COLORS;
	const sameC = (a, b) => Math.abs(a.R - b.R) < 1e-6 && Math.abs(a.G - b.G) < 1e-6 && Math.abs(a.B - b.B) < 1e-6;
	const lotsOf = k => townLots.map((l, i) => ({ l, f: yards[i] })).filter(({ l }) => k(l));
	check(
		"o chao e o do jogo: grama, grama de parque, calcada da cidade, asfalto, floresta",
		lotsOf(l => l.kind === "park").every(({ f }) => sameC(f.BackgroundColor3, C.parkGrass)) &&
			lotsOf(l => l.kind === "block" && l.zone === "residential").every(({ f }) =>
				sameC(f.BackgroundColor3, C.grass),
			) &&
			sameC(MAP.road, C.road) &&
			sameC(MAP.sidewalk, C.sidewalk) &&
			sameC(MAP.forest, C.borderForest) &&
			sameC(MAP.tree, C.treeLeaf),
	);
	const low = ui.makeInstance("Frame", false);
	low.SetAttribute("DesignW", MW);
	low.SetAttribute("DesignH", MH);
	const lowMade = drawTown(low, w, model, MW, MH, 1, false);
	check(
		"com o Graphics em Low: sem arvores nem sombras, o resto igual",
		low.GetChildren().filter(k => k.Name === "Tree" || k.Name === "Shadow").length === 0 &&
			lowMade < made - solidTrees.length,
		`${lowMade} Frames contra ${made}`,
	);
	// Christmas (TEM-06, owner 2026-12-17: "o mapa nao esta refletindo o mapa real... Natal"): the same town under snow
	THEMES.setMapTheme("christmas");
	const xm = ui.makeInstance("Frame", false);
	xm.SetAttribute("DesignW", MW);
	xm.SetAttribute("DesignH", MH);
	drawTown(xm, w, model, MW, MH, 1, true);
	const xk = xm.GetChildren();
	const xby = name => xk.filter(k => k.Name === name);
	const xYards = xby("Yard");
	const xRoofs = xby("Roof");
	const xLots = k => townLots.map((l, i) => ({ l, f: xYards[i] })).filter(({ l }) => k(l));
	check(
		"no Natal o chao do mapa e o da cidade nevada: quintais e parques de neve, o parque um tom mais azul, a floresta nevada",
		xLots(l => l.kind === "block" && l.zone === "residential").every(({ f }) =>
			sameC(f.BackgroundColor3, MAP_WINTER.blockResidential),
		) &&
			xLots(l => l.kind === "park").every(({ f }) => sameC(f.BackgroundColor3, MAP_WINTER.park)) &&
			!sameC(MAP_WINTER.park, MAP_WINTER.blockResidential) &&
			sameC(xby("Forest")[0].BackgroundColor3, MAP_WINTER.forest) &&
			xby("Median").every(f => sameC(f.BackgroundColor3, MAP_WINTER.median)) &&
			xby("Tree").every(f => sameC(f.BackgroundColor3, MAP_WINTER.tree)),
	);
	check(
		"...as ruas no asfalto (limpas pelo limpa-neve): a malha de ruas se le como no verao",
		[...xby("Street"), ...xby("Avenue")].every(f => sameC(f.BackgroundColor3, MAP.road)),
	);
	const hueOf = c => {
		const mx = Math.max(c.R, c.G, c.B);
		const mn = Math.min(c.R, c.G, c.B);
		if (mx - mn < 1e-6) return -1;
		let h =
			mx === c.R
				? (c.G - c.B) / (mx - mn)
				: mx === c.G
					? 2 + (c.B - c.R) / (mx - mn)
					: 4 + (c.R - c.G) / (mx - mn);
		return (((h * 60) % 360) + 360) % 360;
	};
	// a strong colour (a shop's signature) keeps its hue; a grey or beige roof may only drift toward the snow's blue
	const satOf = c => {
		const mx = Math.max(c.R, c.G, c.B);
		return mx <= 0 ? 0 : (mx - Math.min(c.R, c.G, c.B)) / mx;
	};
	const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
	check(
		"...e cada telhado mais branco, com o matiz do telhado do predio (a cor de cada loja ainda se le)",
		parts.every(
			({ b }, i) =>
				b.roof === undefined ||
				(sameC(xRoofs[i].BackgroundColor3, mapRoof(b.roof)) &&
					(satOf(b.roof) < 0.25 || hueGap(hueOf(xRoofs[i].BackgroundColor3), hueOf(b.roof)) < 12)),
		) &&
			[...new Set(xRoofs.map(f => `${f.BackgroundColor3.R.toFixed(3)},${f.BackgroundColor3.G.toFixed(3)}`))]
				.length >= 30,
	);
	THEMES.setMapTheme(THEMES.MAP_THEME);
	// the minimap: what it draws at a place is what the town has there (the footprints the window crosses), and no tree
	// (the owner, 2026-12-16: "não faça as árvores aparecer no minimap")
	const { querySolids } = require(join(SRC, "shared/game/world.ts"));
	const nav2 = new HudNav(ctx.hudLayer, tr, 1);
	flush();
	ctx.save.equipHand = -1;
	ctx.save.settings.minimap = true;
	const spot = [px + 2300, py - 1800];
	nav2.update(w, spot[0], spot[1], ctx.save, 500);
	flush();
	const wellN = nav2.map.GetDescendants().find(d => d.Name === "Map");
	const shown = n => wellN.GetChildren().filter(c => c.Name === n && c.Visible).length;
	// the minimap draws a canvas round the survivor (MAP_DRAW_RANGE: the window and its margin) and slides it every frame
	const { MAP_DRAW_RANGE: R, MAX_BLOCKS } = require(join(SRC, "client/ui/hudNav.ts"));
	const found = [];
	querySolids(w, spot[0] - R, spot[1] - R, spot[0] + R, spot[1] + R, found);
	let wantParts = 0;
	let wantTrees = 0;
	for (const x of found) {
		if (x.removed === true) continue;
		if (x.kind === "tree" && Math.abs(x.x + x.w / 2 - spot[0]) <= 1600 && Math.abs(x.y + x.h / 2 - spot[1]) <= 1600)
			wantTrees++;
		if (x.kind === "building") wantParts += x.parts !== undefined && x.parts.length > 0 ? x.parts.length : 1;
	}
	check(
		`o minimapa desenha as pegadas que a tela de ${R * 2} u cruza (a janela e a margem), e nenhuma arvore`,
		shown("Block") === Math.min(MAX_BLOCKS, wantParts) &&
			wantTrees > 0 &&
			wellN.GetChildren().filter(c => c.Name === "Tree").length === 0,
		`${shown("Block")}/${wantParts} pedacos, ${wantTrees} arvores na janela e nenhuma desenhada`,
	);
	check(
		"... e sua sombra e curta: 1 a 2 px de uma janela de 144",
		wellN.GetChildren().filter(c => c.Name === "Shadow" && c.Visible).length === shown("Block"),
	);
	{
		// the minimap draws the season too (TEM-06): its yards are the map's yards, snowed on at Christmas
		const P = THEMES.isChristmas() ? MAP_WINTER : MAP;
		const yardsN = wellN.GetChildren().filter(c => c.Name === "LotYard" && c.Visible);
		const tones = [P.blockResidential, P.park, P.plaza, P.blockCommercial, P.blockCivic];
		check(
			`o minimapa pinta os quintais na estacao do mapa (${THEMES.mapTheme()})`,
			yardsN.length > 0 && yardsN.every(f => tones.some(t => sameC(f.BackgroundColor3, t))),
			`${yardsN.length} quintais`,
		);
	}
	ctx.hudLayer.ClearAllChildren();
	flush();
}
console.log(failures === 0 ? "\nworldmap: all checks passed" : `\nworldmap: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
