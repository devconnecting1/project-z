# Audit — Data stores & analytics (Project Z)

Scope: `src/shared/game/save.ts`, `src/server/main.server.ts`, `src/server/save/*`, `src/server/admin/adminServer.ts`,
confronted with `CLAUDE.md`, `docs/MULTIPLAYER.md` §6, and Roblox's official docs (Context7 `/roblox/creator-docs`).
Read-only audit; nothing in the repo was changed.

A prior audit already exists at `docs/research/servidores-e-dados.md` (dated 2026-09-23 01:29, **before**
`titleRecord.ts`/`worldLog.ts`/the Studio-suffix stores existed — see its §3.6–§3.8, §4.2). Where this report
repeats one of its findings I say so and give the current status instead of re-discovering it from scratch.
This report's genuinely new ground is **analytics** (zero instrumentation exists) and **GDPR/erasure automation**
(also zero); the DataStore mechanics were already covered well.

---

## 1. Findings, prioritized

### F1 — [HIGH] No analytics instrumentation anywhere in the codebase

- **Doc guidance:** Roblox's Analytics dashboard (Creator Hub) is populated entirely by `AnalyticsService` calls
  you make yourself — funnel, economy, and custom events. Without them you only get the platform's own
  coarse metrics (visits, session length, D1/D7 via login presence), nothing about *where* in the game people
  drop off, *what* moves the coin economy, or *how far* a run gets before ending.
  - Funnel events: https://create.roblox.com/docs/production/analytics/funnel-events
  - Economy events: https://create.roblox.com/docs/production/analytics/economy-events
  - Custom events: https://create.roblox.com/docs/production/analytics/custom-events
  - Limits: https://create.roblox.com/docs/production/analytics/event-types
- **Code today:** `grep -rn "AnalyticsService" src` returns nothing. There is no funnel step, no economy
  event, no custom event anywhere — despite the save layer already tracking almost everything you'd want to
  log (`save.day`, `save.bestDay`, `save.zombieKills`, `save.deathCount`, `save.money`, the title unlocks).
- **Concrete change:** see the full plan in §2. The short version — hook `AnalyticsService:LogOnboardingFunnelStepEvent` /
  `LogEconomyEvent` / `LogCustomEvent` / `LogFunnelStepEvent` into places the server *already* mutates the
  save for exactly that reason (`server/sim/progress.ts` `creditDaySurvived`/`creditBossKill`, `server/sim/simulation.ts`
  `creditMidnight`/`creditDawn`, `server/main.server.ts` `handleAction`'s shop/rebirth branches).
- **Test note:** `LogCustomEvent`/`LogEconomyEvent`/`LogOnboardingFunnelStepEvent` **only send from the server,
  in a published game** — nothing shows up from a Studio playtest or an unpublished place. Verify against the
  dev/test experience that `docs/research/servidores-e-dados.md` §4.1 already says the project needs (separate
  experience, not just a separate place) — the same place split doubles as the analytics test environment.

### F2 — [HIGH] The GDPR/CCPA erasure path is 100% manual, with no webhook to catch a real request

- **Doc guidance:** Roblox operates its own "right to erasure" compliance program: when a user files a
  deletion request through Roblox, the platform sends a `RightToErasureRequest` webhook event
  (`{"EventType":"RightToErasureRequest","EventPayload":{"UserId":…,"GameIds":[…]}}`) to whatever URL you
  configured in the Creator Dashboard, and expects **you** to delete that user's data — Roblox gives you the
  Open Cloud `DeleteDataStores` API for standard and ordered stores to do it, with a reference Discord-bot
  implementation.
  - https://create.roblox.com/docs/cloud/webhooks/automate-right-to-erasure
  - https://create.roblox.com/docs/cloud/webhooks/webhook-notifications
  - https://create.roblox.com/docs/production/publishing/RTBF-and-creators
- **Code today:** no webhook receiver anywhere in the repo (`tools/`, `src/server/`). The *entire* erasure
  procedure lives in a paragraph of prose: `docs/MULTIPLAYER.md:586` — "apague a chave `<UserId>` em
  `ProjectZ_Save_v2`, `ProjectZ_Save_v1` e `ProjectZ_Titles` … e tire do documento único `ProjectZ_AdminLog`
  as entradas que citam esse UserId." If a real erasure request arrives, nothing in the game notices it —
  a human has to already know this page exists, remember to check it, and do the deletion by hand within
  whatever legal window applies.
- **Concrete change:**
  1. Register a webhook (Creator Dashboard → your experience → Webhooks) for `RightToErasureRequest`,
     pointing at a small handler (the docs' Python/Discord example is a fine template — any small server or
     a scheduled Cloud task works too).
  2. For `ProjectZ_Save_v2` / `ProjectZ_Save_v1` / `ProjectZ_Titles` (`src/server/save/stores.ts:44-55`), the
     handler can call the generic Open Cloud `DeleteDataStores` entry-delete on key `<UserId>` directly —
     these are one-document-per-player, exactly what the reference implementation assumes.
  3. `ProjectZ_AdminLog` (`adminServer.ts:41-45`) **cannot** use the generic delete: it is one shared list
     document (`AUDIT_KEY = "recent"`, `adminServer.ts:216-227`), so erasure there means the same
     read‑modify‑write `flushAudit` already does, filtering out entries whose `adminId` or `target` matches
     the erased UserId, then writing the filtered list back. Write this by hand; the off-the-shelf helper
     does not fit a document that mixes many users' data.
  4. `ProjectZ_Worlds` (`worldLog.ts`) holds no personal data (seed, day count, JobId, a death tally) and does
     not need to be touched.
- **Severity note:** this is not hypothetical risk-management filler — Roblox already runs this program for
  every experience with DataStores enabled; the only question is whether *your* game has a listener, and today
  it does not.

### F3 — [MEDIUM] No `UserIds`/metadata attached to any player-keyed DataStore write

- **Doc guidance:** `SetAsync`/`UpdateAsync` accept a `UserIds` table (and `DataStoreSetOptions:SetMetadata`
  for arbitrary metadata) specifically so Roblox's own tooling can associate a stored value with the player(s)
  it is about — the docs' own example calls this "content tracking."
  https://create.roblox.com/docs/cloud-services/data-stores (see "Set metadata with SetAsync and
  DataStoreSetOptions" / "Update metadata with UpdateAsync and DataStoreKeyInfo")
- **Code today:** every write to `ProjectZ_Save_v2` (`main.server.ts:377-387` `writeWithLock`) and
  `ProjectZ_Titles` (`titleRecord.ts:274-279` `storeTitleRecord`) calls `UpdateAsync(key, transform)` with no
  third argument. `keyInfo:GetUserIds()` on any of these documents today returns an empty table.
- **Concrete change:** in `writeWithLock` (`main.server.ts:377-387`) and `storeTitleRecord`
  (`titleRecord.ts:275-278`), have the transform's return tuple include `[player.UserId]` as the second
  element (`return $tuple(payload, [s.player.UserId])`) — one line each, no schema change, and it makes F2's
  automation strictly easier to audit later ("does this document actually carry this UserId's data?").
- **Priority:** medium — cheap, and it is the thing F2's automation would otherwise have to take on faith.

### F4 — [MEDIUM, still open] Admin audit log writes one hot key shared by every server in the universe

- **Status:** already found and fully analyzed in `docs/research/servidores-e-dados.md` §3.7 (its "B5") —
  re-verified here, **still unresolved in the current code**.
- **Doc guidance:** concurrent `UpdateAsync` from many servers onto the same key is exactly the "conflict"
  case the docs warn about, and the per-key write budget is **4 MB/minute regardless of server count** —
  unlike the per-experience budget, this one does not grow with player count.
  https://create.roblox.com/docs/cloud-services/data-stores/error-codes-and-limits
- **Code today:** `AUDIT_KEY = "recent"` (`adminServer.ts:42`), written by `flushAudit`'s `UpdateAsync`
  (`adminServer.ts:216-227`) from **every server process in the universe**, every `AUDIT_FLUSH_INTERVAL = 30 s`
  (`adminServer.ts:46`) plus once more at `BindToClose` (`adminServer.ts:270`).
- **Concrete change (unchanged from the prior audit's recommendation, cheapest option):** partition the key,
  e.g. `"recent:" + os.date("!%Y-%m-%d")` in `adminServer.ts:42`, and have the panel read the last two keys.
  One line; removes almost all of the cross-server contention.
- **Priority:** not blocking at today's server count; becomes a real problem as concurrent servers grow. Fix
  before it does, not after the first "audit log not saved" warning shows up for real.

### F5 — [LOW-MEDIUM] Retries don't distinguish retryable from permanent DataStore errors

- **Doc guidance:** the error-code reference splits failures into permanent/request-shaped errors (101–107:
  `KeyNameEmpty`, `ValueTooLarge`, bad `MaxValue`/`MinValue`/`PageSize`…) and transient/throttle errors
  (301–304, `DatastoreThrottled`, `InternalServerError`) — only the latter are worth retrying.
  https://create.roblox.com/docs/cloud-services/data-stores/error-codes-and-limits
- **Code today:** `loadWithLock` (`main.server.ts:334-366`) and `writeWithLock` (`main.server.ts:374-396`)
  treat every `pcall` failure identically: retry up to `RETRY_DELAYS.size()` times with the same backoff,
  regardless of the error string. The pre-write size check (`main.server.ts:455-459`, guarding the one
  realistic permanent error — `ValueTooLarge`) means this rarely bites in practice, but a different permanent
  error (a key that somehow isn't the expected UserId string, a bad JSON round-trip) would still burn all 4
  attempts and their delays before giving up — inside the same `LOCK_WAIT = 15 s` a join is waiting on, or the
  `SHUTDOWN_BUDGET = 25 s` a shutdown is racing.
- **Concrete change:** in the `pcall` failure branch, pattern-match `tostring(err)` for the known permanent
  codes (or just the ones that can plausibly occur here: 101, 102, 105) and return `"failed"` immediately
  instead of exhausting the retry loop. Low cost, mostly matters under time pressure (login, shutdown).
- **Priority:** low today (the size guard already covers the one error this project could realistically hit),
  worth doing opportunistically.

### F6 — [LOW, still open] Retry backoff has no jitter

- **Status:** already found in `docs/research/servidores-e-dados.md` §3.4, still true.
- **Doc guidance:** the canonical retry snippet is exponential backoff **with random jitter**, explicitly to
  avoid every server in the universe retrying in lockstep after a shared incident.
  https://create.roblox.com/docs/cloud-services/data-stores/player-data-purchasing
- **Code today:** `RETRY_DELAYS = [1, 2, 4]` / `SHUTDOWN_RETRY_DELAYS = [0.5, 1]` (`main.server.ts:68-69`) are
  fixed. Same for `worldLog.ts`'s `RETRY_DELAYS = [1, 2, 4]` (`worldLog.ts:35`).
- **Concrete change:** `task.wait(delays[attempt] + math.random() * delays[attempt])` at the retry sites
  (`main.server.ts:364,394`; `worldLog.ts:79`). One line per site.
- **Priority:** low with 6 players/server; matters at scale, during an actual DataStore incident.

### F7 — [LOW] `MemoryStoreService` is unused — correct today, three concrete future uses already on record

- **Doc guidance:** memory stores are the right tool for cross-server *ephemeral* shared state — access codes,
  presence, short-lived matchmaking/browser data — not for anything that must survive 45+ days.
  https://create.roblox.com/docs/cloud-services/data-stores-vs-memory-stores
- **Code today:** no `MemoryStoreService` reference in `src/`. Correct as-is: the session lock genuinely needs
  DataStore's durability (already noted in the prior audit, §3.6, and correct).
- **Where it *would* fit, already named in this project's own docs, not yet built:**
  1. A `ReservedServerAccessCode` per invited-solo-server session (`MemoryStoreHashMap`, TTL of a few hours) —
     the missing piece for "Play solo, then invite a friend," per `docs/research/servidores-e-dados.md` §1b.
  2. A day-range server browser, explicitly deferred in `docs/MULTIPLAYER.md:555` ("lista de servidores por
     faixa de dia via MemoryStore/MessagingService") — `MemoryStoreSortedMap` keyed by world day.
  3. As a `ProjectZ_AdminLog` overflow valve if F4's date-partition fix ever stops being enough — the docs
     literally describe "high throughput, low latency, ephemeral" as the audit-log use case.
- **Priority:** roadmap, not a defect. Restated here only so it's tied to the current file layout rather than
  left as a one-line mention in a doc from a different day.

### F8 — [LOW] No `OrderedDataStore` leaderboard yet — already planned, not started

- **Doc guidance:** `OrderedDataStore` is exactly the tool for a persistent global ranking (`bestDay`,
  lifetime `zombieKills`, `bossKills`) — separate write budget (`30 + numPlayers×5`/min) and read budget
  (`60 + numPlayers×40`/min) from the standard store, so it doesn't compete with the save's own quota.
  https://create.roblox.com/docs/tutorials/use-case-tutorials/data-storage/create-leaderboard
- **Code today:** none. `docs/CREATOR_HUB.md:102` already schedules this "depois da F2," and the prior audit
  (§3.8) correctly noted there was no case for it *yet* because `bestDay` was purely personal. That premise
  hasn't changed, but per `CLAUDE.md`'s "our game has to be better than the original" rule, a global "days
  survived" or "zombies put down" leaderboard is exactly the kind of social hook Dead Town doesn't have.
- **Concrete change (when picked up):** write alongside the existing save write, not instead of it — e.g. in
  `creditDaySurvived` (`progress.ts:133-149`) when `bestDay` advances, `SetAsync(tostring(userId), save.bestDay)`
  on a `"ProjectZ_BestDay"` `OrderedDataStore`. Read with `GetSortedAsync` for a top-N panel.
- **Priority:** roadmap, confirmed still not started.

### F9 — [LOW] Admin panel has no way to use DataStore's own version history

- **Doc guidance:** standard DataStores keep prior versions of a key for a retention window automatically;
  `GetVersionAsync`/`ListVersionsAsync`/`GetVersionAtTimeAsync` read them without any extra write-side code.
  https://create.roblox.com/docs/cloud-services/data-stores/index (Class reference: `DataStore`)
- **Code today:** `grep -n "VersionAsync" src` is empty. The prior audit (§3.8) noted this "comes for free" and
  chose not to instrument it; that's still a fair call for *storage*, but the admin panel
  (`src/server/admin/adminServer.ts`) has no *recovery* tool built on it either — today, undoing a bad admin
  edit or a corrupted write means hand-editing via Open Cloud, which the project's own research doc (§6.2)
  flags as unsafe to do while the player is online (bypasses the session lock).
- **Concrete change:** a narrow admin action — "show the last N versions of this save" (`ListVersionsAsync`)
  and "restore version X" (`GetVersionAsync` then run it through the existing `sanitizeStoredSave` +
  `enforceSaveInvariants` pipeline, `shared/game/save.ts:753-781`, before it ever reaches a live session) —
  gives a safe undo button without ever touching Open Cloud live. Not urgent; genuinely useful the first time
  an admin edit goes wrong.
- **Priority:** low, nice-to-have for the admin panel's own safety net.

### F10 — [INFO] Three independent `BindToClose` handlers share one shutdown budget, with no explicit priority order

- **Doc guidance:** `BindToClose` callbacks are given a shared **30-second** ceiling for the whole shutdown,
  not 30 seconds each; the platform's own tutorial pattern clears every other queued request for a key to
  make room for the final save. https://create.roblox.com/docs/cloud-services/data-stores/player-data-purchasing
- **Code today:** three separate registrations, each budget-bounded on its own terms but blind to the others:
  `main.server.ts:1041` (player saves + leaving-title-records, `SHUTDOWN_BUDGET = 25 s`),
  `adminServer.ts:270` (`flushAudit()`, one unretried attempt, effectively instant),
  `worldLog.ts:96` (`flush(SHUTDOWN_DELAYS)`, ≤ ~1 s). All three can run concurrently and all draw from the
  *same* per-experience `StandardWrite`/`StandardRead` budget (`UpdateAsync` spends both,
  per the docs' Experience Limits note) inside the same 30 s window.
- **Why this is informational, not a bug:** at today's volumes (audit/world-log writes are rare; player saves
  are the overwhelming majority of shutdown traffic) there is no real contention. It's recorded here because
  nothing in the code documents *why* it's safe to have three uncoordinated shutdown writers, and the answer
  ("player saves so outnumber the other two that contention can't happen yet") is exactly the kind of
  assumption that stops being true quietly as `ProjectZ_AdminLog`/`ProjectZ_Worlds` traffic grows.
- **Concrete change:** none required now; if F4 or a busier admin/world-reset cadence ever makes this tight, the
  fix is to have `adminServer.ts`/`worldLog.ts` check `recordBeforeRelease`'s pattern
  (`main.server.ts:428-433`, `GetRequestBudgetForRequestType(Enum.DataStoreRequestType.UpdateAsync)`) before
  their own shutdown flush, so they yield budget to player saves instead of racing them.

---

## 2. Analytics plan

None of this exists today. Every event below is written against a real hook already in the code — no new
counters need inventing, and only two steps need a new client→server signal (the rest are already
server-side decisions). All `AnalyticsService` calls **must run on the server, in a published place** — none
of this will show up in a Studio playtest.

Sizing check first, so the plan isn't guessed blind: the global cap is **120 + 20×CCU events/minute**
(`event-types.md`) — 240/min at 6 players. Worst realistic case below (all 6 players die, buy something, and
cross a night-milestone in the same minute) is on the order of 20 events/min. No event type gets near its own
ceiling either (10 funnels max, 100 steps/funnel, 10 economy resource types, 100 custom event names — this
plan uses 1 currency, 2 funnels, and 4 custom event names).

**Important design constraint applied throughout: never log per-kill.** `LogCustomEvent` could technically
log every zombie kill, but a horde fight can produce several kills per second across 6 players — that alone
would blow the 240/min global budget in a single fight. Every kill-related number below is logged as an
**aggregate at a natural checkpoint** (death, day-milestone, run end), never as it happens.

### 2.1 Onboarding funnel — `LogOnboardingFunnelStepEvent` (funnel: built-in "Onboarding")

| Step | Name | Fire point |
|---|---|---|
| 1 | `"Joined"` | `src/server/main.server.ts` — inside `loadSession`, right after `status` is set to `"new"` (`main.server.ts:549`, `status = "new";`). Gate on `"new"` specifically (not every `PlayerAdded`) so the funnel measures brand-new players, not every return visit. |
| 2 | `"Tutorial started"` | `src/client/onboarding/index.ts:93-98` — `if (ctx.save.firstInstall) { … c.start(…) }`. This is client-side; needs a new client→server signal (see below). |
| 3 | `"Tutorial finished or skipped"` | Either `src/client/onboarding/index.ts:101` (`ctx.save.firstInstall = false;`, coach ran to completion) or `src/client/ui/survivor.ts:430` (`declineTutorial(ctx.save)`, player answered "No"). Same signal as step 2, different step number. |
| 4 | `"First night survived"` | `src/server/sim/simulation.ts:481` — `if (lived && this.pays(sp)) this.unlockTitle(sp, TitleId.Survivor);` inside `creditDawn`. Already server-side, already the exact moment; no new plumbing. |

**New plumbing needed for steps 2–3 only:** the client already has a rate-limited, validated intent channel
(`src/server/main.server.ts:236-260`, `startIntentListener`/`onIntent`) built exactly for "client tells server
about a UX moment, server decides whether to believe it." Add one more small, validated message on that
channel (mirroring the doc's own example: a step number checked against a `maxStep`, `funnel-events.md`
"Server-side event code for onboarding funnel") rather than trusting an arbitrary client payload.

### 2.2 Economy events — `LogEconomyEvent`

Currency: `"Coins"` (matches `save.money`). Transaction types use the built-in vocabulary where it fits.

**Sources:**

| Event | Fire point | Transaction type |
|---|---|---|
| Welcome gift | `src/server/main.server.ts:497` — `if (withGift) save.money = ECONOMY.STARTING_COINS;` inside `freshSave` | `Onboarding` |
| Day survived (+ milestone bonus) | `src/server/sim/progress.ts:133-149` `creditDaySurvived`, called from `src/server/sim/simulation.ts:440` | `Gameplay` |
| Boss kill reward | `src/server/sim/progress.ts:86-93` `creditBossKill`, called from `progress.ts:495-499` `creditBoss` | `Gameplay` |

**Sinks:**

| Event | Fire point | Transaction type |
|---|---|---|
| Shop pack purchase | `src/server/main.server.ts:955-958` (`buyPack` branch of `handleAction`) | `Shop`, itemSKU = pack name |
| Costume purchase | `src/server/save/costumes.ts:57` (`save.money -= price;` inside `buyCostume`) | `Shop`, itemSKU = costume name |
| Rebirth (pay to continue after death) | `src/server/main.server.ts:990-992` | `ContextualPurchase` (this is literally the "extra lives" example in the docs) |

Every call passes the balance *after* the change (`save.money`, already current at each of these sites) as
required by the API.

### 2.3 Night-survival funnel — `LogFunnelStepEvent` (custom funnel: `"NightSurvival"`)

One `funnelSessionId` per life — `tostring(save.runRev)` is already the exact identifier the save uses to
mean "this life, not a later one" (`shared/game/save.ts:137`), so no new id needs generating.

Steps chosen at the difficulty cliffs the game already has (`difficultyOfDay`, `shared/game/save.ts:366-368`,
which steps up at day 15 and day 30) rather than one step per day — that keeps this under the 100-steps
ceiling by two orders of magnitude and asks the one question that matters: *where does the difficulty curve
lose people?*

| Step | Day |
|---|---|
| 1 | Night 1 |
| 2 | Night 3 |
| 3 | Night 7 |
| 4 | Night 15 (difficulty 1) |
| 5 | Night 30 (difficulty 2) |
| 6 | Night 50 |

**Fire point:** `src/server/sim/simulation.ts:448` — inside `creditMidnight`, right where
`creditLifeNight(sp.save)` already runs and already knows the new `sp.save.day`. Compare against the table
above and fire the matching step (or none, most nights).

### 2.4 Custom events — `LogCustomEvent` (aggregates, not per-kill)

| Event name | Value | Fire point |
|---|---|---|
| `"RunEndedAtDay"` | `save.day` at the moment the run ends | `src/server/main.server.ts:993` (`if (!due) save.deathCount += 1;`, the death→rebirth-or-not branch of `handleAction`) and the `"newRun"` give-up path (`src/server/main.server.ts:1003`, `resetRun(save)`) — this is the single most useful roguelite retention number: how far people get before stopping. |
| `"BestDayRecord"` | new `save.bestDay` | `src/server/sim/progress.ts:137` (`creditDaySurvived`), only when `save.bestDay` actually increased — tracks the long-tail of how far the population's best runs reach, separate from any one life ending. |
| `"WorldEndedAtDay"` | `entry.days` (days the world lasted, MP-22) | `src/server/save/worldLog.ts:99` (`record(entry)`) — already computes exactly this value server-side; log it once per survivor who was in that world when it ended, at the same call site (`onWorldWiped` in `server/net/mpHost.ts`, which is what calls `worldLog.record`). |
| `"ZombiesKilledThisRun"` | lifetime-kills delta since the run started (needs a per-run baseline the way `bossesAtStart` is already tracked client-side in `client/onboarding/index.ts:34`) | Same call sites as `"RunEndedAtDay"` above — log kills-this-run alongside days-this-run at the moment a run ends, never per-kill. |

---

## 3. What is already done right

- **Session lock is atomic and correctly designed.** The lock is read and (re)written inside the *same*
  `UpdateAsync` transform as the data (`main.server.ts:338-352` load, `377-387` write) — exactly the platform's
  own `SessionLockedDataStoreWrapper` pattern, not a separate read-then-write race.
- **A read failure never becomes an overwrite.** `main.server.ts:556-560`: an unreadable save puts the session
  in `status: "error"`/read-only rather than starting a fresh save over the top of one that merely couldn't be
  read. This is the single most important DataStore safety property and it's handled correctly.
- **The 4 MB value ceiling is guarded pre-emptively**, not discovered via a failed write:
  `MAX_STORED_LENGTH = 3900000` (`main.server.ts:72`) checked against the actual `JSONEncode` length
  (`main.server.ts:455-459`) before every write attempt.
- **`UpdateAsync`'s dual-budget cost is correctly modeled.** The autosave loop and the title-record write gate
  both check `GetRequestBudgetForRequestType(Enum.DataStoreRequestType.UpdateAsync)`
  (`main.server.ts:1072`, `titleRecordHealthy`'s caller at `main.server.ts:428-433`) rather than assuming a
  separate read or write quota — matching the docs' explicit note that `UpdateAsync` spends both.
- **Studio and production cannot collide.** `server/save/stores.ts`'s `STUDIO_SUFFIX` gives every store a
  different name under `RunService:IsStudio()`, closing exactly the "a Studio playtest overwrites a real
  player's save" failure mode the official docs warn about (`error-codes-and-limits.md`'s "Enable Studio
  Access" note) — and it does it in one place that every store name in the project routes through
  (`SAVE_STORE`, `LEGACY_STORE`, `ADMIN_LOG_STORE`, `WORLD_LOG_STORE`, `TITLE_STORE`, all via `storeName()`).
- **Version migration is additive and rollback-safe, four versions running (v1→v5).** Every new field is read
  with its own fallback (`readProgress`, `shared/game/save.ts:570-621`), unknown keys are silently dropped by
  older code, and `titleRecord.ts` specifically defends against a *rollback* silently erasing what MON-05
  earned by keeping a second, independent document a rolled-back server never opens — with an `epoch` field
  to ensure a stale record can never resurrect something an admin reset on purpose
  (`titleRecord.ts:24-31`,`134-165`). This is materially more careful than the median Roblox save system.
- **`BanAsync`/`UnbanAsync`/`GetBanHistoryAsync` are used correctly, natively.** No parallel DataStore-based
  ban list reinventing what the platform already provides — `adminServer.ts:484-521` uses the full documented
  field set and paginates the ban history with `GetCurrentPage`/`AdvanceToNextPageAsync` rather than assuming
  a flat list.
- **`MemoryStoreService` and `OrderedDataStore` are correctly *not* used yet.** There is no half-built
  leaderboard or matchmaking queue lying around unused — both were evaluated, both have a clear "when this
  becomes worth it" trigger already written down (this report's F7/F8), which is a healthier state than
  either silence or a speculative unused system.
- **The world log and admin log both use `UpdateAsync` (never `SetAsync`) for a shared, multi-server-appended
  document**, correctly treating every append as read-modify-write on whatever other servers left
  (`worldLog.ts:68-72`, `adminServer.ts:216-227`) — the right primitive for "many writers, one document."
- **Writes that can wait, do.** The title record explicitly avoids rewriting on every autosave
  (`titleRecordDue`, `titleRecord.ts:120-131`, keyed on a real change — a title earned, a kill-count step, or
  leaving) and the world log never blocks the reset it describes (`worldLog.ts:24-25`, written on its own
  thread, after the new town is already up). Both are exactly the "cheap by design" discipline the docs ask
  for around DataStore write budgets.
