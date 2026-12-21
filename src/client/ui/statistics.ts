/*
 * The STATISTICS window, opened from the lobby's Statistics plate (docs/DESIGN_RULES.md UI-23, UI-07, UI-12) -- for the
 * developer only while the feature is in development (shared/data/features.ts, `stats`).
 *
 *   ┌────────────────────────── Statistics ────────────────────────── X ┐
 *   │ [ Search                                                        ]  │
 *   │ ┌───────────────────────────────────────────────────────────────┐ │
 *   │ │  Account                                                      │ │   a SECTION TITLE: no plate, a thin line
 *   │ │  ─────────────────────────────────────────────────────────    │ │   under it (the Table's `heading` rows)
 *   │ │ ┌ Play time                                         12:04:09 ┐│ │
 *   │ │ ┌ Last visit                                     2 days ago ┐│ │
 *   │ │ ┌ Lives                                                    3 ┐│ │
 *   │ │  Collection                                                   │ │   (scrolls)
 *   │ │  ...                                                          │ │
 *   │ └───────────────────────────────────────────────────────────────┘ │
 *   │ Counted by the server while you play.                    [Clear]   │   the FOOTER: its strip is reserved
 *   └───────────────────────────────────────────────────────────────────┘
 *
 * ONE Table (client/ui/table.ts), not one per section: the sections are its heading rows, so a search that drops rows
 * drops the titles with nothing under them and nothing is resized -- the Table is a pool of rows, and typing, clearing
 * and re-searching create no Instance. The table ENDS above the footer (a row never slides behind a button: its height
 * is what is left of the window once the search and the footer have their strips) and every label has a column that
 * fits it (nothing is cut with an ellipsis: test:stats measures each text against its cell).
 *
 * ONLY what the game really keeps (`statItems` is the list, and test:stats pins it), every number the server's:
 *   - Account     play time, the last visit (when the server closed the last session), lives lived;
 *   - Collection  achievements, outfits, pets, titles -- each only while its feature is open to this player
 *                 (UI-22: a number of something "In development" would give it away);
 *   - Journey     deaths, distance walked, nights survived, the most zombies put down in one night (the biggest horde
 *                 faced), the highest day;
 *   - Combat      zombies put down, bosses defeated, damage dealt and taken, shots fired and hit, accuracy, health restored;
 *   - Loot        items looted, crafted and built, medicines used.
 * The numbers new in v9 are `PlayerSaveData.stats` (shared/data/stats.ts, server/save/stats.ts); the rest are read where the
 * game already kept them (`zombieKills`, `bossKills`, `bestDay`, the title counters). NOT here, and never invented: a
 * dungeon, a festival, honour, valour or a trade -- the game has none of them.
 *
 * The search: a text box over the table; what is typed is matched, case aside, against a row's label and its section's
 * title (a section whose title matches shows whole). Nothing matching says so. Nothing pauses (UI-06): the town drifts on
 * behind it. On a touch screen the box and the Clear button are a thumb's size (MIN_TOUCH_PX), and the rows are not
 * targets at all (they do nothing); with a mouse or a pad a row can be picked (the blue ring), which is what lets the
 * pad scroll the list.
 */
import { GameContext } from "shared/game/context";
import { PlayerSaveData, costumeListed, ownsEquip, ownsTitle } from "shared/game/save";
import { COSTUMES } from "shared/data/shop";
import { cosmeticSlotOf } from "shared/data/cosmetics";
import { EquipSlot } from "shared/data/equips";
import { PlayStat } from "shared/data/stats";
import { TITLES, TitleStat } from "shared/data/titles";
import { langGet } from "shared/data/lang";
import { MIN_TOUCH_PX } from "shared/engine/input";
import { achievementCounts } from "./achievements";
import { inputDevice } from "./device";
import { featureOpen } from "./features";
import { clockText, touchHit } from "./leaderboard";
import { uiScale } from "./skin";
import { Table, TableCell, TableHandle } from "./table";
import { SURFACE, TEXT, THEME, TRANSPARENCY, roleFont, space } from "./theme";
import {
	Button,
	autoFocus,
	fmtInt,
	makeLabel,
	makeScreen,
	makeSurface,
	scaleText,
	setButtonEnabled,
	setSurface,
} from "./widgets";
import * as Kit from "./window";

export type StatSection = "account" | "collection" | "journey" | "combat" | "loot";

/** the sections in the order the window shows them, each with the lang key of its title */
export const STAT_SECTIONS: ReadonlyArray<[StatSection, string]> = [
	["account", "Account"],
	["collection", "Collection"],
	["journey", "Journey"],
	["combat", "Combat"],
	["loot", "Loot"],
];

/** one row of the table: a section's title (`head`) or a statistic */
export interface StatItem {
	/** stable key (test:stats pins the list) */
	key: string;
	section: StatSection;
	/** the lang key of the label (a title's: the section's) */
	label: string;
	/** the number as the window writes it ("" for a title) */
	value: string;
	head: boolean;
}

export const WIN_W = 800;
export const WIN_H = 630;
const PAD = 24;
const SEARCH_H = 40;
const FOOT_H = 44;
const ROW_H = 34;
const VALUE_W = 240;
const CLEAR_W = 140;
/** the longest text the search keeps (a label is under 30 letters) */
const QUERY_MAX = 32;

/** the height of the search box on this screen: a thumb's on touch (MIN_TOUCH_PX screen px at the menus' one scale) */
export function searchHeight(touch: boolean): number {
	return touch ? math.max(SEARCH_H, math.ceil(MIN_TOUCH_PX / uiScale())) : SEARCH_H;
}

// ---------------------------------------------------------------- the numbers, as the window writes them

/** "12.3 km" from 10,000 m up, "4,210 m" below */
export function distanceText(metres: number): string {
	const m = math.max(0, math.floor(metres));
	if (m < 10000) return `${fmtInt(m)} m`;
	return `${fmtInt(math.floor(m / 1000))}.${math.floor(m / 100) % 10} km`;
}

/** "less than an hour ago", "3 hours ago", "2 days ago" -- or "First visit" for a survivor the server never closed */
export function visitText(stamp: number, now: number, tr: (k: string) => string): string {
	if (stamp <= 0) return tr("First visit");
	const ago = math.max(0, now - stamp);
	if (ago < 3600) return tr("less than an hour ago");
	const hours = math.floor(ago / 3600);
	if (hours < 24) return hours === 1 ? tr("1 hour ago") : `${hours} ${tr("hours ago")}`;
	const days = math.floor(hours / 24);
	return days === 1 ? tr("1 day ago") : `${days} ${tr("days ago")}`;
}

/** hits over shots as a whole percent ("62%"), "—" before the first shot */
export function accuracyText(hit: number, fired: number): string {
	if (fired <= 0) return "—";
	return `${math.clamp(math.floor((hit * 100) / fired), 0, 100)}%`;
}

/** [owned, of] of the outfits and of the pets (the wardrobe's own count, shared/data/shop.ts COSTUMES) */
function costumeCounts(save: PlayerSaveData, slot: number): [number, number] {
	let owned = 0;
	let total = 0;
	for (const c of COSTUMES) {
		if (c.equipId < 0 || cosmeticSlotOf(c.equipId) !== slot || !costumeListed(save, c)) continue;
		total++;
		if (ownsEquip(save, c.equipId)) owned++;
	}
	return [owned, total];
}

/**
 * Every row of the window for this save, in order, titles included: each statistic once, each section only while it has a
 * row to show. `now` is os.time() (the last visit is written against it). Pure: nothing here touches a screen.
 */
export function statItems(save: PlayerSaveData, tr: (k: string) => string, now: number): Array<StatItem> {
	const s = save.stats;
	const ts = save.titleStats;
	const rows: Array<[StatSection, string, string, string]> = [];
	const add = (section: StatSection, key: string, label: string, value: string): void => {
		rows.push([section, key, label, value]);
	};
	// Account
	add("account", "playTime", "Play time", clockText(s[PlayStat.PlaySeconds] ?? 0));
	add("account", "lastVisit", "Last visit", visitText(s[PlayStat.LastSeen] ?? 0, now, tr));
	add("account", "lives", "Lives", fmtInt(1 + (s[PlayStat.NewLives] ?? 0)));
	// Collection: only what is open (UI-22)
	if (featureOpen("achievements")) {
		const [done, total] = achievementCounts(save);
		add("collection", "achievements", "Achievements", `${done} / ${total}`);
	}
	if (featureOpen("wardrobe")) {
		const [outfits, ofOutfits] = costumeCounts(save, EquipSlot.Outfit);
		const [pets, ofPets] = costumeCounts(save, EquipSlot.Pet);
		add("collection", "outfits", "Outfits", `${outfits} / ${ofOutfits}`);
		add("collection", "pets", "Pets", `${pets} / ${ofPets}`);
	}
	if (featureOpen("titles")) {
		let earned = 0;
		for (const t of TITLES) if (ownsTitle(save, t.id)) earned++;
		add("collection", "titles", "Titles earned", `${earned} / ${TITLES.size()}`);
	}
	// Journey
	add("journey", "deaths", "Deaths", fmtInt(s[PlayStat.Deaths] ?? 0));
	add("journey", "distance", "Distance walked", distanceText(s[PlayStat.Distance] ?? 0));
	add("journey", "nights", "Nights survived", fmtInt(ts[TitleStat.NightsSurvived] ?? 0));
	add("journey", "bestNight", "Most zombies in one night", fmtInt(s[PlayStat.BestNight] ?? 0));
	add("journey", "bestDay", "Highest day", fmtInt(save.bestDay));
	// Combat
	add("combat", "kills", "Zombies put down", fmtInt(save.zombieKills));
	add("combat", "bosses", "Bosses defeated", fmtInt(save.bossKills));
	add("combat", "damageDealt", "Damage dealt", fmtInt(s[PlayStat.DamageDealt] ?? 0));
	add("combat", "damageTaken", "Damage taken", fmtInt(s[PlayStat.DamageTaken] ?? 0));
	add("combat", "shotsFired", "Shots fired", fmtInt(s[PlayStat.ShotsFired] ?? 0));
	add("combat", "shotsHit", "Shots hit", fmtInt(s[PlayStat.ShotsHit] ?? 0));
	add("combat", "accuracy", "Accuracy", accuracyText(s[PlayStat.ShotsHit] ?? 0, s[PlayStat.ShotsFired] ?? 0));
	add("combat", "healed", "Health restored", fmtInt(s[PlayStat.HealthRestored] ?? 0));
	// Loot
	add("loot", "looted", "Items looted", fmtInt(s[PlayStat.ItemsLooted] ?? 0));
	add("loot", "crafted", "Items crafted", fmtInt(ts[TitleStat.Crafts] ?? 0));
	add("loot", "built", "Constructions built", fmtInt(ts[TitleStat.Builds] ?? 0));
	add("loot", "medicines", "Medicines used", fmtInt(s[PlayStat.MedicinesUsed] ?? 0));

	const out: Array<StatItem> = [];
	for (const [section, title] of STAT_SECTIONS) {
		const mine = rows.filter(r => r[0] === section);
		if (mine.size() === 0) continue;
		out.push({ key: `head:${section}`, section, label: title, value: "", head: true });
		for (const [, key, label, value] of mine) out.push({ key, section, label, value, head: false });
	}
	return out;
}

/** `text` lower-cased with the spaces at its ends taken off ("  Kills " -> "kills") */
export function cleanQuery(text: string): string {
	const [lowered] = text.lower().gsub("^%s+", "");
	const [trimmed] = lowered.gsub("%s+$", "");
	return trimmed;
}

/** does `haystack` (any case) contain `needle` (already `cleanQuery`'d)? plain text, never a pattern */
function contains(haystack: string, needle: string): boolean {
	const [at] = haystack.lower().find(needle, 1, true);
	return at !== undefined;
}

/**
 * The rows a search leaves: a statistic whose label -- or whose section's title -- holds what was typed, and each title
 * with at least one row under it. An empty search leaves everything.
 */
export function filterItems(items: ReadonlyArray<StatItem>, query: string, tr: (k: string) => string): Array<StatItem> {
	const q = cleanQuery(query);
	const out: Array<StatItem> = [];
	if (q === "") {
		for (const it of items) out.push(it);
		return out;
	}
	let head: StatItem | undefined;
	let headMatches = false;
	let pushed = false;
	for (const it of items) {
		if (it.head) {
			head = it;
			headMatches = contains(tr(it.label), q);
			pushed = false;
			continue;
		}
		if (!headMatches && !contains(tr(it.label), q)) continue;
		if (!pushed && head !== undefined) {
			out.push(head);
			pushed = true;
		}
		out.push(it);
	}
	return out;
}

// ---------------------------------------------------------------- the window

export interface StatisticsWindow {
	readonly close: () => void;
	/** types `text` into the search box (what a keyboard does) */
	readonly search: (text: string) => void;
	/** the search as it stands */
	readonly query: () => string;
	/** the rows shown now (titles included) */
	readonly shown: () => ReadonlyArray<StatItem>;
	/** the rows the save gives (the search aside) */
	readonly all: () => ReadonlyArray<StatItem>;
	/** the table (tests) */
	readonly table: TableHandle<StatItem>;
}

/** the Statistics window over the lobby */
export function showStatistics(ctx: GameContext): StatisticsWindow {
	const lang = ctx.save.settings.langType;
	const tr = (k: string): string => langGet(k, lang);
	const touch = inputDevice() === "touch";
	const searchH = searchHeight(touch);
	const screen = makeScreen(ctx.uiLayer, "Statistics", {
		color: THEME.background,
		transparency: TRANSPARENCY.overlay,
		zIndex: 300,
	});
	const { root, body } = screen;
	let closed = false;
	const close = (): void => {
		if (closed) return;
		closed = true;
		root.Destroy();
	};
	// a full-screen page (UI-07, the owner 2026-12-21): its layout in a centred column, the page edge to edge
	const win = Kit.FullScreenWindow(screen, "Window", {
		w: WIN_W,
		h: WIN_H,
		title: tr("Statistics"),
		onClose: close,
	});
	if (touch && win.close !== undefined) touchHit(win.close, close);
	const z = win.frame.ZIndex + 1;
	const innerW = WIN_W - PAD * 2;

	// ---- the search box: a well with a text box in it (the room code's field, client/ui/rooms.ts)
	const searchY = win.contentY;
	const field = makeSurface(win.frame, "SearchField", PAD, searchY, innerW, searchH, "well", {
		fill: SURFACE.well,
		border: THEME.input,
		zIndex: z,
	});
	const box = new Instance("TextBox");
	box.Name = "Box";
	box.Size = UDim2.fromScale(1, 1);
	box.BackgroundTransparency = 1;
	box.BackgroundColor3 = THEME.background;
	box.BorderSizePixel = 0;
	box.ClearTextOnFocus = false;
	box.TextWrapped = false;
	box.Text = "";
	box.PlaceholderText = tr("Search");
	box.PlaceholderColor3 = THEME.mutedForeground;
	box.TextColor3 = THEME.foreground;
	box.FontFace = roleFont("body");
	box.TextXAlignment = Enum.TextXAlignment.Left;
	box.ZIndex = field.ZIndex + 1;
	scaleText(box, TEXT.base);
	const boxPad = new Instance("UIPadding");
	boxPad.PaddingLeft = new UDim(space(3) / innerW, 0);
	boxPad.PaddingRight = new UDim(space(3) / innerW, 0);
	boxPad.PaddingTop = new UDim(0.2, 0);
	boxPad.PaddingBottom = new UDim(0.2, 0);
	boxPad.Parent = box;
	box.Parent = field;

	// ---- the table: between the search and the footer, whose strip it never enters
	const footY = WIN_H - PAD - FOOT_H;
	const tableY = searchY + searchH + space(3);
	const tableH = footY - space(3) - tableY;
	const all = statItems(ctx.save, tr, os.time());
	let shown: Array<StatItem> = all;
	const rows = Table<StatItem>(win.frame, "Table", {
		x: PAD,
		y: tableY,
		w: innerW,
		h: tableH,
		header: "none",
		rowH: ROW_H,
		textSize: TEXT.base,
		// a row can be picked with a mouse or a pad (that is what lets the pad scroll); on touch the rows are not targets
		selectable: !touch,
		heading: item => item.head,
		columns: [
			{ key: "label", header: "", flex: 1 },
			{ key: "value", header: "", width: VALUE_W, numeric: true },
		],
		keyOf: item => item.key,
		cell: (item: StatItem, column: string, out: TableCell): void => {
			out.text = column === "label" ? tr(item.label) : item.value;
		},
		empty: tr("Nothing matches your search"),
		zIndex: z,
	});
	rows.setItems(shown);

	// ---- the footer: where the numbers come from, and Clear (the strip the table stops above)
	makeLabel(
		win.frame,
		"Note",
		tr("Counted by the server while you play."),
		PAD,
		footY,
		innerW - CLEAR_W - space(4),
		FOOT_H,
		TEXT.sm,
		THEME.mutedForeground,
		{
			align: "left",
			zIndex: z,
		},
	);
	const wipe = (): void => {
		if (box.Text !== "") box.Text = "";
	};
	const clear = Button(win.frame, "Clear", tr("Clear"), {
		x: WIN_W - PAD - CLEAR_W,
		y: footY,
		w: CLEAR_W,
		h: FOOT_H,
		variant: "secondary",
		zIndex: z,
		onClick: wipe,
	});
	if (touch) {
		touchHit(clear, wipe);
	}

	const apply = (): void => {
		if (closed) return;
		const text = box.Text;
		if (text.size() > QUERY_MAX) {
			box.Text = text.sub(1, QUERY_MAX);
			return;
		}
		shown = filterItems(all, text, tr);
		rows.setItems(shown);
		rows.list.frame.CanvasPosition = new Vector2(0, 0);
		const typed = cleanQuery(text) !== "";
		if (clear.GetAttribute("Disabled") === typed) setButtonEnabled(clear, typed);
	};
	let focused = false;
	const paint = (): void => {
		setSurface(field, "well", { fill: SURFACE.well, border: focused ? THEME.ring : THEME.input });
	};
	box.GetPropertyChangedSignal("Text").Connect(apply);
	box.Focused.Connect(() => {
		focused = true;
		paint();
	});
	box.FocusLost.Connect(() => {
		focused = false;
		paint();
	});
	setButtonEnabled(clear, false);
	if (win.close !== undefined) autoFocus(win.close);

	return {
		close,
		search: (text: string): void => {
			box.Text = text;
		},
		query: () => box.Text,
		shown: () => shown,
		all: () => all,
		table: rows,
	};
}
