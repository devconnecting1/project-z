/*
 * The LEADERBOARD window and a survivor's PROFILE (docs/DESIGN_RULES.md MON-08, UI-07, UI-12), opened from the
 * lobby's Leaderboard plate -- for the developer only while the feature is in development (shared/data/features.ts).
 *
 *   ┌───────────────────────────── Leaderboard ───────────────────────────── X ┐
 *   │ [Best day] [Level] [Bosses]                            Updated 0:42 ago  │
 *   │ ┌ Top 100 · all servers ───────────────────────────────────────────────┐ │
 *   │ │  #   Survivor                                            Best day    │ │
 *   │ │  1   Marta                                                     31    │ │
 *   │ │  2   Joao                                                      24    │ │  (scrolls; your own row wears
 *   │ │  …                                                                   │ │   the light ring)
 *   │ └──────────────────────────────────────────────────────────────────────┘ │
 *   │ Your best: 12 · #7                                          [Refresh]    │
 *   └──────────────────────────────────────────────────────────────────────────┘
 *
 * The boards are the SERVER's (server/board/leaderboard.ts): every server's best survivors, read once a minute and
 * kept for the whole server, so "Updated" says how old the read is -- never a number this client made up. While a
 * board is being asked for it says "Loading...", and a board that could not be read says so; Refresh waits
 * BOARD_REFRESH_S after the last answer. Nothing pauses (UI-06): the lobby's town keeps drifting behind.
 *
 * A tap on a row (a click, the pad's A) opens that survivor's PROFILE over the window -- their name and @name, their
 * place on each board, best day, level, bosses, zombies put down, the title they show (when titles are open to this
 * player), their outfit and pet drawn by the wardrobe's own preview, and about when they last played. B, Backspace
 * or its X close only the profile. Your own line ("Your best: …") opens yours. Every survivor is on the boards (owner,
 * 2026-12-10: there is no opt-out); a developer is never ranked.
 *
 * Built once per opening: switching tabs, refreshing, a profile shown and shown again and the clock of "Updated"
 * create no Instance (the table's rows are a pool, the profile window is kept and hidden). On a touch screen every row
 * and every button is a thumb's size (MIN_TOUCH_PX): the rows grow to it, the buttons get a hit area.
 */
import { GameContext } from "shared/game/context";
import { langGet } from "shared/data/lang";
import { MIN_TOUCH_PX } from "shared/engine/input";
import {
	BOARD_IDS,
	BOARD_REFRESH_S,
	BoardId,
	BoardProfile,
	BoardResponse,
	BoardRow,
	boardIndex,
} from "shared/net/boardNet";
import { boardRequestAsync } from "../net/boardNet";
import { SurvivorPreview } from "../view/cosmeticPreview";
import { inputDevice } from "./device";
import { drawingBox } from "./drawingBox";
import { featureOpen } from "./features";
import { raiseBack } from "./backStack";
import { uiScale } from "./skin";
import { Table, TableCell, TableHandle, TABLE_GAP, TABLE_PAD } from "./table";
import { TEXT, THEME, TRANSPARENCY, fontOf, space } from "./theme";
import { titleColor, titleText } from "./titleStyle";
import {
	Button,
	Tabs,
	TabsHandle,
	autoFocus,
	cardHeaderHeight,
	centredRect,
	fmtInt,
	makeLabel,
	makeScreen,
	setButtonEnabled,
	setVisible,
	tabWidth,
} from "./widgets";
import * as Kit from "./window";

const RunService = game.GetService("RunService");
const BOLD = fontOf("sans", Enum.FontWeight.Bold);

export const WIN_W = 960;
export const WIN_H = 630;
const PAD = 24;
const TAB_H = 40;
const FOOT_H = 44;
const REFRESH_W = 140;
/** a row on a pointer screen; on touch it grows to a thumb (rowHeight) */
const ROW_H = 36;
const HEADER_H = 26;
const RANK_W = 80;
const VALUE_W = 150;
const UPDATED_W = 240;

export const PROFILE_W = 820;
const PROFILE_PREVIEW_W = 176;
const STAT_ROW_H = 34;
const STAT_VALUE_W = 120;
const STAT_PLACE_W = 220;

/** the label of each board's tab and value column, BOARD_IDS order */
const BOARD_LABEL: Record<BoardId, string> = { bestDay: "Best day", level: "Level", bosses: "Bosses" };

/** a row's height on this screen: a thumb's on touch (MIN_TOUCH_PX screen px at the menus' one scale) */
export function rowHeight(touch: boolean): number {
	return touch ? math.max(ROW_H, math.ceil(MIN_TOUCH_PX / uiScale())) : ROW_H;
}

/** "0:42", "12:05", "1:02:07": how long ago, in whole seconds */
export function clockText(seconds: number): string {
	const s = math.max(0, math.floor(seconds));
	const h = math.floor(s / 3600);
	const m = math.floor((s % 3600) / 60);
	const ss = s % 60;
	const pad2 = (n: number): string => (n < 10 ? `0${n}` : tostring(n));
	return h > 0 ? `${h}:${pad2(m)}:${pad2(ss)}` : `${m}:${pad2(ss)}`;
}

/** about when a card was written: "In this server" (0), "less than an hour ago", "3 hours ago", "2 days ago" */
export function seenText(seen: number, tr: (k: string) => string): string {
	if (seen === 0) return tr("In this server");
	if (seen < 0) return "";
	const prefix = `${tr("Last played")}: `;
	if (seen < 3600) return prefix + tr("less than an hour ago");
	const hours = math.floor(seen / 3600);
	if (hours < 24) return prefix + (hours === 1 ? tr("1 hour ago") : `${hours} ${tr("hours ago")}`);
	const days = math.floor(hours / 24);
	return prefix + (days === 1 ? tr("1 day ago") : `${days} ${tr("days ago")}`);
}

/**
 * An invisible hit area over `host` on a touch screen, at least MIN_TOUCH_PX a side (the shop's): the button stays the
 * size it is drawn, the thumb gets the room. Its tap is the button's click.
 */
export function touchHit(host: GuiButton, onClick: () => void): void {
	const hit = new Instance("TextButton");
	hit.Name = "Hit";
	hit.AnchorPoint = new Vector2(0.5, 0.5);
	hit.Position = UDim2.fromScale(0.5, 0.5);
	hit.Size = UDim2.fromScale(1, 1);
	hit.BackgroundTransparency = 1;
	hit.BackgroundColor3 = THEME.background;
	hit.TextColor3 = THEME.foreground;
	hit.Text = "";
	hit.AutoButtonColor = false;
	hit.Selectable = false;
	hit.ZIndex = host.ZIndex + 8;
	const min = new Instance("UISizeConstraint");
	min.MinSize = new Vector2(MIN_TOUCH_PX, MIN_TOUCH_PX);
	min.Parent = hit;
	hit.Activated.Connect(() => {
		if (host.GetAttribute("Disabled") !== true) onClick();
	});
	hit.Parent = host;
}

/** one line of the profile's numbers */
interface StatRow {
	key: string;
	label: string;
	value: number;
	/** place on that board (BoardProfile.ranks); undefined = not a board (the kills) */
	rank?: number;
}

/** the profile's rows, from a server's answer */
export function statRows(p: BoardProfile): Array<StatRow> {
	return [
		{ key: "bestDay", label: "Best day", value: p.bestDay, rank: p.ranks[0] },
		{ key: "level", label: "Level", value: p.level, rank: p.ranks[1] },
		{ key: "bosses", label: "Bosses defeated", value: p.bosses, rank: p.ranks[2] },
		{ key: "kills", label: "Zombies put down", value: p.kills },
	];
}

/** how a place on a board reads: "#7", "not in the top 100", "—" (that board could not be read) */
export function placeText(rank: number | undefined, tr: (k: string) => string): string {
	if (rank === undefined) return "";
	if (rank < 0) return "—";
	if (rank === 0) return tr("not in the top 100");
	return `#${rank}`;
}

/** what a refusal says when a board has nothing to show */
function refusalText(res: BoardResponse): string {
	if (res.reason === "rate") return "Too many requests. Try again in a moment";
	return "Could not load. Try again.";
}

/** what the window remembers of one board's last answer */
interface BoardState {
	rows: Array<BoardRow>;
	/** the server's age of the read when it answered, and os.clock() then */
	age: number;
	at: number;
	mine: number;
}

export interface LeaderboardWindow {
	readonly close: () => void;
	/** the board shown */
	readonly board: () => BoardId;
	/** shows board `b` (the tabs) */
	readonly show: (b: BoardId) => void;
	/** asks the server again (the Refresh button) */
	readonly refresh: () => void;
	/** the rows shown */
	readonly rows: () => ReadonlyArray<BoardRow>;
	/** opens `userId`'s profile (a row's tap) */
	readonly openProfile: (userId: number, name: string) => void;
	/** is a profile on screen */
	readonly profileOpen: () => boolean;
	readonly closeProfile: () => void;
	/** the table (tests) */
	readonly table: TableHandle<BoardRow>;
}

/** the profile window: built the first time a row opens one, then kept and hidden (no churn) */
class ProfileView {
	readonly root: Frame;
	readonly close: TextButton | undefined;
	private readonly tr: (k: string) => string;
	private readonly lang: number;
	private readonly name: TextLabel;
	private readonly user: TextLabel;
	private readonly title: TextLabel;
	private readonly seen: TextLabel;
	private readonly message: TextLabel;
	private readonly body: Array<GuiObject> = [];
	private readonly stats: TableHandle<StatRow>;
	private readonly preview: SurvivorPreview;
	private readonly previewBox: Frame;
	private serial = 0;
	private shown: number | undefined;

	constructor(ctx: GameContext, touch: boolean, onClose: () => void) {
		const lang = ctx.save.settings.langType;
		this.lang = lang;
		const tr = (k: string): string => langGet(k, lang);
		this.tr = tr;
		const tableH = TABLE_PAD * 2 + 4 * STAT_ROW_H + 3 * TABLE_GAP;
		const bodyH = Kit.sectionHeight(tableH);
		const headTop = space(1);
		// the name, its @name and the title, then the preview beside the numbers
		const nameH = 34;
		const lineH = 24;
		// the height follows its parts: the kit's header (where a UI-07 window's content starts), three lines, the body
		const winH = cardHeaderHeight(TEXT.xl3) + headTop + nameH + lineH * 2 + space(3) + bodyH + PAD;
		const rect = centredRect(PROFILE_W, winH);
		const { root, body } = makeScreen(ctx.uiLayer, "LeaderboardProfile", {
			color: THEME.background,
			transparency: TRANSPARENCY.overlay,
			zIndex: 320,
			content: rect,
		});
		this.root = root;
		const win = Kit.Window(body, "Window", {
			x: rect.x,
			y: rect.y,
			w: PROFILE_W,
			h: winH,
			title: tr("Survivor"),
			onClose,
		});
		this.close = win.close;
		if (touch && win.close !== undefined) touchHit(win.close, onClose);
		const z = win.frame.ZIndex + 1;
		let y = win.contentY + headTop;
		const textW = PROFILE_W - PAD * 2;
		this.name = makeLabel(win.frame, "Name", "", PAD, y, textW, nameH, TEXT.xl2, THEME.foreground, {
			font: BOLD,
			align: "left",
			zIndex: z,
		});
		// a player's name is never captured by the automatic translation (compliance F9)
		this.name.AutoLocalize = false;
		y += nameH;
		this.user = makeLabel(win.frame, "User", "", PAD, y, textW / 2, lineH, TEXT.sm, THEME.mutedForeground, {
			align: "left",
			zIndex: z,
		});
		this.user.AutoLocalize = false;
		this.seen = makeLabel(
			win.frame,
			"Seen",
			"",
			PAD + textW / 2,
			y,
			textW / 2,
			lineH,
			TEXT.sm,
			THEME.mutedForeground,
			{
				align: "right",
				zIndex: z,
			},
		);
		y += lineH;
		this.title = makeLabel(win.frame, "EarnedTitle", "", PAD, y, textW, lineH, TEXT.base, THEME.foreground, {
			font: BOLD,
			align: "left",
			zIndex: z,
		});
		y += lineH + space(3);
		// the outfit and the pet, by the wardrobe's own preview (MON-04: what the others see)
		const bed = Kit.Groove(win.frame, "Bed", PAD, y, PROFILE_PREVIEW_W, bodyH);
		this.previewBox = drawingBox(bed, "Preview", 0, 0, PROFILE_PREVIEW_W, bodyH, bed.ZIndex + 1);
		this.preview = new SurvivorPreview(this.previewBox, {
			w: PROFILE_PREVIEW_W,
			h: bodyH,
			scale: 3,
			subject: "both",
			zIndex: this.previewBox.ZIndex,
		});
		const sx = PAD + PROFILE_PREVIEW_W + space(4);
		const sw = PROFILE_W - sx - PAD;
		const section = Kit.Section(win.frame, "Boards", { x: sx, y, w: sw, h: bodyH, title: tr("On the boards") });
		this.stats = Table<StatRow>(section.frame, "Table", {
			x: 16,
			y: section.contentY,
			w: sw - 32,
			h: tableH,
			header: "none",
			rowH: STAT_ROW_H,
			textSize: TEXT.base,
			columns: [
				{ key: "label", header: "", flex: 1 },
				{ key: "value", header: "", width: STAT_VALUE_W, numeric: true },
				{ key: "place", header: "", width: STAT_PLACE_W, align: "right" },
			],
			keyOf: r => r.key,
			cell: (r: StatRow, column: string, out: TableCell): void => {
				if (column === "label") {
					out.text = tr(r.label);
				} else if (column === "value") {
					out.text = fmtInt(r.value);
				} else {
					out.text = placeText(r.rank, tr);
					out.color = r.rank !== undefined && r.rank > 0 ? THEME.foreground : THEME.mutedForeground;
				}
			},
			zIndex: section.frame.ZIndex + 1,
		});
		this.body.push(bed, section.frame);
		this.message = makeLabel(win.frame, "Message", "", PAD, y, textW, bodyH, TEXT.base, THEME.mutedForeground, {
			zIndex: z,
		});
		this.hide();
	}

	isShown(): boolean {
		return this.root.Visible;
	}

	hide(): void {
		this.serial += 1;
		this.shown = undefined;
		this.root.Visible = false;
	}

	private write(label: TextLabel, text: string): void {
		if (label.Text !== text) label.Text = text;
	}

	private say(text: string): void {
		this.write(this.message, text);
		setVisible(this.message, text !== "");
		for (const g of this.body) setVisible(g, text === "");
	}

	/** shows `userId`'s profile: `name` (the row's) at once, the rest when the server answers */
	open(userId: number, name: string): void {
		this.serial += 1;
		const mine = this.serial;
		this.shown = userId;
		this.root.Visible = true;
		if (this.close !== undefined) {
			raiseBack(this.close);
			autoFocus(this.close);
		}
		const tr = this.tr;
		this.write(this.name, name !== "" ? name : tr("Name unavailable"));
		this.write(this.user, "");
		this.write(this.title, "");
		this.write(this.seen, "");
		this.say(tr("Loading..."));
		boardRequestAsync({ kind: "profile", userId }, res => {
			if (mine !== this.serial || !this.root.Visible) return;
			const p = res.profile;
			if (!res.ok || p === undefined) {
				this.say(
					res.reason === "gone"
						? tr("This survivor's profile is not available")
						: tr(
								res.reason === "rate"
									? "Too many requests. Try again in a moment"
									: "Could not load. Try again.",
							),
				);
				return;
			}
			this.fill(p);
		});
	}

	private fill(p: BoardProfile): void {
		const tr = this.tr;
		this.write(this.name, p.name !== "" ? p.name : tr("Name unavailable"));
		this.write(this.user, p.user !== "" ? `@${p.user}` : "");
		this.write(this.seen, seenText(p.seen, tr));
		// the title they show, as their nameplate does -- only where titles are open to this player (features.ts)
		const title = p.title >= 0 && featureOpen("titles") ? titleText(p.title, this.lang) : "";
		this.write(this.title, title);
		if (title !== "") this.title.TextColor3 = titleColor(p.title);
		this.stats.setItems(statRows(p));
		this.preview.setEquipped(p.outfit, p.pet);
		this.preview.draw(0);
		this.say("");
	}

	/** the survivor shown (tests) */
	showing(): number | undefined {
		return this.shown;
	}
}

/** the Leaderboard window over the lobby */
export function showLeaderboard(ctx: GameContext): LeaderboardWindow {
	const lang = ctx.save.settings.langType;
	const tr = (k: string): string => langGet(k, lang);
	const touch = inputDevice() === "touch";
	const rowH = rowHeight(touch);
	const myId = game.GetService("Players").LocalPlayer?.UserId ?? 0;
	const screen = makeScreen(ctx.uiLayer, "Leaderboard", {
		color: THEME.background,
		transparency: TRANSPARENCY.overlay,
		zIndex: 300,
	});
	const { root, body } = screen;
	let closed = false;
	let current: BoardId = "bestDay";
	let loading = false;
	let serial = 0;
	const states = new Map<BoardId, BoardState>();
	let rows: Array<BoardRow> = [];
	let profile: ProfileView | undefined;
	let tick: RBXScriptConnection | undefined;
	/** where the server says this player stands (a developer is never ranked) */
	let standing: string | undefined;
	// assigned below, once what they touch exists
	let load = (): void => {};
	let openProfile: (userId: number, name: string) => void = () => {};
	const closeProfile = (): void => {
		if (profile === undefined || !profile.isShown()) return;
		const was = profile.showing();
		profile.hide();
		board.select(undefined);
		// the pad goes back to the row that opened it
		const order = board.order();
		for (let i = 0; i < order.size(); i++) {
			if (order[i] === tostring(was)) {
				const b = board.rowButton(i);
				if (b !== undefined) autoFocus(b);
				break;
			}
		}
	};
	const close = (): void => {
		if (closed) return;
		closed = true;
		tick?.Disconnect();
		profile?.root.Destroy();
		root.Destroy();
	};
	// a full-screen page (UI-07, the owner 2026-12-21): its layout in a centred column, the page edge to edge
	const win = Kit.FullScreenWindow(screen, "Window", {
		w: WIN_W,
		h: WIN_H,
		title: tr("Leaderboard"),
		onClose: close,
	});
	if (touch && win.close !== undefined) touchHit(win.close, close);
	const z = win.frame.ZIndex + 1;

	// ---- the tabs, and how old the read is
	const tabY = win.contentY;
	const labels = BOARD_IDS.map(b => tr(BOARD_LABEL[b]));
	const tabWidths = labels.map(l => math.max(130, tabWidth(l, TEXT.base)));
	let tabsW = 0;
	for (const w of tabWidths) tabsW += w;
	tabsW += space(3) * (tabWidths.size() - 1);
	let show: (b: BoardId) => void = () => {};
	const tabs: TabsHandle = Tabs(win.frame, "Tabs", {
		x: PAD,
		y: tabY,
		w: tabsW,
		h: TAB_H,
		items: labels,
		widths: tabWidths,
		textSize: TEXT.base,
		value: 0,
		zIndex: z,
		onChange: i => show(BOARD_IDS[i]),
	});
	if (touch) {
		for (let i = 0; i < tabs.triggers.size(); i++) {
			const index = i;
			touchHit(tabs.triggers[i], () => {
				tabs.setActive(index);
				show(BOARD_IDS[index]);
			});
		}
	}
	const updated = makeLabel(
		win.frame,
		"Updated",
		"",
		WIN_W - PAD - UPDATED_W,
		tabY,
		UPDATED_W,
		TAB_H,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "right", zIndex: z },
	);

	// ---- the board: a section titled "Top 100 · all servers", the table inside it
	const footY = WIN_H - PAD - FOOT_H;
	const sectionY = tabY + TAB_H + space(3);
	const sectionH = footY - space(3) - sectionY;
	const sectionW = WIN_W - PAD * 2;
	const section = Kit.Section(win.frame, "Board", {
		x: PAD,
		y: sectionY,
		w: sectionW,
		h: sectionH,
		title: tr("Top 100 · all servers"),
	});
	const sz = section.frame.ZIndex + 1;
	const tableH = sectionH - Kit.SECTION_CONTENT_Y - space(4);
	const valueHeader = (b: BoardId): string => tr(BOARD_LABEL[b]);
	const board = Table<BoardRow>(section.frame, "Table", {
		x: 16,
		y: section.contentY,
		w: sectionW - 32,
		h: tableH,
		rowH,
		headerH: HEADER_H,
		textSize: TEXT.base,
		selectable: true,
		columns: [
			{ key: "rank", header: "#", width: RANK_W, numeric: true, align: "left" },
			{ key: "name", header: tr("Survivor"), flex: 1, raw: true },
			{ key: "value", header: valueHeader(current), width: VALUE_W, numeric: true },
		],
		keyOf: r => tostring(r.userId),
		cell: (r: BoardRow, column: string, out: TableCell): void => {
			if (column === "rank") {
				out.text = `#${r.rank}`;
			} else if (column === "name") {
				out.text = r.name !== "" ? r.name : tr("Name unavailable");
				if (r.name === "") out.color = THEME.mutedForeground;
			} else {
				out.text = fmtInt(r.value);
			}
		},
		marked: r => r.userId === myId,
		onSelect: (_key, item) => {
			if (item !== undefined) openProfile(item.userId, item.name);
		},
		empty: tr("Loading..."),
		zIndex: sz,
	});
	const header = board.headerCell("value");

	// ---- the player's own line, and Refresh
	const status = Button(win.frame, "Mine", "", {
		x: PAD,
		y: footY,
		w: WIN_W - PAD * 2 - REFRESH_W - space(4),
		h: FOOT_H,
		variant: "ghost",
		align: "left",
		textSize: TEXT.sm,
		zIndex: z,
		onClick: () => {
			if (myId > 0 && standing !== "staff") {
				openProfile(myId, game.GetService("Players").LocalPlayer?.DisplayName ?? "");
			}
		},
	});
	const refreshButton = Button(win.frame, "Refresh", tr("Refresh"), {
		x: WIN_W - PAD - REFRESH_W,
		y: footY,
		w: REFRESH_W,
		h: FOOT_H,
		variant: "secondary",
		zIndex: z,
		onClick: () => load(),
	});
	if (touch) touchHit(refreshButton, () => load());

	/** the player's own line: their value on this board and their place, or why they have none */
	const writeStatus = (): void => {
		const st = states.get(current);
		let text = "";
		if (standing === "staff") {
			text = tr("Developers are not ranked");
		} else if (st !== undefined) {
			let place = 0;
			for (const r of st.rows) {
				if (r.userId === myId) {
					place = r.rank;
					break;
				}
			}
			text = `${tr("Your best")}: ${fmtInt(st.mine)}  ·  ${placeText(place, tr)}`;
		}
		if (status.Text !== text) status.Text = text;
	};

	/** the "Updated" line and the Refresh button, from the clock (a write only when what they say changed) */
	const writeAge = (): void => {
		const st = states.get(current);
		let text = "";
		if (loading) text = tr("Loading...");
		else if (st !== undefined) text = `${tr("Updated")} ${clockText(st.age + os.clock() - st.at)} ${tr("ago")}`;
		if (updated.Text !== text) updated.Text = text;
		const ready = !loading && (st === undefined || os.clock() - st.at >= BOARD_REFRESH_S);
		if (refreshButton.GetAttribute("Disabled") === ready) setButtonEnabled(refreshButton, ready);
	};

	const render = (): void => {
		const st = states.get(current);
		rows = st !== undefined ? st.rows : [];
		board.setItems(rows);
		if (header !== undefined) {
			const label = header.FindFirstChild("Label");
			const text = valueHeader(current);
			if (label !== undefined && label.IsA("TextLabel")) {
				if (label.Text !== text) label.Text = text;
			} else if (header.Text !== text) {
				header.Text = text;
			}
		}
		writeStatus();
		writeAge();
	};

	load = (): void => {
		if (closed || loading) return;
		const st = states.get(current);
		if (st !== undefined && os.clock() - st.at < BOARD_REFRESH_S) return;
		loading = true;
		serial += 1;
		const mine = serial;
		const asked = current;
		if (st === undefined) board.setEmpty(tr("Loading..."));
		writeAge();
		boardRequestAsync({ kind: "top", board: asked }, res => {
			// a tab switched meanwhile asked again (`show` moves the serial): this answer is of no use any more
			if (closed || mine !== serial) return;
			loading = false;
			standing = res.standing;
			if (res.ok && res.rows !== undefined) {
				states.set(asked, { rows: res.rows, age: res.age ?? 0, at: os.clock(), mine: res.mine ?? 0 });
				board.setEmpty(tr("No survivors on this board yet"));
			} else if (states.get(asked) === undefined) {
				board.setEmpty(tr(refusalText(res)));
			}
			render();
			// the pad lands on the first row, or on Refresh when there is none
			const first = board.rowButton(0);
			autoFocus(rows.size() > 0 && first !== undefined ? first : refreshButton);
		});
	};

	show = (b: BoardId): void => {
		if (closed) return;
		tabs.setActive(boardIndex(b));
		if (b === current && states.get(b) !== undefined) return;
		current = b;
		// a board being asked for while another was: that answer is dropped (the serial moved), this one is asked now
		loading = false;
		serial += 1;
		const st = states.get(b);
		board.setEmpty(st === undefined ? tr("Loading...") : tr("No survivors on this board yet"));
		render();
		if (st === undefined || os.clock() - st.at >= BOARD_REFRESH_S * 6) load();
	};

	openProfile = (userId: number, name: string): void => {
		if (closed) return;
		profile ??= new ProfileView(ctx, touch, closeProfile);
		profile.open(userId, name);
	};

	tick = RunService.Heartbeat.Connect(() => {
		if (!closed) writeAge();
	});
	if (win.close !== undefined) autoFocus(win.close);
	render();
	load();
	return {
		close,
		board: () => current,
		show: (b: BoardId) => show(b),
		refresh: () => load(),
		rows: () => rows,
		openProfile: (userId: number, name: string) => openProfile(userId, name),
		profileOpen: () => profile !== undefined && profile.isShown(),
		closeProfile,
		table: board,
	};
}
