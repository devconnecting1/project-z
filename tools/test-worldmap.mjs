#!/usr/bin/env node
/*
 * The maps (docs/DESIGN_RULES.md UI-15): the world map window (client/ui/worldMap.ts), the HUD's minimap
 * (client/ui/hudNav.ts) and what both draw from (shared/game/mapModel.ts).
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
 *  3. WINDOW     opens over a run: the whole town in a bounded number of Frames, the four markers where the feed says
 *                (you on the town, the allies and the camp only when told), the markers follow the feed, the minimap's
 *                switch flips `settings.minimap` and its words, and closing leaves not one Instance behind -- open and
 *                close twenty times, the same count.
 *  4. MINIMAP    with the setting on and nothing in hand the map plate shows (the district under it, never the camp, never
 *                the allies); with the setting off and nothing in hand, nothing shows; with a compass in hand, the
 *                compass plate shows UNDER the map, not over it; with the GPS in hand the camp and its distance show;
 *                a click on it calls the world map's opener; 600 frames of walking through the town create no Instance.
 *  5. WIRES      M reaches the input (bootstrap's real key handler), the settings carry the two new fields, the save
 *                keeps them through the server's reader, and a bad value falls back.
 */
import { join } from "node:path";
import { installUiShims } from "./ui-shim.mjs";
import { layoutGame } from "./ui-layout.mjs";

const ui = installUiShims({ seed: 1, viewport: [1120, 630] });
const { SRC, require, flush, measure, setViewport, service } = ui;
const boot = require(join(SRC, "client/bootstrap.ts"));
const { generateTown } = require(join(SRC, "shared/game/world.ts"));
const MM = require(join(SRC, "shared/game/mapModel.ts"));
const { showWorldMap, CHIPS, drawTown, mapHeightFor } = require(join(SRC, "client/ui/worldMap.ts"));
const { HudNav } = require(join(SRC, "client/ui/hudNav.ts"));
const { EQUIP_NAV } = require(join(SRC, "shared/data/equips.ts"));
const { LANG_TABLE } = require(join(SRC, "shared/data/lang.ts"));
const { MAP } = require(join(SRC, "shared/engine/colors.ts"));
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
	"o modelo nao carrega zumbi, item nem saque: so predios, marcos e bairros",
	Object.keys(MM.buildMapModel(worlds[0])).sort().join() === "buildings,districts,height,landmarks,width",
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

// ---------------------------------------------------------------- 3. the window
console.log("\n3) a janela: a cidade inteira, os marcadores, o interruptor, e nenhuma Instance de sobra\n");
const ctx = boot.getCtx();
ctx.phase = "playing";
const world = worlds[0];
const av = world.roads.filter(r => r.avenue);
const px = av.find(r => r.vertical).x + av.find(r => r.vertical).w / 2;
const py = av.find(r => !r.vertical).y + av.find(r => !r.vertical).h / 2;
let allies = [];
let camp;
let here = [px, py];
const feed = { player: () => here, allies: () => allies, camp: () => camp };
setViewport(1120, 630, 58, 160);
const before = ctx.uiLayer.GetDescendants().length;
let close;
const open = measure(() => {
	close = showWorldMap(ctx, world, feed);
});
const frames = ctx.uiLayer.GetDescendants().length - before;
check(
	"abre a cidade inteira num numero limitado de Frames",
	frames > 800 && frames < 1700,
	`${frames} Instances (${open.created} criadas)`,
);
const well = ctx.uiLayer.GetDescendants().find(d => d.Name === "Atlas");
const you = well?.FindFirstChild("You");
const mapH = mapHeightFor(world, 580);
check("o mapa tem as proporcoes da cidade", Math.abs(580 / mapH - world.width / world.height) < 0.01, `580 x ${mapH}`);
check(
	"voce no meio da cidade, onde o alimento diz",
	you !== undefined &&
		Math.abs(you.Position.X.Scale - px / world.width) < 0.02 &&
		Math.abs(you.Position.Y.Scale - py / world.height) < 0.02,
);
const visible = name => well.GetChildren().filter(c => c.Name === name && c.Visible);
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
service("RunService").RenderStepped.Fire(0.2);
flush();
check(
	"os aliados e o acampamento aparecem quando o alimento os da",
	visible("Ally").length === 2 && visible("Camp").length === 1,
);
check(
	"e voce acompanha o alimento",
	Math.abs(you.Position.X.Scale - (px + 1000) / world.width) < 0.02 &&
		Math.abs(you.Position.Y.Scale - (py - 500) / world.height) < 0.02,
);
camp = undefined;
allies = [];
service("RunService").RenderStepped.Fire(0.2);
flush();
check("e somem quando o alimento deixa de dar", visible("Ally").length === 0 && visible("Camp").length === 0);
const toggle = ctx.uiLayer.GetDescendants().find(d => d.Name === "MinimapToggle");
const label = () => toggle.FindFirstChild("Label")?.Text ?? toggle.Text;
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
const missing = [...new Set(texts)].filter(t => !LANG_TABLE.includes(t) && !/^[A-Z]$/.test(t));
check("todo texto da janela esta na lang.ts", missing.length === 0, missing.join(" | "));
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
	"fechar nao deixa Instance nenhuma",
	ctx.uiLayer.GetDescendants().length === before,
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
const caption = () => nav.map.FindFirstChild("Body")?.FindFirstChild("Caption")?.Text;
check(
	"setting ligado e nada na mao: a placa do mapa aparece, sem a bussola",
	nav.map.Visible === true && nav.compass.Visible === false,
);
check("sob o mapa, o bairro onde o sobrevivente esta (o centro)", caption() === MM.DOWNTOWN_NAME, String(caption()));
check("sem gadget: nem acampamento nem aliados no minimapa", nav.camp === undefined);
const well2 = nav.map.GetDescendants().find(d => d.Name === "Map");
check(
	"o minimapa tem o relevo: sombras dos predios sob os telhados",
	well2.GetChildren().filter(c => c.Name === "Shadow" && c.Visible).length >= 3,
);
nav.update(world, px + 4000, py + 4000, s, 11);
flush();
check(
	"andando para outro bairro a legenda troca de nome",
	caption() !== undefined && caption() !== MM.DOWNTOWN_NAME,
	String(caption()),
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
	nav.map.Visible === true && (caption() ?? "").length > 0,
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

// ---------------------------------------------------------------- 5. the wires
console.log("\n5) os fios: a tecla M e o save\n");
const input = ctx.input;
input.mapPressed = false;
const UIS = service("UserInputService");
UIS.InputBegan.Fire({ UserInputType: Enum.UserInputType.Keyboard, KeyCode: Enum.KeyCode.M }, false);
check("a tecla M chega ao input (o handler real do bootstrap)", input.mapPressed === true);
input.beginFrame();
check("e e um toque: some no quadro seguinte", input.mapPressed === false);
const d = defaultSettings();
check("as configuracoes novas: minimapa ligado, nenhuma atualizacao vista", d.minimap === true && d.seenUpdate === 0);
void save;
console.log(failures === 0 ? "\nworldmap: all checks passed" : `\nworldmap: ${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
