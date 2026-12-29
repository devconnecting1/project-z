/*
 * The title screen (DESIGN_RULES UI-10), the minimal one: the owner, 2026-12-28, with a picture of a game's title
 * screen: "Faz a tela inicial do jogo ser assim minimalista e que faça sentido com recomendações em pixel-art". The
 * game's name at the top left, a column of WORDS under it (no plate, no panel, no icon), the town's line and the
 * version at the bottom left, the coins and the players online small at the top right, and the rest of the screen is
 * the town in pixel art (client/view/townFlyover.ts setHomeLook: clear at the right, shaded behind the words).
 *
 *   LAST TOWN                                                     (● 1,843)
 *                                                          (46 playing now)
 *     START
 *     SHOP
 *     WARDROBE
 *     RECORDS      -> ACHIEVEMENTS · LEADERBOARD · STATISTICS · BACK
 *     SETTINGS
 *     MORE         -> SERVERS · HOW TO PLAY · UPDATES · CREDITS · BACK
 *   Brackenmere
 *   Day 7 · Night · 2 / 4 in town
 *   BETA 0.1.0                                                       (offline)
 *
 * Nothing was taken away: RECORDS and MORE swap the column for theirs, in place (every entry is built once and only
 * shown or moved, the Bag's rule). B / Backspace goes back to the first column. The survivor and their level are the
 * Survivor screen's, behind START. A pixel arrow marks the entry under the pointer or the pad (START always wears it);
 * a red square, something new behind an entry. At Christmas snow falls over the town.
 */
import { GameContext } from "shared/game/context";
import { totalPendingPacks } from "shared/game/save";
import { newestUpdate } from "shared/data/changelog";
import { GAME_VERSION } from "shared/version";
import { langGet } from "shared/data/lang";
import { townNameOf } from "shared/data/townNames";
import { mapTheme } from "shared/data/theme";
import { MAX_PLAYERS } from "shared/net/mpConfig";
import { cityFrom } from "shared/match/matchWire";
import { achievementCounts, showAchievements } from "./achievements";
import { registerBack } from "./backStack";
import { makeDrift } from "./drift";
import { featureGate, featureOpen } from "./features";
import { showLeaderboard } from "./leaderboard";
import type { LobbyHandlers, LobbyStatus } from "./lobby";
import { DAY_TIME_ATTR, IN_WORLD_ATTR, MenuView, WORLD_DAY_ATTR, numberAttr, phaseOf, serverKind } from "./lobbyTown";
import { Wordmark } from "./logo";
import { globalPlayers, lobbyCapacity } from "./rooms";
import { showServers } from "./servers";
import { showStatistics } from "./statistics";
import { GAME, SURFACE, TEXT, THEME, fontOf, space } from "./theme";
import { showUpdates } from "./updates";
import { WordButton, autoFocus, makeCoinPill, makeFrame, makeLabel, makeSurface, setVisible } from "./widgets";

// ---------------------------------------------------------------- layout (1120 x 630 design units)

const MARGIN = 56;
const ENTRY_W = 400;
const START_Y = 132;
const START_H = 76;
/** where the column under START begins, and each entry's height (they touch: no dead gap for a finger) */
const FIRST_Y = 216;
const ENTRY_H = 60;
/** inside an entry: the arrow, the red square of something new, the word */
const MARK = 16;
const NOTICE_X = 22;
const NOTICE = 10;
const TEXT_X = 40;
/** the word slides this far under the pointer or the pad */
const NUDGE = 8;
const TITLE_H = 30;
const START_TITLE_H = 44;
const SUB_H = 16;
/** the town's line(s) and the version, at the bottom left */
const FELL_Y = 526;
const TOWN_NAME_Y = 548;
const TOWN_INFO_Y = 570;
const RELEASE_Y = 594;
/** MP-30: the online count's pill, under the coins */
const ONLINE_X = 850;
const ONLINE_W = 230;

const BOLD = fontOf("sans", Enum.FontWeight.Bold);
const EXTRA_BOLD = fontOf("sans", Enum.FontWeight.ExtraBold);

/** which column is up: the first one, or one of the two behind an entry of it */
type Group = "main" | "records" | "more";

interface Entry {
	button: TextButton;
	/** the column it belongs to; "sub" = every column but the first (BACK) */
	group: Group | "sub";
	title: TextLabel;
	/** takes the pointer's highlight off (a column shown again starts plain) */
	calm: () => void;
	sub?: TextLabel;
	subText?: () => string;
	notice?: () => boolean;
	noticeDot?: Frame;
	/** an entry that is not always there (SERVERS: a hosted thing) */
	there?: () => boolean;
}

interface EntrySpec {
	group: Group | "sub";
	/** the word, already through lang.ts (a label in capitals is its own entry there) */
	text: string;
	onClick: () => void;
	subText?: () => string;
	notice?: () => boolean;
	there?: () => boolean;
}

/** the pixel arrow: four columns, each a texel shorter at both ends than the one before */
function arrow(parent: Instance, x: number, y: number, zIndex: number): Frame {
	const box = makeFrame(parent, "Mark", x, y, MARK, MARK, THEME.foreground, { transparency: 1, zIndex });
	for (let i = 0; i < 4; i++) {
		makeFrame(box, `Column${i}`, i * 4, i * 2, 4, MARK - i * 4, THEME.foreground, { zIndex });
	}
	return box;
}

/** the word of an entry steps aside under the pointer or the pad, and back */
function slide(word: TextLabel, hot: boolean): void {
	const x = (TEXT_X + (hot ? NUDGE : 0)) / ENTRY_W;
	if (word.Position.X.Scale !== x) word.Position = new UDim2(x, 0, word.Position.Y.Scale, 0);
}

export class HomeMenu implements MenuView {
	readonly frame: Frame;
	readonly start: TextButton;
	private readonly ctx: GameContext;
	private readonly tr: (k: string) => string;
	private readonly startTitle: TextLabel;
	private readonly startSub: TextLabel;
	private readonly header: TextLabel;
	/** in reading order within each column */
	private readonly entries: Array<Entry> = [];
	private readonly records: Entry;
	private readonly more: Entry;
	private group: Group = "main";
	private hosted = false;
	private readonly coins: { refresh(): void };
	private readonly online: { pill: Frame; value: TextLabel; parts: TextLabel };
	private readonly status: TextLabel;
	private readonly statusPlate: Frame;
	private readonly townName: TextLabel;
	private readonly townInfo: TextLabel;
	private readonly fell: TextLabel;
	/** the snow over the town at Christmas (a full-screen layer under the page) */
	private readonly snow: Frame | undefined;
	private readonly drift: ((dt: number) => void) | undefined;
	private drawnAt = 0;

	constructor(screenRoot: Frame, body: Frame, ctx: GameContext, handlers: LobbyHandlers, openSurvivor: () => void) {
		this.ctx = ctx;
		const lang = ctx.save.settings.langType;
		const tr = (k: string): string => langGet(k, lang);
		this.tr = tr;
		if (mapTheme() === "christmas") {
			// the whole screen, not the design space: it snows to the edges of a wide phone too
			const snow = makeFrame(screenRoot, "HomeSnow", 0, 0, 1120, 630, THEME.background, {
				transparency: 1,
				zIndex: 0,
			});
			this.snow = snow;
			this.drift = makeDrift(snow);
		}
		const frame = makeFrame(body, "Menu", 0, 0, 1120, 630, THEME.background, { transparency: 1 });
		this.frame = frame;

		// ---- the game's name, big, at the top left (at Christmas with the thin snow on its letters)
		Wordmark(frame, "Title", MARGIN, 28, 520, 84, TEXT.xl6, "left", mapTheme() === "christmas", true);

		// ---- START: the first word, the biggest, the arrow always on it
		let startWord: TextLabel | undefined;
		const start = WordButton(frame, "Start", MARGIN, START_Y, ENTRY_W, START_H, openSurvivor, hot => {
			if (startWord !== undefined) slide(startWord, hot);
		});
		this.start = start;
		const sz = start.ZIndex + 1;
		arrow(start, 0, (START_H - MARK) / 2, sz);
		const textW = ENTRY_W - TEXT_X - NUDGE;
		this.startTitle = makeLabel(
			start,
			"Title",
			tr("START"),
			TEXT_X,
			8,
			textW,
			START_TITLE_H,
			TEXT.xl4,
			THEME.foreground,
			{
				font: EXTRA_BOLD,
				align: "left",
				zIndex: sz,
			},
		);
		startWord = this.startTitle;
		this.startSub = makeLabel(start, "Sub", "", TEXT_X, 54, textW, SUB_H + 2, TEXT.base, THEME.foreground, {
			align: "left",
			zIndex: sz,
		});

		// ---- the heading of a column behind an entry, where START stands
		this.header = makeLabel(
			frame,
			"Header",
			"",
			MARGIN + TEXT_X,
			START_Y + 16,
			textW,
			START_TITLE_H,
			TEXT.xl4,
			THEME.foreground,
			{ font: EXTRA_BOLD, align: "left" },
		);

		// ---- the entries. Their names (Nav0..Nav8) keep the order the suites and the pictures know them by
		const unread = (): boolean => ctx.save.settings.seenUpdate < newestUpdate();
		this.entry("Nav0", {
			group: "main",
			text: tr("SHOP"),
			onClick: handlers.onShop,
			notice: () => featureOpen("shop") && totalPendingPacks(ctx.save) > 0,
			subText: () => {
				if (!featureOpen("shop")) return tr("In development");
				const packs = totalPendingPacks(ctx.save);
				return packs > 0 ? `${tr("Packs")} +${packs}` : "";
			},
		});
		this.entry("Nav1", {
			group: "main",
			text: tr("WARDROBE"),
			onClick: (): void => handlers.onWardrobe("menu"),
			subText: () => (featureOpen("wardrobe") ? "" : tr("In development")),
		});
		this.records = this.entry("Records", {
			group: "main",
			text: tr("RECORDS"),
			onClick: (): void => this.open("records"),
		});
		this.entry("Nav2", {
			group: "records",
			text: tr("ACHIEVEMENTS"),
			onClick: (): void => {
				if (featureGate(ctx, "achievements", tr("Achievements"))) showAchievements(ctx);
			},
			subText: () => {
				if (!featureOpen("achievements")) return tr("In development");
				const [done, total] = achievementCounts(ctx.save);
				return `${done} / ${total}`;
			},
		});
		this.entry("Nav3", {
			// MON-08: the global boards -- the developer's only while it is being built (shared/data/features.ts)
			group: "records",
			text: tr("LEADERBOARD"),
			onClick: (): void => {
				if (featureGate(ctx, "leaderboard", tr("Leaderboard"))) showLeaderboard(ctx);
			},
			subText: () => (featureOpen("leaderboard") ? "" : tr("In development")),
		});
		this.entry("Nav4", {
			// UI-23: the personal bests and the numbers the server counts, in one window
			group: "records",
			text: tr("STATISTICS"),
			onClick: (): void => {
				showStatistics(ctx);
			},
			subText: () => `${tr("Best day")} ${ctx.save.bestDay}`,
		});
		this.entry("Nav7", { group: "main", text: tr("SETTINGS"), onClick: handlers.onSettings });
		this.more = this.entry("More", {
			group: "main",
			text: tr("MORE"),
			onClick: (): void => this.open("more"),
			notice: unread,
		});
		// MP-26: the public towns, to find friends on
		this.entry("Servers", {
			group: "more",
			text: tr("SERVERS"),
			onClick: (): void => {
				showServers(ctx);
			},
			there: () => this.hosted,
		});
		this.entry("Nav5", { group: "more", text: tr("HOW TO PLAY"), onClick: (): void => handlers.onTutorial(false) });
		this.entry("Nav6", {
			group: "more",
			text: tr("UPDATES"),
			onClick: (): void => {
				showUpdates(ctx);
			},
			notice: unread,
			// NEW until the survivor has read the newest update (closing its window is reading it)
			subText: () => (unread() ? tr("NEW") : ""),
		});
		this.entry("Nav8", { group: "more", text: tr("CREDITS"), onClick: (): void => handlers.onCredits?.() });
		const back = this.entry("Back", { group: "sub", text: tr("BACK"), onClick: (): void => this.open("main") });
		// B / Backspace: back to the first column (only while BACK is on screen)
		registerBack(back.button, () => this.open("main"));

		// ---- the coins, small, and under them how many play the whole game (MP-30)
		this.coins = makeCoinPill(frame, "Coins", 920, 24, 160, 48, () => ctx.save.money, handlers.onShop);
		{
			const pill = makeSurface(frame, "Online", ONLINE_X, 80, ONLINE_W, 44, "well", { clips: true });
			const z = pill.ZIndex + 1;
			makeFrame(pill, "Dot", space(3), 9, 8, 8, GAME.success, { zIndex: z });
			const tx = space(3) + 8 + space(2);
			const w = ONLINE_W - tx - space(3);
			this.online = {
				pill,
				value: makeLabel(pill, "Value", "", tx, 4, w, 20, TEXT.sm, THEME.foreground, {
					font: BOLD,
					align: "left",
					zIndex: z,
				}),
				parts: makeLabel(pill, "Parts", "", tx, 24, w, 16, TEXT.xs, THEME.mutedForeground, {
					align: "left",
					zIndex: z,
				}),
			};
			setVisible(pill, false);
		}

		// ---- the town, in words, and the version
		const line = (name: string, y: number, h: number, size: number, font?: Font): TextLabel =>
			makeLabel(frame, name, "", MARGIN, y, ENTRY_W + 40, h, size, THEME.foreground, {
				align: "left",
				font,
			});
		this.fell = line("Fell", FELL_Y, 18, TEXT.sm);
		this.townName = line("TownName", TOWN_NAME_Y, 20, TEXT.base, BOLD);
		this.townInfo = line("TownInfo", TOWN_INFO_Y, 18, TEXT.sm);
		const release = line("Release", RELEASE_Y, 18, TEXT.sm, BOLD);
		release.Text = tr("BETA") + " " + GAME_VERSION;
		setVisible(this.fell, false);

		// ---- loading, or why progress is not being saved: on a small plate of its own, so the red reads
		this.statusPlate = makeFrame(frame, "StatusPlate", 760, 590, 320, 24, SURFACE.panel, {});
		this.status = makeLabel(this.statusPlate, "Status", "", 8, 0, 304, 24, TEXT.sm, THEME.mutedForeground, {
			align: "right",
		});
		setVisible(this.statusPlate, false);
		this.layout();
	}

	private entry(name: string, spec: EntrySpec): Entry {
		const parts: { mark?: Frame; title?: TextLabel } = {};
		const paint = (hot: boolean): void => {
			if (parts.mark !== undefined) setVisible(parts.mark, hot);
			if (parts.title !== undefined) slide(parts.title, hot);
		};
		const button = WordButton(this.frame, name, MARGIN, FIRST_Y, ENTRY_W, ENTRY_H, spec.onClick, paint);
		const z = button.ZIndex + 1;
		const mark = arrow(button, 0, (ENTRY_H - MARK) / 2, z);
		parts.mark = mark;
		setVisible(mark, false);
		const w = ENTRY_W - TEXT_X - NUDGE;
		const title = makeLabel(button, "Title", spec.text, TEXT_X, 8, w, TITLE_H, TEXT.xl2, THEME.foreground, {
			font: BOLD,
			align: "left",
			zIndex: z,
		});
		parts.title = title;
		const entry: Entry = {
			button,
			group: spec.group,
			title,
			calm: () => paint(false),
			subText: spec.subText,
			notice: spec.notice,
			there: spec.there,
		};
		if (spec.subText !== undefined) {
			entry.sub = makeLabel(button, "Sub", "", TEXT_X, 40, w, SUB_H, TEXT.sm, THEME.foreground, {
				align: "left",
				zIndex: z,
			});
		}
		if (spec.notice !== undefined) {
			entry.noticeDot = makeFrame(
				button,
				"Notice",
				NOTICE_X,
				(ENTRY_H - NOTICE) / 2,
				NOTICE,
				NOTICE,
				THEME.destructive,
				{
					zIndex: z,
				},
			);
			setVisible(entry.noticeDot, false);
		}
		this.entries.push(entry);
		return entry;
	}

	/** shows the column of `this.group`, its entries one under another from FIRST_Y: nothing is made or destroyed */
	private layout(): void {
		const main = this.group === "main";
		setVisible(this.start, main);
		setVisible(this.header, !main);
		if (!main) this.write(this.header, this.tr(this.group === "records" ? "RECORDS" : "MORE"));
		let y = FIRST_Y;
		for (const e of this.entries) {
			const inColumn = e.group === this.group || (e.group === "sub" && !main);
			const on = inColumn && (e.there === undefined || e.there());
			setVisible(e.button, on);
			if (!on) continue;
			const pos = UDim2.fromScale(MARGIN / 1120, y / 630);
			if (e.button.Position !== pos) e.button.Position = pos;
			y += ENTRY_H;
		}
	}

	private open(group: Group): void {
		const from = this.group;
		this.group = group;
		for (const e of this.entries) e.calm();
		this.layout();
		if (group === "main") autoFocus(from === "records" ? this.records.button : this.more.button);
		else this.focus();
	}

	setShown(shown: boolean): void {
		setVisible(this.frame, shown);
		if (this.snow !== undefined) setVisible(this.snow, shown);
	}

	focus(): void {
		if (this.group === "main") {
			autoFocus(this.start);
			return;
		}
		for (const e of this.entries) {
			if (e.button.Visible) {
				autoFocus(e.button);
				return;
			}
		}
	}

	private write(label: TextLabel, text: string): void {
		if (label.Text !== text) label.Text = text;
	}

	/** the notes under the words and the red squares; a word with no note stands in the middle of its entry */
	writeSubs(): void {
		for (const e of this.entries) {
			let sub = "";
			if (e.subText !== undefined && e.sub !== undefined) {
				sub = e.subText();
				this.write(e.sub, sub);
				setVisible(e.sub, sub !== "");
			}
			const y = (sub === "" ? (ENTRY_H - TITLE_H) / 2 : 8) / ENTRY_H;
			if (e.title.Position.Y.Scale !== y) e.title.Position = new UDim2(e.title.Position.X.Scale, 0, y, 0);
			if (e.noticeDot !== undefined && e.notice !== undefined) setVisible(e.noticeDot, e.notice());
		}
	}

	refresh(status: LobbyStatus): void {
		const tr = this.tr;
		// START says where it leads only when that is news: a run to continue, a run over, a new life waiting
		let sub = "";
		if (status.run === "suspended") sub = tr("Continue this run");
		else if (status.run === "over") sub = tr("Your run is over");
		else if (status.run === "newLife") sub = tr("Your new life wakes at first light");
		const packs = totalPendingPacks(this.ctx.save);
		if (packs > 0) sub = sub === "" ? `${tr("Packs")} +${packs}` : `${sub}  ·  ${tr("Packs")} +${packs}`;
		this.write(this.startSub, sub);
		setVisible(this.startSub, sub !== "");
		const y = (sub === "" ? (START_H - START_TITLE_H) / 2 : 8) / START_H;
		if (this.startTitle.Position.Y.Scale !== y) {
			this.startTitle.Position = new UDim2(this.startTitle.Position.X.Scale, 0, y, 0);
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
		this.write(this.online.parts, `${tr("Lobbies")} ${t.lobby} · ${tr("Rooms")} ${t.public + t.private}`);
	}

	/** the town in two lines, from the server's live numbers (hosted) or this life's own town (offline) */
	refreshTown(status: LobbyStatus): void {
		const tr = this.tr;
		this.refreshOnline();
		if (this.hosted !== status.hosted) {
			this.hosted = status.hosted;
			this.layout();
		}
		// the public server is only a meeting point (docs/ROOMS.md §8 decision 3): no town to name, nobody "in town"
		const meeting = status.hosted && !cityFrom(serverKind());
		// MP-26: the town's name (a proper noun, never auto-translated), "Town" until the server's seed is heard
		const named = !meeting && status.seed !== undefined;
		this.write(this.townName, named ? townNameOf(status.seed!) : tr(meeting ? "Lobby" : "Town"));
		if (this.townName.AutoLocalize !== !named) this.townName.AutoLocalize = !named;
		const parts = new Array<string>();
		if (meeting) {
			// the lobby's own seats (the place's Max Players, set in the Creator Hub), not a town's MAX_PLAYERS bodies
			const here = game.GetService("Players").GetPlayers().size();
			parts.push(tr("This life"), `${tr("Day")} ${this.ctx.save.day}`);
			parts.push(`${here} / ${lobbyCapacity()} ${tr("in the lobby")}`);
		} else {
			const hour = status.hosted ? numberAttr(DAY_TIME_ATTR) : undefined;
			const day = status.hosted ? numberAttr(WORLD_DAY_ATTR) : this.ctx.save.day;
			const inTown = status.hosted ? numberAttr(IN_WORLD_ATTR) : undefined;
			parts.push(day !== undefined ? `${tr("Day")} ${math.floor(day)}` : `${tr("Day")} …`);
			if (hour !== undefined) parts.push(tr(phaseOf(hour)));
			if (status.hosted && serverKind() !== "solo") {
				parts.push(inTown !== undefined ? `${math.floor(inTown)} / ${MAX_PLAYERS} ${tr("in town")}` : "…");
			} else {
				// offline, or a reserved town of one's own (Play solo, MP-25): the town is the player's alone
				parts.push(tr("your own town"));
			}
		}
		this.write(this.townInfo, parts.join(" · "));
		const fell = meeting ? undefined : status.fellOn;
		setVisible(this.fell, fell !== undefined);
		if (fell !== undefined) this.write(this.fell, `${tr("Day")} ${fell} · ${tr("last town fell")}`);
	}

	draw(clock: number): void {
		const dt = clock - this.drawnAt;
		this.drawnAt = clock;
		this.drift?.(dt);
	}

	destroy(): void {}
}
