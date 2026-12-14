/*
 * Lobby room browser and group panel (docs/ROOMS.md). The UI only presents server-issued state; room membership,
 * friendship, countdowns, capacity and teleport authorization remain server-owned.
 */
import { GameContext } from "shared/game/context";
import { ROOM_MAX_SAFE, ROOM_MIN, RoomKind, RoomListing, RoomNotice, RoomView } from "shared/rooms/roomWire";
import { onRoomsNotice, sendRoomsRequest } from "../net/roomsClient";
import { TEXT, THEME, TRANSPARENCY } from "./theme";
import {
	Button,
	autoFocus,
	centredRect,
	makeLabel,
	makeScreen,
	setButtonEnabled,
	setButtonVariant,
	setVisible,
	setDesign,
} from "./widgets";
import * as Kit from "./window";

const WIN_W = 760;
const WIN_H = 540;
const PAD = 24;
const WAIT_VALUES = [30, 60, 90, 120, 300];

function refusalText(why: string): string {
	switch (why) {
		case "rate":
			return "Too many requests. Wait a moment and try again.";
		case "busy":
			return "A room action is already in progress.";
		case "inRoom":
			return "You are already in a room.";
		case "notInRoom":
			return "You are not in a room.";
		case "notHost":
			return "Only the host can do that.";
		case "full":
			return "That room is full.";
		case "closed":
			return "That room has already started or closed.";
		case "code":
			return "No room was found for that code.";
		case "kicked":
			return "The host removed you from the room.";
		case "friends":
			return "That room is only for the host's friends.";
		case "loading":
			return "Your save is still loading.";
		case "studio":
			return "Rooms work in the published Roblox experience, not in Studio.";
		case "unavailable":
			return "Room services are temporarily unavailable.";
		case "danger":
			return "Leave combat and get clear before joining a room.";
		case "inWorld":
			return "Return to the lobby before joining a room.";
		default:
			return "The request could not be completed.";
	}
}

export interface RoomsWindow {
	close(): void;
	refresh(): void;
}

export function showRooms(ctx: GameContext): RoomsWindow {
	const rect = centredRect(WIN_W, WIN_H);
	const { root, body } = makeScreen(ctx.uiLayer, "Rooms", {
		color: THEME.background,
		transparency: TRANSPARENCY.overlay,
		zIndex: 320,
		content: rect,
	});
	let closed = false;
	let listings: Array<RoomListing> = [];
	let room: RoomView | undefined;
	let roomReceivedAt = os.clock();
	let roomLeft = 0;
	let waitSeconds = 90;
	let maxPlayers = ROOM_MAX_SAFE;
	let unsubscribe: (() => void) | undefined;
	let tickConnection: RBXScriptConnection | undefined;
	let lastListRequest = os.clock();
	let closeWindow = (): void => {};
	const win = Kit.Window(body, "Window", {
		x: rect.x,
		y: rect.y,
		w: WIN_W,
		h: WIN_H,
		title: "Multiplayer rooms",
		onClose: () => closeWindow(),
	});
	const z = win.frame.ZIndex + 1;
	const status = makeLabel(
		win.frame,
		"Status",
		"Loading rooms...",
		PAD,
		win.contentY,
		WIN_W - PAD * 2,
		28,
		TEXT.sm,
		THEME.mutedForeground,
		{
			align: "left",
			zIndex: z,
		},
	);
	status.AutoLocalize = false;
	const setStatus = (message: string, bad = false): void => {
		if (status.Text !== message) status.Text = message;
		status.TextColor3 = bad ? THEME.destructive : THEME.mutedForeground;
	};
	const timeLabel = makeLabel(
		win.frame,
		"WaitLabel",
		"Start countdown",
		PAD,
		86,
		150,
		26,
		TEXT.sm,
		THEME.foreground,
		{ align: "left", zIndex: z },
	);
	const timeButtons: Array<TextButton> = [];
	for (let i = 0; i < WAIT_VALUES.size(); i++) {
		const seconds = WAIT_VALUES[i];
		const button = Button(win.frame, "Wait" + tostring(seconds), seconds + "s", {
			x: 170 + i * 88,
			y: 82,
			w: 78,
			h: 34,
			size: "sm",
			variant: seconds === waitSeconds ? "default" : "secondary",
			zIndex: z,
			onClick: () => {
				waitSeconds = seconds;
				for (let n = 0; n < timeButtons.size(); n++)
					setButtonVariant(timeButtons[n], WAIT_VALUES[n] === waitSeconds ? "default" : "secondary");
			},
		});
		timeButtons.push(button);
	}
	const maxLabel = makeLabel(win.frame, "Capacity", "Max 6", 624, 86, 68, 26, TEXT.sm, THEME.foreground, {
		align: "center",
		zIndex: z,
	});
	let maxDown: TextButton | undefined;
	let maxUp: TextButton | undefined;
	maxDown = Button(win.frame, "MaxDown", "−", {
		x: 692,
		y: 82,
		w: 26,
		h: 34,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => {
			maxPlayers = math.max(ROOM_MIN, maxPlayers - 1);
			maxLabel.Text = "Max " + tostring(maxPlayers);
			setButtonEnabled(maxDown!, maxPlayers > ROOM_MIN);
			setButtonEnabled(maxUp!, maxPlayers < ROOM_MAX_SAFE);
		},
	});
	maxUp = Button(win.frame, "MaxUp", "+", {
		x: 722,
		y: 82,
		w: 26,
		h: 34,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => {
			maxPlayers = math.min(ROOM_MAX_SAFE, maxPlayers + 1);
			maxLabel.Text = "Max " + tostring(maxPlayers);
			setButtonEnabled(maxDown!, maxPlayers > ROOM_MIN);
			setButtonEnabled(maxUp!, maxPlayers < ROOM_MAX_SAFE);
		},
	});

	const createPublic = Button(win.frame, "CreatePublic", "Create public", {
		x: PAD,
		y: 126,
		w: 220,
		h: 38,
		size: "sm",
		variant: "default",
		zIndex: z,
		onClick: () => create("public"),
	});
	const createFriends = Button(win.frame, "CreateFriends", "Friends only", {
		x: PAD + 228,
		y: 126,
		w: 220,
		h: 38,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => create("friends"),
	});
	const createPrivate = Button(win.frame, "CreatePrivate", "Private room", {
		x: PAD + 456,
		y: 126,
		w: 220,
		h: 38,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => create("private"),
	});

	const listTitle = makeLabel(win.frame, "ListTitle", "Open rooms", PAD, 176, 300, 28, TEXT.lg, THEME.foreground, {
		align: "left",
		zIndex: z,
	});
	const listButtons: Array<TextButton> = [];
	for (let i = 0; i < 6; i++) {
		const row = Button(win.frame, "RoomRow" + tostring(i + 1), "", {
			x: PAD,
			y: 210 + i * 36,
			w: WIN_W - PAD * 2,
			h: 32,
			size: "sm",
			variant: "secondary",
			align: "left",
			zIndex: z,
			onClick: () => {
				const item = listings[i];
				if (item !== undefined) sendRoomsRequest({ k: "join", id: item.id });
			},
		});
		setVisible(row, false);
		listButtons.push(row);
	}
	const roomTitle = makeLabel(win.frame, "RoomTitle", "", PAD, 180, WIN_W - PAD * 2, 36, TEXT.lg, THEME.foreground, {
		align: "left",
		zIndex: z,
	});
	const roomDetail = makeLabel(
		win.frame,
		"RoomDetail",
		"",
		PAD,
		218,
		WIN_W - PAD * 2,
		36,
		TEXT.sm,
		THEME.mutedForeground,
		{ align: "left", zIndex: z },
	);
	const memberLabels: Array<TextLabel> = [];
	const kickButtons: Array<TextButton> = [];
	for (let i = 0; i < ROOM_MAX_SAFE; i++) {
		const y = 260 + i * 30;
		const label = makeLabel(win.frame, "Member" + tostring(i + 1), "", PAD, y, 500, 28, TEXT.sm, THEME.foreground, {
			align: "left",
			zIndex: z,
		});
		const kick = Button(win.frame, "Kick" + tostring(i + 1), "Kick", {
			x: 610,
			y,
			w: 126,
			h: 26,
			size: "sm",
			variant: "destructive",
			zIndex: z,
			onClick: () => {
				const member = room?.members[i];
				if (member !== undefined) sendRoomsRequest({ k: "kick", slot: member.slot });
			},
		});
		memberLabels.push(label);
		kickButtons.push(kick);
	}
	const codeLabel = makeLabel(win.frame, "CodeLabel", "Invite code", PAD, 420, 110, 30, TEXT.sm, THEME.foreground, {
		align: "left",
		zIndex: z,
	});
	const codeBox = setDesign(new Instance("TextBox"), 420, 36);
	codeBox.Name = "RoomCode";
	codeBox.Position = UDim2.fromScale(PAD / WIN_W, 446 / WIN_H);
	codeBox.Size = UDim2.fromScale(420 / WIN_W, 36 / WIN_H);
	codeBox.BackgroundColor3 = THEME.background;
	codeBox.BorderColor3 = THEME.border;
	codeBox.BorderSizePixel = 1;
	codeBox.TextColor3 = THEME.foreground;
	codeBox.PlaceholderText = "Enter 6-character code";
	codeBox.Text = "";
	codeBox.TextSize = 16;
	codeBox.Font = Enum.Font.Gotham;
	codeBox.ClearTextOnFocus = false;
	codeBox.Parent = win.frame;
	const joinCode = Button(win.frame, "JoinCode", "Join code", {
		x: 454,
		y: 446,
		w: 150,
		h: 36,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => {
			if (codeBox.Text.size() !== 6) return setStatus("Enter a 6-character invitation code.", true);
			sendRoomsRequest({ k: "joinCode", code: codeBox.Text });
		},
	});
	const refresh = Button(win.frame, "Refresh", "Refresh", {
		x: PAD,
		y: 492,
		w: 150,
		h: 36,
		size: "sm",
		variant: "secondary",
		zIndex: z,
		onClick: () => sendRoomsRequest({ k: "list" }),
	});
	const startNow = Button(win.frame, "StartNow", "Start now", {
		x: 454,
		y: 492,
		w: 150,
		h: 36,
		size: "sm",
		variant: "default",
		zIndex: z,
		onClick: () => sendRoomsRequest({ k: "startNow" }),
	});
	const leave = Button(win.frame, "LeaveRoom", "Leave room", {
		x: 610,
		y: 492,
		w: 126,
		h: 36,
		size: "sm",
		variant: "destructive",
		zIndex: z,
		onClick: () => sendRoomsRequest({ k: "leave" }),
	});
	const create = (kind: RoomKind): void => {
		sendRoomsRequest({ k: "create", kind, max: maxPlayers, wait: waitSeconds });
	};
	closeWindow = (): void => {
		if (closed) return;
		closed = true;
		unsubscribe?.();
		tickConnection?.Disconnect();
		root.Destroy();
	};
	const showRoom = (nextRoom: RoomView | undefined): void => {
		room = nextRoom;
		setVisible(listTitle, nextRoom === undefined);
		for (const row of listButtons) setVisible(row, nextRoom === undefined && row.Visible);
		setVisible(roomTitle, nextRoom !== undefined);
		setVisible(roomDetail, nextRoom !== undefined);
		setVisible(codeLabel, nextRoom === undefined);
		setVisible(codeBox, nextRoom === undefined);
		setVisible(joinCode, nextRoom === undefined);
		setVisible(refresh, nextRoom === undefined);
		setVisible(createPublic, nextRoom === undefined);
		setVisible(createFriends, nextRoom === undefined);
		setVisible(createPrivate, nextRoom === undefined);
		setVisible(timeLabel, nextRoom === undefined);
		for (const button of timeButtons) setVisible(button, nextRoom === undefined);
		setVisible(maxLabel, nextRoom === undefined);
		setVisible(maxDown!, nextRoom === undefined);
		setVisible(maxUp!, nextRoom === undefined);
		setVisible(startNow, nextRoom !== undefined && nextRoom.host && nextRoom.state === "open");
		setVisible(leave, nextRoom !== undefined);
		for (let i = 0; i < ROOM_MAX_SAFE; i++) {
			const member = nextRoom?.members[i];
			memberLabels[i].Text = member !== undefined ? (member.host ? "Host  •  " : "") + member.name : "";
			setVisible(memberLabels[i], member !== undefined);
			setVisible(
				kickButtons[i],
				nextRoom !== undefined &&
					nextRoom.host &&
					nextRoom.state === "open" &&
					member !== undefined &&
					!member.host,
			);
		}
		if (nextRoom !== undefined) {
			roomReceivedAt = os.clock();
			roomLeft = nextRoom.left;
			const kindLabel =
				nextRoom.kind === "public" ? "PUBLIC" : nextRoom.kind === "friends" ? "FRIENDS" : "PRIVATE";
			roomTitle.Text =
				kindLabel + " ROOM  •  " + tostring(nextRoom.members.size()) + " / " + tostring(nextRoom.max);
			roomDetail.Text =
				(nextRoom.code !== "" ? "Invite code: " + nextRoom.code + "   •   " : "") +
				(nextRoom.askSolo
					? "You are alone. Start now or leave."
					: nextRoom.state === "starting"
						? "The group is travelling to its match..."
						: nextRoom.state === "started"
							? "Match started. Rejoining is allowed for members."
							: "Starts in " + tostring(nextRoom.left) + " seconds.");
			setStatus(nextRoom.host ? "You are the host." : "You are in this room.");
		}
	};
	const renderList = (): void => {
		for (let i = 0; i < listButtons.size(); i++) {
			const item = listings[i];
			const button = listButtons[i];
			if (item === undefined) {
				setVisible(button, false);
				continue;
			}
			button.Text =
				item.hostName +
				"  •  " +
				item.kind +
				"  •  " +
				tostring(item.n) +
				"/" +
				tostring(item.max) +
				"  •  " +
				tostring(item.left) +
				"s";
			setVisible(button, true);
		}
	};
	const onNotice = (notice: RoomNotice): void => {
		if (closed) return;
		if (notice.k === "list") {
			listings = notice.rooms;
			renderList();
			if (room === undefined)
				setStatus(
					listings.size() === 0
						? "No open rooms found. Create one or use an invite code."
						: "Select a room to join.",
				);
		} else if (notice.k === "room") {
			showRoom(notice.room);
		} else if (notice.k === "left") {
			showRoom(undefined);
			setStatus(
				notice.why === "kicked"
					? "The host removed you from the room."
					: notice.why === "timeout"
						? "Room timed out."
						: "You left the room.",
			);
			sendRoomsRequest({ k: "list" });
		} else if (notice.k === "refused") {
			setStatus(refusalText(notice.why), true);
		} else if (notice.k === "go") {
			if (notice.s === "going") setStatus("Room ready. Travelling all members to the same reserved server...");
			else
				setStatus(
					notice.s === "retry"
						? "Teleport retry: " + (notice.why ?? "try again")
						: "Teleport failed: " + (notice.why ?? "unknown reason"),
					true,
				);
		}
	};
	unsubscribe = onRoomsNotice(onNotice);
	tickConnection = game.GetService("RunService").RenderStepped.Connect(() => {
		if (closed) return;
		if (room === undefined && os.clock() - lastListRequest >= 8) {
			lastListRequest = os.clock();
			sendRoomsRequest({ k: "list" });
		}
		if (room === undefined || room.state !== "open") return;
		const left = math.max(0, math.ceil(roomLeft - (os.clock() - roomReceivedAt)));
		const line =
			(room.code !== "" ? "Invite code: " + room.code + "   •   " : "") +
			(room.askSolo ? "You are alone. Start now or leave." : "Starts in " + tostring(left) + " seconds.");
		if (roomDetail.Text !== line) roomDetail.Text = line;
	});
	showRoom(undefined);
	lastListRequest = os.clock();
	sendRoomsRequest({ k: "list" });
	autoFocus(createPublic);
	return {
		close() {
			closeWindow();
		},
		refresh() {
			lastListRequest = os.clock();
			sendRoomsRequest({ k: "list" });
		},
	};
}
