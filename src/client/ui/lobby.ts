import { GameContext } from "shared/game/context";
import { costumeListed, ownsEquip, outfitLookOf, petLookOf, totalPendingPacks } from "shared/game/save";
import { COSTUMES, REBIRTH_FREE_ATTR } from "shared/data/shop";
import { cosmeticSlotOf, PetLook } from "shared/data/cosmetics";
import { newestUpdate } from "shared/data/changelog";
import { featureOpen, featureGate } from "./features";
import { GAME_VERSION } from "shared/version";
import { langGet } from "shared/data/lang";
import { townNameOf } from "shared/data/townNames";
import { mapTheme } from "shared/data/theme";
import { MAX_PLAYERS } from "shared/net/mpConfig";
import { SERVER_KIND_ATTRIBUTE, ServerKind, cityFrom, readServerKind, roomsFrom } from "shared/match/matchWire";
import { roomsClient } from "../net/roomsClient";
import {
	PLAYERS_LOBBY_ATTRIBUTE,
	PLAYERS_PRIVATE_ATTRIBUTE,
	PLAYERS_PUBLIC_ATTRIBUTE,
	PLAYERS_TOTAL_ATTRIBUTE,
} from "shared/net/playerCount";
import { onWalletChanged } from "../systems/saveClient";
import { SurvivorPreview } from "../view/cosmeticPreview";
import { pinFlyover, TownFlyover } from "../view/townFlyover";
import { achievementCounts, showAchievements } from "./achievements";
import { Wordmark } from "./logo";
import { paintPlate } from "./plate";
import { PixelIcon, PixelIconKind } from "./pixelIcon";
import { showLeaderboard } from "./leaderboard";
import { showStatistics } from "./statistics";
import { armRooms, globalPlayers, lobbyCapacity, showRooms } from "./rooms";
import { showServers } from "./servers";
import { RunState, SURVIVOR_WINDOW, SurvivorScreen } from "./survivor";
import { GAME, SURFACE, TEXT, THEME, fontOf, space } from "./theme";
import { onUpdatesRead, showUpdates } from "./updates";
import { drawingBox } from "./wardrobe";
import { pixelGroup } from "./skin";
import {
	Button,
	Keycap,
	autoFocus,
	buttonForeground,
	makeCoinPill,
	makeFrame,
	makeLabel,
	makeScreen,
	makeSurface,
	setVisible,
} from "./widgets";
import * as Kit from "./window";

export type { RunState } from "./survivor";

/*
 * The lobby (docs/DESIGN_RULES.md UI-10): a PC game's title screen, and behind the START plate the Survivor screen
 * (client/ui/survivor.ts). Both stand on the town flyover (client/view/townFlyover.ts): the real town of the world
 * the player is about to enter, drifting past under a dark scrim.
 *
 *   LAST TOWN                                                    (● 1,843)
 *   Zombie survival                                     (loading / offline)
 *   ┌───────────────────────────┐   ┌ Fabricio ──────────────── LEVEL 7 ┐
 *   │ ▶  START                  │   │                                    │
 *   │    Continue this run      │   │   the survivor, outfit and pet     │
 *   └───────────────────────────┘   │                                    │
 *   [🛍 Shop      Packs +2        ]   └────────────────────────────────────┘
 *   [👕 Wardrobe             2 / 9]   ┌ Brackenmere ──────────────── [Servers] ┐
 *   [🏆 Achievements        3 / 18]   │ [☀ Day 7   ] [👤 2 / 6  ] [✝ Day 12]      │
 *   [▮ Records         Best day 12]   │   Afternoon    in town     last fell      │
 *   [▮ Statistics                ]   └──────────────────────────────────────────┘
 *   [▮ Leaderboard               ]
 *   [? How to play               ]
 *   [↻ Updates                NEW]
 *   [⚙ Settings                  ]
 *   [★ Credits                   ]
 *
 * Rooms (client/ui/rooms.ts, UI-18) is not a plate here: it is the Survivor screen's, where a match is started from
 * (the owner's rule of 16 Dec 2026, docs/ROOMS.md §8 decision 3).
 *
 * The Town section is titled with the town's NAME (MP-26: derived from the server's seed, shared/data/townNames.ts;
 * "Town" until the seed is heard). Hosted, its title line carries Servers (the servers to find friends on,
 * client/ui/servers.ts). On the meeting point (the public server: no city) it is titled "Lobby" and its cells say this
 * life's day and how many survivors are here to gather with. Restart town is no longer on the menu (the owner, 16 Dec
 * 2026: the menu keeps what every player uses).
 *
 * No tips ticker: the tips live in How to play. The left survivor card is gone too: who the survivor is and what
 * they carry is the Survivor screen's, where the city is entered from; the menu keeps the survivor as a picture.
 *
 * Both pages live in one mounted screen and switch by visibility (the Bag's rule): the Survivor page is built the
 * first time START opens it and kept until the lobby closes; going back and forth creates nothing
 * (npm run test:lobby).
 */

export type LobbyPage = "menu" | "survivor";

export interface LobbyHandlers {
	/** Enter the city / Continue: main.client's playPressed (the startRun semantics, unchanged) */
	onPlay: () => void;
	/** MP-21, the run is over: pay to continue now (main.client's doRebirth) */
	onRebirth: () => void;
	/** MP-21, the run is over: wait for daybreak, the same life (main.client's enterToWait, keeping it) */
	onWaitDawn: () => void;
	/** MP-21, the run is over: a new life (main.client's doNewRun) */
	onNewRun: () => void;
	onShop: () => void;
	/**
	 * the wardrobe (MON-04); `from` is the page its X comes back to, `slot` the tab it opens on (EquipSlot.Outfit or
	 * Pet: the Survivor screen's loadout tile of that slot); none = its first
	 */
	onWardrobe: (from: LobbyPage, slot?: number) => void;
	onSettings: () => void;
	onCredits?: () => void;
	/** `thenPlay`: opened from the first-run prompt, the city follows the tutorial */
	onTutorial: (thenPlay?: boolean) => void;
	/** the page on screen changed (main.client rebuilds a lobby on the page the player was on) */
	onPage?: (page: LobbyPage) => void;
}

export interface LobbyStatus {
	/** the save is still being loaded from the server */
	loading: boolean;
	/** what START leads to: a fresh life, a run suspended in memory, a run over (MP-21), a new life waiting */
	run: RunState;
	/** the server owns this survivor's death and runs the town (MP-21, MP-20): the wording, the town's numbers */
	hosted: boolean;
	/**
	 * The run's clock has been the server's (DayNight.serverDriven): with `hosted`, the server stands a dead survivor
	 * up at daybreak, so MP-21's free wait is on offer -- the condition main.client's dawn wait uses. The lobby also
	 * takes the world's hour published on the Workspace as that proof (a survivor who joined dead has not run a
	 * clock yet, but the server that publishes it is the one that revives).
	 */
	clockDriven?: boolean;
	/**
	 * The town the player enters: the SERVER's seed (MP-26, client/boot/serverTown.ts `knownTownSeed`), which the flyover
	 * draws; undefined while the client has not heard it (the page colour behind the menus, never a guessed town)
	 */
	seed?: number;
	/** MP-22: the day the last town fell on, when this client saw it fall */
	fellOn?: number;
	/** why progress is not being saved (undefined = saving normally) */
	offlineNote?: string;
}

export interface LobbyHandle {
	/** rewrites both pages for a new status (a world that ended, a LoadAck): text and visibility only */
	refresh(status: LobbyStatus): void;
	show(page: LobbyPage): void;
	page(): LobbyPage;
	/**
	 * Lobby idle time (client/boot/warmup.ts): builds the Survivor page out of sight, so START only shows it. Answers
	 * true when it built it now (false: already built, or the lobby is closed).
	 */
	prebuild(): boolean;
	close(): void;
}

// ---------------------------------------------------------------- the town's live numbers (MP-20)

/**
 * What the server publishes about its town, once a second, as Workspace attributes (server/net/mpHost.ts, the
 * §12.2 metrics): the world's day, its hour and how many survivors stand in it. A client in the lobby has no
 * other window on the town (no snapshot, no Clock), and these replicate on their own. test:lobby pins the names.
 */
export const WORLD_DAY_ATTR = "pz_world_day";
export const DAY_TIME_ATTR = "pz_day_time";
export const IN_WORLD_ATTR = "pz_sim_players";

function numberAttr(name: string): number | undefined {
	const v = game.GetService("Workspace").GetAttribute(name);
	return typeIs(v, "number") ? v : undefined;
}

/** the server's kind (server/match/matchHost.ts publishes it at boot): a solo town, a public one... or unknown */
function serverKind(): ServerKind | undefined {
	return readServerKind(game.GetService("Workspace").GetAttribute(SERVER_KIND_ATTRIBUTE));
}

// ---------------------------------------------------------------- the menu page (1120 x 630 design units)

const MARGIN = 40;
const NAV_X = MARGIN;
const NAV_Y = 120;
const NAV_W = 380;
const START_H = 92;
const START_GAP = space(3.5);
/**
 * The ten plates under START are TILES, two across and five down (the owner's AAA redesign, 2026-12-21): each one its
 * name, big and centred, and, where it says something, a note under it -- no drawing (the owner, 2026-12-22: "remove
 * esses ícones pixel-art nos botões"; the word alone was his choice on 2026-12-10 too). 66 + 6 keeps the grid inside
 * the Town section's bottom edge, as the old column of ten thin plates (32 + 4) did.
 */
const ITEM_COLS = 2;
const ITEM_H = 66;
const ITEM_GAP = 6;
const ITEM_W = (NAV_W - ITEM_GAP * (ITEM_COLS - 1)) / ITEM_COLS;
/** the tile's name: TEXT.lg, centred, the whole tile wide but for the red square's corner; its note under it */
const TILE_TEXT_X = 16;
const TILE_TITLE_H = 26;
const TILE_TITLE_Y = 9;
const TILE_SUB_Y = 37;
/** the red square of something new behind a tile (an unread update, a pack waiting): top right, a pixel badge */
const NOTICE = 10;
const ITEMS_Y = NAV_Y + START_H + START_GAP;
const RIGHT_X = NAV_X + NAV_W + space(8);
const RIGHT_W = 1120 - MARGIN - RIGHT_X;
const INSET = space(4);
const STAGE_H = 304;
const TOWN_Y = NAV_Y + STAGE_H + space(3);
const CELL_H = 64;
const CELL_PAD = 8;
const TOWN_GROOVE_H = CELL_H + CELL_PAD * 2;
const TOWN_H = Kit.sectionHeight(TOWN_GROOVE_H);
const TOWN_GROOVE_W = RIGHT_W - INSET * 2;
/** the Town section's title-line button: Servers at the right edge, to find friends (MP-26) */
const TOWN_BTN_H = 30;
const SERVERS_W = 120;
const SERVERS_X = RIGHT_W - space(5) - SERVERS_W;
const TOWN_TITLE_W = SERVERS_X - space(3) - space(5);
/** the loading / offline note under the coins: a small panel plate of its own, so the red reads on a fixed colour */
/** MP-30: the online count's pill, on the coins' row between the wordmark (to x 500) and the coins (from x 850) */
const ONLINE_X = 520;
const ONLINE_W = 310;
const NOTE_X = 760;
const NOTE_Y = 86;
const NOTE_W = 320;
const NOTE_H = 24;

const BOLD = fontOf("sans", Enum.FontWeight.Bold);
/** the fonte mista (2026-12-22): the tiles, START, the counter and the level in the pixel font; names stay in the sans */
const PIXEL = fontOf("pixel", Enum.FontWeight.Regular);

interface NavItem {
	key: string;
	onClick: () => void;
	/** the one-line subtitle, only where it carries real information */
	sub?: () => string;
	subLabel?: TextLabel;
	/** something new behind the tile (an unread update, a pack waiting): the red square in its corner */
	notice?: () => boolean;
	noticeDot?: Frame;
	/** the name, moved down to the middle when the tile has no subtitle to show */
	titleLabel?: TextLabel;
	/** the tile takes the whole row (Statistics, since the Records plate joined it) */
	wide?: boolean;
}

interface TownCell {
	frame: Frame;
	icon: Frame;
	value: TextLabel;
	caption: TextLabel;
}

class MenuPage {
	readonly frame: Frame;
	readonly start: TextButton;
	private readonly ctx: GameContext;
	private readonly tr: (k: string) => string;
	private readonly startTitle: TextLabel;
	private readonly startSub: TextLabel;
	private readonly status: TextLabel;
	private readonly statusPlate: Frame;
	private readonly items: Array<NavItem>;
	/** the plates under START, in the order of `items` */
	private readonly plates: Array<TextButton> = [];
	private readonly name: TextLabel;
	private readonly level: Frame;
	private readonly preview: SurvivorPreview;
	private readonly cells: Array<TownCell> = [];
	private readonly sun: Frame;
	private readonly moon: Frame;
	/** the Town section's title (the town's name) and its two buttons (MP-26) */
	private readonly townTitle: TextLabel | undefined;
	readonly serversButton: TextButton;
	/** how many town cells are laid out (-1: none yet) */
	private cellCount = -1;
	/** START's title sits high (a subtitle under it) or centred */
	private titleHigh: boolean | undefined;
	readonly coins: { refresh(): void };
	/** MP-30 (the owner, 2026-12-21): the whole game's players, over the survivor's name */
	private readonly online: { pill: Frame; value: TextLabel; parts: TextLabel };

	constructor(body: Frame, ctx: GameContext, handlers: LobbyHandlers, openSurvivor: () => void) {
		this.ctx = ctx;
		const lang = ctx.save.settings.langType;
		const tr = (k: string): string => langGet(k, lang);
		this.tr = tr;
		const frame = makeFrame(body, "Menu", 0, 0, 1120, 630, THEME.background, { transparency: 1 });
		this.frame = frame;

		// ---- the header, straight over the town. There used to be an opaque band behind it, a black strip across the
		// top of the flyover that read as a rendering fault (owner, 2026-09-23). The scrim alone holds `foreground` at
		// 4,5:1 over a white world (test:contrast, UI-10), so the title and the tagline use it; the note, whose red
		// would not, sits on a small panel plate of its own
		// at Christmas the name wears the same snow as on the loading screen (the owner, 2026-12-22: "Neve no menu também")
		Wordmark(frame, "Title", MARGIN, 20, 460, 60, TEXT.xl5, "left", mapTheme() === "christmas", true);
		makeLabel(frame, "Tagline", tr("Zombie survival"), MARGIN + 2, 80, 400, 22, TEXT.sm, THEME.foreground, {
			align: "left",
		});
		// the release stage and the update number, under the tagline (the number the Updates window and Settings also show)
		makeLabel(
			frame,
			"Release",
			tr("BETA") + " " + GAME_VERSION,
			MARGIN + 2,
			103,
			260,
			16,
			TEXT.sm,
			THEME.foreground,
			{
				align: "left",
				font: BOLD,
			},
		);
		this.coins = makeCoinPill(frame, "Coins", 850, 28, 230, 52, () => ctx.save.money, handlers.onShop);
		// MP-30: how many play the whole game right now, on the coins' row over the survivor's name (the owner,
		// 2026-12-21: "do lado do username do jogador ou encima"): a green dot, the total, and where they are
		{
			const pill = makeSurface(frame, "Online", ONLINE_X, 28, ONLINE_W, 52, "well", { clips: true });
			const z = pill.ZIndex + 1;
			makeFrame(pill, "Dot", space(4), 52 / 2 - 5, 10, 10, GAME.success, { zIndex: z });
			const tx = space(4) + 10 + space(3);
			this.online = {
				pill,
				value: makeLabel(pill, "Value", "", tx, 4, ONLINE_W - tx - space(3), 22, TEXT.base, THEME.foreground, {
					font: PIXEL,
					align: "left",
					zIndex: z,
				}),
				parts: makeLabel(
					pill,
					"Parts",
					"",
					tx,
					28,
					ONLINE_W - tx - space(3),
					18,
					TEXT.xs,
					THEME.mutedForeground,
					{
						align: "left",
						zIndex: z,
					},
				),
			};
		}
		this.statusPlate = makeFrame(frame, "StatusPlate", NOTE_X, NOTE_Y, NOTE_W, NOTE_H, SURFACE.panel, {});
		this.status = makeLabel(
			this.statusPlate,
			"Status",
			"",
			8,
			0,
			NOTE_W - 16,
			NOTE_H,
			TEXT.sm,
			THEME.mutedForeground,
			{
				align: "right",
			},
		);
		setVisible(this.statusPlate, false);

		// ---- START: the one steel-blue plate, bigger than the rest
		const start = Button(frame, "Start", "", {
			x: NAV_X,
			y: NAV_Y,
			w: NAV_W,
			h: START_H,
			variant: "default",
			onClick: openSurvivor,
		});
		this.start = start;
		const fg = buttonForeground("default");
		this.startTitle = makeLabel(start, "Title", tr("START"), 28, 16, NAV_W - 56, 40, TEXT.xl3, fg, {
			font: PIXEL,
			align: "left",
			zIndex: start.ZIndex + 1,
		});
		this.startSub = makeLabel(start, "Sub", "", 28, 56, NAV_W - 56, 22, TEXT.base, fg, {
			align: "left",
			zIndex: start.ZIndex + 1,
		});

		// ---- the rest of the menu: iron TILES, each with its name, big and centred, and, where it says something, a note.
		// The icons came back with the redesign (2026-12-21): the owner took them off on 2026-12-10 because a 9 x 9
		// drawing ALONE was a guess; here the name always stands beside it, and the drawing is three times bigger
		const items: Array<NavItem> = [
			{
				key: "Shop",
				notice: () => featureOpen("shop") && totalPendingPacks(ctx.save) > 0,
				onClick: handlers.onShop,
				// the waiting packs (the red square says so too); no standing note: "Packs & costumes" did not fit a tile
				sub: () => {
					if (!featureOpen("shop")) return tr("In development");
					const packs = totalPendingPacks(ctx.save);
					return packs > 0 ? `${tr("Packs")} +${packs}` : "";
				},
			},
			{
				key: "Wardrobe",
				onClick: (): void => handlers.onWardrobe("menu"),
				sub: () => (featureOpen("wardrobe") ? this.wardrobeCount() : tr("In development")),
			},
			{
				key: "Achievements",
				onClick: (): void => {
					if (featureGate(ctx, "achievements", tr("Achievements"))) showAchievements(ctx);
				},
				sub: () => {
					if (!featureOpen("achievements")) return tr("In development");
					const [done, total] = achievementCounts(ctx.save);
					return `${done} / ${total}`;
				},
			},
			{
				// MON-08: the global boards -- the developer's only while it is being built (shared/data/features.ts)
				key: "Leaderboard",
				onClick: (): void => {
					if (featureGate(ctx, "leaderboard", tr("Leaderboard"))) showLeaderboard(ctx);
				},
				sub: () => (featureOpen("leaderboard") ? "" : tr("In development")),
			},
			{
				// UI-23: the personal bests and the numbers the server counts, in one window (the Records plate joined it,
				// the owner 2026-12-22: "Pode juntar"). The bests are everyone's; the full statistics stay the developer's
				// until the owner opens them (shared/data/features.ts `stats`)
				key: "Statistics",
				wide: true,
				onClick: (): void => {
					showStatistics(ctx);
				},
				sub: () => `${tr("Best day")} ${ctx.save.bestDay}`,
			},
			{ key: "How to play", onClick: (): void => handlers.onTutorial(false) },
			{
				key: "Updates",
				notice: () => ctx.save.settings.seenUpdate < newestUpdate(),
				onClick: (): void => {
					showUpdates(ctx);
				},
				// NEW until the survivor has read the newest update (closing its window is reading it)
				sub: () => (ctx.save.settings.seenUpdate < newestUpdate() ? tr("NEW") : ""),
			},
			{ key: "Settings", onClick: handlers.onSettings },
			{ key: "Credits", onClick: (): void => handlers.onCredits?.() },
		];
		this.items = items;
		const ifg = buttonForeground("secondary");
		// the tiles fill the grid two by two; a wide one starts a row of its own and takes all of it
		let slot = 0;
		for (let i = 0; i < items.size(); i++) {
			const item = items[i];
			if (item.wide === true && slot % ITEM_COLS !== 0) slot += ITEM_COLS - (slot % ITEM_COLS);
			const col = slot % ITEM_COLS;
			const row = math.floor(slot / ITEM_COLS);
			slot += item.wide === true ? ITEM_COLS : 1;
			const tileW = item.wide === true ? NAV_W : ITEM_W;
			const b = Button(frame, `Nav${i}`, "", {
				x: NAV_X + col * (ITEM_W + ITEM_GAP),
				y: ITEMS_Y + row * (ITEM_H + ITEM_GAP),
				w: tileW,
				h: ITEM_H,
				variant: "secondary",
				onClick: item.onClick,
			});
			this.plates.push(b);
			const z = b.ZIndex + 1;
			// the red square sits in the corner ABOVE the name's line, so the name can take the whole width
			const textW = tileW - TILE_TEXT_X * 2;
			item.titleLabel = makeLabel(
				b,
				"Title",
				tr(item.key),
				TILE_TEXT_X,
				TILE_TITLE_Y,
				textW,
				TILE_TITLE_H,
				TEXT.lg,
				ifg,
				{
					font: PIXEL,
					align: "center",
					zIndex: z,
				},
			);
			if (item.sub !== undefined) {
				item.subLabel = makeLabel(b, "Sub", "", TILE_TEXT_X, TILE_SUB_Y, textW, 18, TEXT.sm, ifg, {
					align: "center",
					zIndex: z,
				});
			}
			if (item.notice !== undefined) {
				item.noticeDot = makeFrame(b, "Notice", tileW - NOTICE - 5, 2, NOTICE, NOTICE, THEME.destructive, {
					zIndex: z + 1,
				});
				setVisible(item.noticeDot, false);
			}
		}
		// the tiles' names in the pixel font, all at one size: the largest that fits the longest name (in this language)
		const tileTitles = new Array<TextLabel>();
		for (const item of items) if (item.titleLabel !== undefined) tileTitles.push(item.titleLabel);
		pixelGroup(tileTitles);

		// ---- the stage: the survivor, big, as everyone sees them, with the name and level of their nameplate
		const stage = Kit.Section(frame, "Stage", { x: RIGHT_X, y: NAV_Y, w: RIGHT_W, h: STAGE_H });
		const sz = stage.frame.ZIndex + 1;
		const keyW = 120;
		this.name = makeLabel(
			stage.frame,
			"Name",
			"",
			space(5),
			Kit.SECTION_TITLE_MID - 16,
			RIGHT_W - space(10) - keyW,
			32,
			TEXT.xl2,
			THEME.foreground,
			{ font: BOLD, align: "left", zIndex: sz },
		);
		// the player's display name: never captured for automatic translation (compliance F9)
		this.name.AutoLocalize = false;
		this.level = Keycap(stage.frame, "Level", "", {
			x: RIGHT_W - space(5),
			cy: Kit.SECTION_TITLE_MID,
			anchorX: 1,
			h: 28,
			minW: 110,
			textSize: TEXT.base,
			font: PIXEL,
			zIndex: sz,
		});
		const bedW = RIGHT_W - INSET * 2;
		const bedH = STAGE_H - Kit.SECTION_CONTENT_Y - INSET;
		const bed = Kit.Groove(stage.frame, "Bed", INSET, Kit.SECTION_CONTENT_Y, bedW, bedH);
		const box = drawingBox(bed, "Preview", 0, 0, bedW, bedH, bed.ZIndex + 1);
		// with no pet the survivor stands in the middle; with one, the scene keeps the pet's room at their side
		const subject = petLookOf(ctx.save) === PetLook.None ? "outfit" : "both";
		this.preview = new SurvivorPreview(box, { w: bedW, h: bedH, scale: 4, subject, zIndex: box.ZIndex });

		// ---- the town: its day and hour, who is in it, and the last one that fell (MP-20, MP-22)
		const town = Kit.Section(frame, "Town", {
			x: RIGHT_X,
			y: TOWN_Y,
			w: RIGHT_W,
			h: TOWN_H,
			title: tr("Town"),
			titleW: TOWN_TITLE_W,
		});
		this.townTitle = town.title;
		const bz = town.frame.ZIndex + 1;
		const btnY = Kit.SECTION_TITLE_MID - TOWN_BTN_H / 2;
		this.serversButton = Button(town.frame, "Servers", tr("Servers"), {
			x: SERVERS_X,
			y: btnY,
			w: SERVERS_W,
			h: TOWN_BTN_H,
			size: "sm",
			variant: "secondary",
			zIndex: bz,
			onClick: (): void => {
				showServers(ctx);
			},
		});
		setVisible(this.serversButton, false);
		const groove = Kit.Groove(town.frame, "Cells", INSET, Kit.SECTION_CONTENT_Y, TOWN_GROOVE_W, TOWN_GROOVE_H);
		const kinds: Array<PixelIconKind> = ["sun", "people", "grave"];
		for (let i = 0; i < 3; i++) {
			const cell = makeFrame(groove, `Cell${i}`, 0, CELL_PAD, 100, CELL_H, THEME.background, {
				transparency: 1,
				zIndex: groove.ZIndex + 1,
			});
			paintPlate(cell, SURFACE.section, "flat", 4);
			const z = cell.ZIndex + 1;
			const icon = PixelIcon(cell, "Icon", kinds[i], 28, CELL_H / 2, 24, THEME.foreground, z).frame;
			const value = makeLabel(cell, "Value", "", 52, 8, 100, 28, TEXT.xl2, THEME.foreground, {
				font: BOLD,
				align: "left",
				zIndex: z,
			});
			const caption = makeLabel(cell, "Caption", "", 52, 36, 100, 20, TEXT.sm, THEME.foreground, {
				align: "left",
				zIndex: z,
			});
			this.cells.push({ frame: cell, icon, value, caption });
		}
		this.sun = this.cells[0].icon;
		this.moon = PixelIcon(
			this.cells[0].frame,
			"Moon",
			"moon",
			28,
			CELL_H / 2,
			24,
			THEME.foreground,
			this.sun.ZIndex,
		).frame;
	}

	private wardrobeCount(): string {
		let owned = 0;
		let total = 0;
		for (const c of COSTUMES) {
			if (c.equipId < 0 || cosmeticSlotOf(c.equipId) === 0 || !costumeListed(this.ctx.save, c)) continue;
			total++;
			if (ownsEquip(this.ctx.save, c.equipId)) owned++;
		}
		return `${owned} / ${total}`;
	}

	/** places the town cells: three across, or two when there is no fallen town to show (only when that changes) */
	private layoutCells(count: number): void {
		if (count === this.cellCount) return;
		this.cellCount = count;
		const w = (TOWN_GROOVE_W - CELL_PAD * (count + 1)) / count;
		for (let i = 0; i < this.cells.size(); i++) {
			const c = this.cells[i];
			setVisible(c.frame, i < count);
			if (i >= count) continue;
			c.frame.Position = UDim2.fromScale(
				(CELL_PAD + i * (w + CELL_PAD)) / TOWN_GROOVE_W,
				CELL_PAD / TOWN_GROOVE_H,
			);
			c.frame.Size = UDim2.fromScale(w / TOWN_GROOVE_W, CELL_H / TOWN_GROOVE_H);
			c.frame.SetAttribute("DesignW", w);
			// the icon keeps its place at the left; the two lines take what is left of the cell
			for (const label of [c.value, c.caption]) {
				label.Position = UDim2.fromScale(52 / w, label.Position.Y.Scale);
				label.Size = UDim2.fromScale((w - 60) / w, label.Size.Y.Scale);
			}
			c.icon.Position = UDim2.fromScale(28 / w, 0.5);
			if (i === 0) this.moon.Position = c.icon.Position;
		}
	}

	private write(label: TextLabel, text: string): void {
		if (label.Text !== text) label.Text = text;
	}

	/**
	 * the tiles' notes under their names (the counts, the best day, the Updates tile's NEW) and their red squares; a tile
	 * with no note to show has its name in the middle
	 */
	writeSubs(): void {
		for (const item of this.items) {
			let sub = "";
			if (item.sub !== undefined && item.subLabel !== undefined) {
				sub = item.sub();
				this.write(item.subLabel, sub);
				setVisible(item.subLabel, sub !== "");
			}
			const title = item.titleLabel;
			if (title !== undefined) {
				const y = (sub === "" ? (ITEM_H - TILE_TITLE_H) / 2 : TILE_TITLE_Y) / ITEM_H;
				if (title.Position.Y.Scale !== y) title.Position = new UDim2(title.Position.X.Scale, 0, y, 0);
			}
			if (item.noticeDot !== undefined && item.notice !== undefined) setVisible(item.noticeDot, item.notice());
		}
	}

	refresh(status: LobbyStatus): void {
		const tr = this.tr;
		const save = this.ctx.save;
		// START says where it leads only when that is news: a run to continue, a run over, a new life waiting
		let sub = "";
		if (status.run === "suspended") sub = tr("Continue this run");
		else if (status.run === "over") sub = tr("Your run is over");
		else if (status.run === "newLife") sub = tr("Your new life wakes at first light");
		const packs = totalPendingPacks(save);
		if (packs > 0) sub = sub === "" ? `${tr("Packs")} +${packs}` : `${sub}  ·  ${tr("Packs")} +${packs}`;
		this.write(this.startSub, sub);
		setVisible(this.startSub, sub !== "");
		const high = sub !== "";
		if (this.titleHigh !== high) {
			this.titleHigh = high;
			this.startTitle.Position = UDim2.fromScale(28 / NAV_W, (high ? 16 : (START_H - 40) / 2) / START_H);
		}

		if (status.loading) {
			this.write(this.status, tr("Loading your progress..."));
			this.status.TextColor3 = THEME.mutedForeground;
		} else if (status.offlineNote !== undefined) {
			this.write(this.status, status.offlineNote);
			this.status.TextColor3 = THEME.destructive;
		} else {
			this.write(this.status, "");
		}
		setVisible(this.statusPlate, this.status.Text !== "");
		this.writeSubs();
		this.coins.refresh();

		const Players = game.GetService("Players");
		const me = Players.LocalPlayer as Player | undefined;
		this.write(this.name, me !== undefined ? me.DisplayName : tr("Survivor"));
		Kit.setValueKey(this.level, `${tr("LEVEL")} ${save.level}`);
		this.preview.setOutfit(outfitLookOf(save));
		this.preview.setPet(petLookOf(save));
		this.refreshTown(status);
	}

	/** MP-30: the whole game's players, as this server last heard them (server/match/playerCount.ts) */
	refreshOnline(): void {
		const tr = this.tr;
		const t = globalPlayers();
		// no count yet, offline or in Studio: no pill, rather than "playing now" with no number (the owner, 2026-12-21)
		setVisible(this.online.pill, t !== undefined);
		if (t === undefined) return;
		this.write(this.online.value, `${t.total} ${tr("playing now")}`);
		this.write(
			this.online.parts,
			// short enough for a phone's bigger minimum text; the three-way split is the Rooms window's
			`${tr("Lobbies")} ${t.lobby} · ${tr("Rooms")} ${t.public + t.private}`,
		);
	}

	/** the town's cells, from the server's live numbers (hosted) or this life's own town (offline) */
	refreshTown(status: LobbyStatus): void {
		const tr = this.tr;
		this.refreshOnline();
		// the public server is only a meeting point (docs/ROOMS.md §8 decision 3): no town to name, nobody "in town"
		const meeting = status.hosted && !cityFrom(serverKind());
		// MP-26: the town's name (a proper noun, never auto-translated), "Town" until the server's seed is heard
		const title = this.townTitle;
		if (title !== undefined) {
			const named = !meeting && status.seed !== undefined;
			this.write(title, named ? townNameOf(status.seed!) : tr(meeting ? "Lobby" : "Town"));
			if (title.AutoLocalize !== !named) title.AutoLocalize = !named;
		}
		// the servers to find friends on are a hosted thing
		setVisible(this.serversButton, status.hosted);
		if (meeting) {
			this.refreshMeeting();
			return;
		}
		const hour = status.hosted ? numberAttr(DAY_TIME_ATTR) : undefined;
		const day = status.hosted ? numberAttr(WORLD_DAY_ATTR) : this.ctx.save.day;
		const inTown = status.hosted ? numberAttr(IN_WORLD_ATTR) : undefined;
		const night = hour !== undefined && (hour >= 19 || hour < 6);
		setVisible(this.sun, !night);
		setVisible(this.moon, night);
		const [dayCell, peopleCell, fellCell] = this.cells;
		this.write(dayCell.value, day !== undefined ? `${tr("Day")} ${math.floor(day)}` : `${tr("Day")} …`);
		this.write(dayCell.caption, hour !== undefined ? tr(phaseOf(hour)) : tr("Town"));
		if (status.hosted && serverKind() !== "solo") {
			this.write(peopleCell.value, inTown !== undefined ? `${math.floor(inTown)} / ${MAX_PLAYERS}` : "…");
			this.write(peopleCell.caption, tr("in town"));
		} else {
			// offline, or a reserved town of one's own (Play solo, MP-25): the town is the player's alone
			this.write(peopleCell.value, tr("Solo"));
			this.write(peopleCell.caption, tr("your own town"));
		}
		const fell = status.fellOn;
		if (fell !== undefined) {
			this.write(fellCell.value, `${tr("Day")} ${fell}`);
			this.write(fellCell.caption, tr("last town fell"));
		}
		this.layoutCells(fell !== undefined ? 3 : 2);
	}

	/**
	 * The meeting point's cells: this life's day (where the survivor's own town would open) and the survivors here
	 * to gather with. The count is read whenever the town's numbers tick (the hour changes every few seconds), so it
	 * follows arrivals and departures without a listener of its own.
	 */
	private refreshMeeting(): void {
		const tr = this.tr;
		setVisible(this.sun, true);
		setVisible(this.moon, false);
		const [dayCell, peopleCell] = this.cells;
		this.write(dayCell.value, `${tr("Day")} ${this.ctx.save.day}`);
		this.write(dayCell.caption, tr("This life"));
		const here = game.GetService("Players").GetPlayers().size();
		// the lobby's own seats (the place's Max Players, set in the Creator Hub), not a town's MAX_PLAYERS bodies
		this.write(peopleCell.value, `${here} / ${lobbyCapacity()}`);
		this.write(peopleCell.caption, tr("in the lobby"));
		this.layoutCells(2);
	}

	draw(clock: number): void {
		this.preview.draw(clock);
	}

	destroy(): void {
		this.preview.destroy();
	}
}

/** the windows the lobby's plates and buttons open on top of it (their makeScreen names): while one is open the menu hides */
export const LOBBY_WINDOWS: ReadonlySet<string> = new Set<string>([
	"Rooms",
	"Achievements",
	"Statistics",
	"Leaderboard",
	"LeaderboardProfile",
	"Updates",
	"Servers",
]);

/** the HUD's words for the hour (hud.ts phaseName) */
function phaseOf(t: number): string {
	if (t >= 19 || t < 6) return "Night";
	if (t < 11) return "Morning";
	if (t < 16) return "Afternoon";
	return "Evening";
}

// ---------------------------------------------------------------- the screen

export function showLobby(
	ctx: GameContext,
	handlers: LobbyHandlers,
	initial: LobbyStatus,
	open: LobbyPage = "menu",
): LobbyHandle {
	// see-through: the town behind the menus is pinned in the backdrop layer (the world's ScreenGui, under the menus'),
	// and it stays there when the lobby hands over to Settings, the Wardrobe, the Shop... (townFlyover.ts pinFlyover);
	// only the run releases it
	const screen = makeScreen(ctx.uiLayer, "Lobby", { transparency: 1 });
	const { root, body } = screen;
	let status = initial;
	let current: LobbyPage = "menu";
	let closed = false;
	let flyover: TownFlyover = pinFlyover(ctx.backdropLayer, status.seed);

	let survivor: SurvivorScreen | undefined;
	const survivorState = () => {
		const hour = status.hosted ? numberAttr(DAY_TIME_ATTR) : undefined;
		return {
			run: status.run,
			hosted: status.hosted,
			worldDay: status.hosted ? numberAttr(WORLD_DAY_ATTR) : undefined,
			// MP-21's free way out, only where the server revives at daybreak (it owns the death and runs the clock)
			canWait: status.run === "over" && status.hosted && (status.clockDriven === true || hour !== undefined),
			hour,
			// docs/ROOMS.md §8 decision 3: Rooms from every server but a room's match and a solo town (the meeting point,
			// a private server, Studio); on the meeting point they are the only way to play
			rooms: status.hosted && roomsFrom(serverKind()),
			meeting: status.hosted && !cityFrom(serverKind()),
			inRoom: roomsClient().inRoom(),
		};
	};
	let handle: LobbyHandle;
	const menu = new MenuPage(body, ctx, handlers, () => handle.show("survivor"));

	const buildSurvivor = (): SurvivorScreen => {
		const s = new SurvivorScreen(body, ctx, {
			onBack: (): void => handle.show("menu"),
			onPlay: handlers.onPlay,
			onRebirth: handlers.onRebirth,
			onWaitDawn: handlers.onWaitDawn,
			onNewRun: handlers.onNewRun,
			onWardrobe: (slot?: number): void => handlers.onWardrobe("survivor", slot),
			onTutorial: handlers.onTutorial,
			onRooms: (): void => {
				showRooms(ctx);
			},
		});
		survivor = s;
		return s;
	};

	const hourNow = (): number | undefined => (status.hosted ? numberAttr(DAY_TIME_ATTR) : undefined);

	handle = {
		refresh(update: LobbyStatus): void {
			if (closed) return;
			if (update.seed !== status.seed) flyover = pinFlyover(ctx.backdropLayer, update.seed);
			status = update;
			flyover.setDayTime(hourNow());
			menu.refresh(status);
			survivor?.refresh(survivorState());
		},
		show(page: LobbyPage): void {
			if (closed) return;
			// the menu is a page that reaches the screen's edges; the Survivor screen is a window, centred on the
			// full screen (UI-07): the one body moves to centre what is showing
			screen.setContent(page === "survivor" ? SURVIVOR_WINDOW : undefined);
			if (page === "survivor") {
				const s = survivor ?? buildSurvivor();
				s.refresh(survivorState());
				setVisible(menu.frame, false);
				setVisible(s.frame, true);
				s.focus();
			} else {
				if (survivor !== undefined) setVisible(survivor.frame, false);
				setVisible(menu.frame, true);
				autoFocus(menu.start);
			}
			if (current !== page) {
				current = page;
				handlers.onPage?.(page);
			}
		},
		page(): LobbyPage {
			return current;
		},
		prebuild(): boolean {
			if (closed || survivor !== undefined) return false;
			const s = buildSurvivor();
			s.refresh(survivorState());
			setVisible(s.frame, false);
			return true;
		},
		close(): void {
			if (closed) return;
			closed = true;
			for (const c of conns) c.Disconnect();
			unsubscribe();
			unsubscribeRead();
			unsubscribeRooms();
			// the flyover is not this screen's: it stays pinned behind the next menu screen, gliding on, until the run
			// releases it (main.client.ts mountRun)
			menu.destroy();
			survivor?.destroy();
			root.Destroy();
		},
	};

	// the town's live numbers: the menu's cells, the flyover's hour and the Survivor screen's "Day N"
	const Workspace = game.GetService("Workspace");
	const onWorld = (): void => {
		if (closed) return;
		flyover.setDayTime(hourNow());
		menu.refreshTown(status);
		if (survivor !== undefined && current === "survivor") survivor.refresh(survivorState());
	};
	const conns: Array<RBXScriptConnection> = [
		Workspace.GetAttributeChangedSignal(WORLD_DAY_ATTR).Connect(onWorld),
		Workspace.GetAttributeChangedSignal(DAY_TIME_ATTR).Connect(onWorld),
		Workspace.GetAttributeChangedSignal(IN_WORLD_ATTR).Connect(onWorld),
		Workspace.GetAttributeChangedSignal(SERVER_KIND_ATTRIBUTE).Connect(onWorld),
	];
	// MP-30: any of the four totals (the server writes them one by one, the total first)
	for (const a of [
		PLAYERS_TOTAL_ATTRIBUTE,
		PLAYERS_LOBBY_ATTRIBUTE,
		PLAYERS_PUBLIC_ATTRIBUTE,
		PLAYERS_PRIVATE_ATTRIBUTE,
	]) {
		conns.push(
			Workspace.GetAttributeChangedSignal(a).Connect(() => {
				if (!closed) menu.refreshOnline();
			}),
		);
	}
	// the server says when the Rebirth became free (the daybreak came while they waited here): the price shown follows
	const localPlayer = game.GetService("Players").LocalPlayer as Player | undefined;
	if (localPlayer !== undefined) {
		conns.push(localPlayer.GetAttributeChangedSignal(REBIRTH_FREE_ATTR).Connect(onWorld));
	}
	// UI-07: a window opened from the lobby (Leaderboard, Records, Updates...) stands alone on the town, as How to play
	// and Settings do: the menu steps aside while it is open and no dark layer goes between them (the owner, 2026-12-16:
	// "há alguns painéis que possui fundo escuro atrás e os outros não... É pra remover esses fundos escuros"). The
	// flyover's own scrim (UI-10) is the only one; a small popup keeps the menu in view behind it
	const coverSync = (): void => {
		if (closed) return;
		let covered = false;
		for (const c of ctx.uiLayer.GetChildren()) {
			if (c !== root && LOBBY_WINDOWS.has(c.Name)) {
				covered = true;
				break;
			}
		}
		setVisible(root, !covered);
	};
	conns.push(ctx.uiLayer.ChildAdded.Connect(coverSync), ctx.uiLayer.ChildRemoved.Connect(coverSync));
	// the survivor previews breathe (a dog's tail); only the page on screen is drawn
	const t0 = os.clock();
	conns.push(
		game.GetService("RunService").RenderStepped.Connect(() => {
			const t = os.clock() - t0;
			if (current === "menu") menu.draw(t);
			else survivor?.draw(t);
		}),
	);
	const unsubscribe = onWalletChanged(() => {
		if (closed) return;
		menu.refresh(status);
		if (survivor !== undefined) survivor.refresh(survivorState());
	});
	// the Updates window was closed (or the news was marked read): the plate stops saying NEW
	const unsubscribeRead = onUpdatesRead(() => {
		if (!closed) menu.writeSubs();
	});

	// the survivor entered or left a room: the Survivor screen's note on the meeting point says "You are in a room"
	const unsubscribeRooms = roomsClient().subscribe(() => {
		if (!closed && survivor !== undefined) survivor.refresh(survivorState());
	});
	// the server's Rooms remote is looked for from the lobby on (idempotent); the news of a room is a toast while no window is open
	armRooms(ctx);

	handle.refresh(status);
	handle.show(open);
	return handle;
}
