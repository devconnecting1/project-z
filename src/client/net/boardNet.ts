/*
 * The client side of the leaderboards' remote (shared/net/boardNet.ts, DESIGN_RULES MON-08): a board's top and a
 * survivor's profile. Asked from a click, in its own thread: `boardRequest` YIELDS until the server answers, and the
 * answer is re-read (`readBoardResponse`) before anything shows it.
 *
 * Its own module on purpose (client/net/townNet.ts's reason): netClient.ts and main.client.ts are close to Luau's
 * 200-locals budget, and nothing here is on the per-frame path.
 */
import { BoardRemotes, BoardRequest, BoardResponse, readBoardResponse, waitBoardRemotes } from "shared/net/boardNet";

/** how long the first request waits for the remote to replicate (s) */
const REMOTE_TIMEOUT = 20;

let remotes: BoardRemotes | undefined;

/** a request's transport; tools/test-leaderboard.mjs and test-nav.mjs put a fake in its place (`setBoardRequester`) */
export type BoardRequester = (req: BoardRequest) => BoardResponse;

const remoteRequester: BoardRequester = req => {
	remotes ??= waitBoardRemotes(REMOTE_TIMEOUT);
	const r = remotes;
	if (r === undefined) return { ok: false, reason: "unavailable" };
	const [ok, raw] = pcall(() => r.request.InvokeServer(req));
	if (!ok) return { ok: false, reason: "unavailable" };
	return readBoardResponse(raw);
};

let requester: BoardRequester = remoteRequester;

/**
 * Sends `req` in its own thread and hands the answer to `done` (from a click handler: it never yields). A test's fake
 * requester answers at once, on the caller's thread (the UI suites run no coroutines).
 */
export function boardRequestAsync(req: BoardRequest, done: (res: BoardResponse) => void): void {
	if (requester !== remoteRequester) {
		done(requester(req));
		return;
	}
	task.spawn(() => done(remoteRequester(req)));
}

/** tests: answer every request with `fn` (undefined: the real remote again) */
export function setBoardRequester(fn: BoardRequester | undefined): void {
	requester = fn ?? remoteRequester;
}
