/*
 * The global leaderboards (docs/DESIGN_RULES.md MON-08): best day, level and bosses defeated across every server, and
 * each ranked survivor's public card. SERVER ONLY, and Roblox-free: the stores, the budget, the clock and the name
 * lookup come through `BoardHost` (server/board/boardServices.ts wires the real ones; tools/test-leaderboard.mjs fakes).
 *
 * WRITING -- only the server, from its own save of the survivor, and only upward:
 *   - `observe` looks at a loaded session each scan. What a survivor may stand on a board with (`eligible`) starts at
 *     the save's value when the session loads and grows only by what the server sees rise while the run PAYS (§9.3:
 *     not an admin, not a run an admin helped along -- the same rule as the coins and the titles, `paysRewards`). Best
 *     day follows the life's day seen in a paying run; level, bosses and kills follow their increases in one. Every
 *     survivor is on the boards (owner, 2026-12-10: no opt-out; a player's data goes with the right-to-erasure tooling,
 *     tools/rtbf.mjs). An admin is never ranked: their entries and card are removed, once a session.
 *   - A value is written when it passes what this server knows the board holds for them, never below a board's floor
 *     (`BOARD_MIN`: a survivor who never lived a second day is not on the best-day board). The write is an UpdateAsync
 *     that keeps the larger value, so two servers, or an old value higher than the new, can never lower an entry.
 *   - At most ONE write per survivor per board per WRITE_GAP_S (and one card write): a newer value replaces the one
 *     waiting (coalesced), the queue is served from its own thread within the DataStore budget (BUDGET_FLOOR), each
 *     write retried with backoff (RETRY_DELAYS), and one that keeps failing waits for the next minute. Nothing here
 *     can throw into the game: every call to a store is a pcall.
 *
 * READING -- `top` answers a board from one GetSortedAsync of the top BOARD_TOP, kept BOARD_CACHE_S for the whole
 * server (a second request while it is being read waits for that read). The names are Roblox's display names, looked
 * up in one batch and kept NAME_TTL_S; a name that cannot be learned is "" (the window says so). A read that fails
 * leaves the last good one (with its real age) or says "unavailable": nothing is ever made up.
 *
 * PROFILES -- `profile` answers a survivor's card: live for one in this server, else the card store (kept
 * CARD_CACHE_S). Only a survivor the asker can SEE may be looked up -- themselves, one in this server, or one on a
 * board as this server last read it -- so the remote is not a way to walk every UserId; an erased one, or a
 * developer, is "gone".
 */
import { PlayerSaveData } from "shared/game/save";
import {
	BOARD_CACHE_S,
	BOARD_IDS,
	BOARD_TOP,
	BOARD_VALUE_MAX,
	BoardId,
	BoardProfile,
	BoardResponse,
	BoardRow,
	BoardStanding,
	boardIndex,
	isBoardUserId,
} from "shared/net/boardNet";
import { BoardCard, CARD_VERSION, cardSignature, readCard } from "./boardCard";

/** the server's own picture of a loaded session, each scan (server/main.server.ts) */
export interface BoardView {
	save: PlayerSaveData;
	/** on the admin list (shared/admin/config.ts): never ranked */
	admin: boolean;
	/** a run an admin helped along (§9.3): what rises in it is not published */
	assisted: boolean;
}

export interface NameInfo {
	/** display name */
	name: string;
	/** username (the "@name") */
	user: string;
}

/**
 * The DataStore budgets the boards spend (DataStoreService:GetRequestBudgetForRequestType):
 *   sorted  SetIncrementSortedAsync -- a board's UpdateAsync and RemoveAsync
 *   read    GetSortedAsync          -- a board's top
 *   set     SetIncrementAsync       -- a card's SetAsync and RemoveAsync (never the saves' UpdateAsync budget)
 *   get     GetAsync                -- a card's read
 */
export type BudgetKind = "sorted" | "read" | "set" | "get";

export interface BoardHost {
	/** the ordered store of a board (undefined: unavailable -- no DataStore here) */
	board: (board: BoardId) => OrderedDataStore | undefined;
	/** the card store (undefined: unavailable) */
	cards: () => DataStore | undefined;
	budget: (kind: BudgetKind) => number;
	/** os.clock() */
	clock: () => number;
	/** os.time(): a card's timestamp */
	time: () => number;
	/** yields `s` seconds (task.wait); only ever called from a thread of the boards' own or a remote's */
	wait: (s: number) => void;
	/** names of `ids` (UserService, one batch), yields; ids it could not learn are left out */
	names: (ids: Array<number>) => Map<number, NameInfo>;
	/** a line for the server log: fixed sentences, never a name or a value */
	warn: (msg: string) => void;
}

/** the floor of each board, BOARD_IDS order: a second day lived, level 2, one boss */
export const BOARD_MIN = [2, 2, 1];
/** one write per survivor per board (and per card) at most this often (s) */
export const WRITE_GAP_S = 60;
/** the waits between the tries of one write or read (s) */
export const RETRY_DELAYS = [1, 3];
/** a write is not started while its budget is under this (the rest of the minute is the game's) */
export const BUDGET_FLOOR: Record<BudgetKind, number> = { sorted: 2, read: 1, set: 6, get: 6 };
/** after a read of a board failed, the next one waits this long (s): the last good one answers meanwhile */
export const READ_FAIL_COOLDOWN_S = 15;
/** a request that finds a board being read waits for that read at most this long (s) */
export const READ_WAIT_S = 10;
/** a name looked up is kept this long (s), at most NAME_CACHE_MAX of them */
export const NAME_TTL_S = 3600;
const NAME_CACHE_MAX = 600;
/** a card read is kept this long (s), at most CARD_CACHE_MAX of them */
export const CARD_CACHE_S = 60;
const CARD_CACHE_MAX = 300;
/** a developer seen on this server stays out of the rows this long after they were last seen here (s) */
const UNRANKED_KEEP_S = BOARD_CACHE_S * 3;

/** the card's slot in the write queue, after the three boards */
const CARD_SLOT = 3;

interface Tracker {
	userId: number;
	seenLevel: number;
	seenBosses: number;
	seenKills: number;
	/** what this survivor may stand on each board with (BOARD_IDS order) */
	eligible: Array<number>;
	eligibleKills: number;
	/** the highest value this server knows each board holds for them: written, or found higher there */
	posted: Array<number>;
	/** what the card this server last wrote for them says ("" = none this session) */
	cardSig: string;
	/** their entries and card were queued for removal this session (a developer) */
	removed: boolean;
	standing: BoardStanding;
	/** the save of the last look (the live profile) */
	save: PlayerSaveData;
}

interface Job {
	key: string;
	userId: number;
	/** 0..2 a board, CARD_SLOT the card */
	slot: number;
	remove: boolean;
	value: number;
	card?: BoardCard;
	due: number;
}

interface BoardCache {
	rows: Array<BoardRow>;
	at: number;
}

function jobKey(slot: number, userId: number): string {
	return `${slot}:${userId}`;
}

/** a page entry of GetSortedAsync as a row (rank set later), or undefined when it is not one */
function readEntry(entry: unknown): BoardRow | undefined {
	if (!typeIs(entry, "table")) return undefined;
	const e = entry as Record<string, unknown>;
	const userId = typeIs(e.key, "string") ? tonumber(e.key) : undefined;
	const value = e.value;
	if (!isBoardUserId(userId) || tostring(userId) !== e.key) return undefined;
	if (!typeIs(value, "number") || value !== value || value % 1 !== 0 || value < 0 || value > BOARD_VALUE_MAX) {
		return undefined;
	}
	return { rank: 0, userId, name: "", value };
}

/** competition ranks over rows sorted best first: a tie shares the rank (1, 2, 2, 4) */
function rankRows(rows: Array<BoardRow>): void {
	for (let i = 0; i < rows.size(); i++) {
		rows[i].rank = i > 0 && rows[i].value === rows[i - 1].value ? rows[i - 1].rank : i + 1;
	}
}

/** an eligible count following the save's count `cur` from `seen`: a paying rise is kept, a fall is followed down */
function follow(seen: number, cur: number, eligible: number, paying: boolean): number {
	let grown = eligible;
	if (cur > seen && paying) grown += cur - seen;
	return math.min(grown, cur);
}

export class Leaderboards {
	private readonly host: BoardHost;
	private readonly trackers = new Map<number, Tracker>();
	private readonly jobs = new Map<string, Job>();
	private readonly lastWrite = new Map<string, number>();
	private readonly caches = new Array<BoardCache | undefined>();
	private readonly reading = [false, false, false];
	private readonly cooldown = [0, 0, 0];
	private readonly names = new Map<number, NameInfo & { at: number }>();
	private readonly cardCache = new Map<number, { card?: BoardCard; at: number }>();
	/** developers seen here, and when: kept out of the rows until the stores forget them */
	private readonly unranked = new Map<number, number>();
	private pumping = false;
	private warned = new Set<string>();
	/** what was written, removed and read (the admin's numbers, and the tests') */
	readonly counts = { writes: 0, removals: 0, cardWrites: 0, reads: 0, cardReads: 0, failures: 0 };

	constructor(host: BoardHost) {
		this.host = host;
	}

	// ---------------------------------------------------------------- writing

	/** one look at a loaded session: follows its values and queues what changed */
	observe(userId: number, view: BoardView): void {
		if (!isBoardUserId(userId)) return;
		const save = view.save;
		let t = this.trackers.get(userId);
		if (t === undefined) {
			t = {
				userId,
				seenLevel: save.level,
				seenBosses: save.bossKills,
				seenKills: save.zombieKills,
				eligible: [save.bestDay, save.level, save.bossKills],
				eligibleKills: save.zombieKills,
				posted: [0, 0, 0],
				cardSig: "",
				removed: false,
				standing: "listed",
				save,
			};
			this.trackers.set(userId, t);
		}
		t.save = save;
		const paying = !view.assisted && !view.admin;
		t.eligible[0] = math.min(paying ? math.max(t.eligible[0], save.day) : t.eligible[0], save.bestDay);
		t.eligible[1] = follow(t.seenLevel, save.level, t.eligible[1], paying);
		t.eligible[2] = follow(t.seenBosses, save.bossKills, t.eligible[2], paying);
		t.eligibleKills = follow(t.seenKills, save.zombieKills, t.eligibleKills, paying);
		t.seenLevel = save.level;
		t.seenBosses = save.bossKills;
		t.seenKills = save.zombieKills;

		const now = this.host.clock();
		const standing: BoardStanding = view.admin ? "staff" : "listed";
		t.standing = standing;
		if (standing === "staff") {
			// a developer is never ranked: off the rows here at once, and whatever a store holds of them removed
			this.unranked.set(userId, now);
			if (!t.removed) {
				t.removed = true;
				t.posted = [0, 0, 0];
				t.cardSig = "";
				for (let b = 0; b <= CARD_SLOT; b++) this.queue(b, userId, true, 0, undefined, now);
			}
			return;
		}
		this.unranked.delete(userId);
		t.removed = false;
		let qualifies = false;
		for (let b = 0; b < BOARD_IDS.size(); b++) {
			const v = t.eligible[b];
			if (v < BOARD_MIN[b]) continue;
			qualifies = true;
			if (v > t.posted[b]) this.queue(b, userId, false, v, undefined, now);
		}
		if (!qualifies) return;
		const card = this.cardOf(t, 0);
		const sig = cardSignature(card);
		if (sig !== t.cardSig) this.queue(CARD_SLOT, userId, false, 0, card, now);
		else this.dropJob(CARD_SLOT, userId);
	}

	/** the survivor left this server (after a last `observe`): what is queued for them is still written */
	forget(userId: number): void {
		this.trackers.delete(userId);
	}

	private cardOf(t: Tracker, time: number): BoardCard {
		const s = t.save;
		return {
			v: CARD_VERSION,
			bestDay: t.eligible[0],
			level: t.eligible[1],
			bosses: t.eligible[2],
			kills: t.eligibleKills,
			title: s.equipTitle,
			outfit: s.equipOutfit,
			pet: s.equipPet,
			t: time,
		};
	}

	private dropJob(slot: number, userId: number): void {
		const job = this.jobs.get(jobKey(slot, userId));
		if (job !== undefined && !job.remove) this.jobs.delete(job.key);
	}

	/** queues (or coalesces into the job already waiting) one write of `slot` for `userId` */
	private queue(
		slot: number,
		userId: number,
		remove: boolean,
		value: number,
		card: BoardCard | undefined,
		now: number,
	): void {
		const key = jobKey(slot, userId);
		const job = this.jobs.get(key);
		if (job !== undefined) {
			job.remove = remove;
			job.value = value;
			job.card = card;
			return;
		}
		const last = this.lastWrite.get(key);
		const due = last === undefined ? now : math.max(now, last + WRITE_GAP_S);
		this.jobs.set(key, { key, userId, slot, remove, value, card, due });
	}

	/** jobs waiting (the tests and the admin's numbers) */
	pending(): number {
		return this.jobs.size();
	}

	/** is a job of `slot` waiting for `userId` (tests) */
	queued(slot: number, userId: number): { remove: boolean; value: number; due: number } | undefined {
		const j = this.jobs.get(jobKey(slot, userId));
		return j === undefined ? undefined : { remove: j.remove, value: j.value, due: j.due };
	}

	private budgetOf(slot: number): BudgetKind {
		return slot === CARD_SLOT ? "set" : "sorted";
	}

	/** the oldest due job whose budget allows it now */
	private nextDue(now: number, ignoreGap: boolean): Job | undefined {
		let best: Job | undefined;
		for (const [, job] of this.jobs) {
			if (!ignoreGap && job.due > now) continue;
			if (best !== undefined && best.due <= job.due) continue;
			if (this.host.budget(this.budgetOf(job.slot)) < BUDGET_FLOOR[this.budgetOf(job.slot)]) continue;
			best = job;
		}
		return best;
	}

	/**
	 * Serves the queue: every job that is due, oldest first, while its budget allows (YIELDS: call it from a thread of
	 * its own). `ignoreGap`: the server is closing, every waiting job gets one try now.
	 */
	pump(ignoreGap = false): void {
		if (this.pumping) return;
		this.pumping = true;
		const [ok, err] = pcall(() => {
			const tried = new Set<string>();
			for (;;) {
				const now = this.host.clock();
				const job = this.nextDue(now, ignoreGap);
				if (job === undefined || tried.has(job.key)) break;
				tried.add(job.key);
				this.jobs.delete(job.key);
				this.lastWrite.set(job.key, now);
				if (this.run(job, ignoreGap ? [] : RETRY_DELAYS)) continue;
				this.counts.failures += 1;
				// a write that kept failing waits a minute -- unless a newer one for the same slot came meanwhile
				if (!this.jobs.has(job.key)) {
					job.due = this.host.clock() + WRITE_GAP_S;
					this.jobs.set(job.key, job);
				}
			}
			// the marks of writes older than the gap are of no use any more
			const now = this.host.clock();
			for (const [key, at] of this.lastWrite) if (now - at >= WRITE_GAP_S) this.lastWrite.delete(key);
			for (const [id, at] of this.unranked) {
				if (now - at >= UNRANKED_KEEP_S && !this.trackers.has(id)) this.unranked.delete(id);
			}
		});
		this.pumping = false;
		if (!ok) this.warnOnce("pump", `[Leaderboard] the write queue stopped on an error: ${tostring(err)}`);
	}

	private warnOnce(kind: string, msg: string): void {
		if (this.warned.has(kind)) return;
		this.warned.add(kind);
		this.host.warn(msg);
	}

	/** one call with its retries; true when it went through */
	private attempt(fn: () => void, delays: ReadonlyArray<number>): boolean {
		for (let i = 0; i <= delays.size(); i++) {
			if (i > 0) this.host.wait(delays[i - 1]);
			const [ok] = pcall(fn);
			if (ok) return true;
		}
		return false;
	}

	private run(job: Job, delays: ReadonlyArray<number>): boolean {
		const key = tostring(job.userId);
		if (job.slot === CARD_SLOT) {
			const store = this.host.cards();
			if (store === undefined) return true;
			if (job.remove) {
				const ok = this.attempt(() => {
					store.RemoveAsync(key);
				}, delays);
				if (ok) {
					this.counts.removals += 1;
					this.cardCache.set(job.userId, { at: this.host.clock() });
				} else {
					this.warnOnce("cardRemove", "[Leaderboard] a card could not be removed; it is tried again");
				}
				return ok;
			}
			const card = job.card;
			if (card === undefined) return true;
			const written = { ...card, t: this.host.time() };
			const ok = this.attempt(() => {
				store.SetAsync(key, written, [job.userId]);
			}, delays);
			if (ok) {
				this.counts.cardWrites += 1;
				this.cardCache.set(job.userId, { card: written, at: this.host.clock() });
				const t = this.trackers.get(job.userId);
				if (t !== undefined && !t.removed) t.cardSig = cardSignature(written);
			} else {
				this.warnOnce("cardWrite", "[Leaderboard] a card could not be written; it is tried again");
			}
			return ok;
		}
		const store = this.host.board(BOARD_IDS[job.slot]);
		if (store === undefined) return true;
		if (job.remove) {
			const ok = this.attempt(() => {
				store.RemoveAsync(key);
			}, delays);
			if (ok) this.counts.removals += 1;
			else this.warnOnce("remove", "[Leaderboard] a board entry could not be removed; it is tried again");
			return ok;
		}
		const want = job.value;
		let found = 0;
		const ok = this.attempt(() => {
			store.UpdateAsync(key, old => {
				found = typeIs(old, "number") ? old : 0;
				// only ever up: an entry at or above this value is left as it is (the write is cancelled)
				return found >= want ? undefined : want;
			});
		}, delays);
		if (ok) {
			this.counts.writes += 1;
			const t = this.trackers.get(job.userId);
			if (t !== undefined && !t.removed) t.posted[job.slot] = math.max(t.posted[job.slot], want, found);
		} else {
			this.warnOnce("write", "[Leaderboard] a board write failed after its retries; it is tried again");
		}
		return ok;
	}

	// ---------------------------------------------------------------- reading

	/** the names of `ids` from the cache, looking up the ones it lacks in one batch (yields) */
	private resolveNames(ids: Array<number>): void {
		const now = this.host.clock();
		const missing = new Array<number>();
		for (const id of ids) {
			const n = this.names.get(id);
			if (n === undefined || now - n.at >= NAME_TTL_S) missing.push(id);
		}
		if (missing.size() === 0) return;
		const [ok, found] = pcall(() => this.host.names(missing));
		if (!ok || found === undefined) return;
		if (this.names.size() + missing.size() > NAME_CACHE_MAX) this.names.clear();
		for (const [id, info] of found) this.names.set(id, { name: info.name, user: info.user, at: now });
	}

	private nameOf(id: number): NameInfo {
		const n = this.names.get(id);
		return n === undefined ? { name: "", user: "" } : n;
	}

	/** a board as this server has it: read when the cache is old (YIELDS), else the cache; undefined = none */
	private ensure(b: number): BoardCache | undefined {
		const host = this.host;
		const cached = this.caches[b];
		if (cached !== undefined && host.clock() - cached.at < BOARD_CACHE_S) return cached;
		if (this.reading[b]) {
			const deadline = host.clock() + READ_WAIT_S;
			while (this.reading[b] && host.clock() < deadline) host.wait(0.2);
			return this.caches[b];
		}
		if (host.clock() < this.cooldown[b]) return cached;
		const store = host.board(BOARD_IDS[b]);
		if (store === undefined) return cached;
		if (host.budget("read") < BUDGET_FLOOR.read) return cached;
		// whatever happens inside the read, the flag comes down: a request never waits on a read that is not running
		this.reading[b] = true;
		const [ok, fresh] = pcall(() => this.readBoard(b, store));
		this.reading[b] = false;
		if (!ok || fresh === undefined) {
			this.cooldown[b] = host.clock() + READ_FAIL_COOLDOWN_S;
			this.counts.failures += 1;
			this.warnOnce("read", "[Leaderboard] a board could not be read; the last good read answers meanwhile");
			return cached;
		}
		this.caches[b] = fresh;
		return fresh;
	}

	/** one GetSortedAsync of the top BOARD_TOP with its retry, and the names of the rows (YIELDS); undefined = failed */
	private readBoard(b: number, store: OrderedDataStore): BoardCache | undefined {
		const host = this.host;
		let page: Array<unknown> | undefined;
		const ok = this.attempt(() => {
			const pages = store.GetSortedAsync(false, BOARD_TOP);
			page = pages.GetCurrentPage() as Array<unknown>;
		}, [RETRY_DELAYS[0]]);
		if (!ok || page === undefined) return undefined;
		this.counts.reads += 1;
		const rows = new Array<BoardRow>();
		const ids = new Array<number>();
		for (const entry of page) {
			const row = readEntry(entry);
			if (row === undefined) continue;
			rows.push(row);
			ids.push(row.userId);
		}
		// best first; a tie by UserId, so every server and every read shows the same order
		rows.sort((a, c) => (a.value !== c.value ? a.value > c.value : a.userId < c.userId));
		while (rows.size() > BOARD_TOP) rows.pop();
		this.resolveNames(ids);
		for (const row of rows) row.name = this.nameOf(row.userId).name;
		rankRows(rows);
		return { rows, at: host.clock() };
	}

	/** the rows of a cache without the developers seen on this server, ranked again */
	private visibleRows(cache: BoardCache): Array<BoardRow> {
		const out = new Array<BoardRow>();
		for (const row of cache.rows) {
			if (this.unranked.has(row.userId)) continue;
			out.push({ rank: row.rank, userId: row.userId, name: row.name, value: row.value });
		}
		if (out.size() !== cache.rows.size()) rankRows(out);
		return out;
	}

	/** where the asking survivor stands, and their own value on board `b` */
	private standingOf(userId: number, b: number): [BoardStanding, number] {
		const t = this.trackers.get(userId);
		if (t === undefined) return ["listed", 0];
		return [t.standing, math.max(0, t.eligible[b])];
	}

	/** the `top` request: the board as this server last read it (YIELDS when it must be read) */
	top(userId: number, board: BoardId): BoardResponse {
		const b = boardIndex(board);
		const cache = this.ensure(b);
		const [standing, mine] = this.standingOf(userId, b);
		if (cache === undefined) return { ok: false, reason: "unavailable", board, standing, mine };
		return {
			ok: true,
			board,
			rows: this.visibleRows(cache),
			age: math.max(0, math.floor(this.host.clock() - cache.at)),
			mine,
			standing,
		};
	}

	/** is `userId` on any board this server has read (however old the read) */
	private onABoard(userId: number): boolean {
		for (const c of this.caches) {
			if (c === undefined) continue;
			for (const row of c.rows) if (row.userId === userId) return true;
		}
		return false;
	}

	/** a card from the store, through the cache (YIELDS on a miss); [card, read ok] */
	private storedCard(userId: number): [BoardCard | undefined, boolean] {
		const host = this.host;
		const hit = this.cardCache.get(userId);
		if (hit !== undefined && host.clock() - hit.at < CARD_CACHE_S) return [hit.card, true];
		const store = host.cards();
		if (store === undefined || host.budget("get") < BUDGET_FLOOR.get) return [hit?.card, hit !== undefined];
		let raw: unknown;
		const ok = this.attempt(() => {
			const [value] = store.GetAsync<unknown>(tostring(userId));
			raw = value;
		}, [RETRY_DELAYS[0]]);
		if (!ok) {
			this.counts.failures += 1;
			return [hit?.card, hit !== undefined];
		}
		this.counts.cardReads += 1;
		const card = readCard(raw);
		if (this.cardCache.size() >= CARD_CACHE_MAX) this.cardCache.clear();
		this.cardCache.set(userId, { card, at: host.clock() });
		return [card, true];
	}

	/**
	 * The `profile` request (YIELDS): `target`'s card and place on each board. `inServer` says whether a UserId is a
	 * player of this server. Only a survivor the asker can see is looked up (see the header).
	 */
	profile(asker: number, target: number, inServer: (userId: number) => boolean): BoardResponse {
		if (!isBoardUserId(target)) return { ok: false, reason: "invalid" };
		if (target !== asker && !inServer(target) && !this.onABoard(target)) return { ok: false, reason: "gone" };
		if (this.unranked.has(target)) return { ok: false, reason: "gone" };
		const t = this.trackers.get(target);
		if (t !== undefined && t.standing !== "listed") return { ok: false, reason: "gone" };
		let card: BoardCard | undefined;
		let seen = -1;
		if (t !== undefined) {
			// in this server: the live numbers, and "here now"
			card = this.cardOf(t, 0);
			seen = 0;
		} else {
			const [stored, ok] = this.storedCard(target);
			if (!ok) return { ok: false, reason: "unavailable" };
			card = stored;
			if (card !== undefined) seen = math.max(0, this.host.time() - card.t);
		}
		if (card === undefined) return { ok: false, reason: "gone" };
		const ranks = new Array<number>();
		for (let b = 0; b < BOARD_IDS.size(); b++) {
			const cache = this.ensure(b);
			if (cache === undefined) {
				ranks.push(-1);
				continue;
			}
			let rank = 0;
			for (const row of this.visibleRows(cache)) {
				if (row.userId === target) {
					rank = row.rank;
					break;
				}
			}
			ranks.push(rank);
		}
		this.resolveNames([target]);
		const who = this.nameOf(target);
		const profile: BoardProfile = {
			userId: target,
			name: who.name,
			user: who.user,
			ranks,
			bestDay: card.bestDay,
			level: card.level,
			bosses: card.bosses,
			kills: card.kills,
			title: card.title,
			outfit: card.outfit,
			pet: card.pet,
			seen,
		};
		return { ok: true, profile };
	}
}
