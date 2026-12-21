/*
 * The Updates window, opened from the lobby's Updates plate (docs/DESIGN_RULES.md UI-16) and, once per update, by itself:
 * the patch notes of the game (shared/data/changelog.ts), as a title update's notes are read -- the versions down the left,
 * what the chosen one added, changed, fixed and removed on the right, and what changed behind the scenes at its end.
 *
 *   ┌────────────────────────────── Updates ────────────────────────────── X ┐
 *   │ ┌ v0.1.0        [NEW] ┐ ┌ Beta 0.1.0 ────────────────────────────────┐ │
 *   │ │ Beta 0.1.0          │ │ [Version 0.1.0] [2026-12-15]                │ │
 *   │ │ 2026-12-15          │ │ The first Beta of Last Town...              │ │
 *   │ ├─────────────────────┤ │ [New] A town twice the size                 │ │
 *   │ │ v0.1.0              │ │  • The map is 30,080 x 24,320 units ...     │ │
 *   │ │ Last Town           │ │  • ...                                      │ │
 *   │ │ 2026-09-25          │ │ [Changed] ...                  (scrolls)    │ │
 *   │ └─────────────────────┘ └─────────────────────────────────────────────┘ │
 *   └──────────────────────────────────────────────────────────────────────────┘
 *
 * - A UI-07 window (800 x 560, centred on the full screen, over the lobby with the menus' scrim, as Records and the
 *   Achievements): nothing pauses (UI-06), the X and B / Backspace close it.
 * - The rail lists every entry, newest first: its version, its title, its date; the chosen one has the blue ring (what is
 *   chosen is blue, as in the kit), and an update the survivor has not read yet carries a NEW chip. With a pad the focus
 *   ring walking the rail chooses the entry it stands on, so the pad reads every entry without a way into the text.
 * - The text is written in rows of the list (a row per item, a bullet in the colour of its section): the height of a
 *   wrapped text is ESTIMATED -- `estimateLines`: the characters a line holds are the width over 0,56 of the text size, words
 *   kept whole -- with room to spare, and the labels are TextScaled inside their row, so a text longer than its estimate
 *   would shrink a little and never be cut. An entry is built the first time it is shown and kept hidden after; going
 *   back to it creates nothing, and closing destroys it all (npm run test:changelog: twenty open / close cycles leave
 *   nothing).
 * - A section's heading is a chip in the colour of its kind (new, changed, fixed, removed, balance, known issues, behind
 *   the scenes) -- the word is written in it, so the colour is never the only cue -- and a title. Every colour is a theme
 *   token (UI-01); every text is the light `foreground` on the dark groove, with no contour (UI-04).
 * - Closing it is reading it: `settings.seenUpdate` becomes the newest entry's id and the server is asked to save (the
 *   same way Settings does). `announceUpdate` opens it by itself at most once per session, when the survivor has not
 *   seen the newest entry -- never to a brand-new survivor, who has nothing to compare it with.
 */
import { GameContext } from "shared/game/context";
import { CHANGELOG, ChangeKind, newestUpdate } from "shared/data/changelog";
import { langGet } from "shared/data/lang";
import { requestSave, sessionReady } from "../systems/saveClient";
import { paintPlate } from "./plate";
import { fixedTextPx, uiScale } from "./skin";
import { GAME, STAT, SURFACE, TEXT, THEME, TRANSPARENCY, fontOf, space } from "./theme";
import {
	Badge,
	autoFocus,
	badgeWidth,
	gamepadActive,
	isFocused,
	makeFrame,
	makeLabel,
	makeScreen,
	registerFocus,
	setDesign,
	setVisible,
	sizeRow,
} from "./widgets";
import * as Kit from "./window";

// ---------------------------------------------------------------- layout (1120 x 630 design units)

const WIN_W = 800;
const WIN_H = 630;
const PAD = space(5);
const RAIL_W = 224;
const GAP = space(3);
/** what a SettingsList takes off its own width for its rows: the groove's padding on both sides and the scroll bar */
const LIST_INSET = 8 * 2 + 4;
const RAIL_ROW_H = 88;
const BULLET_W = 20;
/** the room under an item's text, between two items */
const ITEM_GAP = 6;
/** the room over a section's heading */
const SECTION_GAP = 12;
const CHIP_H = 24;
/** a chip's width over what `badgeWidth` gives: the text is never drawn under 9 px, and a small screen would squeeze a chip that fits exactly */
const CHIP_EXTRA = space(3);

/** the width of a chip (a section's kind, the seal's version and date) for its word */
function chipWidth(word: string): number {
	return badgeWidth(word, TEXT.sm, CHIP_H) + CHIP_EXTRA;
}

const BOLD = fontOf("sans", Enum.FontWeight.Bold);
const EXTRA_BOLD = fontOf("sans", Enum.FontWeight.ExtraBold);

// ---------------------------------------------------------------- the kinds of section

interface KindLook {
	/** the chip's word (a lang.ts entry) */
	label: string;
	/** the chip's accent and the bullets' colour: a theme token (UI-01) */
	color: Color3;
}

/** how each kind of section is told apart: a word and a colour, never the colour alone */
export const KIND_LOOK: Record<ChangeKind, KindLook> = {
	new: { label: "New", color: STAT.bonus },
	changed: { label: "Changed", color: GAME.info },
	fixed: { label: "Fixed", color: STAT.value },
	removed: { label: "Removed", color: THEME.destructive },
	balance: { label: "Balance", color: GAME.rare },
	known: { label: "Known issues", color: STAT.effect },
	behind: { label: "Behind the scenes", color: THEME.mutedForeground },
};

// ---------------------------------------------------------------- estimating a wrapped text

/** a character is this fraction of the text size wide: a little more than Roboto's average, so a text never needs more lines than estimated */
const CHAR_EM = 0.56;
const CHAR_EM_BOLD = 0.6;
/** a line of text is this many text sizes tall, leading included (Roboto's own is about 1,17) */
const LINE_EM = 1.2;

/** how many characters of `text` (UTF-8 aware) */
function charCount(text: string): number {
	const [n] = utf8.len(text);
	return typeIs(n, "number") ? n : text.size();
}

/**
 * How many lines `text` takes in a box `width` design units wide at `size`: a line holds `width / (size * 0.56)` characters
 * (0,6 in bold), the words are kept whole (a word that does not fit goes to the next line), and a word longer than a line
 * breaks over as many as it needs.
 */
export function estimateLines(text: string, width: number, size: number, bold = false): number {
	const perLine = math.max(1, math.floor(width / (size * (bold ? CHAR_EM_BOLD : CHAR_EM))));
	let lines = 1;
	let used = 0;
	for (const word of text.split(" ")) {
		const n = charCount(word);
		if (used === 0) {
			used = n;
		} else if (used + 1 + n <= perLine) {
			used += 1 + n;
		} else {
			lines++;
			used = n;
		}
		while (used > perLine) {
			lines++;
			used -= perLine;
		}
	}
	return lines;
}

/**
 * What the engine says a wrapped text takes, in design units (TextService measures the real glyphs at the real size),
 * or undefined where it cannot be asked (a Node test, a refused call): the estimate below stands in. The guess alone
 * gave every item a box of twice its lines -- the big empty gaps the owner saw between two bullets (2026-12-10).
 */
function measuredHeight(text: string, width: number, size: number, bold: boolean): number | undefined {
	const scale = uiScale();
	const [ok, bounds] = pcall(() => {
		const TextService = game.GetService("TextService");
		return TextService.GetTextSize(
			text,
			fixedTextPx(size) * (bold ? 1.05 : 1),
			Enum.Font.Roboto,
			new Vector2(width * scale, 10000),
		);
	});
	if (!ok || !typeIs(bounds, "Vector2") || bounds.Y <= 0) return undefined;
	// the lines as drawn, and half a line of air: a measure that is a hair short must never cut the last line
	return math.ceil(bounds.Y / scale + size * 0.5);
}

/** the height a wrapped text is given: its lines, and a little to spare */
export function textHeight(text: string, width: number, size: number, bold = false): number {
	const real = measuredHeight(text, width, size, bold);
	if (real !== undefined) return real;
	return math.ceil(estimateLines(text, width, size, bold) * size * LINE_EM);
}

// ---------------------------------------------------------------- "read" (so the lobby's plate stops saying NEW)

const readListeners = new Set<() => void>();

/** the survivor closed the window: `seenUpdate` is the newest now (the lobby's plate stops saying NEW) */
export function onUpdatesRead(fn: () => void): () => void {
	readListeners.add(fn);
	return () => readListeners.delete(fn);
}

// ---------------------------------------------------------------- the window

interface RailRow {
	button: TextButton;
	paint: () => void;
}

/** the Updates window over the lobby; returns what closes it */
export function showUpdates(ctx: GameContext): () => void {
	const lang = ctx.save.settings.langType;
	const tr = (k: string): string => langGet(k, lang);
	// the entries newer than what the survivor had read when they opened it keep their NEW chip while it is open
	const seenAtOpen = ctx.save.settings.seenUpdate;
	// over the lobby's menu, which stays open behind it (the menus' own scrim dims that page, as Records does)
	const screen = makeScreen(ctx.uiLayer, "Updates", {
		color: THEME.background,
		transparency: TRANSPARENCY.overlay,
		zIndex: 290,
	});
	const { root, body } = screen;
	let closed = false;
	const close = (): void => {
		if (closed) return;
		closed = true;
		root.Destroy();
		// closing it is reading it: the newest update is the one this survivor has seen (the save as it is NOW: a load can
		// have replaced it while the window was open)
		const newest = newestUpdate();
		const now = ctx.save.settings;
		if (now.seenUpdate < newest) {
			now.seenUpdate = newest;
			requestSave("menu");
		}
		for (const fn of readListeners) fn();
	};
	// a full-screen page (UI-07, the owner 2026-12-21): its layout in a centred column, the page edge to edge
	const win = Kit.FullScreenWindow(screen, "Window", {
		w: WIN_W,
		h: WIN_H,
		title: tr("Updates"),
		onClose: close,
	});
	const panel = win.frame;
	const top = win.contentY;
	const listH = WIN_H - top - PAD;
	const railList = Kit.SettingsList(panel, "Rail", PAD, top, RAIL_W, listH);
	const notesX = PAD + RAIL_W + GAP;
	const notes = Kit.SettingsList(panel, "Notes", notesX, top, WIN_W - PAD - notesX, listH);

	// ---- one entry's notes, built the first time it is shown: the title, the seal, the summary, then every section
	const groups = new Map<number, Array<GuiObject>>();
	const buildEntry = (index: number): Array<GuiObject> => {
		const e = CHANGELOG[index];
		const rows = new Array<GuiObject>();
		const rw = notes.designW - LIST_INSET;
		let order = index * 10000;
		const add = (name: string, h: number): Frame => {
			const f = makeFrame(notes.frame, name, 0, 0, rw, h, THEME.background, { transparency: 1 });
			f.LayoutOrder = order++;
			sizeRow(notes, f, h);
			rows.push(f);
			return f;
		};
		// the title, big
		const title = tr(e.title);
		const titleH = textHeight(title, rw, TEXT.xl2, true) + 4;
		makeLabel(add("Title", titleH), "Text", title, 0, 0, rw, titleH, TEXT.xl2, THEME.foreground, {
			font: EXTRA_BOLD,
			align: "left",
			valign: "top",
		});
		// the seal: the version and the date, as chips
		const seal = add("Seal", CHIP_H + 10);
		const version = `${tr("Version")} ${e.version}`;
		const versionW = chipWidth(version);
		Badge(seal, "Version", version, { x: 0, y: 2, w: versionW, h: CHIP_H, textSize: TEXT.sm, variant: "default" });
		Badge(seal, "Date", e.date, {
			x: versionW + space(2),
			y: 2,
			w: chipWidth(e.date),
			h: CHIP_H,
			textSize: TEXT.sm,
			variant: "outline",
		});
		// the summary
		const summary = tr(e.summary);
		const summaryH = textHeight(summary, rw, TEXT.base) + ITEM_GAP;
		makeLabel(add("Summary", summaryH), "Text", summary, 0, 0, rw, summaryH, TEXT.base, THEME.foreground, {
			align: "left",
			valign: "top",
		});
		// the sections: a chip of the kind's colour and the section's title, then a row per item
		const textW = rw - BULLET_W - space(1);
		let itemNo = 0;
		for (let si = 0; si < e.sections.size(); si++) {
			const s = e.sections[si];
			const look = KIND_LOOK[s.kind];
			const word = tr(look.label);
			const chipW = chipWidth(word);
			const headW = rw - chipW - space(2);
			const heading = tr(s.title);
			const headText = math.max(CHIP_H + 4, textHeight(heading, headW, TEXT.lg, true));
			const head = add(`Head${si}`, SECTION_GAP + headText);
			Badge(head, "Kind", word, {
				x: 0,
				y: SECTION_GAP,
				w: chipW,
				h: CHIP_H,
				textSize: TEXT.sm,
				color: look.color,
			});
			makeLabel(
				head,
				"Title",
				heading,
				chipW + space(2),
				SECTION_GAP,
				headW,
				headText,
				TEXT.lg,
				THEME.foreground,
				{
					font: BOLD,
					align: "left",
					valign: "top",
				},
			);
			for (const item of s.items) {
				const text = tr(item);
				const textH = textHeight(text, textW, TEXT.base);
				const row = add(`Item${itemNo++}`, textH + ITEM_GAP);
				makeLabel(row, "Bullet", "•", 0, 0, BULLET_W, math.ceil(TEXT.base * LINE_EM), TEXT.base, look.color, {
					align: "center",
					valign: "top",
				});
				makeLabel(row, "Text", text, BULLET_W + space(1), 0, textW, textH, TEXT.base, THEME.foreground, {
					align: "left",
					valign: "top",
				});
			}
		}
		return rows;
	};

	// ---- the rail: one row per entry, the chosen one with the blue ring
	let current = -1;
	const rail = new Array<RailRow>();
	const choose = (index: number): void => {
		if (index === current) return;
		current = index;
		if (!groups.has(index)) groups.set(index, buildEntry(index));
		for (const [i, rows] of groups) for (const r of rows) setVisible(r, i === index);
		notes.frame.CanvasPosition = new Vector2(0, 0);
		for (const r of rail) r.paint();
	};
	const railW = railList.designW - LIST_INSET;
	for (let i = 0; i < CHANGELOG.size(); i++) {
		const e = CHANGELOG[i];
		const b = new Instance("TextButton");
		b.Name = `Update${e.id}`;
		b.AutoButtonColor = false;
		b.BorderSizePixel = 0;
		b.BackgroundTransparency = 1;
		b.BackgroundColor3 = THEME.background;
		b.Text = "";
		b.TextColor3 = THEME.foreground;
		b.Selectable = true;
		b.LayoutOrder = i;
		setDesign(b, railW, RAIL_ROW_H);
		sizeRow(railList, b, RAIL_ROW_H);
		b.Parent = railList.frame;
		const z = b.ZIndex + 1;
		const inset = space(3);
		const lines: Array<TextLabel> = [
			makeLabel(b, "Version", `v${e.version}`, inset, 6, 110, 28, TEXT.xl, THEME.foreground, {
				font: BOLD,
				align: "left",
				zIndex: z,
			}),
			makeLabel(b, "Title", tr(e.title), inset, 36, railW - inset * 2, 24, TEXT.base, THEME.foreground, {
				align: "left",
				zIndex: z,
			}),
			makeLabel(b, "Date", e.date, inset, 62, railW - inset * 2, 20, TEXT.sm, SURFACE.cellCaption, {
				align: "left",
				zIndex: z,
			}),
		];
		// a title that is too long ends in "…" rather than wrapping into the date
		for (const l of lines) {
			l.TextWrapped = false;
			l.TextTruncate = Enum.TextTruncate.AtEnd;
		}
		if (e.id > seenAtOpen) {
			const word = tr("NEW");
			const w = badgeWidth(word, TEXT.xs, 20);
			Badge(b, "New", word, {
				x: railW - inset - w,
				y: 8,
				w,
				h: 20,
				textSize: TEXT.xs,
				color: GAME.warning,
				zIndex: z,
			});
		}
		const paint = (): void => {
			const gs = b.GuiState;
			const hover = gs === Enum.GuiState.Hover || gs === Enum.GuiState.Press;
			// chosen: blue; the pad / keyboard focus: the kit's focus ring; under the pointer: the lighter iron
			let ring = SURFACE.line;
			if (current === i) ring = THEME.tabActive;
			else if (isFocused(b)) ring = THEME.ring;
			else if (hover) ring = THEME.secondary;
			paintPlate(b, SURFACE.row, "outline", 3, ring);
			// with a pad the focus ring walking the rail chooses what it stands on
			if (isFocused(b) && gamepadActive()) choose(i);
		};
		registerFocus(b, paint);
		b.GetPropertyChangedSignal("GuiState").Connect(paint);
		b.Activated.Connect(() => choose(i));
		rail.push({ button: b, paint });
	}
	// the pad walks the rail top to bottom; the X goes down into it, and up from the first row comes back to the X
	for (let i = 0; i < rail.size(); i++) {
		const b = rail[i].button;
		b.NextSelectionUp = i > 0 ? rail[i - 1].button : win.close;
		b.NextSelectionDown = i < rail.size() - 1 ? rail[i + 1].button : undefined;
	}
	if (win.close !== undefined && rail.size() > 0) win.close.NextSelectionDown = rail[0].button;
	choose(0);
	if (rail.size() > 0) autoFocus(rail[0].button);
	else if (win.close !== undefined) autoFocus(win.close);
	return close;
}

// ---------------------------------------------------------------- once per update

/** the lobby already told this session about the newest update (or decided not to) */
let announced = false;

/**
 * The lobby's menu was reached: if the survivor has not seen the newest update, open its notes -- once per session, never
 * twice. A brand-new survivor (nothing read, the first-run prompt not answered) has nothing to compare with: the update is
 * marked as seen and nothing opens. The lobby is also built once BEFORE the server's save arrives (the defaults: a
 * brand-new survivor), and then again for the loaded save: only the loaded save decides, so a lobby over the fallback
 * save waits for the one that follows.
 */
export function announceUpdate(ctx: GameContext): void {
	if (announced || !sessionReady()) return;
	announced = true;
	const settings = ctx.save.settings;
	const newest = newestUpdate();
	if (settings.seenUpdate >= newest) return;
	if (settings.seenUpdate === 0 && !ctx.save.tutorialDone) {
		settings.seenUpdate = newest;
		requestSave("menu");
		for (const fn of readListeners) fn();
		return;
	}
	showUpdates(ctx);
}
