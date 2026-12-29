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
 * WHO READS THIS: the players. Write what changed IN THE GAME, in plain words -- never how it was built or tested (no CI, GitHub,
 * workflows, Claude, tests, tools, file names, admin tools or developer notes: `npm run test:changelog` fails on them). The
 * `behind` kind is only for game systems a player can feel (saves, network, speed), and may be left out.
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
		id: 1,
		version: "0.1.0",
		date: "2026-12-16",
		title: "Beta 0.1.0",
		summary:
			"The first Beta of Last Town: Zombie Survival, a top-down co-op zombie survival game for up to four survivors. Everything the game does is listed here: the town twice its first size, the full-screen map and the minimap, rooms, spectating, boss health bars, trees and cars that run out, a horde of people in the clothes they died in, statistics and a leaderboard, and what the game already had: the town, the zombies, survival, co-op and progress.",
		sections: [
			{
				kind: "new",
				title: "A town twice the size",
				items: [
					"The map is 30,080 x 24,320 units (about 547 x 442 metres), up from 22,400 x 16,640: 1.96 times the area, with the same size of block, the same street widths and the same scale. Every new world is generated at the new size, in the lobby's flyover too.",
					"15 blocks across and 12 down: 180 blocks, with 14 north-south roads and 11 east-west roads, and the two avenues still crossing downtown. A typical town has about 300 to 330 buildings, 240 to 280 of them houses, about 1,700 trees and about 350 to 410 cars.",
					"Districts have names. Downtown is where the two avenues cross, and the eight areas around it are named from a list of 16 small-town names that is dealt out differently in every world (Maple Heights, Oak Park, Riverside, Cedar Grove, Elm Hollow, Pine Ridge, Lakeview, Hillcrest, Willow Creek, Brookfield, Fairview, Sunset Park, Harbor Row, Birch Hollow, Redwood Flats, Stone Gate). Everybody on a server sees the same names.",
					"Parks: 9 to 15, each with a playground and some with a court and picnic tables. Schools: 3 to 5. Hospitals: 3 to 5, on the avenues. Gas stations: 4 to 6. Fire stations: 2 or 3, three blocks apart. Main Street is longer, with room for twice as many shops. Still one per town, because they are landmarks: the bank and its vault, the town hall, the college, the street market, the public parking lot and the construction site.",
					"The four boss plazas moved in proportion to the bigger map, in the same four corners and with the same bosses and rewards.",
				],
			},
			{
				kind: "new",
				title: "Danger zones",
				items: [
					"The farther you go from the centre of town, the tougher the dead: more health, harder hits and more XP for each. Five zones out to the town's corners, and past them it never stops. The messages tell you when you cross into one.",
					"Every zombie has a level, written under it: the farther from the centre and the later the day, the higher it is, and the more XP it is worth. Hit one and its health bar shows under it for a few seconds.",
					"The city has no edge: it goes on block after block in every direction, the same for everybody on your server. The two avenues carry on out, so you can always find your way back to the centre.",
					"Blocks come in all sizes: long ones, double ones, big ones full of houses and streets that end in a T, and every town has a big central park with a pond, a meadow and walks.",
					"You can only build in the central town: the city round it is for exploring and fighting.",
				],
			},
			{
				kind: "new",
				title: "Every town is different",
				items: [
					"What a town has is dealt from its seed, so two worlds are never the same town: the number of schools, hospitals, gas stations, parks and fire stations, and of every kind of shop, changes from one to the next. One town has a third bakery and no pawn shop, another two post offices and a single gun shop. Every town still has the shops a survivor cannot do without: medicine, food, tools, the law and two gun shops.",
					"The shops are not all the same size any more: each is a little wider or deeper than the plan of its kind, so two pharmacies do not look like twins.",
					"Everybody on a server sees the same town, exactly as before.",
				],
			},
			{
				kind: "new",
				title: "The world map and the minimap",
				items: [
					"Press M (or tap the minimap) to open the world map: the whole town from above, drawn like an atlas. Every building keeps its real footprint and roof colour with a short shadow, the streets with their planted medians, the trees, the parking lots and school yards, and every block tinted by what it is.",
					"A friend you cannot see has a pink arrow at the edge of your screen that points their way, with their name and how far off they are.",
					"Eight landmarks have a lettered chip: H hospital, S school, B bank, T town hall, F fire station, P police, C college and G gas station. You are a blue diamond, and no district names are written over the town, so nothing gets in the way of the streets. Your allies show as pink squares wherever they are in town, on the minimap too, where one far away waits on the edge on their side, and your base (the nearest fire or craft desk you built) shows as an orange square when you hold a Compass or a GPS.",
					"Far from the centre, the map keeps you in the middle and draws the blocks around you as they come.",
					"The map fills the whole screen, like a big-city map, at one fixed zoom that shows the streets around you: drag to look at other parts of the town, and the Center button brings you back. There is no zoom in or out. A Legend button opens and closes the legend.",
					"The map shows only what a survivor already knows: never zombies, never what is inside a building. The town keeps running behind it. M, the X, Esc or B close it.",
					"A minimap sits in the top-left corner of the HUD, with the streets and buildings and no trees, so it stays easy to read. It glides smoothly as you move, and your allies' dots move every frame too. Tap it to open the world map. A Minimap switch in Settings and in the world map brings it back after hiding it, and with the minimap hidden a small MAP plate in its corner opens the world map.",
				],
			},
			{
				kind: "new",
				title: "Rooms",
				items: [
					"Rooms live on the Survivor screen. The server you join first is where survivors meet: there is no town on it, so Rooms is the main button there. Create a room (public, friends only or private with a code) or join one: a room holds up to 4 survivors, and the lobby of a server up to 32. The list is global: it shows the public rooms of every server.",
					"The Rooms window shows how many survivors are playing right now across the whole game, and where: in lobbies, in public rooms and in private ones (friends, private rooms and towns of your own).",
					"When the countdown ends, the whole room travels together to a new town on a server of its own, at day 1 with a new life for everyone, and everybody starts at the same spot. Nobody else can join that town while you play, except a survivor of the room who dropped and comes back.",
					"A room's town opens without the title screen: it waits for everyone in the room, counts down 5 seconds and puts you all in together. If somebody never arrives, it starts without them after 45 seconds. A room of one only counts down.",
					"A room of one takes you to a town of your own on the day your life has reached; this replaces the Play solo button. In a town of your own or a room's town, the Survivor screen shows Enter the city. On a private server Rooms sits beside Home and Enter the city.",
					"Rooms are open to everyone. Rooms and Restart town left the main menu; the Servers list is under More, to find your friends.",
				],
			},
			{
				kind: "changed",
				title: "The horde was people",
				items: [
					"Walkers used to be people: they now wear the clothes they died in, such as office shirts, hospital scrubs, police and firefighter gear, aprons, hoodies, coveralls and T-shirts, so no two hordes look like copies. Big walkers wear them too.",
					"Each zombie is a little different in shade and size, even in the same clothes, and it looks the same to everybody on the server.",
					"The Wardrobe's outfits walk among the dead too: firefighters, cowboys, soldiers, farmers and more, torn and bloodied, with no backpack, so they never pass for a survivor. Zombie Santas, elves and holiday sweaters only come out at Christmas.",
					"Spitters, exploders, chargers and jumpers look exactly as before, so you still know what is coming at a glance.",
				],
			},
			{
				kind: "changed",
				title: "Windows you can read from the street",
				items: [
					"Every outside window is drawn as a real window now: a light frame with a bar down the middle, a stone sill on the ground and glass that catches the sky, where it used to be a thin strip of dark glass.",
					"A broken window keeps its frame, with the dark room behind it, teeth of glass still stuck in the frame and broken glass on the ground below, so you can tell at a glance which windows the horde can climb straight through.",
					"Some windows have a curtain drawn behind the glass or a cracked pane, a few days after the outbreak. None has boards drawn on it: boards on a window are always a barricade someone built.",
				],
			},
			{
				kind: "new",
				title: "A theme for the title screen",
				items: [
					"The title screen and the menus have a theme now, written for the game: a harp and a music box at first, then war drums, horns and a choir. At Christmas sleigh bells play with it. It fades out as you enter a run, and the music slider in Settings sets how loud it is.",
				],
			},
			{
				kind: "new",
				title: "Music for the night and the fight",
				items: [
					"Last Town has music of its own now, written for the game. A quiet theme plays over the night. When three or more zombies are chasing you, it turns into a fight theme, and it stays until no zombie has chased you for six seconds, so it does not stop and start in the middle of a fight.",
					"The fight theme grows with the danger: with eight or more zombies on you, or with less than half of your health, horns, a choir and a snare drum come in on top, in time with it.",
					"A boss close by has a theme of its own, by day too, and it plays over the fight theme.",
					"When a night ends, a dawn theme plays once, or a waltz at Christmas, and then the day has only the sounds of the town.",
				],
			},
			{
				kind: "new",
				title: "Sounds of the fight",
				items: [
					"A hit with a bat or a blade, glass breaking and explosions now have sounds made for the game, in the same style as the guns.",
					"Taking damage and dying have short sounds of their own, and a zombie that dies falls to the ground with a thud, in place of the old 'oof' all three shared.",
				],
			},
			{
				kind: "new",
				title: "A Christmas town",
				items: [
					"For the holidays the town is under snow: snow on the lawns, the long grass and the roofs, frost on the trees, string lights on many houses and decorated pine trees.",
					"Snow falls where rain used to, and every snowfall brings a white haze with it, light on a calm day and thick in a blizzard, the way real snow does. It only changes what you see: the horde hears and sees you exactly as before.",
					"The streets are ploughed: clear down the middle, with the snow piled along the kerbs. The sidewalks are shovelled, and the roofs keep their colour at the edges under the snow.",
					"The map and the minimap show the town under snow too, with each building's roof still in its own colour.",
					"Some walkers wear a Santa hat, drawn in the same pixel art as the zombies, and the bosses dressed up too: a Santa hat on three of them and a gold bow on the giant flower. Spitters, exploders, chargers and jumpers look exactly as before, so you still know what is coming.",
				],
			},
			{
				kind: "new",
				title: "Vans, trucks and buses",
				items: [
					"Vans now park on the streets, and box trucks and city buses on the avenues. You can search them like any car.",
					"Cars come in real car colours now: white, silver, grey, blue, red and more.",
					"For Christmas, every car, van, truck and bus has snow on its roof and hood.",
				],
			},
			{
				kind: "new",
				title: "Windows and roofs that fit the building",
				items: [
					"Every kind of building has its own windows now: a white frame and curtains at home, a silver shop front on the high street, tall stone windows at the bank and the town hall, bars at the police station, the gun shop and the pawn shop, and wired glass at the fire station and the garage. A window is still a window: it breaks and lets you in the same way everywhere.",
					"The town hall has its clock tower on the roof, the fire station its hose tower and the police station its radio mast, and the bank and the town hall a stone cornice, so you can tell them apart from above.",
				],
			},
			{
				kind: "new",
				title: "Real roofs and a mansion",
				items: [
					"Houses have real shingle roofs now, mostly greys and browns with the odd red, green or terracotta, instead of candy colours. The map shows them the same way.",
					"Every town has a few mansions: a slate roof with attic windows and chimneys, four stone columns at the front door and, when the garden has room, a pool.",
				],
			},
			{
				kind: "new",
				title: "Mansions inside and special houses",
				items: [
					"A mansion has nine rooms now: a front hall, living and dining rooms, a study, the kitchen and two bedrooms with their own bathrooms around the back courtyard.",
					"Some towns hide a prepper's house, its walls lined with shelves of canned food. It always has more food to find.",
					"Some families put up their Christmas tree, presents and all. Outside Christmas you will find a big pot plant in its corner.",
				],
			},
			{
				kind: "new",
				title: "Homes that look lived in",
				items: [
					"Every house has a style of its own: the sofa, the armchairs, the beds and the rugs match, and its wooden floor has its own shade.",
					"Living rooms, bedrooms, kitchens and dining rooms are set in different ways: a TV room, a reading room or a family room, a couple's bedroom, one with a chest of drawers or a child's room with a desk.",
					"New in homes: coffee tables, chests of drawers and pot plants.",
				],
			},
			{
				kind: "new",
				title: "Workplaces that look worked in",
				items: [
					"Offices have desks in pairs, the copier, filing cabinets and a water cooler, and some have the manager's office with its big desk and bookcase.",
					"The police station has desks in its officers' room, lockers in the armoury and two benches in the holding cell.",
					"The fire station has bunk beds, the crew's gear lockers, a hose rack in the engine bay and the table they ate at.",
					"The bank manager's office has chairs for the customers, the post office has its wall of P.O. boxes and a sorting room, and there are pot plants in the lobbies.",
				],
			},
			{
				kind: "new",
				title: "Builds you can recognise",
				items: [
					"The craft desks, the wooden and steel barricades and doors, the campfire, the brazier, the trap and the electric furnace have their own pixel art: a workbench with its vise and tools, planks and steel plates, stones round a fire that flickers when it is lit.",
					"While you place a build you see the piece itself, see-through, in a green box where it can go and a red one where it cannot.",
				],
			},
			{
				kind: "new",
				title: "Fuller shops",
				items: [
					"The clothing store has a block of four clothes rails, the folded shelves, a bench by the fitting room and a plant.",
					"The pharmacy has two glass cases back to back, a till and a bench to wait for your prescription on, and the gun shop a till and a second glass case.",
					"Electronics stores have a wall of TV sets, the bakery a drinks fridge and café tables, the pawn shop a TV someone pawned, and the auto repair shop a bench, a drinks machine and the mechanics' lockers.",
					"Markets, gas stations and hardware stores have shelves on the walls their aisles left bare.",
				],
			},
			{
				kind: "new",
				title: "Floors that fit the building",
				items: [
					"Marble in the bank's and the town hall's lobbies and in a mansion's front hall, oak parquet in a mansion's living and dining rooms, checker tiles in the diner, linoleum in the school, the hospital, the offices and the police station, and terracotta tiles in the bakery.",
				],
			},
			{
				kind: "new",
				title: "Seasons, fruit trees and plants",
				items: [
					"Every town now has its own season: spring with lighter leaves and trees in blossom, summer, or autumn with yellow, orange and red trees and leaves on the ground. At Christmas the leafy trees stand bare with snow on their branches.",
					"Apple, orange and mango trees grow in some back yards, with fruit on them. They are only scenery.",
					"Flower beds line the front of houses, and long grass and weeds grow in yards and around the parks. They stay low, so a zombie in them is always in plain sight.",
				],
			},
			{
				kind: "new",
				title: "Boss health bars",
				items: [
					"Bosses now have a health bar: a big bar at the top of the screen with the boss's name and how much is left, and a thin bar over the boss in the street. The bar shows up when a boss is awake near you or coming for you, and goes away a few seconds after it is out of sight.",
					"A boss no longer gets health back while you fight it: it only starts to recover 7 seconds after the last hit it took.",
				],
			},
			{
				kind: "changed",
				title: "Trees, cars and bins run out",
				items: [
					"Trees, cars and bins no longer give loot for ever. A tree holds 3 to 6 pieces of wood (an axe or a saw takes 2 or 3 at a time), a car or a bin gets one search, and some start empty already.",
					"When one runs out it is empty for everybody on the server: a bare trunk, a car with its door open and the window broken, a bin tipped over. Touching it says Nothing left instead of wasting a swing.",
					"Shooting a car only shakes it: its one search is yours to take, not something a stray bullet can use up. An empty tree, car or bin never steals the E button from a door, a fire or a barricade next to it.",
					"They fill up again after a while: a bin after half a day, a car after a day and a tree after two days of game time. If you emptied one, go and look for another.",
				],
			},
			{
				kind: "new",
				title: "Spectating",
				items: [
					"When you fall and someone is still standing, the death screen is short and clear: Leave, Spectate, and Rebirth now when you have the coins. The line under You died tells when you wake at daybreak and how many survivors are still standing.",
					"Spectate follows a survivor who is still standing: the camera goes to them and you see what they see, nothing more. The bar at the top says who it is and how long until daybreak. Switch who you watch with its arrows, or with the left and right keys, and leave when you like.",
					"A survivor who falls now lies where they fell, still and dark, for everyone to see, yours included. Over the body their name stays, with when they wake: Wakes at daybreak in 3:06 by night, Wakes in 3:06 by day. The body blocks nobody and the zombies leave it alone.",
					"While you watch, your own health, hotbar and touch controls are hidden (they showed a fallen survivor's numbers over someone else's view), and the bar is slim: about the height of the top buttons on any screen. If the survivor you watch falls or leaves, the bar moves you to the next one. When nobody is left, the town falls as before. The menu and the shop stay open to you while you watch, and the town goes on behind them.",
				],
			},
			{
				kind: "new",
				title: "Statistics",
				items: [
					"A new Statistics page in the lobby, with your records inside it: your four bests on top (best day, level, zombies put down, bosses defeated), your collection as progress bars and this life's numbers. Tap a line to see what it counts.",
					"Journey and Combat: zombies and bosses put down, the most zombies you put down in one night, metres walked, damage dealt and taken, shots fired and hit, accuracy and health restored.",
					"Loot: what you have looted, crafted and built, and how many medicines you used.",
					"Type in the search box to find any number. Nothing is cut off and nothing hides behind the buttons. The page is still being built, so the lobby shows it as In development for now.",
				],
			},
			{
				kind: "new",
				title: "Leaderboard",
				items: [
					"A new Leaderboard under Records in the lobby: the 100 best survivors of every server, on three boards: best day, level and bosses defeated.",
					"Tap a row to open that survivor's profile: their place on each board (or not in the top 100), best day, level, bosses, zombies put down, title and look.",
					"Your own row is marked, and under the list you see your best and your place. The boards refresh about once a minute and the window says how old they are. Only what you earn in your own run counts.",
					"The Leaderboard is still being built, so the lobby shows it as In development for now.",
				],
			},
			{
				kind: "new",
				title: "Lobby chat",
				items: [
					"The chat works on the title screen: everyone in the lobby of the server reads and answers. In town the old rule stays, only the survivors near you hear you, and the lobby and the street never hear each other.",
				],
			},
			{
				kind: "new",
				title: "Settings",
				items: [
					"A Save settings button with a line that says where you stand: Unsaved changes, Saving, Saved with the time, or Could not save. Changes are still sent a second after you make them, and again when you close the window.",
					"A new Graphics tab: Quality (Auto, High or Low), Shadows, Weather effects (rain streaks and puddles; fog and lightning stay), Screen shake and Show FPS. Reduce motion is shown there too.",
					"The sliders show what they set: sizes read 75% to 125%, heights -100% to +100% and HUD size 80% to 120%. HUD size changes the HUD as soon as you let go, even over a run.",
				],
			},
			{
				kind: "new",
				title: "Updates and the Beta",
				items: [
					"The Updates window lists what each update of the game changed, newest first. When the game updates it opens by itself once, the first time you reach the lobby. A brand new survivor is not shown it.",
					"Last Town is in Beta. The lobby says BETA and the number of the update under the game name, the same number Settings shows, so a bug report can say which update it was. Until the Beta is finished, every change lands in this one update.",
					"Windows opened from the lobby (Leaderboard, Statistics, Achievements, Rooms, Updates and Servers) no longer darken the screen behind them. Like How to play and Settings, each one stands on its own over the town, and the lobby menu steps aside until you close it.",
					"The Shop, the Wardrobe, the Leaderboard, Statistics, Achievements, Rooms, Servers, Updates and Settings (from the lobby) fill the whole screen: the title and the close button along the top, the page under it. The Bag, the craft benches, the match menu and the small questions stay windows, so the town stays in sight around them.",
					"Every piece of the menus is pixel art now: bars fill in blocks, outlined buttons are hollow plates with a thick pixel rim, a button you cannot press lies sunk and grey, and small tags grow to fit their word on a phone.",
					"A new loading screen: the game's own from the first moment instead of the plain Loading, and a simple one: a dark screen with a small turning arc and a line saying what is loading at the bottom left, and a thin white bar along the bottom edge. The bar follows what really loads, file by file and step by step, and the screen stays at least five seconds. A trip to a Room's town keeps the same screen, and the chat stays out of the way until the lobby opens. At Christmas the name LAST TOWN on the menu wears snow.",
					"Twice as many titles to earn by playing: one for each boss, for the melee, the bow, the flamethrower and running zombies down, for your own house and its solar roof, for forcing locked doors and searching buildings, for long nights alone or with a full room, and a secret one for nights with your pet. The Builder title is now Handyman, so it no longer shares a name with the Builder outfit.",
				],
			},
			{
				kind: "changed",
				title: "Touch controls and the HUD",
				items: [
					"The touch controls were redrawn: about a fifth smaller (no button under the 44 pixel thumb size), the move stick a dark disc with a light ring, the fire button a ring with a red core. The Bag, Menu and Use buttons carry a word instead of a drawing. The thumbs keep the bottom of the screen: the move stick on the left, the fire pad on the right, Use straight above the fire pad, Menu and Bag in the top-right corner. Left-handed mode mirrors them.",
					"There is no Reload button on a phone any more: the weapon reloads by itself, at once when the magazine is empty, after a second of rest when it is half empty and always for a shotgun.",
					"Opening the Roblox menu or chat while walking no longer leaves the stick stuck, and a finger the game never heard lift is let go on the next frame. Closing the world map with its X no longer leaves the survivor unable to move or shoot. The map opens at once and the town is drawn right after, with no trees or shadows on a phone.",
					"The title screen is new and simple, in pixel art: the name, a short list of words over the town and snow at Christmas. Records keeps Achievements, the Leaderboard and Statistics, and More keeps How to play, Updates, Credits and the Servers list. A red square marks something new (a pack, an update). New key: M opens and closes the world map.",
				],
			},
			{
				kind: "changed",
				title: "Dying alone, and what is still being built",
				items: [
					"When nobody else is standing, the death screen is just You died and a line telling when you go back to the lobby. When everybody in a room's town, a town of your own or a private server is down, everyone goes back to the public lobby 10 seconds after the last survivor falls, to make a new room. The screen counts those 10 seconds.",
					"The Wardrobe is open to everyone: wear and buy costumes and pets there. The Shop, the Achievements and the earned titles are still being built, so they read In development for now and open to everyone when they are ready.",
				],
			},
			{
				kind: "balance",
				title: "What a bigger map means for a night",
				items: [
					"The horde and the loose items still follow the survivors, so how many zombies you meet near you is the same on any map size: the town is bigger, not more crowded around you.",
					"Crossing the town on foot takes about 140 seconds, up from about 100, so the bicycle and the motorcycle are worth much more. A group is farther apart: stay together, or use the map to find each other.",
					"There are about twice as many buildings to search, and the shops that matter (pharmacies, gun shops, supermarkets) are about twice as many too, so the contest for them is no worse than before.",
				],
			},
			{
				kind: "fixed",
				title: "Fixes",
				items: [
					"The loading screen now stays until the art and sounds, your save and the lobby's town are ready, never more than twelve seconds. A second, white copy of the name LAST TOWN no longer shows through the red letters.",
					"A downtown plaza meant to be a newsstand square always has its kiosk now. Two post offices can no longer face each other across a street, and a town always has a fire station.",
					"A pocket park's planted lawn is drawn as grass on the minimap and the world map, not as paving.",
					"The loading bar on the title screen no longer runs past its track on a phone.",
					"District names are no longer written on the minimap or the world map, so they never cover the streets or the letter chips.",
					"In a shared town, a survivor who stood up again at daybreak could keep the death card on screen while alive and playing. It now closes the moment the server stands you up, and only the server can say you died.",
					"The touch height sliders did nothing in their lower half; they now lower the control as well as raise it. A setting changed while your save was still arriving could be lost; it now goes into the save that arrives.",
					"The school's roof sign has a darker chalkboard, easy to tell from the lawn in front of it.",
					"The Wardrobe's outfits no longer run past the bottom of the window: the grid scrolls, with a finger, the mouse wheel or a controller, so every outfit can be seen and bought. Your own look is the first tile now: Default outfit and No pet take you back to it in one tap.",
					"A shot now leaves the tip of your gun, not your body: the bullet's line, its flash, the arrow and the flamethrower's fire start where the barrel or the bow is, facing any way, and never on the far side of a wall you stand against. What a shot hits and how far it goes are unchanged.",
					"A build can go on any free spot: the ghost follows your steps closely instead of jumping in long strides, so the gap between two beds or the corner of a yard takes a craft desk. Nothing can be built in a building's doorway any more, except a barricade or a door, and clicking on a red ghost tells you why it cannot stand there.",
					"Every item has its own picture in the Bag now: 67 items that shared their group's drawing (the golden weapons, the AK-40, the outfits, the pets, the generators, the night desks and more) got one of their own, so no two items look the same.",
					"Crafting works like a workbench now: the backpack crafts what your hands can make (the stick, the stone axe, the craft desk, fires, the bandage and the wooden barricade), and pressing E at a craft desk, the Pro craft desk, a fire, the cooker or the furnace opens its own recipes. Repairing the desk or lighting the fire is a button in that window.",
					"Building goes where you aim, with no grid: a piece aimed against a wall or beside a sofa slides into the nearest spot where it fits, so nearly every free spot takes it. Nothing can be built on the other side of a wall from you any more.",
					"Make a house your own: search it, clear the zombies out, then hold E inside for 5 seconds. Its furniture turns into wood, only you can build inside, and a flag on the roof shows whose house it is. One house each; the horde still gets in.",
					"A claimed house now shows its owner's name above the flag on the roof, so you know whose house it is.",
					"Each build goes where it makes sense: a door in a doorway (or between two walls outside), a barricade in a doorway or a window when indoors, a desk, a cooker or a furnace against a wall, and fires, the oil generator, the signal generator and vehicles outdoors. A red ghost says why.",
					"New: window bars, made at the desk with 6 Steel. They stop the horde at a window, but you can still see and shoot through them.",
					"Your own house can take up to 4 solar panels on its roof: aim one inside your house and it goes up top. A roof panel makes 75% of the power of one in the open, and it never blocks the rooms below. Inside any other building a solar panel has no sun and cannot be built.",
					"When you get back up, at daybreak or with a Rebirth, you stand up where you fell, as long as no zombie is near your body. If the horde is still there, you stand up at the nearest safe spot instead.",
					"The main menu shows how many play Last Town right now, in its top right corner: in lobbies and in rooms, on every server, updated twice a minute. In the lobby, the count of players there goes up to the lobby's real size, not a town's.",
					"A school on a tight block is a little smaller now, one row of classrooms less, so its yard is a real playground instead of a strip in a corner.",
					"The thin bars beside many doorways are gone: they were the buildings' old doors drawn open against the wall, and they looked like something you could not walk through.",
					"Most doors in town are locked now, in houses, shops and every other building: hold E to kick one in (4 seconds, and the noise draws the horde) or pry it open with a crowbar (2 seconds, quietly). Zombies can bash them down too. A broken door stays open; build a door there to close it again. Windows are still a way in.",
					"A locked door now looks like its own building's door: a house door in the house's paint (and it falls on the step in that same paint once forced), glass at shops, steel at schools, oak at the town hall. A house door that was already torn off has no lock.",
					"On phones, the USE button now works when held, so cracking the bank vault, claiming a house and forcing a door no longer need many taps.",
					"The parts room of an auto repair shop is no longer left empty: a narrow one gets its shelves too.",
				],
			},
			{
				kind: "known",
				title: "Known limits and what comes next",
				items: [
					"Coming next: the Leaderboard and the Statistics open to everyone; new enemies that are not zombies, with a new boss; bosses that cannot walk through walls; more enemies as more survivors join a server.",
					"The world map shows the whole town at once. A map that fills in as you explore is an idea for later.",
				],
			},

			{
				kind: "new",
				title: "The town and its pixel art",
				items: [
					"Every server builds a brand-new town from its seed: avenues and streets, sidewalks, 26 kinds of building (houses, shops, a school, a hospital, a bank, a town hall, a fire station, police, a college campus and more), 22 to 25 of them in each town, with trees, parked cars and street furniture. A new town is generated when the last survivor falls.",
					"Every building can be walked into, with the rooms a building of that kind really has, more than one way in, windows that are whole or broken, and no hiding place the horde cannot reach.",
					"The everyday town: a street market, a public parking lot, a house under construction, playgrounds and courts in the parks, backyards with sheds and pools, downtown squares with fountains, cafes, kiosks and memorials, and a bank with a vault you can crack with a crowbar, if you can survive the alarm.",
					"Day and night with a server clock, and weather that matters: fog blinds you and the horde, rain dulls their senses and a thunderclap covers your shots.",
					"Pixel art for the town, the buildings' signs and entrances, the furniture, the survivor and the outfits, the zombies, the bosses, the pets, the item icons and the blood, all in the same pixel-art style.",
				],
			},
			{
				kind: "new",
				title: "Zombies and bosses",
				items: [
					"Five kinds of zombie (walker, spitter, exploder, charger, jumper) and four bosses (the giant, the hedgehog, the centipede and the rafflesia), each with its own silhouette and its own way to attack.",
					"Zombies see, hear and remember: sight with a cone and a range that the dark and the weather shorten, hearing by what you do (a shot, running, building, breaking glass), and four states you can read on the zombie itself: a blue dot when it is idle, a gold question mark when it is suspicious or searching, a red exclamation mark when it is chasing you.",
					"At night the horde keeps coming until dawn, thicker after 01:00, around the survivors and never on top of them, and it grows with the number of survivors who are close together.",
					"The bosses wake from day 8, each on a different day, and each one comes back 8 to 12 days after it last woke, never two of the same kind at once.",
					"A day now lasts about 5 and a half minutes and a night about 4 and a half, so the night horde has time to build; a whole day is still about 10 minutes.",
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
					"Up to four survivors per town, with no player-versus-player damage: bullets go through allies.",
					"Revive a fallen ally by holding E next to them. A fallen survivor crawls and bleeds for 30 seconds.",
					"Proximity chat (you hear whoever is close to you), a scoreboard on Q, name plates, a servers list in the lobby and rooms, where a room of one takes you to a town of your own.",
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
