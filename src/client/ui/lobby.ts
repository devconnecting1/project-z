import { GameContext } from "shared/game/context";
import { REBIRTH_FREE_ATTR } from "shared/data/shop";
import { SERVER_KIND_ATTRIBUTE, cityFrom, roomsFrom } from "shared/match/matchWire";
import { roomsClient } from "../net/roomsClient";
import {
	PLAYERS_LOBBY_ATTRIBUTE,
	PLAYERS_PRIVATE_ATTRIBUTE,
	PLAYERS_PUBLIC_ATTRIBUTE,
	PLAYERS_TOTAL_ATTRIBUTE,
} from "shared/net/playerCount";
import { onWalletChanged } from "../systems/saveClient";
import { pinFlyover, TownFlyover } from "../view/townFlyover";
import { HomeMenu } from "./lobbyHome";
import { TilesMenu } from "./lobbyTiles";
import { DAY_TIME_ATTR, IN_WORLD_ATTR, MenuView, WORLD_DAY_ATTR, numberAttr, serverKind } from "./lobbyTown";
import { armRooms, showRooms } from "./rooms";
import { RunState, SURVIVOR_WINDOW, SurvivorScreen } from "./survivor";
import { onUpdatesRead } from "./updates";
import { makeScreen, setVisible } from "./widgets";

export type { RunState } from "./survivor";
export { DAY_TIME_ATTR, IN_WORLD_ATTR, WORLD_DAY_ATTR } from "./lobbyTown";

/**
 * The home screen: the minimal one (client/ui/lobbyHome.ts, the owner's ask of 28 Dec 2026). `minimal = false` brings
 * back the tiles, the survivor's stage and the town's cells (client/ui/lobbyTiles.ts).
 */
export const LOBBY_LOOK = { minimal: true };

/*
 * The lobby (docs/DESIGN_RULES.md UI-10): a PC game's title screen, and behind START the Survivor screen
 * (client/ui/survivor.ts). Both stand on the town flyover (client/view/townFlyover.ts): the real town of the world
 * the player is about to enter, drifting past. The title screen itself is client/ui/lobbyHome.ts: the game's name, a
 * column of words and the town in pixel art (the tiles before it are kept in client/ui/lobbyTiles.ts, LOBBY_LOOK).
 *
 * Rooms (client/ui/rooms.ts, UI-18) is not an entry of the title screen: it is the Survivor screen's, where a match is
 * started from (the owner's rule of 16 Dec 2026, docs/ROOMS.md §8 decision 3).
 *
 * No tips ticker: the tips live in How to play. Who the survivor is and what they carry is the Survivor screen's,
 * where the city is entered from.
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
	/** a window of the lobby's stands on the town (LOBBY_WINDOWS): the menu hides, and so does its look of the town */
	let covered = false;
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
	const openSurvivor = (): void => handle.show("survivor");
	const menu: MenuView = LOBBY_LOOK.minimal
		? new HomeMenu(root, body, ctx, handlers, openSurvivor)
		: new TilesMenu(body, ctx, handlers, openSurvivor);
	// the minimal title screen shows the town clearer (townFlyover.ts setHomeLook); every other screen, the plain scrim
	const paintTown = (): void => flyover.setHomeLook(LOBBY_LOOK.minimal && !closed && !covered && current === "menu");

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
			paintTown();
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
				menu.setShown(false);
				setVisible(s.frame, true);
				s.focus();
			} else {
				if (survivor !== undefined) setVisible(survivor.frame, false);
				menu.setShown(true);
				menu.focus();
			}
			const changed = current !== page;
			current = page;
			paintTown();
			if (changed) handlers.onPage?.(page);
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
			// the next menu screen stands on the plain scrim
			paintTown();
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

	// the town's live numbers: the title screen's line, the flyover's hour and the Survivor screen's "Day N"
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
		covered = false;
		for (const c of ctx.uiLayer.GetChildren()) {
			if (c !== root && LOBBY_WINDOWS.has(c.Name)) {
				covered = true;
				break;
			}
		}
		setVisible(root, !covered);
		paintTown();
	};
	conns.push(ctx.uiLayer.ChildAdded.Connect(coverSync), ctx.uiLayer.ChildRemoved.Connect(coverSync));
	// the snow falls, the survivor previews breathe (a dog's tail); only the page on screen is drawn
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
