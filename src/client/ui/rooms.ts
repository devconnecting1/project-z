/*
 * The lobby's ROOMS window (docs/ROOMS.md, docs/DESIGN_RULES.md UI-18, UI-07, UI-12): a group gathers, a clock runs, and at
 * zero everyone travels together to a new town. One window, two pages that switch by visibility (the Bag's rule), so the
 * window never changes size and going back and forth creates nothing:
 *
 *   BROWSE                                              WAITING ROOM
 *   ┌ Open rooms ────────────┐ ┌ Create a room ──────┐  ┌ In this room ───── 3 / 8 ┐ ┌ Starts in ───────┐
 *   │ Host      Type  Players  Starts in │ │ Who can join [Public|Friends|Private] │  │ Survivor      Role │ │       1:24       │
 *   │ Ana       Pub   2 / 8     1:24   │ │ Room size    [1 2 3 4 5 6 7 8]        │  │ Ana        Host·You │ │ Everyone travels │
 *   │ ...                      │ │ Starts in    [30 s 1 min 90 s 2 min 5 min] │  │ Bruno           │ │ Room code K7MQ2X │
 *   └────────────────────────┘ │ [ Create room ]       │  └──────────────────┘ │ [ Start now ]    │
 *   3 rooms open [Refresh][Join]  [ code field ][Join code]  [ Kick ]            [ Leave room ]
 *   ┌ the status line: what the server answered, in words ────────────────────────────────────────────┐
 *
 * What the window does and does not own (MP-00): the SERVER decides who the host is, who may join, the members, the clock
 * and the trip. This window asks (client/net/roomsClient.ts) and shows what came back:
 *   - a list of rooms is a data table of UI-12 (select a row, then Join; no per-row buttons); a member list is one too, and
 *     Kick acts on the selected member, after a question (UI-12: a destructive action asks first);
 *   - Start now and Kick are the HOST's: for anybody else they are not on the screen; Start now with fewer than two in asks
 *     first; the host leaving closes the room, and says so before it does it;
 *   - the clock counts down from the server's last `left` (the client's `countdown`, re-synced by every `room` message); the
 *     label is rewritten once a second and never builds anything while it ticks;
 *   - the room code is shown only when the server sent one (friends and private rooms), and a typed code that is not one is
 *     refused on the spot, never sent;
 *   - every refusal, every reason a room ended for me and every way the trip can fail has its own words (`refusalText`,
 *     `leftText`, `tripText`), on the status line, and as a toast when the window is closed;
 *   - closing the window does not leave the room (the plate says "In a room"); nothing here pauses the world (UI-06).
 *
 * No text outline (UI-04), colours only from the theme (UI-01), texts through lang.ts (UI-03: no text is ever upper- or
 * lower-cased in code, so a typed code is shown as typed and sent as `cleanRoomCode` returns it).
 */
import {
	PLAYERS_LOBBY_ATTRIBUTE,
	PLAYERS_PRIVATE_ATTRIBUTE,
	PLAYERS_PUBLIC_ATTRIBUTE,
	PLAYERS_TOTAL_ATTRIBUTE,
	PlayerTotals,
} from "shared/net/playerCount";
import { GameContext } from "shared/game/context";
import { langGet } from "shared/data/lang";
import { TripFailure } from "shared/match/matchWire";
import {
	ROOM_CODE_LEN,
	ROOM_KINDS,
	ROOM_MAX,
	ROOM_MAX_SAFE,
	ROOM_MIN,
	ROOM_WAITS,
	ROOM_WAIT_LONG_S,
	ROOM_WAIT_S,
	RoomKind,
	RoomLeft,
	RoomListing,
	RoomMember,
	RoomRefusal,
	cleanRoomCode,
} from "shared/rooms/roomWire";
import { RoomsChange, RoomsClient, RoomsTrip, roomsClient, startRoomsClient } from "../net/roomsClient";
import { popup, toast } from "./popup";
import { confirmAction } from "./numberField";
import { SURFACE, TEXT, THEME, TRANSPARENCY, fontOf, roleFont, space } from "./theme";
import { Table, TableCell, TableHandle, TABLE_GAP, TABLE_PAD } from "./table";
import {
	Button,
	Segmented,
	TabsHandle,
	autoFocus,
	makeFrame,
	makeLabel,
	makeScreen,
	makeSurface,
	scaleText,
	setButtonEnabled,
	setSurface,
	setVisible,
} from "./widgets";
import * as Kit from "./window";

// ---------------------------------------------------------------- the words

/** what the window says for each refusal of the server (a lang.ts entry each) */
export function refusalText(why: RoomRefusal): string {
	if (why === "rate") return "Too many requests. Try again in a moment";
	if (why === "busy") return "Something is still under way. Try again in a moment";
	if (why === "inRoom") return "You are already in a room";
	if (why === "notInRoom") return "You are not in a room";
	if (why === "notHost") return "Only the host can do that";
	if (why === "full") return "That room is full";
	if (why === "closed") return "That room is closed";
	if (why === "code") return "No room has that code";
	if (why === "kicked") return "The host removed you from that room";
	if (why === "friends") return "That room is for its host's friends only";
	if (why === "loading") return "Your progress is still loading";
	if (why === "studio") return "Rooms work in the published game, not in Studio";
	if (why === "unavailable") return "Rooms are unavailable right now";
	if (why === "danger") {
		return "Your survivor is still in danger where you left the city. Get clear of the zombies first, or wait a little";
	}
	return "Go back to the lobby first.";
}

/** why a room ended for me without my asking */
export function leftText(why: RoomLeft): string {
	if (why === "closed") return "The room was closed.";
	if (why === "kicked") return "The host removed you from the room.";
	if (why === "started") return "Your group has left for the match.";
	if (why === "ended") return "The match is over and the room has closed.";
	if (why === "hostLeft") return "The host left, so the room closed.";
	return "The room timed out and closed.";
}

/** where the trip stands, and why it failed */
export function tripText(s: RoomsTrip, why: TripFailure | undefined): string {
	if (s === "going") return "Teleporting...";
	if (s === "retry") return "The teleport stumbled. Trying again...";
	if (why === "reserve") return "No match server could be opened right now. You are still here.";
	if (why === "full" || why === "denied") return "Roblox refused the teleport. You are still here.";
	if (why === "flooded") return "Too many teleports right now. You are still here: try again soon.";
	if (why === "timeout") return "The match server did not answer in time. You are still here.";
	if (why === "cancelled") return "The teleport was called off. You are still here.";
	return "The teleport did not go through. You are still here.";
}

/** the word for a kind of room */
export function kindWord(kind: RoomKind): string {
	if (kind === "public") return "Public";
	if (kind === "friends") return "Friends";
	return "Private";
}

/** the line under the create form: who will find the room */
export function kindHint(kind: RoomKind): string {
	if (kind === "public") return "Listed for everyone. Anyone can join until the clock runs out.";
	if (kind === "friends") return "Listed for your Roblox friends. Anyone else needs the code.";
	return "Not listed. Only people with the code can join.";
}

/** the room's caption under the clock: what is going on, in the server's state */
export function stateText(state: string, askSolo: boolean): string {
	if (askSolo) return "Only you are here. Starting solo when this runs out.";
	if (state === "starting") return "Getting the town ready...";
	if (state === "started") return "Everyone is leaving for the match.";
	if (state === "ended") return "This room has ended.";
	return "Everyone travels together when the clock runs out.";
}

/** the caption while the whole room travels: where the trip stands (a failed one says the reason on the status line) */
export function tripCaption(s: RoomsTrip): string {
	if (s === "going") return "Teleporting...";
	if (s === "retry") return "The teleport stumbled. Trying again...";
	return "The match could not start.";
}

/** m:ss for a number of seconds, rounded UP (0:01 is the last second on the clock) */
export function clockText(seconds: number): string {
	const whole = math.max(0, math.ceil(seconds));
	const s = whole % 60;
	return `${math.floor(whole / 60)}:${s < 10 ? "0" : ""}${s}`;
}

/** a wait choice as the button says it: the clock it starts from ("0:30", "5:00"), four characters, no unit to translate */
export function waitLabel(seconds: number): string {
	return clockText(seconds);
}

/**
 * MP-30: the whole game's players, from the attributes this lobby's server writes (server/match/playerCount.ts), or
 * undefined before its first count and where nobody counts them
 */
export function globalPlayers(): PlayerTotals | undefined {
	const ws = game.GetService("Workspace");
	const total = ws.GetAttribute(PLAYERS_TOTAL_ATTRIBUTE);
	const lobby = ws.GetAttribute(PLAYERS_LOBBY_ATTRIBUTE);
	const pub = ws.GetAttribute(PLAYERS_PUBLIC_ATTRIBUTE);
	const priv = ws.GetAttribute(PLAYERS_PRIVATE_ATTRIBUTE);
	if (!typeIs(total, "number") || !typeIs(lobby, "number") || !typeIs(pub, "number") || !typeIs(priv, "number")) {
		return undefined;
	}
	return { total, lobby, public: pub, private: priv };
}

/** what the lobby's plate says under "Rooms": only when there is news (I am in a room) */
export function roomsNote(lang: number): string {
	return roomsClient().inRoom() ? langGet("In a room", lang) : "";
}

/**
 * How many survivors the public lobby holds (the owner, 2026-12-10): a ROOM holds at most ROOM_MAX (4), the lobby that
 * hosts the rooms' list up to this many. Defined here until shared/rooms/roomWire.ts carries it.
 */
export const LOBBY_MAX = 32;

/**
 * The lobby's seats as Roblox holds them: the place's Max Players (Creator Hub, Places, Server Size), which the client
 * reads off Players; LOBBY_MAX only where that is not set (a test, a tool). Never a town's MAX_PLAYERS bodies: that is
 * how the lobby once said "1 / 6" (the owner, 2026-12-21).
 */
export function lobbyCapacity(): number {
	const cap = game.GetService("Players").MaxPlayers;
	return typeIs(cap, "number") && cap > 0 ? cap : LOBBY_MAX;
}

// ---------------------------------------------------------------- layout (1120 x 630 design units)

const WIN_W = 800;
const PAD = 24;
const GAP = 12;
const LEFT_W = 468;
const RIGHT_X = PAD + LEFT_W + GAP;
const RIGHT_W = WIN_W - PAD - RIGHT_X;
const ROW_H = 30;
/** a cell's text inset from its edges: tighter than the kit's, so a header like "Players" is whole on a phone */
const CELL_PAD = 6;
const HEADER_H = 26;
/**
 * The table holds eight rows: a full room's members (ROOM_MAX, 4 since 2026-12-18) with room to spare, and seven rooms
 * of the list at a glance (its eighth row is the game's players, LIST_H). Its height is the page's: the Create column
 * beside it is laid out to it.
 */
const ROWS_SHOWN = math.max(8, ROOM_MAX);
const TABLE_H = TABLE_PAD * 2 + HEADER_H + TABLE_GAP + ROWS_SHOWN * ROW_H + (ROWS_SHOWN - 1) * TABLE_GAP;
const SECTION_H = Kit.sectionHeight(TABLE_H);
/**
 * MP-30: the list of open rooms gives its last row to the whole game's players ("Lobbies 40 · Public rooms 70 · Private
 * 18"), a line as wide as the list; the section, and so the page and the Create column, keep their height.
 */
const LIST_H = TABLE_H - ROW_H - TABLE_GAP;
const FOOT_H = 44;
const PAGE_H = SECTION_H + GAP + FOOT_H;
const STATUS_H = 40;
/** inside a section: where its controls start, and how wide they are */
const CX = 16;
const CW = RIGHT_W - CX * 2;
const FIELD_W = 160;
/** the width of the muted note on a section's title line ("Rooms from every server") */
const EVERY_W = 230;
const JOIN_CODE_W = RIGHT_W - FIELD_W - space(2);
const REFRESH_W = 120;
const JOIN_W = 130;
const KICK_W = 160;
/** the window's height: its header, the page, the status line and the margin */
const WIN_H = 71 + PAGE_H + GAP + STATUS_H + PAD;

const BOLD = fontOf("sans", Enum.FontWeight.Bold);
const WAIT_CHOICES: Array<number> = [];
for (const w of ROOM_WAITS) WAIT_CHOICES.push(w);
WAIT_CHOICES.push(ROOM_WAIT_LONG_S);

// ---------------------------------------------------------------- the window

export interface RoomsWindow {
	readonly close: () => void;
	/** the page showing: the list of rooms, or the room I am in */
	readonly page: () => "browse" | "waiting";
	/** the two tables (for the tests: the rows shown, the selection) */
	readonly rooms: TableHandle<RoomListing>;
	readonly members: TableHandle<RoomMember>;
}

interface Say {
	text: string;
	bad: boolean;
}

let current: RoomsWindow | undefined;

/** the Rooms window over the lobby; opening it again hands back the one that is open */
export function showRooms(ctx: GameContext): RoomsWindow {
	if (current !== undefined) return current;
	const client: RoomsClient = roomsClient();
	const lang = ctx.save.settings.langType;
	const tr = (k: string): string => langGet(k, lang);
	// below the popups (300) and the questions (310) it opens, over the lobby's menu, which stays open behind it
	const screen = makeScreen(ctx.uiLayer, "Rooms", {
		color: THEME.background,
		transparency: TRANSPARENCY.overlay,
		zIndex: 295,
	});
	const { root, body } = screen;
	let closed = false;
	let unsubscribe: (() => void) | undefined;
	let beat: RBXScriptConnection | undefined;
	const close = (): void => {
		if (closed) return;
		closed = true;
		beat?.Disconnect();
		unsubscribe?.();
		current = undefined;
		root.Destroy();
	};
	// a full-screen page (UI-07, the owner 2026-12-21): its layout in a centred column, the page edge to edge
	const win = Kit.FullScreenWindow(screen, "Window", {
		w: WIN_W,
		h: WIN_H,
		title: tr("Rooms"),
		onClose: close,
	});
	const y0 = win.contentY;
	const z = win.frame.ZIndex + 1;
	const browse = makeFrame(win.frame, "Browse", 0, y0, WIN_W, PAGE_H, THEME.background, {
		transparency: 1,
		zIndex: z,
	});
	const waiting = makeFrame(win.frame, "Waiting", 0, y0, WIN_W, PAGE_H, THEME.background, {
		transparency: 1,
		zIndex: z,
	});

	// ---- the status line, under both pages: what happened, in words; a red edge when it is bad (never red TEXT on the body)
	const statusPlate = makeSurface(
		win.frame,
		"StatusPlate",
		PAD,
		y0 + PAGE_H + GAP,
		WIN_W - PAD * 2,
		STATUS_H,
		"well",
		{
			fill: SURFACE.well,
			border: THEME.input,
			zIndex: z,
		},
	);
	const statusLabel = makeLabel(
		statusPlate,
		"Status",
		"",
		space(3),
		0,
		WIN_W - PAD * 2 - space(6),
		STATUS_H,
		TEXT.sm,
		THEME.foreground,
		{ align: "left", zIndex: z + 1 },
	);
	let statusBad = false;
	/** what the last server message said, until the next thing the survivor does */
	let said: Say | undefined;

	const setText = (label: TextLabel | TextButton, text: string): void => {
		if (label.Text !== text) label.Text = text;
	};
	// assigned below, once the pieces they touch exist (the callbacks only run after that)
	let render = (): void => {};
	let renderCreate = (): void => {};
	let buttonsBrowse = (): void => {};
	let buttonsWaiting = (): void => {};
	let ask: (send: () => boolean) => void = () => {};
	let say: (s: Say | undefined) => void = () => {};
	let askStart = (): void => {};
	let askLeave = (): void => {};
	let askKick = (): void => {};

	// ================================================================ BROWSE
	const listSection = Kit.Section(browse, "OpenRooms", {
		x: PAD,
		y: 0,
		w: LEFT_W,
		h: SECTION_H,
		title: tr("Open rooms"),
		titleW: LEFT_W - space(10) - EVERY_W,
		zIndex: z,
	});
	// the list is GLOBAL: the open public rooms of every lobby server, not only this one's (the server answers `list`; this
	// window shows what it says and assumes nothing about where a room is)
	makeLabel(
		listSection.frame,
		"EveryServer",
		tr("Rooms from every server"),
		LEFT_W - space(5) - EVERY_W,
		Kit.SECTION_TITLE_MID - 12,
		EVERY_W,
		24,
		TEXT.sm,
		SURFACE.cellCaption,
		{ align: "right", zIndex: listSection.frame.ZIndex + 1 },
	);
	const cell = (r: RoomListing, column: string, out: TableCell): void => {
		if (column === "host") {
			out.text = r.hostName;
		} else if (column === "type") {
			out.text = tr(kindWord(r.kind));
		} else if (column === "players") {
			out.text = `${r.n} / ${r.max}`;
			out.color = r.n >= r.max ? THEME.mutedForeground : THEME.foreground;
		} else {
			out.text = clockText(client.listedLeft(r));
		}
	};
	const roomsTable = Table<RoomListing>(listSection.frame, "RoomsTable", {
		x: 16,
		y: listSection.contentY,
		w: LEFT_W - 32,
		h: LIST_H,
		rowH: ROW_H,
		headerH: HEADER_H,
		textSize: TEXT.base,
		cellPad: CELL_PAD,
		selectable: true,
		columns: [
			{ key: "host", header: tr("Host"), flex: 1, raw: true },
			{ key: "type", header: tr("Type"), width: 88 },
			{ key: "players", header: tr("Players"), width: 92, numeric: true },
			{ key: "wait", header: tr("Starts"), width: 100, numeric: true },
		],
		keyOf: r => r.id,
		cell,
		onSelect: () => buttonsBrowse(),
		empty: tr("Looking for rooms..."),
		zIndex: listSection.frame.ZIndex + 1,
	});
	// MP-30: where the game's players are, under the list (empty until this lobby's server has added them up)
	const playersSplit = makeLabel(
		listSection.frame,
		"PlayersSplit",
		"",
		16,
		listSection.contentY + LIST_H + TABLE_GAP,
		LEFT_W - 32,
		ROW_H,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "left", zIndex: listSection.frame.ZIndex + 1 },
	);
	playersSplit.AutoLocalize = false;
	const footY = SECTION_H + GAP;
	const roomCount = makeLabel(
		browse,
		"RoomCount",
		"",
		PAD,
		footY,
		LEFT_W - JOIN_W - REFRESH_W - space(4),
		FOOT_H / 2,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "left", zIndex: z },
	);
	// the lobby's own headcount: the players on THIS server, out of what a lobby holds
	const lobbyCount = makeLabel(
		browse,
		"LobbyCount",
		"",
		PAD,
		footY + FOOT_H / 2,
		LEFT_W - JOIN_W - REFRESH_W - space(4),
		FOOT_H / 2,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "left", zIndex: z },
	);
	lobbyCount.AutoLocalize = false;
	const refreshButton = Button(browse, "Refresh", tr("Refresh"), {
		x: PAD + LEFT_W - JOIN_W - space(2) - REFRESH_W,
		y: footY,
		w: REFRESH_W,
		h: FOOT_H,
		variant: "secondary",
		zIndex: z,
		onClick: () => ask(() => client.requestList()),
	});
	const joinButton = Button(browse, "Join", tr("Join"), {
		x: PAD + LEFT_W - JOIN_W,
		y: footY,
		w: JOIN_W,
		h: FOOT_H,
		variant: "default",
		zIndex: z,
		onClick: () => {
			const r = roomsTable.selectedItem();
			if (r !== undefined) ask(() => client.join(r.id));
		},
	});

	// ---- create a room: who may join, how many seats, how long the clock runs
	const createSection = Kit.Section(browse, "Create", {
		x: RIGHT_X,
		y: 0,
		w: RIGHT_W,
		h: SECTION_H,
		title: tr("Create a room"),
		zIndex: z,
	});
	const sizes: Array<number> = [];
	for (let n = ROOM_MIN; n <= ROOM_MAX_SAFE; n++) sizes.push(n);
	let kindIndex = 0;
	let sizeIndex = sizes.size() - 1;
	let waitIndex = WAIT_CHOICES.indexOf(ROOM_WAIT_S);
	const groupY = (g: number): number => Kit.SECTION_CONTENT_Y + g * 62;
	const caption = (g: number, text: string): void => {
		makeLabel(createSection.frame, `Label${g}`, text, CX, groupY(g), CW, 18, TEXT.sm, THEME.foreground, {
			font: BOLD,
			align: "left",
			zIndex: createSection.frame.ZIndex + 1,
		});
	};
	caption(0, tr("Who can join"));
	caption(1, tr("Room size"));
	caption(2, tr("Starts in"));
	let waitBar: TabsHandle | undefined;
	let kindHintLabel: TextLabel | undefined;
	const kindWords: Array<string> = [];
	for (const k of ROOM_KINDS) kindWords.push(tr(kindWord(k)));
	Segmented(createSection.frame, "CreateKind", {
		x: CX,
		y: groupY(0) + 20,
		w: CW,
		h: 32,
		items: kindWords,
		value: kindIndex,
		textSize: TEXT.sm,
		zIndex: createSection.frame.ZIndex + 1,
		onChange: i => {
			kindIndex = i;
			renderCreate();
		},
	});
	const sizeWords: Array<string> = [];
	for (const n of sizes) sizeWords.push(tostring(n));
	Segmented(createSection.frame, "CreateSize", {
		x: CX,
		y: groupY(1) + 20,
		w: CW,
		h: 32,
		items: sizeWords,
		value: sizeIndex,
		textSize: TEXT.sm,
		zIndex: createSection.frame.ZIndex + 1,
		onChange: i => {
			sizeIndex = i;
		},
	});
	const waitWords: Array<string> = [];
	for (const w of WAIT_CHOICES) waitWords.push(waitLabel(w));
	waitBar = Segmented(createSection.frame, "CreateWait", {
		x: CX,
		y: groupY(2) + 20,
		w: CW,
		h: 32,
		items: waitWords,
		value: waitIndex,
		textSize: TEXT.sm,
		zIndex: createSection.frame.ZIndex + 1,
		onChange: i => {
			waitIndex = i;
		},
	});
	kindHintLabel = makeLabel(
		createSection.frame,
		"KindHint",
		tr(kindHint("public")),
		CX,
		groupY(3),
		CW,
		60,
		TEXT.xs,
		SURFACE.cellCaption,
		{ align: "left", valign: "top", zIndex: createSection.frame.ZIndex + 1 },
	);
	const createButton = Button(createSection.frame, "CreateRoom", tr("Create room"), {
		x: CX,
		y: SECTION_H - 16 - 40,
		w: CW,
		h: 40,
		variant: "default",
		zIndex: createSection.frame.ZIndex + 1,
		onClick: () => {
			const kind = ROOM_KINDS[kindIndex];
			ask(() => client.create(kind, sizes[sizeIndex], WAIT_CHOICES[waitIndex]));
		},
	});

	// ---- join by code: a field of ROOM_CODE_LEN letters and numbers, checked here before anything is sent
	const codeWell = makeSurface(browse, "CodeField", RIGHT_X, footY, FIELD_W, FOOT_H, "well", {
		fill: SURFACE.well,
		border: THEME.input,
		zIndex: z,
	});
	const codeBox = new Instance("TextBox");
	codeBox.Name = "Box";
	codeBox.Size = UDim2.fromScale(1, 1);
	codeBox.BackgroundTransparency = 1;
	codeBox.BackgroundColor3 = THEME.background;
	codeBox.BorderSizePixel = 0;
	codeBox.ClearTextOnFocus = false;
	codeBox.Text = "";
	codeBox.PlaceholderText = tr("Room code");
	codeBox.PlaceholderColor3 = THEME.mutedForeground;
	codeBox.TextColor3 = THEME.foreground;
	codeBox.FontFace = roleFont("numeric");
	codeBox.TextXAlignment = Enum.TextXAlignment.Left;
	codeBox.ZIndex = codeWell.ZIndex + 1;
	scaleText(codeBox, TEXT.base);
	const codePad = new Instance("UIPadding");
	codePad.PaddingLeft = new UDim(space(3) / FIELD_W, 0);
	codePad.PaddingRight = new UDim(space(3) / FIELD_W, 0);
	codePad.PaddingTop = new UDim(0.2, 0);
	codePad.PaddingBottom = new UDim(0.2, 0);
	codePad.Parent = codeBox;
	codeBox.Parent = codeWell;
	let codeFocused = false;
	let codeBad = false;
	const paintCode = (): void => {
		const border = codeBad ? THEME.destructive : codeFocused ? THEME.ring : THEME.input;
		setSurface(codeWell, "well", { fill: SURFACE.well, border });
	};
	const submitCode = (): void => {
		const typed = codeBox.Text;
		if (cleanRoomCode(typed) === undefined) {
			// never sent: a code is ROOM_CODE_LEN letters and numbers
			codeBad = true;
			paintCode();
			say({ text: tr("That is not a room code: it has 6 letters and numbers."), bad: true });
			return;
		}
		ask(() => client.joinCode(typed));
	};
	codeBox.GetPropertyChangedSignal("Text").Connect(() => {
		// letters and numbers only, no more than a code holds; the case is left as it was typed (UI-03)
		const [clean] = codeBox.Text.gsub("[^%w]", "");
		const cut = clean.sub(1, ROOM_CODE_LEN);
		if (cut !== codeBox.Text) {
			codeBox.Text = cut;
			return;
		}
		if (codeBad) {
			codeBad = false;
			paintCode();
		}
	});
	codeBox.Focused.Connect(() => {
		codeFocused = true;
		paintCode();
	});
	codeBox.FocusLost.Connect(enter => {
		codeFocused = false;
		paintCode();
		if (enter && codeBox.Text !== "") submitCode();
	});
	const codeButton = Button(browse, "JoinCode", tr("Join code"), {
		x: RIGHT_X + FIELD_W + space(2),
		y: footY,
		w: JOIN_CODE_W,
		h: FOOT_H,
		variant: "secondary",
		zIndex: z,
		onClick: submitCode,
	});

	// ================================================================ WAITING ROOM
	const membersSection = Kit.Section(waiting, "InRoom", {
		x: PAD,
		y: 0,
		w: LEFT_W,
		h: SECTION_H,
		title: tr("In this room"),
		titleW: LEFT_W - space(10) - 100,
		zIndex: z,
	});
	const headCount = makeLabel(
		membersSection.frame,
		"Headcount",
		"",
		LEFT_W - space(5) - 100,
		Kit.SECTION_TITLE_MID - 16,
		100,
		32,
		TEXT.xl2,
		THEME.foreground,
		{ font: roleFont("numeric"), align: "right", zIndex: membersSection.frame.ZIndex + 1 },
	);
	headCount.AutoLocalize = false;
	const memberCell = (m: RoomMember, column: string, out: TableCell): void => {
		if (column === "name") {
			out.text = m.name;
			return;
		}
		out.text = m.host && m.you ? `${tr("Host")} · ${tr("You")}` : m.host ? tr("Host") : m.you ? tr("You") : "";
	};
	const membersTable = Table<RoomMember>(membersSection.frame, "Members", {
		x: 16,
		y: membersSection.contentY,
		w: LEFT_W - 32,
		h: TABLE_H,
		rowH: ROW_H,
		headerH: HEADER_H,
		textSize: TEXT.base,
		cellPad: CELL_PAD,
		selectable: true,
		columns: [
			{ key: "name", header: tr("Survivor"), flex: 1, raw: true },
			{ key: "role", header: tr("Role"), width: 150 },
		],
		keyOf: m => tostring(m.slot),
		cell: memberCell,
		onSelect: () => buttonsWaiting(),
		empty: "",
		zIndex: membersSection.frame.ZIndex + 1,
	});
	const kickHint = makeLabel(
		waiting,
		"KickHint",
		tr("Select a survivor to remove them."),
		PAD,
		footY,
		LEFT_W - KICK_W - space(2),
		FOOT_H,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "left", zIndex: z },
	);
	const kickButton = Button(waiting, "Kick", tr("Kick"), {
		x: PAD + LEFT_W - KICK_W,
		y: footY,
		w: KICK_W,
		h: FOOT_H,
		variant: "destructive",
		zIndex: z,
		onClick: () => askKick(),
	});

	const clockSection = Kit.Section(waiting, "Clock", {
		x: RIGHT_X,
		y: 0,
		w: RIGHT_W,
		h: SECTION_H,
		title: tr("Starts in"),
		zIndex: z,
	});
	const cz = clockSection.frame.ZIndex + 1;
	const countdown = makeLabel(clockSection.frame, "Countdown", "0:00", CX, 52, CW, 64, TEXT.xl6, THEME.foreground, {
		font: roleFont("numeric"),
		zIndex: cz,
	});
	countdown.AutoLocalize = false;
	const stateLabel = makeLabel(clockSection.frame, "Caption", "", CX, 120, CW, 52, TEXT.sm, SURFACE.cellCaption, {
		valign: "top",
		zIndex: cz,
	});
	const codeShow = makeSurface(clockSection.frame, "CodeShow", CX, 174, CW, 36, "well", {
		fill: SURFACE.well,
		border: THEME.input,
		zIndex: cz,
	});
	const codeValue = makeLabel(codeShow, "CodeValue", "", 0, 0, CW, 36, TEXT.xl2, THEME.foreground, {
		font: roleFont("numeric"),
		zIndex: cz + 1,
	});
	// a code the server made is not text to translate
	codeValue.AutoLocalize = false;
	const codeHintLabel = makeLabel(
		clockSection.frame,
		"CodeHint",
		tr("Share this code to invite friends."),
		CX,
		212,
		CW,
		40,
		TEXT.xs,
		SURFACE.cellCaption,
		{ zIndex: cz },
	);
	// where everyone appears when the match opens (one muted line)
	makeLabel(
		clockSection.frame,
		"SpawnNote",
		tr("Everyone starts at the same spot."),
		CX,
		256,
		CW,
		40,
		TEXT.xs,
		SURFACE.cellCaption,
		{ zIndex: cz },
	);
	const startButton = Button(clockSection.frame, "StartNow", tr("Start now"), {
		x: CX,
		y: SECTION_H - 16 - 40,
		w: CW,
		h: 40,
		variant: "default",
		zIndex: cz,
		onClick: () => askStart(),
	});
	const hostNote = makeLabel(
		clockSection.frame,
		"HostNote",
		tr("Only the host can start early."),
		CX,
		SECTION_H - 16 - 40,
		CW,
		40,
		TEXT.sm,
		SURFACE.cellCaption,
		{ zIndex: cz },
	);
	const leaveButton = Button(waiting, "Leave", tr("Leave room"), {
		x: RIGHT_X,
		y: footY,
		w: RIGHT_W,
		h: FOOT_H,
		variant: "secondary",
		zIndex: z,
		onClick: () => askLeave(),
	});

	// ================================================================ doing things

	/** what the survivor does: the last message goes, the request goes out */
	ask = (send: () => boolean): void => {
		said = undefined;
		send();
		render();
	};

	say = (s: Say | undefined): void => {
		said = s;
		render();
	};

	askStart = (): void => {
		const v = client.view();
		if (v === undefined || !v.host) return;
		// with the "start solo?" question open the button IS the answer; with fewer than two in, it asks first
		if (v.askSolo || v.members.size() >= 2) {
			ask(() => client.startNow());
			return;
		}
		popup(
			ctx,
			tr("Start now?"),
			tr("Only you are in the room. Starting now takes you to a new town on your own."),
			[
				{ text: tr("Cancel"), variant: "secondary" },
				{ text: tr("Start now"), variant: "default", onClick: () => ask(() => client.startNow()) },
			],
		);
	};

	askLeave = (): void => {
		const v = client.view();
		if (v === undefined) return;
		// the host leaving closes the room for everybody in it: said before it is done
		if (v.host && v.members.size() >= 2) {
			confirmAction(ctx.uiLayer, {
				title: tr("Close this room?"),
				body: tr("You are the host: if you leave, the room closes and everyone in it is sent out."),
				action: tr("Close room"),
				zIndex: 310,
				onConfirm: () => ask(() => client.leave()),
			});
			return;
		}
		ask(() => client.leave());
	};

	askKick = (): void => {
		const v = client.view();
		const m = membersTable.selectedItem();
		if (v === undefined || m === undefined || !v.host || m.host || m.you) return;
		confirmAction(ctx.uiLayer, {
			title: tr("Remove from the room?"),
			body: tr("This survivor is sent out of the room and can not come back to it."),
			action: tr("Kick"),
			zIndex: 310,
			onConfirm: () => ask(() => client.kick(m.slot)),
		});
	};

	// ================================================================ rendering (only what changed is written)

	const statusNow = (): Say => {
		if (said !== undefined) return said;
		const trip = client.trip();
		if (trip !== undefined) {
			return { text: tripText(trip.value.s, trip.value.why), bad: trip.value.s === "failed" };
		}
		return {
			text: client.inRoom()
				? "Closing this window does not leave the room."
				: "Gather a group here: when the clock runs out, everyone travels together to a new town.",
			bad: false,
		};
	};

	const renderStatus = (): void => {
		const s = statusNow();
		setText(statusLabel, tr(s.text));
		if (s.bad !== statusBad) {
			statusBad = s.bad;
			setSurface(statusPlate, "well", { fill: SURFACE.well, border: s.bad ? THEME.destructive : THEME.input });
		}
	};

	renderCreate = (): void => {
		const kind = ROOM_KINDS[kindIndex];
		// a clock longer than the biggest standard one is for rooms the host invites to from outside the game
		const longIndex = WAIT_CHOICES.size() - 1;
		const longOk = kind !== "public";
		if (waitBar !== undefined) {
			setButtonEnabled(waitBar.triggers[longIndex], longOk);
			if (!longOk && waitIndex === longIndex) {
				waitIndex = WAIT_CHOICES.indexOf(ROOM_WAIT_S);
				waitBar.setActive(waitIndex);
			}
		}
		if (kindHintLabel !== undefined) setText(kindHintLabel, tr(kindHint(kind)));
	};

	/** the buttons under the list: enabled by what is selected and whether a request is on its way */
	buttonsBrowse = (): void => {
		const busy = client.busy();
		const picked = roomsTable.selectedItem();
		setButtonEnabled(refreshButton, !busy);
		setButtonEnabled(joinButton, !busy && picked !== undefined && picked.n < picked.max);
		setButtonEnabled(createButton, !busy);
		setButtonEnabled(codeButton, !busy);
	};

	/**
	 * MP-30: the whole game's players, as this lobby's server last added them up: "128 playing now" where the lobby's own
	 * count was, and "Lobbies 40 · Public rooms 70 · Private 18" under the list. Before the first count, or where nobody
	 * counts (Studio, a private server), this lobby's own "12 / 32 in the lobby" and no line under the list. A string only
	 * when it changes (setText).
	 */
	const renderLobby = (): void => {
		const totals = globalPlayers();
		if (totals !== undefined) {
			setText(lobbyCount, `${totals.total} ${tr("playing now")}`);
			setText(
				playersSplit,
				`${tr("Lobbies")} ${totals.lobby} · ${tr("Public rooms")} ${totals.public} · ${tr("Private")} ${totals.private}`,
			);
			return;
		}
		const here = game.GetService("Players").GetPlayers().size();
		setText(lobbyCount, `${here} / ${lobbyCapacity()} ${tr("in the lobby")}`);
		setText(playersSplit, "");
	};

	const renderBrowse = (): void => {
		const rooms = client.list();
		roomsTable.setItems(rooms ?? []);
		roomsTable.setEmpty(
			tr(
				rooms !== undefined
					? "No open rooms right now: create one"
					: client.busy()
						? "Looking for rooms..."
						: "Press Refresh to look for rooms",
			),
		);
		let open = 0;
		for (const r of rooms ?? []) {
			if (r.n < r.max) open++;
		}
		setText(roomCount, rooms === undefined ? "" : open === 1 ? tr("1 room open") : `${open} ${tr("rooms open")}`);
		renderLobby();
		buttonsBrowse();
	};

	let shownSecs = -1;
	const renderCountdown = (): void => {
		const v = client.view();
		if (v === undefined) return;
		const whole = math.ceil(client.countdown());
		if (whole === shownSecs) return;
		shownSecs = whole;
		setText(countdown, clockText(whole));
	};

	/** the host's buttons (and only the host's): enabled by the selection and by what the room is doing */
	buttonsWaiting = (): void => {
		const v = client.view();
		if (v === undefined) return;
		const busy = client.busy();
		const picked = membersTable.selectedItem();
		const open = v.state === "open" && !client.tripActive();
		setButtonEnabled(startButton, v.host && open && !busy);
		setButtonEnabled(kickButton, v.host && open && !busy && picked !== undefined && !picked.host && !picked.you);
		setButtonEnabled(leaveButton, !busy);
	};

	const renderWaiting = (): void => {
		const v = client.view();
		if (v === undefined) return;
		membersTable.setItems(v.members);
		setText(headCount, `${v.members.size()} / ${v.max}`);
		renderCountdown();
		const trip = client.trip();
		setText(stateLabel, tr(trip !== undefined ? tripCaption(trip.value.s) : stateText(v.state, v.askSolo)));
		// with the "start solo?" question open the clock is the question's
		if (clockSection.title !== undefined) {
			setText(clockSection.title, tr(v.askSolo ? "Starting solo in" : "Starts in"));
		}
		// the private code is shown only when the server sent one
		const hasCode = v.code !== "";
		setVisible(codeShow, hasCode);
		setVisible(codeHintLabel, hasCode);
		setText(codeValue, v.code);
		// Start now and Kick are the host's: for anybody else they are not on the screen
		setVisible(startButton, v.host);
		setVisible(hostNote, !v.host);
		// ...and there is nobody to remove when the host is alone
		const crowd = v.host && v.members.size() >= 2;
		setVisible(kickButton, crowd);
		setVisible(kickHint, crowd);
		setText(startButton, v.askSolo ? tr("Start solo") : tr("Start now"));
		buttonsWaiting();
	};

	let shownPage: "browse" | "waiting" | undefined;
	render = (): void => {
		if (closed) return;
		const page = client.inRoom() ? "waiting" : "browse";
		if (page !== shownPage) {
			shownPage = page;
			shownSecs = -1;
			setVisible(browse, page === "browse");
			setVisible(waiting, page === "waiting");
			if (page === "waiting") {
				renderWaiting();
				autoFocus(client.view()?.host === true ? startButton : leaveButton);
			} else {
				renderBrowse();
				const first = roomsTable.rowButton(0);
				autoFocus(first !== undefined ? first : createButton);
			}
		} else if (page === "waiting") {
			renderWaiting();
		} else {
			renderBrowse();
		}
		renderStatus();
	};

	// ================================================================ the clock, once a second

	let listSecond = -1;
	const tick = (): void => {
		if (closed) return;
		if (client.inRoom()) {
			renderCountdown();
			return;
		}
		// the rooms' own clocks count down too: their column is rewritten when the whole second changes
		const second = math.floor(os.clock());
		if (second !== listSecond) {
			listSecond = second;
			roomsTable.refresh();
			renderLobby();
		}
	};
	beat = game.GetService("RunService").Heartbeat.Connect(tick);

	// ================================================================ what the server says

	unsubscribe = client.subscribe((change: RoomsChange) => {
		if (closed) return;
		if (change.k === "refused") {
			said = { text: refusalText(change.why), bad: true };
			// a room that filled or closed under the list: the list is old, ask again
			if (change.why === "full" || change.why === "closed") client.requestList();
		} else if (change.k === "left") {
			said = { text: leftText(change.why), bad: change.why === "kicked" };
			client.requestList();
		} else if (change.k === "room") {
			said = undefined;
		}
		render();
	});

	if (win.close !== undefined) autoFocus(win.close);
	renderCreate();
	render();
	// the first thing the window does is ask who is open (when not already in a room)
	if (!client.inRoom()) client.requestList();

	const handle: RoomsWindow = {
		close,
		page: () => (client.inRoom() ? "waiting" : "browse"),
		rooms: roomsTable,
		members: membersTable,
	};
	current = handle;
	return handle;
}

// ---------------------------------------------------------------- the news while the window is shut

let armed = false;

/**
 * Once, from the lobby: finds the server's Rooms remote and, while no Rooms window is open, says what the server tells
 * a survivor who is in a room -- the trip starting, stumbling or failing, the room closing or sending them out -- as a
 * toast (the window says it itself when it is open). Nothing is ever sent from here.
 */
export function armRooms(ctx: GameContext): void {
	startRoomsClient();
	if (armed) return;
	armed = true;
	const lang = ctx.save.settings.langType;
	roomsClient().subscribe((change: RoomsChange) => {
		if (current !== undefined) return;
		if (change.k === "go") {
			toast(ctx, langGet(tripText(change.s, change.why), lang), change.s === "failed" ? "error" : "info");
		} else if (change.k === "left") {
			toast(ctx, langGet(leftText(change.why), lang), change.why === "kicked" ? "error" : "info");
		}
	});
}

/** the window is open (the lobby's plate uses it to close what stays behind) */
export function roomsOpen(): boolean {
	return current !== undefined;
}
