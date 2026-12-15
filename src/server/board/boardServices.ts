/*
 * The leaderboards on the server (docs/DESIGN_RULES.md MON-08): the Roblox glue around server/board/leaderboard.ts --
 * the three OrderedDataStores and the card store (server/save/stores.ts), the DataStore budget, UserService's names,
 * the BoardRequest remote (shared/net/boardNet.ts) and the scan. SERVER ONLY.
 *
 * Nothing here can stall the game: the scan runs every SCAN_S on the Heartbeat but only STARTS a thread (the writes
 * yield in it, one thread at a time); a remote's request yields in its own invocation thread; every service call is a
 * pcall. With no DataStore at all (Studio without API access, a test's fake Roblox) the remote answers "unavailable"
 * and nothing else is connected.
 *
 * The remote, in this order: the payload read (`readBoardRequest`), the host's flood accounting with it (§8.2), the
 * feature's gate (shared/data/features.ts: while it is in development the boards answer the developer only -- the
 * server keeps them for everyone, but a client that skips the plate's "In development" reads nothing), a token bucket
 * per player (REQ_BURST, REQ_PER_SECOND), then the request -- answered from the server's caches.
 */
import { featureOpenFor } from "shared/data/features";
import { GAME_NAME } from "shared/module";
import { BOARD_IDS, BoardId, BoardResponse, createBoardRemotes, readBoardRequest } from "shared/net/boardNet";
import { BOARD_BEST_DAY_STORE, BOARD_BOSSES_STORE, BOARD_CARD_STORE, BOARD_LEVEL_STORE } from "../save/stores";
import { BoardHost, BoardView, BudgetKind, Leaderboards, NameInfo } from "./leaderboard";

/** requests per player: a burst (opening the window, the tabs, a few profiles), then this many a second */
export const REQ_BURST = 8;
export const REQ_PER_SECOND = 0.5;
/** how often the sessions are looked at and the write queue served (s) */
export const SCAN_S = 5;

export interface LeaderboardHost {
	/** the server's picture of a loaded session (undefined: not loaded, or read-only) */
	view: (player: Player) => BoardView | undefined;
	/** (§8.2) the host's flood accounting for a remote it does not own: true = drop the message */
	noteRemote: (player: Player, malformed: boolean) => boolean;
	/** on the admin list (shared/admin/config.ts): sees the boards while the feature is in development */
	isAdmin: (player: Player) => boolean;
}

const STORE_OF: Record<BoardId, string> = {
	bestDay: BOARD_BEST_DAY_STORE,
	level: BOARD_LEVEL_STORE,
	bosses: BOARD_BOSSES_STORE,
};

/** the DataStoreRequestType of each budget the boards spend (looked up when asked: a test's Enum may lack them) */
function requestType(kind: BudgetKind): Enum.DataStoreRequestType {
	if (kind === "sorted") return Enum.DataStoreRequestType.SetIncrementSortedAsync;
	if (kind === "read") return Enum.DataStoreRequestType.GetSortedAsync;
	if (kind === "set") return Enum.DataStoreRequestType.SetIncrementAsync;
	return Enum.DataStoreRequestType.GetAsync;
}

export function startLeaderboards(host: LeaderboardHost): Leaderboards | undefined {
	const Players = game.GetService("Players");
	const remotes = createBoardRemotes();
	const [dssOk, dssValue] = pcall((): unknown => game.GetService("DataStoreService"));
	const dss = dssOk ? (dssValue as DataStoreService) : undefined;
	const boards = new Map<BoardId, OrderedDataStore>();
	let cards: DataStore | undefined;
	if (dss !== undefined) {
		for (const id of BOARD_IDS) {
			const [ok, store] = pcall((): unknown => dss.GetOrderedDataStore(STORE_OF[id]));
			if (ok && store !== undefined) boards.set(id, store as OrderedDataStore);
		}
		const [ok, store] = pcall((): unknown => dss.GetDataStore(BOARD_CARD_STORE));
		if (ok && store !== undefined) cards = store as DataStore;
	}
	if (dss === undefined || boards.size() !== BOARD_IDS.size() || cards === undefined) {
		remotes.request.OnServerInvoke = (player: Player, raw: unknown): BoardResponse => {
			host.noteRemote(player, readBoardRequest(raw) === undefined);
			return { ok: false, reason: "unavailable" };
		};
		return undefined;
	}
	const cardStore = cards;

	const lookup: BoardHost = {
		board: id => boards.get(id),
		cards: () => cardStore,
		budget: kind => {
			const [ok, n] = pcall(() => dss.GetRequestBudgetForRequestType(requestType(kind)));
			return ok && typeIs(n, "number") ? n : 0;
		},
		clock: () => os.clock(),
		time: () => os.time(),
		wait: s => {
			task.wait(s);
		},
		names: ids => {
			const out = new Map<number, NameInfo>();
			const rest = new Array<number>();
			// who is in this server needs no web call
			for (const id of ids) {
				const p = Players.GetPlayerByUserId(id);
				if (p !== undefined) out.set(id, { name: p.DisplayName, user: p.Name });
				else rest.push(id);
			}
			if (rest.size() === 0) return out;
			const [ok, infos] = pcall(() => game.GetService("UserService").GetUserInfosByUserIdsAsync(rest));
			if (!ok || !typeIs(infos, "table")) return out;
			for (const info of infos as Array<UserInfo>) {
				if (!typeIs(info, "table") || !typeIs(info.Id, "number")) continue;
				const user = typeIs(info.Username, "string") ? info.Username : "";
				const name = typeIs(info.DisplayName, "string") && info.DisplayName !== "" ? info.DisplayName : user;
				out.set(info.Id, { name, user });
			}
			return out;
		},
		warn: msg => warn(msg),
	};
	const core = new Leaderboards(lookup);

	const look = (player: Player): void => {
		const view = host.view(player);
		if (view !== undefined) core.observe(player.UserId, view);
	};
	let busy = false;
	const serve = (): void => {
		if (busy) return;
		busy = true;
		task.spawn(() => {
			pcall(() => {
				for (const player of Players.GetPlayers()) look(player);
				core.pump();
			});
			busy = false;
		});
	};
	let acc = 0;
	game.GetService("RunService").Heartbeat.Connect(dt => {
		acc += dt;
		if (acc < SCAN_S) return;
		acc = 0;
		serve();
	});

	const buckets = new Map<Player, { tokens: number; at: number }>();
	Players.PlayerRemoving.Connect(player => {
		buckets.delete(player);
		// the last look: what rose since the last scan is still queued, and written after they left
		pcall(() => look(player));
		core.forget(player.UserId);
	});
	// the server closing: one more look at everyone, and one try of every write still waiting (its own thread; the
	// saves' BindToClose runs beside it and spends another budget)
	game.BindToClose(() => {
		pcall(() => {
			for (const player of Players.GetPlayers()) look(player);
			core.pump(true);
		});
	});

	const take = (player: Player): boolean => {
		const now = os.clock();
		const b = buckets.get(player) ?? { tokens: REQ_BURST, at: now };
		b.tokens = math.min(REQ_BURST, b.tokens + (now - b.at) * REQ_PER_SECOND);
		b.at = now;
		buckets.set(player, b);
		if (b.tokens < 1) return false;
		b.tokens -= 1;
		return true;
	};
	const inServer = (userId: number): boolean => Players.GetPlayerByUserId(userId) !== undefined;
	remotes.request.OnServerInvoke = (player: Player, raw: unknown): BoardResponse => {
		const req = readBoardRequest(raw);
		if (host.noteRemote(player, req === undefined)) return { ok: false, reason: "rate" };
		if (!featureOpenFor("leaderboard", host.isAdmin(player))) return { ok: false, reason: "unavailable" };
		if (!take(player)) return { ok: false, reason: "rate" };
		if (req === undefined) return { ok: false, reason: "invalid" };
		// the asker's own standing as the server's save of them says now (a switch reaches it with their next report)
		pcall(() => look(player));
		const [ok, res] = pcall(() =>
			req.kind === "top" ? core.top(player.UserId, req.board) : core.profile(player.UserId, req.userId, inServer),
		);
		return ok ? (res as BoardResponse) : { ok: false, reason: "unavailable" };
	};
	print(`[${GAME_NAME}] leaderboards ready (${BOARD_IDS.size()} boards, cards)`);
	return core;
}
