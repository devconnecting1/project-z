import { GameContext } from "shared/game/context";
import { langGet } from "shared/data/lang";
import { SettingsData, defaultSettings } from "shared/game/save";
import { TouchButton, TouchLayout, touchHeightPercent, touchSizePercent } from "shared/engine/input";
import { MAX_PLAYERS } from "shared/net/mpConfig";
import { DEVELOPER, GAME_NAME, INSPIRED_BY } from "shared/module";
import { GAME_BUILD, GAME_VERSION } from "shared/version";
import { previewBgm, previewSfx } from "../audio";
import { getTouchLayout, refreshTouchLayout } from "../bootstrap";
import { requestSave, requestSaveAnswered } from "../systems/saveClient";
import { GRAPHICS_OPTIONS } from "../view/quality";
import { COMPACT_LAYOUT, placeTouchConsole } from "./hudConsole";
import { PixelIcon } from "./pixelIcon";
import { popup } from "./popup";
import { GAME, RADIUS, SURFACE, TEXT, THEME, TRANSPARENCY, space } from "./theme";
import { SCHEMES, currentScheme } from "./tutorial";
import {
	Button,
	ScrollList,
	Segmented,
	Slider,
	SliderHandle,
	Tabs,
	TabsHandle,
	autoFocus,
	cardHeaderHeight,
	centredRect,
	makeFrame,
	makeLabel,
	makeScreen,
	makeSurface,
	nl,
	onLayoutChange,
	reducedMotion,
	setButtonEnabled,
	setVisible,
	tabWidth,
} from "./widgets";
import {
	RadioGroup,
	SECTION_CONTENT_Y,
	SETTING_CONTROL_X,
	SETTING_DESC_ROW_H,
	SETTING_ROW_H,
	SWITCH_H,
	Section,
	Groove,
	SettingAction,
	SettingRow,
	SettingRowHandle,
	SettingRowOpts,
	SettingsList,
	Switch,
	SwitchHandle,
	ValueKey,
	FullScreenWindow,
	Window,
	radioGroupHeight,
	sectionHeight,
	setValueKey,
	settingsListHeight,
} from "./window";

/*
 * Settings: the reference's modal window (DESIGN_RULES UI-07) -- header with the big centred title, "?" and the red
 * X; a tab bar; the tabs' sections of rows "label cell | value cell"; under them the save plate (UI-21).
 *
 * Every row that CHANGES something is a form row (window.ts, the structure of a web form's horizontal item drawn in
 * our plates): its label, a muted one-line description of what it really does, and the control in the value cell --
 * a slider (with the REAL value it sets: 75% .. 125% for a size, -100% .. +100% for a height, 80% .. 120% for the HUD),
 * a Switch for a boolean (shadows, floating stick, left-handed), a key for a read-only value. A tab with settings of
 * its own ends in a "Defaults" action row, which asks before putting that tab's fields back to defaultSettings().
 * Controls picks the device whose keys it lists with a stacked radio group (the schemes differ in a way one word does
 * not say); About keeps the plain rows (facts, not settings).
 *
 * Saving (UI-21): a change applies at once -- on screen and in the game -- and is reported to the server a second
 * later; the plate under the tabs says where it stands ("Unsaved changes", "Saving...", "Saved ✓ · just now", "Could
 * not save. Try again.") and its "Save settings" sends the report now. Closing the window reports again. "Saved" is the
 * SERVER's answer: it took the report and writes it with the next write of the save (SAV-01).
 *
 * Deliberately NOT here (UI-07's form exceptions): a Cancel -- a change has already happened; and text inputs,
 * dropdowns, date pickers, multi-selects.
 *
 * What is NOT here any more: the English / Korean switch. Roblox translates the game by the player's own account
 * (src/shared/data/lang.ts only keeps overrides), so that switch changed nothing a player could see.
 */

// ---------------------------------------------------------------- layout (1120 x 630 design units)

const WIN_W = 900;
const PAD = space(6);
const TAB_H = 34;
/** a tab's page: the width under the tab bar, and the gap between two of its sections */
const SECTION_W = WIN_W - PAD * 2;
const SECTION_GAP = space(4);
/** the list inside a section, inset like the reference's */
const LIST_X = space(4);
const LIST_W = SECTION_W - LIST_X * 2;
/** every row that changes something is a form row (window.ts SettingRow with a description) */
const ROW_H = SETTING_DESC_ROW_H;
/** General: the label column is wide enough for its descriptions in one line, down to a phone */
const GENERAL_LABEL_W = 400;
/** Touch: the rows on the left, the preview of the player's own screen on the right */
const TOUCH_LIST_W = 580;
const TOUCH_LABEL_W = 330;
/** Controls: the device (radio group) on the left, its keys on the right */
const DEVICE_W = 320;
const KEYS_LABEL_W = 280;
/**
 * the key rows: a key (28) with a hair of room, so the longest scheme fits without scrolling -- ten rows each since the
 * quick plates (ITM-08): 10 x 30 + 9 grooves + the list's padding = 352 of the page's 362 (the save plate of UI-21 took
 * the window's last 44 units, so the page came down from 476 to 430 and the rows from 34 to 30)
 */
const KEY_ROW_H = 30;
/** the device's note under the radio group: three lines of TEXT.sm, down to a phone */
const DEVICE_NOTE_H = 72;
/** a slider row: the slider, then its value as a key at the right of the cell */
const VALUE_KEY_W = 72;
/** Graphics: the Segmented's plates (Auto, High, Low) and its height (the Switch's) */
const GRAPHICS_SEG_W = 96;

/** `n` form rows */
function formRows(n: number): Array<number> {
	const out: Array<number> = [];
	for (let i = 0; i < n; i++) out.push(ROW_H);
	return out;
}

/** General: Audio (SFX, BGM) and Interface (HUD size, Minimap, Defaults) */
const AUDIO_LIST_H = settingsListHeight(formRows(2));
const INTERFACE_LIST_H = settingsListHeight(formRows(3));
const GENERAL_H = sectionHeight(AUDIO_LIST_H) + SECTION_GAP + sectionHeight(INTERFACE_LIST_H);
/**
 * Graphics (UI-21): ONE section -- Quality (the Auto / High / Low row), Shadows, Weather effects, Screen shake, Reduce
 * motion (Roblox's, a key), Show FPS and Defaults. Reduce motion moved here from General: it is the same family as the
 * shake and the rain, and General had no room left for the Minimap row
 */
const GRAPHICS_LIST_H = settingsListHeight(formRows(7));
const GRAPHICS_H = sectionHeight(GRAPHICS_LIST_H);
/** Touch controls: six settings and Defaults beside the preview, which carries the note about when they show */
const TOUCH_H = sectionHeight(settingsListHeight(formRows(7)));
/**
 * The window is ONE fixed size for every tab (UI-07: it does not jump when a tab changes), that of the TALLEST page
 * -- General (426), Graphics and Touch controls (430) are within a few units of each other, so none leaves a band of
 * empty window under its sections; Controls fills it with its key list, and About is a short list of facts. The window
 * must stay inside the menus' 1120 x 630 design space, save plate included (tools/test-screens.mjs).
 */
const PAGE_H = math.max(GENERAL_H, GRAPHICS_H, TOUCH_H);
/** the save plate under the pages (UI-21): a dark bed across the window, the status at its left, the button at its right */
const FOOTER_GAP = space(2);
const FOOTER_H = 44;
const SAVE_BTN_W = 190;
const SAVE_BTN_H = 34;
const SAVE_ICON = 18;
/** a "Saving..." the server never answers is a failure after this long (s) */
const SAVE_ANSWER_TIMEOUT_S = 20;
/** how often "Saved ✓ · 2 min ago" is rewritten (s) */
const SAVED_TICK_S = 15;

/**
 * Does a device's key list of `rows` rows (tutorial.ts SCHEMES) fit the Controls page without scrolling? A key list
 * that scrolls hides its last keys below the fold (tools/test-settings.mjs holds every scheme to it).
 */
export function keyListFits(rows: number): boolean {
	const items: Array<number> = [];
	for (let i = 0; i < rows; i++) items.push(KEY_ROW_H);
	return settingsListHeight(items) <= PAGE_H - sectionHeight(0);
}
/** where the pages start: under the header and the tab bar */
const SECTION_Y = cardHeaderHeight(TEXT.xl3) + space(1) + TAB_H + space(4);
const WIN_H = SECTION_Y + PAGE_H + FOOTER_GAP + FOOTER_H + space(3);

type Tr = (key: string) => string;

function pct(v: number): string {
	return `${math.floor(v * 100 + 0.5)}%`;
}

/** the HUD size slider as the size it sets: 80% .. 120% of the HUD (hud.ts, 0.5 = 100%) */
function hudPct(v: number): string {
	return `${math.floor((0.8 + 0.4 * math.clamp(v, 0, 1)) * 100 + 0.5)}%`;
}

/** a touch size slider as the size it sets: 75% .. 125% (shared/engine/input.ts computeTouchLayout) */
function sizePct(v: number): string {
	return `${touchSizePercent(v)}%`;
}

/** a touch height slider as the lift it sets: -100% (lowest) .. 0% (where it starts) .. +100% (highest) */
function heightPct(v: number): string {
	const n = touchHeightPercent(v);
	return n > 0 ? `+${n}%` : `${n}%`;
}

/** where the save plate stands (UI-21) */
type SaveState = "clean" | "dirty" | "saving" | "saved" | "failed";

/** its words (lang.ts keys), and the icon's and the text's colours (theme tokens, on the dark bed: 4,5:1 and 3:1) */
const SAVE_LOOK: Record<SaveState, [string, Color3, Color3]> = {
	clean: ["All changes saved", THEME.mutedForeground, THEME.mutedForeground],
	dirty: ["Unsaved changes", GAME.warning, THEME.foreground],
	saving: ["Saving...", THEME.mutedForeground, THEME.foreground],
	saved: ["Saved", GAME.success, THEME.foreground],
	failed: ["Could not save. Try again.", THEME.destructive, THEME.destructive],
};

/** the settings this window owns, as one string: "unsaved" is "different from what the server last took" */
function snapshotOf(s: SettingsData): string {
	return [
		s.soundEffect,
		s.bgm,
		s.uiSize,
		s.minimap,
		s.leftSize,
		s.leftPos,
		s.leftRelative,
		s.rightSize,
		s.rightPos,
		s.mirror,
		s.graphics,
		s.shadows,
		s.weatherFx,
		s.showFps,
		s.screenShake,
	]
		.map(v => tostring(v))
		.join("|");
}

/** what the "?" of the window explains: what each tab is for, one line each ("#" = new line, see nl) */
const HELP_TEXT = [
	"General: how loud the sounds and the music are, and how big the panels of a run are.",
	"Graphics: Auto goes Low when the game runs slow; shadows, rain and puddles, camera shake and a frame counter.",
	"Touch controls: size, height and side of the phone controls, with a preview of your screen.",
	"Controls: every key and button the game listens to, on each device.",
	"About: the game and its credits.",
	"A change applies at once and is sent for saving a moment later; Save settings sends it now. Defaults puts a tab back as it came.",
].join("#");

/** the one line under each device of Controls (SCHEMES order): what sets it apart, from its own rows */
const SCHEME_BLURBS = ["WASD moves, mouse aims.", "Thumbs move and aim.", "Sticks move and aim."];

/**
 * `onCredits` undefined: no credits row (Settings opened over a running match, where the credits page -- text straight
 * on the page -- would not read over a bright street). `overWorld`: opened over a running match from its menu
 * (DESIGN_RULES UI-06): the world's see-through scrim, so the street keeps moving behind it; from the lobby the screen
 * is see-through and the town flyover behind the menus is what shows (UI-10).
 */
export function showSettings(
	ctx: GameContext,
	onBack: () => void,
	onCredits?: () => void,
	overWorld = false,
): () => void {
	const tr: Tr = (key: string): string => langGet(key, ctx.save.settings.langType);
	// from the lobby a full-screen page (UI-07, the owner 2026-12-21); over a run a window, so the world (which never
	// pauses, UI-06) and its zombies stay in sight around it
	const screen = makeScreen(ctx.uiLayer, "Settings", {
		transparency: overWorld ? TRANSPARENCY.overWorld : 1,
		zIndex: 250,
		content: overWorld ? centredRect(WIN_W, WIN_H) : undefined,
	});
	const { root, body } = screen;
	/*
	 * The settings of the save that is current NOW: the server's save replaces ctx.save when it arrives (applyLoad),
	 * which can be while this window is open -- a control must write into the one the game and the next report read
	 */
	const cur = (): SettingsData => ctx.save.settings;
	/** every slider and switch of the screen (their input listeners go when it closes) */
	const handles: Array<SliderHandle> = [];
	const switches: Array<SwitchHandle> = [];
	/** redraws the control preview after a touch setting changed */
	let refreshPreview: (() => void) | undefined;
	/** each tab's controls re-read the save (a "Defaults" reset) */
	const generalRefreshers: Array<() => void> = [];
	const graphicsRefreshers: Array<() => void> = [];
	const touchRefreshers: Array<() => void> = [];
	let closed = false;

	/*
	 * Persistence (UI-21): a settings change is a save like any other, but a slider fires on every pixel of the drag.
	 * The report is therefore coalesced into one request a second at most (the client's own throttle holds it to one
	 * per 10 s, saveClient.ts); leaving the screen reports again, so nothing can be lost by closing the game right after a
	 * change; and the plate under the tabs says where it stands, with a "Save settings" that reports now. The state is
	 * not stored, it is read: what the window owns differs from what the server last took (`savedSnap`), a report is out
	 * (`inFlight`), the last one failed (`failed`), or one was taken (`savedAt`).
	 */
	let saveQueued = false;
	let savedSnap = snapshotOf(cur());
	let savedAt = 0;
	let inFlight = false;
	let failed = false;
	/** an answer is for the report it was asked for: a timed-out or older one is ignored */
	let askNo = 0;
	let tickQueued = false;
	/** what the plate shows now, so a frame that changes nothing writes nothing */
	let plateButtonOn: boolean | undefined;
	let plateIconColor: Color3 | undefined;
	let plateTextColor: Color3 | undefined;
	let plateText = "";
	let plateLabel: TextLabel | undefined;
	let plateIcon: PixelIcon | undefined;
	let plateButton: TextButton | undefined;

	const isDirty = (): boolean => snapshotOf(cur()) !== savedSnap;
	/** "just now", then "1 min ago", "2 min ago"... since the server took the report */
	const savedAge = (): string => {
		const age = os.clock() - savedAt;
		return age < 60 ? tr("just now") : `${math.floor(age / 60)} ${tr("min ago")}`;
	};
	/** the plate, from the state above: writes only what changed, creates nothing */
	const refreshPlate = (): void => {
		if (plateLabel === undefined || plateIcon === undefined || plateButton === undefined) return;
		const state: SaveState = failed
			? "failed"
			: inFlight
				? "saving"
				: isDirty()
					? "dirty"
					: savedAt > 0
						? "saved"
						: "clean";
		const [key, iconColor, textColor] = SAVE_LOOK[state];
		const text = state === "saved" ? `${tr(key)} ✓ · ${savedAge()}` : tr(key);
		if (text !== plateText) {
			plateText = text;
			plateLabel.Text = text;
		}
		if (iconColor !== plateIconColor) {
			plateIconColor = iconColor;
			plateIcon.setColor(iconColor);
		}
		if (textColor !== plateTextColor) {
			plateTextColor = textColor;
			plateLabel.TextColor3 = textColor;
		}
		// the button asks for a report only when there is one to make
		const canSave = state === "dirty" || state === "failed";
		if (canSave !== plateButtonOn) {
			plateButtonOn = canSave;
			setButtonEnabled(plateButton, canSave);
		}
		if (state === "saved" && !tickQueued) {
			tickQueued = true;
			task.delay(SAVED_TICK_S, () => {
				tickQueued = false;
				if (!closed) refreshPlate();
			});
		}
	};

	/** sends the report now (the button) or a second after the last change (`manual` false: a failure stays quiet) */
	const commit = (manual: boolean): void => {
		// after a failure only the player tries again (the button, or another change): no loop of retries from here
		if (inFlight || closed || (!manual && failed) || (!isDirty() && !failed)) return;
		const sent = snapshotOf(cur());
		const mine = ++askNo;
		failed = false;
		inFlight = true;
		const asked = requestSaveAnswered("menu", (ok: boolean): void => {
			if (mine !== askNo || closed) return;
			inFlight = false;
			if (ok) {
				// (an answer after the timeout is still the truth: the server HAS the settings)
				failed = false;
				savedSnap = sent;
				savedAt = os.clock();
			} else {
				failed = true;
			}
			refreshPlate();
			// changed while it was out: the next report carries it
			if (ok && isDirty()) persist();
		});
		if (!asked) {
			// saving is off (no session yet, a read-only one): the change stays unsaved, and a press says so
			inFlight = false;
			failed = manual;
			refreshPlate();
			return;
		}
		refreshPlate();
		task.delay(SAVE_ANSWER_TIMEOUT_S, () => {
			if (mine !== askNo || !inFlight || closed) return;
			inFlight = false;
			failed = true;
			refreshPlate();
		});
	};

	/** every control calls this after it wrote the save: the plate follows at once, the report a second later */
	const persist = (): void => {
		failed = false;
		refreshPlate();
		if (saveQueued) return;
		saveQueued = true;
		task.delay(1, () => {
			saveQueued = false;
			commit(false);
		});
	};

	/** touch controls: the geometry the game uses is recomputed at once, so a preview never lies */
	const applyTouch = (): void => {
		refreshTouchLayout();
		refreshPreview?.();
		persist();
	};

	/** slider audio: the level has to be HEARD while dragging, but not once per pixel */
	let lastPreviewSound = 0;
	const previewSound = (fn: () => void): void => {
		const now = os.clock();
		if (now - lastPreviewSound < 0.14) return;
		lastPreviewSound = now;
		fn();
	};

	const winProps = {
		title: tr("Settings"),
		onClose: (): void => onBack(),
		onHelp: (): void => {
			popup(ctx, tr("Settings"), nl(tr(HELP_TEXT)), [{ text: tr("Close"), variant: "secondary" }]);
		},
	};
	const win = overWorld
		? Window(body, "Window", { ...centredRect(WIN_W, WIN_H), ...winProps })
		: FullScreenWindow(screen, "Window", { w: WIN_W, h: WIN_H, ...winProps });
	const panel = win.frame;
	const tabsY = win.contentY + space(1);

	// ---- rows

	/** a slider form row: the slider from the control column across the cell, the value as a key at its right */
	const sliderRow = (
		row: SettingRowHandle,
		name: string,
		valueW: number,
		get: () => number,
		set: (v: number) => void,
		refreshers: Array<() => void>,
		/** the key's text for a slider at `v` (0..1): the REAL value it sets (UI-21), the position by default */
		show: (v: number) => string = pct,
	): void => {
		const cell = row.value;
		const key = ValueKey(cell, `${name}Value`, show(get()), {
			x: valueW - space(4),
			anchorX: 1,
			minW: VALUE_KEY_W,
			textSize: TEXT.base,
		});
		const handle = Slider(cell, name, {
			x: SETTING_CONTROL_X,
			y: 0,
			w: valueW - SETTING_CONTROL_X - space(4) - VALUE_KEY_W - space(3),
			h: ROW_H,
			get,
			set: (v: number): void => {
				set(v);
				setValueKey(key, show(v));
			},
			zIndex: cell.ZIndex + 1,
		});
		handles.push(handle);
		refreshers.push(() => {
			handle.refresh();
			setValueKey(key, show(get()));
		});
	};

	/** a boolean form row: the kit's Switch in the control column */
	const switchRow = (
		row: SettingRowHandle,
		name: string,
		get: () => boolean,
		set: (v: boolean) => void,
		refreshers: Array<() => void>,
	): void => {
		const sw = Switch(row.value, name, {
			x: SETTING_CONTROL_X,
			y: (ROW_H - SWITCH_H) / 2,
			value: get(),
			onText: tr("On"),
			offText: tr("Off"),
			zIndex: row.value.ZIndex + 1,
			onChange: set,
		});
		switches.push(sw);
		refreshers.push(() => sw.set(get()));
	};

	/**
	 * A tab's "Defaults" action row: its button asks first (the kit's popup), then `reset` puts that tab's fields back
	 * to defaultSettings() -- the one source of the defaults, the save's own.
	 */
	const defaultsRow = (
		list: ScrollList,
		order: number,
		labelW: number,
		description: string,
		confirm: string,
		reset: () => void,
	): void => {
		SettingAction(
			list,
			"Defaults",
			order,
			tr("Defaults"),
			tr(description),
			tr("Reset"),
			(): void => {
				popup(ctx, tr("Reset to defaults?"), tr(confirm), [
					{ text: tr("Cancel"), variant: "secondary" },
					{ text: tr("Reset"), onClick: reset },
				]);
			},
			{ labelW },
		);
	};

	/** a text value, centred in the value cell (About) */
	const textRow = (row: SettingRowHandle, valueW: number, text: string): void => {
		makeLabel(row.value, "Text", text, space(3), 0, valueW - space(6), SETTING_ROW_H, TEXT.base, THEME.foreground, {
			zIndex: row.value.ZIndex + 1,
		});
	};

	// ---- pages (built on first visit, then only shown / hidden)

	/** a page: the area under the tab bar, holding one full-height section or a few fitted ones */
	const pageFrame = (index: number): Frame =>
		makeFrame(panel, `Page${index}`, PAD, SECTION_Y, SECTION_W, PAGE_H, THEME.background, { transparency: 1 });
	const listY = SECTION_CONTENT_Y;
	/** the list of a section as tall as the page */
	const fullListH = PAGE_H - sectionHeight(0);

	const buildGeneral = (index: number): Frame => {
		const page = pageFrame(index);
		const valueW = LIST_W - GENERAL_LABEL_W;
		const form = (description: string): SettingRowOpts => ({
			labelW: GENERAL_LABEL_W,
			description: tr(description),
		});
		const audio = Section(page, "Audio", {
			x: 0,
			y: 0,
			w: SECTION_W,
			h: sectionHeight(AUDIO_LIST_H),
			title: tr("Audio"),
		});
		const list = SettingsList(audio.frame, "List", LIST_X, listY, LIST_W, AUDIO_LIST_H);
		// the SFX bus also carries the interface's clicks (audio.ts: the UI rides the SFX slider)
		sliderRow(
			SettingRow(list, "Sfx", 0, tr("SFX"), form("Gunshots, hits, footsteps, menu clicks.")),
			"Sfx",
			valueW,
			() => cur().soundEffect,
			v => {
				cur().soundEffect = v;
				previewSound(previewSfx);
				persist();
			},
			generalRefreshers,
		);
		// the BGM bus: the night music, the day's ambience, the wave and dawn stingers and the heartbeat (music.ts);
		// there is no menu music
		sliderRow(
			SettingRow(list, "Bgm", 1, tr("BGM"), form("Night music, ambience and the heartbeat.")),
			"Bgm",
			valueW,
			() => cur().bgm,
			v => {
				cur().bgm = v;
				previewSound(previewBgm);
				persist();
			},
			generalRefreshers,
		);

		const ui = Section(page, "Interface", {
			x: 0,
			y: sectionHeight(AUDIO_LIST_H) + SECTION_GAP,
			w: SECTION_W,
			h: sectionHeight(INTERFACE_LIST_H),
			title: tr("Interface"),
		});
		const uiList = SettingsList(ui.frame, "List", LIST_X, listY, LIST_W, INTERFACE_LIST_H);
		// hud.ts (the console -- the day clock and the scoreboard's chip are in it --, the minimap, the E hint, the
		// messages) and the first run's coach read it: a mounted HUD is drawn again at the new size once the slider rests
		// (hud.ts `resizeDue`, UI-21). The key says the size it sets, 80% .. 120%, not where the slider is
		sliderRow(
			SettingRow(uiList, "UiSize", 0, tr("HUD size"), form("Console, minimap, hints and messages.")),
			"UiSize",
			valueW,
			() => cur().uiSize,
			v => {
				cur().uiSize = v;
				// the Touch tab's preview draws the compact console at this size: a page built earlier follows it
				refreshPreview?.();
				persist();
			},
			generalRefreshers,
			hudPct,
		);
		// the HUD's minimap (hudNav.ts reads `settings.minimap` on every frame, so it shows or hides at once, over a run).
		// The world map's side panel has the same switch, but on a phone that window opens by tapping the minimap -- one
		// that is hidden could never be shown again from there (owner, 2026-12-10)
		switchRow(
			SettingRow(uiList, "Minimap", 1, tr("Minimap"), form("Shows the town round you.")),
			"Minimap",
			() => cur().minimap,
			v => {
				cur().minimap = v;
				persist();
			},
			generalRefreshers,
		);
		defaultsRow(
			uiList,
			2,
			GENERAL_LABEL_W,
			"SFX 50%, BGM 50%, HUD 100%, minimap on.",
			"SFX and BGM go back to 50%, HUD size to 100% and the minimap to On.",
			(): void => {
				const d = defaultSettings();
				const c = cur();
				c.soundEffect = d.soundEffect;
				c.bgm = d.bgm;
				c.uiSize = d.uiSize;
				c.minimap = d.minimap;
				for (const fn of generalRefreshers) fn();
				refreshPreview?.();
				persist();
			},
		);
		return page;
	};

	const buildGraphics = (index: number): Frame => {
		const page = pageFrame(index);
		const form = (description: string): SettingRowOpts => ({
			labelW: GENERAL_LABEL_W,
			description: tr(description),
		});
		// the section's frame keeps the name "Display"; its title is the tab's
		const display = Section(page, "Display", {
			x: 0,
			y: 0,
			w: SECTION_W,
			h: sectionHeight(GRAPHICS_LIST_H),
			title: tr("Graphics"),
		});
		const list = SettingsList(display.frame, "List", LIST_X, listY, LIST_W, GRAPHICS_LIST_H);
		// the client's quality tier (client/view/quality.ts): Auto follows this device's frame time, High and Low are
		// fixed; Low draws a coarser night light and half the blood and debris (never what reads the game, LEG-03)
		const quality = SettingRow(list, "Graphics", 0, tr("Quality"), form("Low: simpler night, fewer particles."));
		const graphicsSeg: TabsHandle = Segmented(quality.value, "Graphics", {
			x: SETTING_CONTROL_X,
			y: (ROW_H - SWITCH_H) / 2,
			w: GRAPHICS_SEG_W * GRAPHICS_OPTIONS.size() + 6,
			h: SWITCH_H,
			items: GRAPHICS_OPTIONS.map(o => tr(o)),
			value: cur().graphics,
			zIndex: quality.value.ZIndex + 1,
			onChange: (i: number): void => {
				cur().graphics = i;
				persist();
			},
		});
		graphicsRefreshers.push(() => graphicsSeg.setActive(cur().graphics));
		// each switch is read where it is used, every frame (so it is on screen at once, over a run or on the lobby's
		// town): the Shadows by client/view/quality.ts -> the renderer and the flyover, Weather effects and Screen shake
		// by client/gameLoop.ts, Show FPS by client/ui/graphicsOptions.ts
		switchRow(
			SettingRow(list, "Shadows", 1, tr("Shadows"), form("Drop shadows under things.")),
			"Shadows",
			() => cur().shadows,
			v => {
				cur().shadows = v;
				persist();
			},
			graphicsRefreshers,
		);
		switchRow(
			SettingRow(list, "WeatherFx", 2, tr("Weather effects"), form("Rain streaks and puddles. Fog stays.")),
			"WeatherFx",
			() => cur().weatherFx,
			v => {
				cur().weatherFx = v;
				persist();
			},
			graphicsRefreshers,
		);
		switchRow(
			SettingRow(list, "Shake", 3, tr("Screen shake"), form("The camera kick of shots and blows.")),
			"Shake",
			() => cur().screenShake,
			v => {
				cur().screenShake = v;
				persist();
			},
			graphicsRefreshers,
		);
		// Reduce Motion is the player's Roblox setting, and the game honours it (skin.ts): the town behind the menus
		// stands still, the fades cut, and in a run the camera never shakes nor a struck tree or car (BEM-08). Shown as a
		// key -- information, never a control -- that follows it live
		const motion = SettingRow(
			list,
			"Motion",
			4,
			tr("Reduce motion"),
			form("Set in Roblox. Stills town and camera."),
		);
		const motionKey = ValueKey(motion.value, "Value", "", { x: SETTING_CONTROL_X, anchorX: 0, minW: VALUE_KEY_W });
		onLayoutChange(motionKey, () => setValueKey(motionKey, tr(reducedMotion() ? "On" : "Off")));
		switchRow(
			SettingRow(list, "ShowFps", 5, tr("Show FPS"), form("A small frame counter in the top bar.")),
			"ShowFps",
			() => cur().showFps,
			v => {
				cur().showFps = v;
				persist();
			},
			graphicsRefreshers,
		);
		defaultsRow(
			list,
			6,
			GENERAL_LABEL_W,
			"Auto quality, effects on, no counter.",
			"Graphics goes back to Auto, Shadows, Weather effects and Screen shake to On, and Show FPS to Off.",
			(): void => {
				const d = defaultSettings();
				const c = cur();
				c.graphics = d.graphics;
				c.shadows = d.shadows;
				c.weatherFx = d.weatherFx;
				c.screenShake = d.screenShake;
				c.showFps = d.showFps;
				for (const fn of graphicsRefreshers) fn();
				persist();
			},
		);
		return page;
	};

	const buildTouch = (index: number): Frame => {
		const page = Section(panel, `Page${index}`, {
			x: PAD,
			y: SECTION_Y,
			w: SECTION_W,
			h: PAGE_H,
			title: tr("Touch controls"),
		}).frame;
		const list = SettingsList(page, "List", LIST_X, listY, TOUCH_LIST_W, fullListH);
		const valueW = TOUCH_LIST_W - TOUCH_LABEL_W;
		const form = (description: string): SettingRowOpts => ({ labelW: TOUCH_LABEL_W, description: tr(description) });
		const slider = (
			name: string,
			order: number,
			label: string,
			description: string,
			get: () => number,
			set: (v: number) => void,
			show: (v: number) => string,
		): void =>
			sliderRow(
				SettingRow(list, name, order, tr(label), form(description)),
				name,
				valueW,
				get,
				(v: number): void => {
					set(v);
					applyTouch();
				},
				touchRefreshers,
				show,
			);
		// shared/engine/input.ts computeTouchLayout: sizes 75%..125%, heights -100%..+100% along the side's range: the key
		// says the number the layout uses (touchSizePercent / touchHeightPercent), not where the slider's handle is
		slider(
			"LeftSize",
			0,
			"Stick size",
			"How big the move stick is.",
			() => cur().leftSize,
			v => {
				cur().leftSize = v;
			},
			sizePct,
		);
		slider(
			"LeftPos",
			1,
			"Stick height",
			"Raise or lower it. 0% = default.",
			() => cur().leftPos,
			v => {
				cur().leftPos = v;
			},
			heightPct,
		);
		// the aim pad's size also sizes USE beside it and BAG and MENU in the corner
		slider(
			"RightSize",
			2,
			"Aim pad size",
			"Aim pad and its three buttons.",
			() => cur().rightSize,
			v => {
				cur().rightSize = v;
			},
			sizePct,
		);
		slider(
			"RightPos",
			3,
			"Aim pad height",
			"Raise or lower it. 0% = default.",
			() => cur().rightPos,
			v => {
				cur().rightPos = v;
			},
			heightPct,
		);
		switchRow(
			SettingRow(list, "Relative", 4, tr("Floating stick"), form("The stick opens under your thumb.")),
			"Relative",
			() => cur().leftRelative,
			v => {
				cur().leftRelative = v;
				applyTouch();
			},
			touchRefreshers,
		);
		switchRow(
			SettingRow(list, "Mirror", 5, tr("Left-handed"), form("Swaps the stick and the aim pad.")),
			"Mirror",
			() => cur().mirror,
			v => {
				cur().mirror = v;
				applyTouch();
			},
			touchRefreshers,
		);
		defaultsRow(
			list,
			6,
			TOUCH_LABEL_W,
			"All six back to how they came.",
			"Sizes back to 100%, heights to 0%, a floating stick, the aim pad on the right.",
			(): void => {
				const d = defaultSettings();
				const c = cur();
				c.leftSize = d.leftSize;
				c.leftPos = d.leftPos;
				c.leftRelative = d.leftRelative;
				c.rightSize = d.rightSize;
				c.rightPos = d.rightPos;
				c.mirror = d.mirror;
				for (const fn of touchRefreshers) fn();
				applyTouch();
			},
		);
		const previewX = LIST_X + TOUCH_LIST_W + space(4);
		// when these controls are there at all (client/ui/device.ts PreferredInput), and what the preview is: under it
		refreshPreview = buildPreview(
			ctx,
			tr,
			page,
			previewX,
			listY,
			SECTION_W - previewX - LIST_X,
			fullListH,
			tr("They show when you play by touch. The preview is this screen, with the controls where they will sit."),
		);
		return page;
	};

	const buildControls = (index: number): Frame => {
		const page = pageFrame(index);
		// the player's own device first: a phone player should not have to read the keyboard's keys to find theirs
		const lastInput = currentScheme();
		const keysX = DEVICE_W + SECTION_GAP;
		const keysW = SECTION_W - keysX;
		const keysListW = keysW - LIST_X * 2;
		const keys = Section(page, "Keys", {
			x: keysX,
			y: 0,
			w: keysW,
			h: PAGE_H,
			title: tr(SCHEMES[lastInput].title),
		});
		const lists: Array<Frame> = [];
		for (let i = 0; i < SCHEMES.size(); i++) {
			const scheme = SCHEMES[i];
			const list = SettingsList(keys.frame, `List${i}`, LIST_X, listY, keysListW, fullListH);
			for (let r = 0; r < scheme.rows.size(); r++) {
				const [chip, what] = scheme.rows[r];
				const row = SettingRow(list, `Row${r}`, r, tr(what), { labelW: KEYS_LABEL_W, rowH: KEY_ROW_H });
				ValueKey(row.value, "Key", chip, { minW: 180 });
			}
			lists.push(list.frame.Parent as Frame);
		}
		// which device's keys: three options that differ in more than a word, so a stacked radio group, each with the
		// line that says how that device plays -- and under it, that device's note ("Right click also interacts; ...")
		const deviceW = DEVICE_W - LIST_X * 2;
		const radioH = radioGroupHeight(SCHEMES.size());
		const device = Section(page, "Device", {
			x: 0,
			y: 0,
			w: DEVICE_W,
			h: sectionHeight(radioH + space(2) + DEVICE_NOTE_H),
			title: tr("Device"),
		});
		const bed = Groove(device.frame, "NoteBed", LIST_X, listY + radioH + space(2), deviceW, DEVICE_NOTE_H);
		const note = makeLabel(
			bed,
			"Note",
			"",
			space(3),
			space(2),
			deviceW - space(6),
			DEVICE_NOTE_H - space(4),
			TEXT.sm,
			THEME.mutedForeground,
			{ align: "left", valign: "top", zIndex: bed.ZIndex + 1 },
		);
		const show = (i: number): void => {
			for (let k = 0; k < lists.size(); k++) setVisible(lists[k], k === i);
			if (keys.title !== undefined) keys.title.Text = tr(SCHEMES[i].title);
			note.Text = tr(SCHEMES[i].note);
		};
		RadioGroup(device.frame, "Schemes", {
			x: LIST_X,
			y: listY,
			w: deviceW,
			options: SCHEMES.map((sc, i) => ({ label: tr(sc.title), description: tr(SCHEME_BLURBS[i] ?? "") })),
			value: lastInput,
			zIndex: device.frame.ZIndex + 1,
			onChange: show,
		});
		show(lastInput);
		return page;
	};

	const buildAbout = (index: number): Frame => {
		const page = pageFrame(index);
		// six rows about the game, and the way to the credits where there is one
		const rows = [SETTING_ROW_H, SETTING_ROW_H, SETTING_ROW_H, SETTING_ROW_H, SETTING_ROW_H, SETTING_ROW_H];
		if (onCredits !== undefined) rows.push(SETTING_ROW_H);
		const aboutListH = settingsListHeight(rows);
		const about = Section(page, "About", {
			x: 0,
			y: 0,
			w: SECTION_W,
			h: sectionHeight(aboutListH),
			title: tr("About"),
		});
		const list = SettingsList(about.frame, "List", LIST_X, listY, LIST_W, aboutListH);
		const valueW = LIST_W - 220;
		textRow(SettingRow(list, "Game", 0, tr("Game")), valueW, GAME_NAME);
		textRow(SettingRow(list, "Genre", 1, tr("Genre")), valueW, tr("Top-down zombie survival"));
		// CON-01: the original is credited by its name, never its studio (the owner's decision, 2026-09-23)
		textRow(SettingRow(list, "Inspired", 2, tr("Inspired by")), valueW, INSPIRED_BY);
		// MP-01 / MULTIPLAYER.md: co-op only, MAX_PLAYERS survivors per server
		textRow(
			SettingRow(list, "Mode", 3, tr("Mode")),
			valueW,
			`${tr("Co-op, up to")} ${MAX_PLAYERS} ${tr("survivors")}`,
		);
		textRow(SettingRow(list, "Developer", 4, tr("Developed by")), valueW, DEVELOPER);
		// which build this is, from one source (package.json -> shared/version.ts, `npm run stamp`; the CI stamps the
		// commit into the place it publishes), so a report says which build it was
		const build = GAME_BUILD === "dev" ? GAME_VERSION : `${GAME_VERSION} (${GAME_BUILD})`;
		textRow(SettingRow(list, "Version", 5, tr("Version")), valueW, build);
		const openCredits = onCredits;
		if (openCredits === undefined) return page;
		const credits = SettingRow(list, "Credits", 6, tr("Credits"));
		Button(credits.value, "OpenCredits", tr("Open credits"), {
			x: (valueW - 180) / 2,
			y: (SETTING_ROW_H - 30) / 2,
			w: 180,
			h: 30,
			size: "sm",
			variant: "secondary",
			zIndex: credits.value.ZIndex + 1,
			onClick: (): void => openCredits(),
		});
		return page;
	};

	const PAGES: Array<[string, (index: number) => Frame]> = [
		["General", buildGeneral],
		["Graphics", buildGraphics],
		["Touch controls", buildTouch],
		["Controls", buildControls],
		["About", buildAbout],
	];
	const pages = new Map<number, Frame>();
	const showPage = (index: number): void => {
		for (const [i, page] of pages) setVisible(page, i === index);
		if (!pages.has(index)) pages.set(index, PAGES[index][1](index));
	};

	const names = PAGES.map(([label]) => tr(label));
	const widths = names.map(n => tabWidth(n));
	let tabsW = 0;
	for (const wd of widths) tabsW += wd + space(3);
	const tabs = Tabs(panel, "Tabs", {
		x: PAD,
		y: tabsY,
		w: math.min(tabsW, SECTION_W),
		h: TAB_H,
		items: names,
		widths,
		value: 0,
		onChange: showPage,
	});
	showPage(0);

	// ---- the save plate (UI-21): fixed under every tab, so no page has to know about saving
	const bed = Groove(panel, "SaveBar", PAD, SECTION_Y + PAGE_H + FOOTER_GAP, SECTION_W, FOOTER_H);
	plateIcon = PixelIcon(
		bed,
		"Icon",
		"save",
		space(4) + SAVE_ICON / 2,
		FOOTER_H / 2,
		SAVE_ICON,
		THEME.mutedForeground,
		bed.ZIndex + 1,
	);
	const statusX = space(4) + SAVE_ICON + space(3);
	plateLabel = makeLabel(
		bed,
		"Status",
		tr(SAVE_LOOK.clean[0]),
		statusX,
		0,
		SECTION_W - statusX - SAVE_BTN_W - space(5),
		FOOTER_H,
		TEXT.base,
		THEME.mutedForeground,
		{ align: "left", zIndex: bed.ZIndex + 1 },
	);
	plateButton = Button(bed, "SaveSettings", tr("Save settings"), {
		x: SECTION_W - SAVE_BTN_W - space(2),
		y: (FOOTER_H - SAVE_BTN_H) / 2,
		w: SAVE_BTN_W,
		h: SAVE_BTN_H,
		size: "sm",
		variant: "default",
		zIndex: bed.ZIndex + 1,
		onClick: (): void => commit(true),
	});
	setButtonEnabled(plateButton, false);
	plateText = tr(SAVE_LOOK.clean[0]);
	plateIconColor = THEME.mutedForeground;
	plateTextColor = THEME.mutedForeground;
	plateButtonOn = false;
	autoFocus(tabs.triggers[0]);

	return (): void => {
		closed = true;
		for (const h of handles) h.disconnect();
		handles.clear();
		for (const sw of switches) sw.disconnect();
		switches.clear();
		// whatever is still unreported goes out with the window closing: the answer is nobody's to read
		requestSave("menu");
		root.Destroy();
	};
}

// ---------------------------------------------------------------- touch-control preview

/** one control of the preview: its dot, and where it is (screen px of the real layout) */
interface PreviewDot {
	frame: Frame;
	pick: (L: TouchLayout) => TouchButton;
}

/**
 * A scale model of the player's own screen with the controls where they will actually be. It draws the bootstrap's
 * own touch layout (`getTouchLayout`, the REAL viewport and top bar) shrunk, so it is the same geometry the thumbs
 * will meet — including the device's shape and the Roblox bar — and not a drawing that has to be kept in sync. The HUD's
 * compact console is drawn where hudConsole.ts puts it between the thumbs, at the HUD size of the General tab.
 *
 * It is also the only way a player on a PC (or the author on a monitor) can set up the phone layout at all.
 *
 * Built once: a slider dragged or a switch flipped only moves and resizes its frames (no Instance is created).
 */
function buildPreview(
	ctx: GameContext,
	tr: Tr,
	parent: Frame,
	x: number,
	y: number,
	boxW: number,
	boxH: number,
	note: string,
): () => void {
	const captionH = 20;
	/** the note under the caption (3-4 lines of TEXT.xs down to a phone) */
	const noteH = 62;
	// the controls' own screen: the device safe area the HUD draws in (the whole screen when there is no cut-out)
	const own = getTouchLayout();
	const aspect = math.max(own.viewH, 1) / math.max(own.viewW, 1);
	const h = math.min(boxW * aspect, boxH - captionH - space(1) - noteH - space(2));
	const w = h / aspect;
	const px = x + (boxW - w) / 2;
	const screen = makeSurface(parent, "Preview", px, y, w, h, "well", { clips: true, zIndex: parent.ZIndex + 1 });
	makeLabel(
		parent,
		"PreviewCaption",
		`${tr("Your screen")} · ${math.floor(ctx.viewW)} x ${math.floor(ctx.viewH)}`,
		x,
		y + h + space(1),
		boxW,
		captionH,
		TEXT.xs,
		THEME.foreground,
		{ zIndex: parent.ZIndex + 1 },
	);
	makeLabel(parent, "PreviewNote", note, x, y + h + captionH + space(3), boxW, noteH, TEXT.xs, THEME.foreground, {
		align: "left",
		valign: "top",
		zIndex: parent.ZIndex + 1,
	});

	const dot = (name: string, color: Color3, zIndex: number): Frame =>
		makeFrame(screen, name, 0, 0, 1, 1, color, {
			radius: RADIUS.full,
			zIndex: screen.ZIndex + zIndex,
			transparency: 0.25,
		});
	// the stick's knob sits on its base: both are drawn at the stick's home, one radius each
	const dots: Array<PreviewDot> = [
		{
			frame: dot("Stick", THEME.foreground, 1),
			pick: L => ({ x: L.move.homeX, y: L.move.homeY, r: L.move.baseR }),
		},
		{
			frame: dot("StickKnob", SURFACE.frame, 2),
			pick: L => ({ x: L.move.homeX, y: L.move.homeY, r: L.move.knobR }),
		},
		{ frame: dot("Aim", THEME.destructive, 1), pick: L => ({ x: L.aim.homeX, y: L.aim.homeY, r: L.aim.baseR }) },
		{ frame: dot("Use", THEME.primary, 3), pick: L => L.use },
		{ frame: dot("Bag", THEME.secondary, 3), pick: L => L.bag },
		{ frame: dot("Menu", THEME.secondary, 3), pick: L => L.pause },
	];
	// the HUD's compact console on touch, so the player can see nothing is covered
	const deck = makeFrame(screen, "Console", 0, 0, 1, 1, SURFACE.section, {
		radius: RADIUS.sm,
		zIndex: screen.ZIndex + 1,
		transparency: 0.25,
	});

	const draw = (): void => {
		const st = ctx.save.settings;
		// THE layout the bootstrap hit-tests with and the HUD draws (applyTouch refreshed it from the save a moment
		// ago), Roblox top bar included: a layout computed here without the bar put BAG and MENU under it on a phone,
		// and on a short one the aim pad, USE and RELOAD a few pixels off too
		const L: TouchLayout = getTouchLayout();
		const f = w / math.max(L.viewW, 1);
		for (const d of dots) {
			const b = d.pick(L);
			const size = math.max(b.r * 2 * f, 4);
			d.frame.Position = UDim2.fromScale((b.x * f - size / 2) / w, (b.y * f - size / 2) / h);
			d.frame.Size = UDim2.fromScale(size / w, size / h);
		}
		// hud.ts: the HUD size setting is 80% .. 120% of the HUD
		const k = 0.8 + 0.4 * math.clamp(st.uiSize, 0, 1);
		const c = placeTouchConsole(L, COMPACT_LAYOUT, k);
		deck.Position = UDim2.fromScale((c.x * f) / w, (c.y * f) / h);
		deck.Size = UDim2.fromScale((c.w * f) / w, (c.h * f) / h);
	};
	// the geometry can predate the save being edited (a save loaded after its last refresh): bring it up to date once
	refreshTouchLayout();
	draw();
	return draw;
}
