/*
 * The STATISTICS window, opened from the lobby's wide Statistics plate (docs/DESIGN_RULES.md UI-23, UI-07, UI-12): the
 * personal bests and the numbers the server counts, in ONE window -- the Records window joined it (the owner,
 * 2026-12-22: "Pode juntar"; Records and Statistics told the same story twice).
 *
 *   ┌───────────────────────────── Statistics ───────────────────────────── X ┐
 *   │ ┌[sun] 12 ──┐ ┌[star] 7 ──┐ ┌[grave] 137 ─┐ ┌[trophy] 2 ─┐              │   the HIGHLIGHTS: the four bests, big,
 *   │ │ Best day   │ │ Level      │ │ Zombies...  │ │ Bosses...   │              │   in the numeric font
 *   │ ┌ Collection ────────┐ ┌ [ Search                              ] ─────┐ │
 *   │ │ Achievements  1/18 │ │  This life                                   │ │   the COLLECTION: block bars (owned of
 *   │ │ [██░░░░░░░░░░]    │ │ ┌ Life day                               3 ┐│ │   what there is), each only while its
 *   │ │ Outfits ...        │ │  Account / Journey / Combat / Loot ...       │ │   feature is open (UI-22)
 *   │ └────────────────────┘ └──────────────────────────────────────────────┘ │
 *   │ What the picked row counts (or where the numbers come from)    [Clear]   │   the FOOTER: the picked row explained
 *   └─────────────────────────────────────────────────────────────────────────┘
 *
 * The table is ONE Table (client/ui/table.ts) with the sections as heading rows, so a search that drops rows drops the
 * titles with nothing under them and nothing is resized: typing, clearing and re-searching create no Instance. Picking a
 * row (a tap, a click or the pad) writes what it counts in the footer -- a number is never left unexplained. Clear only
 * shows while something is typed (a greyed button that did nothing read as broken).
 *
 * ONLY what the game really keeps, every number the server's (`statItems` and `collectionRows` are the lists, test:stats
 * pins them):
 *   - Highlights  best day, level, zombies put down, bosses defeated (Records' "All time");
 *   - Collection  achievements, outfits, pets, titles (UI-22: only while each is open to this player);
 *   - This life   its day, the nights the server credited to it, the rebirths bought in it (Records' "This life");
 *   - Account     play time, the last visit, lives lived, level;
 *   - Journey     deaths, distance walked, nights survived, the most zombies put down in one night, the highest day;
 *   - Combat      zombies put down, bosses defeated, damage dealt and taken, shots fired and hit, accuracy, health restored;
 *   - Loot        items looted, crafted and built, medicines used.
 * The highlights, the collection and This life are everyone's (they were the public Records window); Account, Journey,
 * Combat and Loot are the developer's until the owner opens the feature (shared/data/features.ts `stats`). NOT here, and
 * never invented: a dungeon, a festival, honour, valour or a trade -- the game has none of them.
 *
 * Nothing pauses (UI-06): the town drifts on behind it. On a touch screen the box and Clear are a thumb's size
 * (MIN_TOUCH_PX).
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
import { clockText, rowHeight, touchHit } from "./leaderboard";
import { PixelIcon, PixelIconKind } from "./pixelIcon";
import { paintPlate } from "./plate";
import { uiScale } from "./skin";
import { Table, TableCell, TableHandle } from "./table";
import { GAME, STAT, SURFACE, TEXT, THEME, TRANSPARENCY, roleFont, space } from "./theme";
import {
	Button,
	Progress,
	autoFocus,
	fmtInt,
	makeFrame,
	makeLabel,
	makeScreen,
	makeSurface,
	scaleText,
	setSurface,
} from "./widgets";
import * as Kit from "./window";

export type StatSection = "life" | "account" | "journey" | "combat" | "loot";

/** the sections in the order the table shows them, each with the lang key of its title */
export const STAT_SECTIONS: ReadonlyArray<[StatSection, string]> = [
	["life", "This life"],
	["account", "Account"],
	["journey", "Journey"],
	["combat", "Combat"],
	["loot", "Loot"],
];

/** the sections everyone sees (the old Records window's); the rest wait for the `stats` feature (UI-22) */
export const PUBLIC_SECTIONS: ReadonlyArray<StatSection> = ["life"];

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

/** what each row counts, in a sentence (the footer, when the row is picked): the lang key, by the row's key */
export const STAT_EXPLAIN: Record<string, string> = {
	lifeDay: "The day this life has reached.",
	lifeNights: "Nights the server counted in this life. A night spent away does not count.",
	rebirths: "Rebirths paid for in this life. Each one makes the next cost more.",
	playTime: "Time spent in the city, counted by the server.",
	lastVisit: "When the server last closed one of your sessions.",
	lives: "Every life from day 1: the first one and each new one.",
	level: "Your survivor's level, from the experience you earn.",
	deaths: "Times you fell, in every life.",
	distance: "Ground covered on foot, never in a vehicle.",
	nights: "Nights survived, in every life.",
	bestNight: "The most zombies you put down between dusk and dawn.",
	bestDay: "The furthest day any of your lives reached.",
	kills: "Killing blows the server credited to you.",
	bosses: "Bosses you helped bring down.",
	damageDealt: "Damage your weapons dealt.",
	damageTaken: "Damage you took.",
	shotsFired: "Gun shots fired.",
	shotsHit: "Gun shots that reached a zombie or a boss.",
	accuracy: "Shots that hit, out of every shot fired.",
	healed: "Health you got back, from items or by healing on your own.",
	looted: "Items you picked up from the street, a search or a pile.",
	crafted: "Items you made.",
	built: "Constructions you built in the city.",
	medicines: "Medicines used.",
};

export const WIN_W = 800;
export const WIN_H = 630;
const PAD = 24;
const SEARCH_H = 40;
const FOOT_H = 44;
const ROW_H = 34;
const VALUE_W = 150;
const CLEAR_W = 140;
/** the highlights' row and the collection's column (design units) */
const CARD_H = 84;
const COLLECTION_W = 260;
/** the width of a collection bar's count ("8/18", the numeric font) */
const COUNT_W = 96;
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

/** one of the four bests at the top: the lang key of its label, the number, its pixel icon */
export interface Highlight {
	key: string;
	label: string;
	value: string;
	icon: PixelIconKind;
}

/** the four bests the window opens on (the old Records window's "All time"), in order */
export function highlights(save: PlayerSaveData): Array<Highlight> {
	return [
		{ key: "bestDay", label: "Best day", value: fmtInt(save.bestDay), icon: "sun" },
		{ key: "level", label: "Level", value: fmtInt(save.level), icon: "records" },
		{ key: "kills", label: "Zombies put down", value: fmtInt(save.zombieKills), icon: "grave" },
		{ key: "bosses", label: "Bosses defeated", value: fmtInt(save.bossKills), icon: "trophy" },
	];
}

/** one bar of the collection: the lang key of its label, how many are owned of how many there are */
export interface CollectionRow {
	key: string;
	label: string;
	owned: number;
	of: number;
}

/** the collection's bars, each only while its feature is open to this player (UI-22) */
export function collectionRows(save: PlayerSaveData): Array<CollectionRow> {
	const out: Array<CollectionRow> = [];
	if (featureOpen("achievements")) {
		const [done, total] = achievementCounts(save);
		out.push({ key: "achievements", label: "Achievements", owned: done, of: total });
	}
	if (featureOpen("wardrobe")) {
		const [outfits, ofOutfits] = costumeCounts(save, EquipSlot.Outfit);
		const [pets, ofPets] = costumeCounts(save, EquipSlot.Pet);
		out.push({ key: "outfits", label: "Outfits", owned: outfits, of: ofOutfits });
		out.push({ key: "pets", label: "Pets", owned: pets, of: ofPets });
	}
	if (featureOpen("titles")) {
		let earned = 0;
		for (const t of TITLES) if (ownsTitle(save, t.id)) earned++;
		out.push({ key: "titles", label: "Titles earned", owned: earned, of: TITLES.size() });
	}
	return out;
}

/**
 * Every row of the table for this save, in order, titles included: each statistic once, each section only while it
 * has a row to show. `full`: the developer's sections too (the `stats` feature); without it, This life alone. `now` is
 * os.time() (the last visit is written against it). Pure: nothing here touches a screen.
 */
export function statItems(save: PlayerSaveData, tr: (k: string) => string, now: number, full = true): Array<StatItem> {
	const s = save.stats;
	const ts = save.titleStats;
	const rows: Array<[StatSection, string, string, string]> = [];
	const add = (section: StatSection, key: string, label: string, value: string): void => {
		if (!full && !PUBLIC_SECTIONS.includes(section)) return;
		rows.push([section, key, label, value]);
	};
	// This life (the old Records window's)
	add("life", "lifeDay", "Life day", fmtInt(save.day));
	add("life", "lifeNights", "Nights survived in this life", fmtInt(save.lifeNights));
	add("life", "rebirths", "Rebirths", fmtInt(save.deathCount));
	// Account
	add("account", "playTime", "Play time", clockText(s[PlayStat.PlaySeconds] ?? 0));
	add("account", "lastVisit", "Last visit", visitText(s[PlayStat.LastSeen] ?? 0, now, tr));
	add("account", "lives", "Lives", fmtInt(1 + (s[PlayStat.NewLives] ?? 0)));
	add("account", "level", "Level", fmtInt(save.level));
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
	/** the footer's line as it stands (tests) */
	readonly note: () => string;
}

/** the colour of each highlight's icon: the game's own meaning for it (UI-12) */
const HIGHLIGHT_TINT: Record<string, Color3> = {
	bestDay: GAME.warning,
	level: GAME.xp,
	kills: GAME.hp,
	bosses: GAME.medal,
};

/** the Statistics window over the lobby: four bests, the collection, then every number in one searchable table */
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
	const { root } = screen;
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
	const gap = space(4);

	// ---- the highlights: four plates in a row, a pixel icon, the number big in the numeric font, its name under it
	const cardsY = win.contentY;
	const best = highlights(ctx.save);
	const cardW = (innerW - gap * (best.size() - 1)) / best.size();
	best.forEach((h, i) => {
		const card = makeFrame(
			win.frame,
			`Card${h.key}`,
			PAD + i * (cardW + gap),
			cardsY,
			cardW,
			CARD_H,
			SURFACE.section,
			{
				transparency: 1,
				zIndex: z,
			},
		);
		paintPlate(card, SURFACE.section, "flat", 4);
		// the icon in its own dark socket (an inventory slot: the game's colours read on it, they did not on the plate),
		// the number beside it, the name under both across the whole plate (a long name never wraps)
		const socket = makeSurface(card, "Socket", space(4), space(3), 40, 40, "well", {
			fill: SURFACE.well,
			border: SURFACE.line,
			zIndex: z + 1,
		});
		PixelIcon(socket, "Icon", h.icon, 20, 20, 24, HIGHLIGHT_TINT[h.key] ?? STAT.value, z + 2);
		const valueX = space(4) + 40 + space(3);
		makeLabel(card, "Value", h.value, valueX, space(3), cardW - valueX - space(4), 40, TEXT.xl2, STAT.value, {
			font: "numeric",
			align: "left",
			zIndex: z + 1,
		});
		makeLabel(
			card,
			"Caption",
			tr(h.label),
			space(4),
			space(3) + 44,
			cardW - space(8),
			22,
			TEXT.sm,
			THEME.foreground,
			{
				font: "caption",
				align: "left",
				zIndex: z + 1,
			},
		);
	});

	// ---- the body: the collection at left (when any of it is open), the search and the table at right
	const footY = WIN_H - PAD - FOOT_H;
	const bodyY = cardsY + CARD_H + gap;
	// the table under the search holds whole rows only; the Collection beside it ends where the table does
	const searchY = bodyY;
	const tableY = searchY + searchH + space(3);
	// on touch a row grows to a thumb, since tapping one explains it (the leaderboard's rows, rowHeight)
	const rowH = touch ? rowHeight(true) : ROW_H;
	// on a pointer screen whole rows only; on touch the last row shows in part, the sign that the list scrolls
	const roomH = footY - space(3) - tableY;
	const tableH = touch ? roomH : math.floor(roomH / rowH) * rowH;
	const bodyH = tableY + tableH - bodyY;
	const owned = collectionRows(ctx.save);
	let rightX = PAD;
	if (owned.size() > 0) {
		const section = Kit.Section(win.frame, "Collection", {
			x: PAD,
			y: bodyY,
			w: COLLECTION_W,
			h: bodyH,
			title: tr("Collection"),
			zIndex: z,
		});
		const barW = COLLECTION_W - space(5) * 2;
		let y = section.contentY;
		for (const row of owned) {
			makeLabel(
				section.frame,
				`Name${row.key}`,
				tr(row.label),
				space(5),
				y,
				barW - COUNT_W,
				24,
				TEXT.sm,
				THEME.foreground,
				{
					align: "left",
					zIndex: section.frame.ZIndex + 1,
				},
			);
			makeLabel(
				section.frame,
				`Count${row.key}`,
				`${fmtInt(row.owned)}/${fmtInt(row.of)}`,
				space(5) + barW - COUNT_W,
				y,
				COUNT_W,
				24,
				TEXT.sm,
				STAT.value,
				{
					font: "numeric",
					align: "right",
					zIndex: section.frame.ZIndex + 1,
				},
			);
			const bar = Progress(section.frame, `Bar${row.key}`, {
				x: space(5),
				y: y + 28,
				w: barW,
				h: 16,
				color: GAME.success,
				zIndex: section.frame.ZIndex + 1,
			});
			bar.setRatio(row.of > 0 ? row.owned / row.of : 0);
			y += 28 + 16 + space(4);
		}
		rightX = PAD + COLLECTION_W + gap;
	}
	const rightW = WIN_W - PAD - rightX;

	// ---- the search box: a well with a text box in it (the room code's field, client/ui/rooms.ts)
	const field = makeSurface(win.frame, "SearchField", rightX, searchY, rightW, searchH, "well", {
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
	boxPad.PaddingLeft = new UDim(space(3) / rightW, 0);
	boxPad.PaddingRight = new UDim(space(3) / rightW, 0);
	boxPad.PaddingTop = new UDim(0.2, 0);
	boxPad.PaddingBottom = new UDim(0.2, 0);
	boxPad.Parent = box;
	box.Parent = field;

	// ---- the footer: what the picked row counts (or where the numbers come from), and Clear while a search stands
	const NOTE = tr("Counted by the server while you play.");
	const note = makeLabel(
		win.frame,
		"Note",
		NOTE,
		PAD,
		footY,
		innerW - CLEAR_W - gap,
		FOOT_H,
		TEXT.sm,
		THEME.mutedForeground,
		{
			align: "left",
			zIndex: z,
		},
	);

	// ---- the table: under the search, whole rows only, and never into the footer's strip
	const all = statItems(ctx.save, tr, os.time(), featureOpen("stats"));
	let shown: Array<StatItem> = all;
	const rows = Table<StatItem>(win.frame, "Table", {
		x: rightX,
		y: tableY,
		w: rightW,
		h: tableH,
		header: "none",
		rowH,
		textSize: TEXT.base,
		// every row can be picked (mouse, pad and touch): picking one writes what it counts in the footer
		selectable: true,
		onSelect: (key: string | undefined, item: StatItem | undefined): void => {
			const why = key !== undefined ? STAT_EXPLAIN[key] : undefined;
			// the row's name, then what it counts: the line still says which row when the row has scrolled away
			note.Text = why !== undefined && item !== undefined ? `${tr(item.label)}: ${tr(why)}` : NOTE;
		},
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
	if (touch) touchHit(clear, wipe);
	clear.Visible = false;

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
		if (clear.Visible !== typed) clear.Visible = typed;
		note.Text = NOTE;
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
		note: () => note.Text,
	};
}
