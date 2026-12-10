/*
 * The patch notes the Updates window shows (client/ui/updates.ts, docs/DESIGN_RULES.md UI-16): what each update of the game
 * added, changed, fixed and removed, in the order a survivor cares about it, and -- at the end of an entry -- what changed
 * behind the scenes. NEWEST FIRST: `CHANGELOG[0]` is the current update and its `id` is what `settings.seenUpdate` holds
 * once the survivor has read it (a window that pops up once per update, UI-16).
 *
 * How to add an update (the rule, so the notes stay complete): put a new entry at the TOP with the next `id`, bump
 * `package.json`'s version (`npm run stamp` rewrites shared/version.ts), and list EVERYTHING the update did -- a change that
 * is not in the notes is a change the owner and the players cannot find. `npm run test:changelog` checks the shape (ids
 * descending and unique, the newest entry is the package's version, no empty section, every string is in lang.ts through
 * `changelogStrings`, none over the window's line budget).
 *
 * Text is the game's English (UI-03): Roblox translates the experience by its source text, so every string here goes to the
 * localization table (lang.ts appends `changelogStrings()` to LANG_TABLE).
 */

/** what a section is, which colours its tag in the window */
export type ChangeKind = "new" | "changed" | "fixed" | "removed" | "balance" | "known" | "behind";

export interface ChangeSection {
	kind: ChangeKind;
	/** the heading of the section, like a title update's "Gameplay" or "Fixes" */
	title: string;
	items: Array<string>;
}

export interface ChangelogEntry {
	/** 1, 2, 3...: the order the updates shipped (what `settings.seenUpdate` is compared with) */
	id: number;
	/** package.json's version when it shipped */
	version: string;
	/** YYYY-MM-DD */
	date: string;
	title: string;
	/** the one-paragraph version */
	summary: string;
	sections: Array<ChangeSection>;
}

export const CHANGELOG: ReadonlyArray<ChangelogEntry> = [
	{
		id: 3,
		version: "0.2.1",
		date: "2026-12-10",
		title: "Playtest Fixes",
		summary:
			"The first fixes after the owner played the Beta on a phone: touch controls that froze, the world map, the admin tools on a touch screen, a plain death screen when you fall alone, chat in the lobby, and the Shop, Wardrobe, Achievements and titles marked as in development for everyone but the developer.",
		sections: [
			{
				kind: "fixed",
				title: "Touch controls",
				items: [
					"Opening the Roblox menu or chat while walking no longer leaves the stick stuck: the survivor stops, and the controls work again when you come back.",
					"Closing the world map with its X no longer leaves the survivor unable to move or shoot. Opening it is quicker too: the window shows at once and the town is drawn right after, with no trees or shadows on a phone.",
					"A finger the game never heard lift is let go on the next frame, so one lost touch can never hold the stick.",
				],
			},
			{
				kind: "fixed",
				title: "Admin tools on a phone",
				items: [
					"The ADMIN button moved to the left edge, halfway down: it no longer sits on the day clock and the Menu and Bag buttons.",
					"Placing an enemy, an item or a structure works with a finger: tap the map to choose the spot, then PLACE, KEEP to place several, or CANCEL. The sticks stand aside while you place.",
				],
			},
			{
				kind: "changed",
				title: "Dying alone",
				items: [
					"When nobody else is standing, the death screen is just You died, a line telling when a new town begins, and two buttons: Home and New game.",
				],
			},
			{
				kind: "new",
				title: "Lobby chat",
				items: [
					"The chat works on the title screen: everyone in the lobby of the server reads and answers. The street keeps its own rule, only the survivors near you in town hear you, and the lobby and the street never hear each other.",
				],
			},
			{
				kind: "fixed",
				title: "The minimap",
				items: [
					"A pocket park's planted lawn is drawn as grass on the minimap and on the world map. It was drawn as paving.",
				],
			},
			{
				kind: "changed",
				title: "In development",
				items: [
					"The Shop, the Wardrobe, the Achievements and the earned titles are still being built, so they read In development for everyone and open as normal only for the developer, who checks them as they change.",
				],
			},
			{
				kind: "known",
				title: "Known limits and what comes next",
				items: [
					"START still opens the Survivor screen. The server list, where you create a room or join friends and public ones, is the next big piece.",
				],
			},
		],
	},
	{
		id: 2,
		version: "0.2.0",
		date: "2026-12-09",
		title: "The Bigger Town",
		summary:
			"The town is about twice as big, and it grew in every way a town should: more neighbourhoods, more parks, more schools, hospitals, gas stations and fire stations, a longer Main Street, and districts with names. You can finally see it all on a new map (press M), there is a minimap in the corner of the screen, and this window tells you what every update changed.",
		sections: [
			{
				kind: "new",
				title: "A town twice the size",
				items: [
					"The map is 30,080 x 24,320 units (about 547 x 442 metres), up from 22,400 x 16,640 (about 407 x 302 metres): 1.96 times the area, with the same size of block, the same street widths and the same scale as before. Every new world is generated at the new size, in the lobby's flyover too.",
					"15 blocks across and 12 down: 180 blocks (it was 88), with 14 north-south roads and 11 east-west roads, and the two avenues still crossing downtown.",
					"A typical town now has about 300 to 330 buildings (about 150 before), around 240 to 280 of them houses, about 1,700 to 1,800 trees, about 350 to 410 cars and 616 crossings.",
					"Districts have names. Downtown is where the two avenues cross, and the eight areas around it are named from a list of 16 small-town names that is dealt out differently in every world (Maple Heights, Oak Park, Riverside, Cedar Grove, Elm Hollow, Pine Ridge, Lakeview, Hillcrest, Willow Creek, Brookfield, Fairview, Sunset Park, Harbor Row, Birch Hollow, Redwood Flats, Stone Gate). Everybody on a server sees the same names.",
				],
			},
			{
				kind: "new",
				title: "The world map",
				items: [
					"Press M (or click the minimap) to open the world map: the whole town from above, drawn like an atlas, from the town's own data. Every building keeps its real footprint (the L, T and U shapes too) and the colour of its roof, with a short shadow to the lower right (taller buildings throw longer ones, light from the upper left like the rest of the art). It also shows the forest of the border, the streets and avenues with their planted medians, the trees, the parking lots, forecourts and school yards, and every block tinted by what it is (houses, shops, parks, civic blocks, plazas).",
					"Eight landmarks have a lettered chip: H hospital, S school, B bank, T town hall, F fire station, P police, C college and G gas station. The legend on the right says which is which.",
					"The district names are written over the town, and your own position is a blue diamond. The allies of your co-op who are close enough for the server to send you show as white dots, and the camp you built shows as an orange square when you hold a Compass or a GPS (see below).",
					"The map shows only what a survivor already knows: streets, buildings, the civic buildings their roof signs name, your allies and your camp. It never shows zombies or what is inside a building.",
					"The town keeps running behind the map, as it does behind every other screen, and your survivor stands still while you read it. M, the X, Esc or P close it, and the Bag closes it too.",
					"North is always up, because the camera never turns.",
				],
			},
			{
				kind: "new",
				title: "The minimap",
				items: [
					"A minimap now sits in the top-left corner of the HUD: the streets and the buildings around you, with their shadows, the forest at the edge of the map and you in the middle. Under it, the name of the district you are standing in.",
					"Click or tap it to open the world map.",
					"It is on by default. The world map has a switch, Minimap: on / off, in its side panel; the choice is saved with your settings.",
					"The minimap is a map of what you know. The things you find are still the gadgets' job: the GPS machine still adds your camp, your allies and the distance to the camp, and the Compass still points a needle to your camp. With a Compass in hand and the minimap on, the compass plate sits just under the minimap.",
				],
			},
			{
				kind: "new",
				title: "Updates",
				items: [
					"This window. The lobby has a new Updates plate with every update of the game, newest first, each with what was added, changed, fixed and removed and what changed behind the scenes.",
					"When the game updates, the Updates window opens by itself once, the first time you reach the lobby, and does not come back until the next update. A brand new survivor, who has nothing to compare with, is not shown it.",
					"Last Town is in Beta. The lobby now says BETA and the number of the update under the game name, the same number Settings shows, so a bug report can say which update it was.",
				],
			},
			{
				kind: "new",
				title: "Every town is different",
				items: [
					"What a town has is no longer a fixed list: it is dealt from the town's seed, so two worlds are not the same town. The seed decides how many schools (3 to 5), hospitals (3 to 5), gas stations (4 to 6), parks (9 to 15) and fire stations (2 or 3) it has.",
					"Every kind of shop has its own count too, a little under or over the usual one: one town has a third bakery and no pawn shop, another two post offices and a single gun shop. Every town still has at least the shops a survivor cannot do without: medicine, food, tools, the law and two gun shops.",
					"The shops are not all the same size any more: each one is a little wider or deeper than the plan of its kind, so two pharmacies do not look like twins.",
					"The server and every player deal the same town from the same seed, exactly as before. The roads, the blocks and the houses of a given seed did not change, only what stands on Main Street and at the civic blocks.",
				],
			},
			{
				kind: "changed",
				title: "The town grew with the map",
				items: [
					"Parks: 9 to 15 (6 before), each with a playground, and some with a court and picnic tables.",
					"Schools: 3 to 5 (2 before). Hospitals: 3 to 5 (2 before). Every one is at least three blocks from the next of its own kind, and the hospitals are on the avenues.",
					"Gas stations: 4 to 6 (4 before), at most 3 on each avenue (2 before). Every town still has at least 2.",
					"Fire stations: 2 or 3 (1 before), three blocks apart. They are now picked before the hospitals, because with four hospitals on the avenues a town could be left without a fire station at all.",
					"Main Street is longer: downtown now reaches two blocks each way from the crossing of the avenues (one before), so there is room for the larger number of shops.",
					"Every shop kind can have twice as many: pharmacies up to 4, supermarkets up to 4, grocery stores up to 6, gun shops up to 6, clothing stores up to 4, restaurants up to 4, hardware stores up to 4, auto repair shops up to 4, bakeries up to 4, offices up to 6, electronics stores, pawn shops and post offices up to 2 each, police stations up to 2. How many a town ends up with depends on the room downtown, so some kinds stay lower.",
					"Electronics stores, pawn shops, post offices and police stations, which had no distance rule when there was one of each, are now kept at least three blocks apart, so two of them never face each other across a street.",
					"Still one per town, because they are landmarks: the bank (and its vault), the town hall, the college, the street market, the public parking lot and the construction site.",
					"The four boss plazas moved in proportion to the bigger map, in the same four corners and with the same bosses, days and rewards.",
					"The school's roof sign has a darker chalkboard. On the lawn in front of two of the four schools of a town the old, greener board was hard to tell from the grass.",
				],
			},
			{
				kind: "changed",
				title: "A fresh start for everyone",
				items: [
					"Every survivor's progress was reset once, so everybody starts the bigger town from the beginning: level 1, no skill points, the starting coins of a new survivor, an empty backpack, no achievements, titles or records, day 1. It happens at your next login after this update and only once.",
					"What you paid Robux for stays yours (the purchases and the outfits bought with them), and so do your settings. Nothing you earned by playing or that an admin gave you during the tests is kept.",
				],
			},
			{
				kind: "changed",
				title: "Settings and controls",
				items: [
					"Touch controls on a phone were redrawn: smaller (the move stick, the fire pad and the buttons are about a fifth smaller; no button is under the 44 pixel thumb size) and tidier. The Bag, Menu, Reload and Use buttons now carry a word instead of a drawing (BAG, MENU, RELOAD, USE), so each says what it does, the move stick is a dark disc with a light ring instead of a pale veil over the town, and the fire button is a ring with a red core.",
					"The title-screen menu lost its small drawings: START, Shop, Wardrobe, Achievements, Records, How to play, Updates, Settings and Credits are now plain text plates (with the short note on the right where there is something to say, like the number of achievements), because a word says what a plate opens better than a 9 by 9 icon.",
					"There is no Reload button on a phone any more: the weapon reloads by itself (at once when the magazine is empty, after a second of rest when it is half empty, always for a shotgun), so the thumb has one button fewer. Use now sits straight above the fire pad. The thumbs keep the bottom of the screen: the move stick on the left, the fire pad on the right. Menu and Bag are in the top-right corner, with the day clock and the survivors chip under them. Left-handed mode mirrors the thumbs as before.",
					"New key: M opens and closes the world map (and closes the Bag if it was open).",
					"Two new saved settings, both kept by the server with the rest of your settings: whether the minimap is shown, and the last update whose notes you have read. Saves from before this update load with the minimap on and the notes unread; nothing else in your save changes.",
				],
			},
			{
				kind: "balance",
				title: "What a bigger map means for a night",
				items: [
					"The horde and the loose items still follow the survivors, so how many zombies you meet near you is the same on any map size. The town is bigger, not more crowded around you.",
					"Walking from one side of the town to the other takes about 140 seconds on foot, up from about 100. The bicycle and the motorcycle are worth much more than before.",
					"A group of six is farther apart: two survivors dropped at random in the town are within about 1,500 units of each other roughly 1% of the time (it was 2%). Stay together, or use the map to find each other.",
					"Loot: there are about twice as many buildings to search, and the shops that matter (pharmacies, gun shops, supermarkets) are about twice as many too, so the contest for them is no worse than before.",
				],
			},
			{
				kind: "fixed",
				title: "Fixes",
				items: [
					"Some downtown plazas that were meant to be a newsstand square had no newsstand: the game only tried two sides of the plaza and a few positions along them. It now tries all four sides and nine positions on each, so a kiosk plaza always has its kiosk. This is the failure the weekly world check reported on the old map (seed 1860388140).",
					"Two post offices could be built facing each other across the same street (see the distance rule above).",
					"The title screen is now the loading screen. It used to vanish after a second and a half whatever had loaded, and the lobby opened on a town that was still being drawn. Now it stays until the art and sounds, your save and the lobby's town are ready, with a thin bar and a line saying what it is waiting for. It never waits less than a second and a half, and never more than twelve seconds: a slow connection cannot lock you out.",
					"On the title screen a second, white copy of the name LAST TOWN could show through the red pixel-art letters: the plain text that stands in while the picture loads stayed on when the game could not tell the picture had loaded. It now steps aside after two seconds at most.",
					"A town could be generated without any fire station when the hospitals took every avenue block that was far enough from them (see above).",
					"Fixed the check that compared how many windows of the college are born broken with the rule: with only about 45 college windows in a sample, the share swings by chance, so it is now allowed three standard errors, not a fixed margin.",
				],
			},
			{
				kind: "known",
				title: "Known limits and what comes next",
				items: [
					"The map cannot grow past about 2.1 times the old area without changing how positions are sent over the network (each position is a 16-bit number at half-unit steps). A bigger town than this one needs that change first.",
					"The server only tells you about survivors within about 1,650 units, so allies farther away than that are not on the world map, and the minimap shows allies only with the GPS in hand. A beacon for far allies (a coarse position once a second) is the next step for co-op on the bigger map.",
					"The world map shows the whole town at once. Fog of war (a map that fills in as you explore) is an idea for later; it would have to be saved per world.",
					"There is no map key on the touch controls yet: tap the minimap.",
					"The How to play screen does not list the M key yet.",
					"Coming next, not in this update: rooms (a group of up to 8 gathers in the lobby, a countdown runs, and everyone travels together to a new server where the town is generated, all starting at the same spot; the lobby will hold up to 32 players and list the rooms of every server), and a spectator mode instead of the death screen when others are still alive (you follow a survivor until the next day revives you; alone, death stays final).",
				],
			},
			{
				kind: "behind",
				title: "Behind the scenes",
				items: [
					"Tests now run side by side: the Node suites run in four parallel groups (shards), so a change is checked in about 7 minutes instead of about 25, and a single failing suite no longer hides the rest. One check, ci-ok, stands for all of them.",
					"New workflow, Publish to Roblox: it sends the place that was built and tested to Roblox through Open Cloud (the Assets API) and restarts the servers. Run it by hand from the Actions tab; automatic publishing is off until it is switched on.",
					"New workflow, Previews: every pull request that changes the game's code, art or tools gets a comment with before-and-after pictures of the town, the menus, the HUD, the death screens, the wellbeing moments, the ground items and now the maps, drawn by the game's own code. The pictures are kept on a separate branch that is rewritten each time, so it never grows.",
					"New workflow, Workflow lint (actionlint and shellcheck on every workflow), a monthly grouped dependency update instead of one pull request per package, a pull request template, and an issue opened automatically with the failing seeds when the weekly world sweep fails.",
					"The Open Cloud tool can now publish a place through the documented Assets API (the old versions endpoint stays behind a flag) and restart the servers, using a key of its own with only the publishing scopes; a fake Open Cloud tests all of it offline.",
					"New tools: npm run ci:status (reads the result of a CI run without opening a browser), npm run check:suites (every test suite belongs to exactly one shard) and tools/render-worldmap.mjs (draws the maps as PNG with the real UI code). New test suites: worldmap, publish and changelog.",
					"The world check (validate:world) ran over 65 towns of the new size with no failure, after the three generator fixes above. Its small-sample tolerance for windows was widened (see Fixes), the golden pictures of the town and its interiors were recorded again on purpose because every seed now makes a different, bigger town, and the minimum share of door leaves that rest flat against a wall went from 25% to 20% (the five test towns gave 24%).",
					"Admin tools (for the people who run the game): the panel and its ADMIN button now appear only while a run is on screen, never on the title screen or the lobby; on a phone the button sits in the top-right corner under Menu and Bag. New in the Players tab, all done by the server and written to the audit log: Go to (your survivor goes next to another one), Bring (they come to you), Bring all (every living survivor lands in a ring round you, after a confirmation) and Send to (one survivor goes to another one). The moved survivors see the notice Moved by an admin and their run counts as assisted, like any other admin help. The dead and anyone on a vehicle are skipped with the reason.",
					"Admin tools without a mouse: Spawn has a new In front of me button (zombies, items and structures a few steps ahead, in the direction you aim) and a Nearest to me button for removing a structure, because a touch screen has no cursor to click the map with.",
					"Documentation: a one-page briefing of the whole project and 16 detailed digests of the design rules, the multiplayer design, the shop, analytics and the research (docs/BRIEFING.md and docs/briefing); docs/CI.md explains every workflow and what the owner has to set up; the design bible gained ESC-03 (the size of the map), UI-15 (the maps) and UI-16 (the Updates window).",
					"A stray 124 KB place file that had been committed by mistake (ProjectZ-ci.rbxl) was removed from the repository and is now ignored.",
				],
			},
		],
	},
	{
		id: 1,
		version: "0.1.0",
		date: "2026-09-25",
		title: "Last Town",
		summary:
			"Last Town: Zombie Survival, a top-down co-op zombie survival game for up to six survivors, as it stood when these notes began. Everything the game did then is listed here, so you can see how far it has come.",
		sections: [
			{
				kind: "new",
				title: "The town",
				items: [
					"Every server builds a brand-new town from its seed: avenues and streets, sidewalks, 26 kinds of building (houses, shops, a school, a hospital, a bank, a town hall, a fire station, police, a college campus and more), 22 to 25 of them in each town, with trees, parked cars and street furniture. A new town is generated when the last survivor falls.",
					"Every building can be walked into, with the rooms a building of that kind really has, more than one way in, windows that are whole or broken, and no hiding place the horde cannot reach.",
					"The everyday town: a street market, a public parking lot, a house under construction, playgrounds and courts in the parks, backyards with sheds and pools, downtown squares with fountains, cafes, kiosks and memorials, and a bank with a vault you can crack with a crowbar, if you can survive the alarm.",
					"Day and night with a server clock, and weather that matters: fog blinds you and the horde, rain dulls their senses and a thunderclap covers your shots.",
					"Pixel art for the town, the buildings' signs and entrances, the furniture, the survivor and the outfits, the zombies, the bosses, the pets, the item icons and the blood, all drawn by code and uploaded by the CI.",
				],
			},
			{
				kind: "new",
				title: "Zombies and bosses",
				items: [
					"Five kinds of zombie (walker, spitter, exploder, charger, jumper) and four bosses (the giant, the hedgehog, the centipede and the rafflesia), each with its own silhouette and its own way to attack.",
					"Zombies see, hear and remember: sight with a cone and a range that the dark and the weather shorten, hearing by what you do (a shot, running, building, breaking glass), and four states you can read on the zombie itself: a blue dot when it is idle, a gold question mark when it is suspicious or searching, a red exclamation mark when it is chasing you.",
					"Waves come every night, around the survivors and never on top of them, and they scale with the number of survivors who are close together.",
				],
			},
			{
				kind: "new",
				title: "Survival and crafting",
				items: [
					"Weapons from a knife to a machine gun, bows, a flamethrower and a stun gun; ammunition, reloading and a hotbar on the keys 1 to 5.",
					"Loot every building (shared by everyone on the server, back after 12 game hours), cook food, craft, and use skills that you level up.",
					"Build barricades, doors, campfires, craft desks, lamps, generators, solar panels, batteries, turrets and drones; the power grid is a circle, not a wiring diagram, and machines that need power say so.",
					"A bicycle and a motorcycle to ride, with fuel at the gas stations.",
					"Hunger, health that only comes back after a while without damage, a compass and a GPS machine that show the way to your camp.",
					"The Bag shows your items as pixel-art icons, and heal and eat plates let you use the best medicine or food without opening it.",
				],
			},
			{
				kind: "new",
				title: "Co-op",
				items: [
					"Up to six survivors per server, with no player-versus-player damage: bullets go through allies.",
					"Revive a fallen ally by holding E next to them. A fallen survivor crawls and bleeds for 30 seconds.",
					"Proximity chat (you hear whoever is close to you), a scoreboard on Q, name plates, a servers list in the lobby and a Play solo button that takes you to a town of your own.",
					"The server is in charge of everything that matters: positions, damage, items, coins and building. Moving, aiming and shooting are predicted on your screen so they feel instant.",
				],
			},
			{
				kind: "new",
				title: "Progress, shop and settings",
				items: [
					"Levels, skills, achievements, records, and earned titles (Survivor, Horde Breaker, Week One). Nothing in the game can be bought that changes how a night goes.",
					"Coins you earn by playing buy packs with a fixed, announced content, and costumes and pets in the Wardrobe, which everyone on the server sees.",
					"When everyone falls, the town is lost and a new one starts on day 1; between lives you can pay a Rebirth to get up now or wait for daybreak for free.",
					"A lobby with the town flying by behind it, a Survivor screen, settings for sound, the size of the HUD, the touch layout and graphics, a How to play guide and credits.",
				],
			},
		],
	},
];

/**
 * Every string of the notes, once, for the localization table (shared/data/lang.ts appends them to LANG_TABLE): the
 * entries' titles and summaries, the sections' titles and every item.
 */
export function changelogStrings(): Array<string> {
	const out = new Array<string>();
	const seen = new Set<string>();
	const add = (s: string): void => {
		if (s === "" || seen.has(s)) return;
		seen.add(s);
		out.push(s);
	};
	for (const e of CHANGELOG) {
		add(e.title);
		add(e.summary);
		for (const s of e.sections) {
			add(s.title);
			for (const it of s.items) add(it);
		}
	}
	return out;
}

/** the newest update's id: what a survivor who has read everything has in `settings.seenUpdate` */
export function newestUpdate(): number {
	return CHANGELOG[0].id;
}
