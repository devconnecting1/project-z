# Project Z — Luau scripting quality and performance audit

Area: Luau scripting and performance (server sim, client loop and renderer, register limit, save-path error handling).
Repo: `/home/user/project-z` @ `402fa78` (main). Read-only audit: nothing in the repo was changed.

## How this was done

- **Official docs, read through Context7:** `/websites/create_roblox`, `/roblox/creator-docs`, `/roblox-ts/roblox-ts`, `/websites/roblox-ts`, plus the Luau site (`/luau-lang/site`) for GC and closure behaviour. URLs are cited per finding.
- **roblox-ts behaviour checked in its compiler source** (`node_modules/roblox-ts/out/...`, v3.0.0) and by compiling small test files in a scratch project.
- **Real Luau numbers, not only Node.**
  - I downloaded the official Luau CLI (release of 2026-09-18) into the scratchpad.
  - I ran the **actual compiled output** of `out/shared/game/physics.luau` and `out/server/sim/flowField.luau` on a synthetic town: 22,400 × 16,640 u, 512 u solid grid, about 360 walled buildings, trees and cars.
  - Modes: `-O1` (Studio's default), `-O2` (live default) and `-O2 --codegen` (native).
  - Harness: `scratchpad/luaubench/bench.luau`, `buf.luau`, `loops.luau`. The bench asserts that each variant gives identical results.
  - CPU: 4-core Xeon at 2.8 GHz, shared with other agents, so the numbers are noisy (±30 %). I report best-of-N and ranges from two full runs. Roblox server hardware will differ. **Read ratios, not absolute times.**
- **Real register counts:** I compiled every `out/**/*.luau` with `luau-compile --null`, and measured each module's real local headroom by prepending non-constant locals until compilation fails.
- **Node:** `node tools/test-ai.mjs --bench`.
  - [11] 6 survivors + 150 zombies: avg 2.2–2.5 ms per tick, p95 6.7–8.4 ms, worst step up to 41 ms.
  - This is V8 with a JIT, so it only gives relative weights. The per-phase split: the zombies step is about 70 % of a tick and the field about 18 %.

---

## 1. Prioritised findings

Severity scale: **High** (budget or correctness at the current scale), **Medium** (measurable or latent risk), **Low** (hygiene or small gain).

### F1 — High — Native code generation is off, and roblox-ts 3.0.0 can turn it on per file

- **Docs**
  - [Native code gen](https://create.roblox.com/docs/luau/native-code-gen): server scripts can compile to machine code. It suits "a lot of numerical computation without using too many heavy Luau library or Roblox API calls", especially "mathematical operations on tables and especially buffer types".
  - Only functions are compiled natively. Use it selectively: it costs startup time, memory, and there is a global limit on native code.
  - Verify with the Script Profiler's `<native>` tag and `debug.dumpcodesize()`.
  - Directives: [comments](https://create.roblox.com/docs/luau/comments).
- **Code today**
  - No file has `--!native`.
  - The hot server path is pure numeric Luau: `server/sim/flowField.ts` (Dial's Dijkstra), `shared/game/physics.ts` (circle vs AABB, rays), `shared/game/world.ts:359` (`querySolids`), `shared/sim/ai/*` (zombie brain, spatial hash, flank, perception), `server/net/interest.ts`, `shared/net/codec.ts`.
- **roblox-ts: verified.**
  - A TypeScript file whose first line is `//!native` (or `//!optimize 2`) is emitted with `--!native` as the Luau file's first line, above `-- Compiled with roblox-ts v3.0.0`.
  - Source: `transformSourceFile.js:163-168` hoists leading comments whose text starts with `!`.
  - It must be the **first** comment in the file: a `/* ... */` header before it stops the hoist.
  - Per-function `@native` **cannot** be expressed in TypeScript. To go finer than a file, split the hot functions into their own modules.
  - roblox-ts emits no Luau type annotations, so native code cannot specialise by type. The numbers below were measured on exactly that untyped output, so they are representative.
- **Measured (Luau CLI, `-O2` against `-O2 --codegen`, real compiled code)**

  | Workload | Interpreted | Native | Speed-up |
  |---|---|---|---|
  | Flow field, per expanded cell | 2.6–4.0 µs | 1.0–1.7 µs | ×2.3–2.7 |
  | `MultiFlowField:heading` | 25–31 µs | 12–14 µs | ×2.1 |
  | `moveActor` (1.5 u step, r = 16) | 1.7–2.6 µs | 0.95–1.8 µs | ×1.5–1.8 |
  | `querySolids` 48×48 | 1.2–2.1 µs | 0.75–1.4 µs | ×1.6 |

- **Change**
  1. Add `//!native` as line 1 of the server-hot modules: `server/sim/flowField.ts`, `shared/game/physics.ts`, `shared/sim/ai/{zombieBrain,spatialHash,flank,perception,memory,alert,context}.ts`, `server/sim/{zombies,projectiles,history,combat}.ts`, `server/net/{interest,replication}.ts`, `shared/net/codec.ts`.
  2. Move the solid-grid functions (`cellCol`, `cellRow`, `querySolids`, `pointInSolid`, `isBlocking`, grid insert and remove) out of `shared/game/world.ts` into a small `shared/game/solidGrid.ts` marked native. `world.ts` is 2,214 lines of generator that runs once per town, which is exactly what the docs say not to compile natively.
  3. Do **not** mark UI or client files.
  4. Treat any client-side gain as unverified: the docs describe server scripts.
- **Gain:** roughly halves the zombie, field and physics share of the tick. See F2 and F3 for the arithmetic.
- **Risk:** Low. The docs state behaviour is identical and all APIs keep working. Node tests are unaffected, since the directive is a comment. Watch startup time and `debug.dumpcodesize()`: the limit is 1 M instructions per script.

### F2 — High — The flow field runs its full cell budget every tick, and that budget costs more than §3.2 assumed

- **Docs:** [Improve performance — script computation](https://create.roblox.com/docs/performance-optimization/improve) says to spread work across frames and to enable native code gen for server scripts. [Design for performance](https://create.roblox.com/docs/performance-optimization/design) gives a 16.67 ms frame budget and says to avoid per-frame calculations that are not needed.
- **Code today**
  - `server/sim/zombies.ts:68` sets `FLOW_CELL_BUDGET = 1000`. Its comment assumes about 2 µs per cell (2 ms). `zombies.ts:70` sets `FLOW_MIN_TICKS = 6`.
  - `updateField` (`zombies.ts:220-238`) starts a new rebuild as soon as the previous one finishes and 6 ticks have passed.
  - A rebuild is 10.6 k cells with 6 survivors together, or 40 k spread out (test-ai [11]). At 1,000 cells per tick that is 11 to 40 ticks, far longer than 6.
  - So **whenever anyone is in the world, the field spends its full 1,000 cells every tick.**
  - Measured in Luau: 1,000 × 2.6–4.0 µs = **2.6–4.0 ms per tick interpreted.** That alone is over the §3.2 2 ms slot, and about half of the 6 ms p95 target.
  - It also rebuilds when nothing changed. A group holding a barricade at night re-runs the same Dijkstra about 5 times a second.
- **Change**
  1. F1 (native): 1.0–1.7 ms per tick.
  2. **Skip unchanged rebuilds.** Before `startRebuild`, compare each source's cell and `seed` with the last completed field, and check whether any tile was dirtied since. If nothing changed, set `flowWait` and return. Cost while survivors hold a position: 0.
  3. Later, and only with native: store tile layers in `buffer`s: `stat`/`grid` as u8, `dist` as u32, `owner` as i8.
     - Grid sweep microbench (`buf.luau`): native buffers take 12–13 ns per cell against 21 ns for native tables (×1.6), and use **6.4× less memory**.
     - Interpreted, buffers are 20–35 % *slower*, so only do this together with F1.
     - The static-layer cache keeps every tile ever walked (up to 1,452 tiles, about 8 KB each as tables, about 0.5 KB as buffers).
- **Gain:** 2.6–4 ms per tick down to 0–1.7 ms. **Risk:** Low for steps 1–2. The skip rule must include dirty tiles and the downed `seed`. Step 3 is a medium refactor, covered by `test:ai`.

### F3 — High — `MultiFlowField.heading()` recomputes the same downhill chain per query

- **Docs:** as F2. [Luau performance guide](https://luau.org/performance): method calls and `__index` chains cost real calls, and cross-module functions are not inlined.
- **Code today**
  - `server/sim/flowField.ts:623-650` `heading()` walks up to 4 `downhill()` steps.
  - Each `downhill()` (`:575-601`) makes up to 24 `resolveFront` calls and 24 `gridOf`/`distOf` method calls, plus `lineFree` (`:604-616`).
  - `chaseHeading` calls it for every zombie whose `navDue` fires: 30 Hz in the near ring, so about 75 calls per tick with 150 near zombies.
- **Measured**
  - Interpreted: 25–31 µs per call, so **≈1.9–2.3 ms per tick**.
  - With `downhill(c)` memoised per front generation: 8–10 µs interpreted and **3.5–3.8 µs native**, with identical headings (asserted in the bench).
- **Change:** a per-tile `down` array taken from the existing pool (`acquire`/`release`), with -2 meaning "unknown". Fill it lazily in `downhill`, reset it in `swap()`. `pathCells` and `targetOf` are unchanged.
- **Gain:** about 1.9 ms per tick down to about 0.3 ms per tick with F1. **Risk:** Low: pure function of the front field. Pinned by `test:ai`.

### F4 — Medium — Every `moveActor`, `resolveCircle` and `raycast` call returns a fresh table on the hottest path

- **Docs**
  - [MicroProfiler tag reference — GC](https://create.roblox.com/docs/performance-optimization/microprofiler/tag-table): "Pool tables and other collectable objects or try to reduce creating temporary tables."
  - Luau's GC is incremental and paced by allocation: the allocating code pays for it ([Luau API — GC](https://luau.org/performance)).
- **Code today**
  - `shared/game/physics.ts:81` returns `{x, y, hit}` per resolve step, and `:116` again per `moveActor`, so 2 tables per call.
  - `:215` returns `{dist, solid}` per `raycast`, which is also the path of `segmentClear`.
  - Callers: `zombieBrain.ts:1407` (every zombie, every tick), `:1448` (contact push-back), `:1297` (jumpers), LOS (`T.LOS_BUDGET = 24` per tick), `segmentClear` in `chaseHeading` and the charger, `projectiles.ts:162/172/211/251` (per projectile per tick), `playerMove` (players and client prediction replays).
  - Estimate: about 23 k tables per second from `moveActor` plus about 3 k per second from rays. That is about 75 % of all per-tick churn (see §1b).
- **Measured:** writing results into one reused module table and using a numeric `for` (`physics_fast.luau`) makes `moveActor` 1.35–2× faster: 2.2 → 1.1 µs interpreted and 1.5 → 0.74 µs native. Results are identical.
- **Change**
  - Keep module-level result objects, like `stride` in `zombieBrain.ts:46` and `sampleInto` in `history.ts:131` already do. For example, `const MOVE: MoveResult = {x:0,y:0,hit:undefined}`, returned by `moveActor`, and `resolveCircleInto` writing to a private scratch object.
  - Do the same for `raycast`, returning a module `RAY` object.
  - Document "copy the fields before the next call". Every current caller already reads `res.x`/`res.y` immediately.
- **Risk:** Low–Medium: aliasing if a caller keeps the object. Grep the callers; `test:sim`, `test:ai`, `test:combat` and `test:predict` cover it.

### F5 — Medium-High (robustness) — The save path's last write can be skipped, or blocked for the rest of the session

- **Docs:** [Data stores — error codes and limits](https://create.roblox.com/docs/cloud-services/data-stores/error-codes-and-limits) says to wrap data store calls in `pcall`. The code already does this for the API calls, but not for its own steps around them.
- **Code today** (`server/main.server.ts`)
  - `flush` sets `s.writing = true` at `:446`, then runs `syncTitleRecord` (`:453`) and `HttpService.JSONEncode(s.save)` (`:454`) outside any `pcall`. Only the `UpdateAsync` inside `writeWithLock` is protected.
    - If either throws, `s.writing` stays `true` for good.
    - Every later `flush` then waits 30 s in `waitUntil` (`:442`) and returns `false`, so that player is never saved again this session.
  - The PlayerRemoving handler (`:1024-1039`) runs `processPending`, then `mpHost?.release(player, s.save)` (the sim's bookkeeping), then `flush`, then `sessions.delete` and `releasing.delete`, all unguarded.
    - A throw in `release` or `processPending` skips the final write. That loses up to 60 s of progress, and leaves the lock in place until `LOCK_STALE` (300 s).
    - It also leaks the session, and its `Player`, in `sessions`, and leaves the UserId in `releasing`.
  - BindToClose's `remaining -= 1` (`:1056`) is skipped on a throw. Shutdown then just waits the full 25 s.
- **Change**
  - `const [ok, err] = pcall(() => mpHost?.release(player, s.save)); if (!ok) warn(...)`. The sim must never block the last write.
  - Wrap the body of `flush` so `s.writing = false` always runs: `pcall` the section, reset, then re-report.
  - In PlayerRemoving, run `sessions.delete` and `releasing.delete` unconditionally, after a `pcall`ed flush.
  - Use plain `pcall` rather than TypeScript `try/finally`. The repo has no `try` blocks, and `TS.try` is pcall-based anyway.
- **Gain:** closes a silent progress-loss path. **Risk:** Low. Covered by `test:save` and `test:body`; add a case that makes `release` throw.

### F6 — Medium — The server tick is invisible to the MicroProfiler, and errors lose their traceback

- **Docs**
  - [MicroProfiler](https://create.roblox.com/docs/performance-optimization/microprofiler/use-microprofiler): `debug.profilebegin` and `debug.profileend` add custom labels.
  - [debug.setmemorycategory](https://create.roblox.com/docs/reference/engine/libraries/debug) tags memory, shown in the [memory categories](https://create.roblox.com/docs/studio/optimization/memory-usage) view.
  - [Error Report](https://create.roblox.com/docs/production/analytics/error-report) shows server and client errors **and warnings** with stack traces.
  - [ScriptContext.Error](https://create.roblox.com/docs/reference/engine/classes/ScriptContext) fires only for uncaught errors.
- **Code today**
  - There is no `debug.profilebegin` anywhere in `src`.
  - `ZombieWorld.nowMs` and `cost` (`zombies.ts:96-98`, `:248-269`) exist but are never wired on the live server; only tests set them.
  - The Heartbeat guard (`mpHost.ts:548-590`) uses `pcall` and logs `tostring(err)`. There is no traceback, and repeats of the same message are dropped silently.
- **Change**
  - Give the pure modules an injected `profile?: {begin(label): void; end(): void}`, like `nowMs`, so Node tests stay pure.
  - mpHost sets it to `debug.profilebegin`/`profileend`. Labels: `PZ.advance`, `PZ.horde.clock/population/field/zombies/bosses`, `PZ.combat`, `PZ.repl.world/fx/snap`.
  - Wire `nowMs = () => os.clock() * 1000` and publish `cost.*` once a second, next to `pz_tick_p95_ms`.
  - Use `xpcall(body, debug.traceback)` and put the traceback in the first `warn` for each message. Keep a `pz_tick_errors` counter attribute.
  - Call `debug.setmemorycategory("PZ.sim")` at the start of the Heartbeat body.
- **Gain:** every later decision (including Parallel Luau) becomes measurable in Studio and live. **Risk:** None. `profilebegin` costs very little.

### F7 — Medium — `main.client` register budget: 31 locals of real headroom

- **Docs:** Luau's hard limit is 200 active locals per function. The real error is `Out of local registers when trying to allocate X: exceeded limit 200`, reproduced with `luau-compile`.
- **Code today**
  - The real peak, measured by the compiler, is **169/200** for `out/client/main.client.luau`. `check:registers` reports 173.
  - The heuristic (`tools/check-registers.mjs:41-55`) counts the 4 numeric `const` locals (`AUTOSAVE_SEC`, ...), which Luau constant-folds at O1 and O2 and which therefore use no register.
  - Real peak against the checker for other modules: `netClient` 141 vs 149, `widgets` 154 vs 163, `protocol` 110 vs 166, `zombieBrain` 105 vs 105.
  - The checker can also *under*-count: locals inside top-level `do` blocks are indented, so it skips them.
  - In `main.client.ts:1-61`, about 80 import locals remain: every named binding is one local. There are also about 27 top-level `let` state variables (`:94-159`) and about 60 top-level functions.
- **Change**
  1. Replace the multi-name imports with namespace imports: `shared/game/save` (7 names), `net/netClient` (7), `onboarding` (5), `audio` (4), `craftSystem` (3), `shared/game/player` (3), `bootstrap`, `shop` ×2, `popup`, `widgets`, `equips` (2 each). **Saves about 41 locals.**
  2. Fold the run-state `let`s into one `const run = {...}` table, as `lobbyNav` (`:137`) already does. **Saves about 24.**
  3. Move the MP-21 dawn-wait flow (6 functions, 4 lets) into `client/dawnWait.ts`.
  4. Prefer `const enum` to `as const` objects for flags. Verified: a `const enum` is inlined as literals and costs 0 locals and 0 lookups; an `as const` object costs 1 local.
  5. In CI, pin a Luau release and run `luau-compile --null` over every `out/**/*.luau`. This catches **every** load-time compile limit (locals, upvalues, 255 registers, constants), not only the one the heuristic models. Report the real headroom with the padding probe used here: prepend `local _padN = math.random()` lines until compilation fails.
- **Gain:** about 65 locals of headroom on the file that breaks boot. **Risk:** None at runtime. Namespace access in UI flow code costs nothing measurable.

### F8 — Medium — Client view layer: tens of thousands of short-lived objects per second

- **Docs:** as F4 (MicroProfiler GC tag). [Design for performance](https://create.roblox.com/docs/performance-optimization/design) warns about per-frame work.
- **Code today**
  - 83 of 123 `drawRect`/`drawCircle`/`drawSegment` call sites pass an inline `SpriteOpts` literal, one table per sprite per frame. Examples: `client/view/actorsView.ts:332,370,381`, `humanoidView.ts:57,66,79,95`.
  - `drawHumanoid` makes 3–4 `Color3.Lerp` userdata values per zombie per frame (`humanoidView.ts:48-52,93-94`).
  - `GameLoop.shadowOffset` returns a new table per actor (`gameLoop.ts:745-754`).
  - The client light list is rebuilt with new tables every frame (`gameLoop.ts:999-1033`). The server AI already pools its lights (`zombieBrain.ts:66-87`).
  - Snapshot decode allocates the arrays and one table per entity for every part (`protocol.ts:759-806`).
  - Estimate with 90 zombies on screen at 60 FPS: about 43 k option tables, 18 k `Color3`, 5 k shadow vectors and 2 k snapshot tables per second.
  - The renderer itself is exemplary: sprite pool and property cache (`renderer.ts:478-540`), and the no-allocation `cam.project` (`:220-222`).
- **Change**
  - Reuse module-level `SpriteOpts`, as `worldView.ts:108` (`ART`), `cosmeticsView.ts:56` and `buildingSigns.ts:256` already do. Add a helper that sets every field so no stale `stroke` or `image` carries over.
  - Precompute each zombie type's body, dark and rim colours, and quantise the hit flash (for example 8 steps) into a cached array.
  - Make `shadowOffset` write to an out-parameter.
  - Pool client lights.
- **Gain:** lower GC time on phones (check the MicroProfiler GC tag). **Risk:** Low; `test:hud` and `test:cosmetics` render paths cover it.

### F9 — Medium (measure first) — The client draws in Heartbeat, a frame after input

- **Docs:** [Task scheduler — best practices](https://create.roblox.com/docs/performance-optimization/microprofiler/task-scheduler): "Only tasks that must be done after input but before rendering should be done in such a way, like camera movement… use BindToRenderStep".
- **Code today:** `main.client.ts:782-829` runs `loop.update` (input, prediction, camera follow) and `loop.render` (every Frame write) in `RunService.Heartbeat`, which fires after physics. What the player does is shown one frame later than it needs to be.
- **Change:** try `RunService.BindToRenderStep("PZ.view", Enum.RenderPriority.Camera.Value + 1, ...)` for input sampling, own-player prediction, camera and `render()`. Keep the network, day/night, particles and audio in Heartbeat.
- **Gain:** about one frame (16 ms) less input-to-display latency for the local survivor. **Risk:** Medium. Render-step work sits on the critical path to the frame, so measure the frame time before and after in the MicroProfiler.

### F10 — Low-Medium — roblox-ts compiles most `for` loops to a slower `while` form

- **Evidence**
  - Compiler source: `transformForStatement.js`, `transformForStatementOptimized`.
  - A `for (let i = a; i < b; i++)` becomes a Luau numeric `for` **only** when `a` and `b` are "probably integer": a numeric literal, arithmetic on literals, an `arr.size()`, or a literal type.
  - A plain `number` variable bound (`n`, `r1`, `gx1`, `steps`) falls back to `while true` with a `_shouldIncrement` flag.
  - `out/` has **567** such loops, including `querySolids` (`world.luau`), `computeSeparation`, `moveActor`, flow-field fills and rasterise, and 18 in the renderer.
- **Measured (`loops.luau`):** the fallback costs 1.5× per iteration: 20 against 13.6 ns interpreted, 7.9 against 5.3 ns native. It matters only for long, tight loops. For `querySolids` (1–4 cells) the gain was within noise.
- **Change:** use `for (const i of $range(a, b - 1))`, verified to compile to `for i = a, b - 1 do`, or `i < arr.size()`. Use `new Array<number>(n, fill)` for fixed arrays; it compiles to `table.create(n, fill)` ([roblox-ts constructors](https://roblox-ts.com/docs/api/constructors)). Candidates: `flowField.ts:166-175` `acquire`, `history.ts:80-87` tracks, `players.ts:160` `newViewRing`. Add a lint rule for the pattern.
- **Risk:** None. Note that `$range` takes an **inclusive** end.

### F11 — Low — Remaining per-tick allocations on the server (small, cheap to fix)

- **Docs:** as F4. Luau closure caching: a closure is reused only when it has no upvalues, or all its upvalues are immutable and module-scope ([Luau performance](https://luau.org/performance)).
- `shared/sim/perception.ts:62-69` `senseRanges` returns a new table, and `zombieBrain.ts:1492-1498` builds a new conditions table too: 12 per tick. Write into `refs.ai.senses[i]` in place.
- `zombieBrain.ts:383` `structureBuild.push({...})` for each lit structure on each sweep. Pool it like `lights`.
- `server/sim/zombies.ts:353` `zombiesNear` builds a new `found` array per call. Use a scratch array.
- `shared/net/fxWire.ts:138-147` `fxPosition` returns a new `{x,y}`, and `replication.ts:806` calls it **per event per viewer**. Hoist it out of the viewer loop.
- `sim.players()` (`simulation.ts:582-589`) copies the roster. It is called in per-tick replication paths (`replication.ts:716,734,768,796,839`). Expose a read-only `roster()` for loops that cannot see a join or leave; keep the copy in `welcome`.
- `decodeInput` (`protocol.ts:308-334`) builds a `NetReader`, the packet, an array and 3 command tables per packet at 60 Hz × 6 players, and 2 of the 3 commands are redundant copies dropped as `late`. Peek each command's `seq` against `lastSeq` before building it, and reuse one `NetReader` with a `reset(buf)`.
- `players.ts:642-649`: one fill command per waiting tick (only when the queue is empty). Fine as is.
- `zombies.ts:250`: the `lap` closure captures a *mutable* `t0`, so it is allocated with an upvalue box every tick. `mpHost.ts:548` allocates the pcall closure every Heartbeat. Hoist both.
- `zombies.ts:304` and `bosses.ts:70`: roblox-ts `Map.size()` compiles to an **O(n) counting loop** (verified in `out/server/sim/zombies.luau:321-327`), run every tick over about 150 entries. Keep a counter instead.
- `playerMove.ts:122` returns `{moved, walking, died}` per player per tick. Use an out-parameter, together with F4.

### F12 — Low — The town is generated synchronously when a world ends

- **Docs:** [Design for performance](https://create.roblox.com/docs/performance-optimization/design): "break long-running code into manageable chunks … use task.wait()".
- **Code today:** `server/sim/worldReset.ts:161-163` runs `generateTown(seed)` inside the Heartbeat, reached from `lives.step` and then `onWorldWiped`. It takes 100–250 ms, per the code's own `generateMs` log. The backlog is forgiven (`simulation.ts:319-322`), so the world stays correct. The client builds the same town on Play and on WorldReset.
- **Change:** generate the next town incrementally during the wipe decision window, in a coroutine that yields every 2–4 ms. On the client, time-slice the generation behind the loading UI.
- **Gain:** no 100–250 ms hitch. Everyone is dead at that moment, so the hitch mostly hurts lobby clients and any second world. **Risk:** Medium. Determinism must hold (`test:reset`, `validate:world`).

### F13 — Low — Connection cleanup is correct but ad hoc

- **Docs:** [Improve performance — script memory](https://create.roblox.com/docs/performance-optimization/improve): undisconnected connections and growing tables are the common leaks. [Instance:Destroy](https://create.roblox.com/docs/reference/engine/classes/Instance) disconnects that instance's own connections.
- **Code today**
  - There are 126 `.Connect` and 28 `.Disconnect` calls. Most connections are on Instances that are later destroyed.
  - Global `UserInputService` connections are held in arrays with explicit `disconnect()`.
  - `Switch` self-cleans with `b.Destroying.Connect(() => keys.Disconnect())` (`window.ts:683-688`).
  - `Slider` (`widgets.ts:1771`) relies on every caller calling `disconnect()`. The current callers do (`settings.ts:665`, `sectionWorld.ts:49,412`, `sectionSpawn.ts:75`).
  - Server per-player maps are cleaned on PlayerRemoving: `links`, `sessions`, `tokens`/`at`, `pushedWallet`. `Players.CharacterAutoLoads = false` (`main.server.ts:54`).
  - No leak was found.
- **Change:** add `hit.Destroying.Connect(disconnect)` to `Slider`, and a 20-line `Janitor` (`add(conn|instance|fn)`, `clean()`) for new UI.

### 1b. Per-tick allocation on the server, and where pools help or hurt

Luau's GC is incremental and paced by allocation ([luau.org/performance](https://luau.org/performance)): each allocation buys GC assist work, charged to the thread that allocates, which here is the Heartbeat. Roblox's advice for the MicroProfiler "GC" tag is to pool tables and cut temporaries ([tag table](https://create.roblox.com/docs/performance-optimization/microprofiler/tag-table)).

Pooling helps **short-lived, fixed-shape objects made at high frequency, with a single owner**. It does **not** help, and can create bugs, for:

- **long-lived objects:** the GC cost there is marking live data, not freeing it;
- **objects whose identity is a key or is kept elsewhere:** reuse causes use-after-release bugs;
- **buffers sent through remotes:** the engine copies them, and the GC does not trace their contents;
- **low-rate events.**

Rates below are estimates from reading the code, at 6 survivors, 150 zombies and 60 Hz.

| Path | Today | Churn | Recommendation |
|---|---|---|---|
| Zombie entities (`ZombieState`, `entities.ts:186`) | Table per spawn, removed on death | Spawn rate (a few per second) | **Do not pool.** Identity is the key in `ZombieWorld.ids`, `interest`, the replicator pools and the brain's `tracks`. Reuse would bring back dead zombies. Optional: give frequently written optional fields a neutral value in `createZombie` so tables are born at their final size, but only where 0 means the same as `undefined`. |
| Projectiles and bullets (`projectiles.ts:89`, `zombieBrain.ts:850`) | Table per launch; `raycast` result per projectile per tick | Launch at event rate; rays per tick | **Do not pool** bullets (`BULLET_CAP` 256, low rate). Fix the ray results (F4). |
| AI and path scratch | Already scratch or pooled: `sepX`/`sepY`, `contactN`/`contactK`, `nearSolids`, `seekSolids`, `alertOut`, `lights`, `SpatialHash` bucket pool, flow-field tile array pool, history rings | ~0 | Keep. Fix the gaps: `moveActor`/`raycast` results (F4), `senseRanges`, `structureBuild`, `zombiesNear` (F11), downhill memo (F3), `table.create` for fixed arrays (F10). |
| Physics results | `{x,y,hit}` ×2 per `moveActor`, `{dist,solid}` per ray | **~26 k tables/s (~75 % of the total)** | Module scratch result or out-parameter (F4). |
| Snapshot and network buffers | `NetWriter` keeps its grown backing buffer (`codec.ts:205-209`); `finish()` makes an exact-size copy per packet (`:218-223`) | ~200–400 buffers/s | **Do not pool.** Each remote call needs an exact-size buffer, the engine copies it, and buffers are opaque to GC tracing. The encoders are already allocation-light (`encodeSnapshot` reuses `snapWriter`). |
| Snapshot build | Horde, pick and zombie-block pools (`replication.ts:390-400`); per viewer: `classify` entries, `others`, self block, player blocks, the snapshot table, parts | ~1.8 k/s | Optional: per-slot `SelfSnap`/`PlayerSnap` blocks like `zombiePool`. Low value. |
| Per-player input queues (`players.ts`) | Queue of commands decoded per packet (3 per packet, 2 of them dropped as late); fill command per waiting tick | ~2.2 k/s | Skip redundant copies **before** allocating (peek the seq); reuse the `NetReader`. **Do not pool commands**: they live in the queue and in `lastCmd` across ticks. |
| World delta batches (`WorldOut`, replicator broadcast and directed lists) | Event table per delta; `encodeWorld({tick, events})` per flush | Event rate | Fine. Arrays are cleared and reused. **Do not pool events** (queued across ticks). Hoist `fxPosition` (F11). |
| Heartbeat closures | pcall closure plus the `lap` closure per tick | ~120/s plus upvalue boxes | Hoist (F11). |

**Other patterns**

- **Fixed timestep with accumulator:** done right. `server/sim/heartbeat.ts` clips the frame, runs at most 2 ticks per Heartbeat, carries a 0.25 s backlog, drops beyond that and counts it. It also grants input grace only while a debt is being repaid, and it is pure and tested (`test:input`). No gap.
- **Spatial grid:** done right. Static solids sit in a 512 u grid with a stamp to deduplicate (`world.ts:359-386`); the horde is in a 64 u hash with pooled buckets (`spatialHash.ts`). Two gaps:
  - `querySolids` **writes** `gridStamp` into each `Solid` during a read. That is harmless now, but it is why the world cannot be read concurrently (see §1c).
  - It uses fallback loops (F10).
- **Job scheduling across frames:** done right, with gaps.
  - Already amortised: the field budget in cells; AI decision rates by LOD ring, staggered by id; the line-of-sight budget with cache; the shout cap; the one-survivor-per-tick light sweep; profile and tally cadences; the interest sweep; the history prune once per wrap; autosave staggering by budget.
  - Gaps: the field's budget is fixed in cells and runs continuously (F2); town generation is synchronous (F12).
- **Event batching:** done right. One reliable World batch per tick (split at 16 KB), one Fx batch per tick per viewer, 20 Hz snapshots in parts with mid-ring rotation, 3-command input redundancy. Gap: `fxPosition` per viewer (F11).
- **Data-oriented arrays against objects:** done right where it pays: flat contact arrays, per-tile flow arrays with packed cell ids, history rings as three parallel arrays, `NetWriter`. **Do not** convert `ZombieState` to structure-of-arrays. The brain is shared with the client and the Node tests, 150 entities do not justify it, and native code (F1) gives more for less.

### 1c. Parallel Luau for the server sim — feasibility

**What the docs require** ([Multithreading](https://create.roblox.com/docs/scripting/multithreading), [Actor](https://create.roblox.com/docs/reference/engine/classes/Actor), [SharedTable](https://create.roblox.com/docs/reference/engine/datatypes/SharedTable), [buffer](https://create.roblox.com/docs/reference/engine/libraries/buffer)):

- **Actors and VMs**
  - Parallelism comes only from several `Actor`s. Scripts in the same Actor run serially.
  - Each Actor is its own Luau VM, so each `require`s its own copy of every module and keeps its own module state.
  - `require()` is not allowed in a desynchronised phase.
- **Data exchange**
  - `SendMessage` **copies** its arguments: large tables are deep-copied, and functions cannot be sent.
  - `SharedTable` avoids copies, but every access is atomic and synchronised. It is meant for large shared state, not for tight per-field loops.
  - A `buffer` is copied when sent, and "a single buffer object cannot be shared across multiple Actor scripts".
- **Timing**
  - Parallel code may not write outside its Actor; most writes need `task.synchronize()`.
  - The parallel phase is part of the frame. The docs' best-practice figure shows that overloading it "can still cause lag".
  - So moving **one** serial job into **one** Actor does not shorten the frame, because serial and parallel phases take turns. Only several Actors, or the rest of the sim also running in parallel, add real overlap.
  - The docs recommend many Actors, split by logical unit.

**How the sim fits those rules**

- `ServerSimulation.step` (`simulation.ts:670-713`) is one tightly coupled pass, and the brain is full of writes across entities:
  - shouts wake other zombies (`zombieBrain.ts:802-815`);
  - explosions hurt other zombies (`:283-305`);
  - separation is pairwise (`:596-654`);
  - bites write player state (`Ctx.hurtPlayer`);
  - breaking a barricade mutates the world (`damageStructure` then `removeSolid`);
  - the crowd map, sounds and Fx are shared appends;
  - even `querySolids` writes (`gridStamp`).
- Identity-keyed maps tie the objects together: `ZombieWorld.ids`, `history`, `ActorInterest`, the replicator pools.
- The good news: every sim module is **pure** (no Instances), which is the first precondition, and the tests already drive it headless.

**Candidates, one by one**

| Candidate | Fits? | Cost of the split | Verdict |
|---|---|---|---|
| **Flow field in its own Actor** | Yes, in shape. Its inputs are the world (generated from the seed in the Actor), dirty rectangles and up to 6 sources. Its output is dist and owner per cell; queries already read "the last complete field", so a one-frame delay is harmless. | A world replica kept in sync with dirty rectangles and door or construction deltas; output packed into **buffers** and sent per rebuild (47–179 tiles × 256 cells × 5 B = 60–230 KB at 5–10 Hz, a memcpy); query side rewritten over buffers. **No frame-time gain unless the rest of the sim also runs desynchronised in a second Actor**, because a lone Actor's parallel work does not overlap the serial Heartbeat. | Only as a phase 2, and only together with "sim in an Actor". Splitting one Dijkstra across several Actors fails: per-survivor fields plus a merge do the work 6 times over when survivors cluster, which is the usual case. |
| **Whole sim desynchronised in Actor A, field in Actor B** | Works. The sim touches the DataModel only for remotes and attributes, which a `task.synchronize()` block at the end of the tick can do. | The Heartbeat callback, `mpHost`, remotes and metrics move into a synchronise block; Rojo needs an `Actor` wrapper in `default.project.json`; `test:server-sim` needs a synchronous transport. Medium to high effort. | The one split with a clean interface. The gain is the field's cost per tick (1–4 ms today, 0–1.7 ms after F1 and F2). |
| **Zombie decisions across N Actors** | Poorly. Every Actor would need the world replica, the field (N copies per rebuild), all zombie positions, players, lights and sounds each tick, plus a serial pass for shouts, explosions, separation and bites. Each zombie's memory state (about 60 fields) would live in the owning Actor. | A rewrite of `zombieBrain` (shared with the client and the Node tests). | **No** at `MAX_ZOMBIES = 150`. After F1, F3 and F4 the zombie step is roughly 1–2 ms. Revisit only if the cap goes to 250 or more, or the AI grows. |
| **Perception and LOS raycasts** | Yes (read-only). | Tiny: already capped at 24 per tick and cached. | No. |
| **Snapshot encode per viewer** | Yes, per viewer. | `FireClient` must run serial; the horde data must be copied to each Actor. | No: 6 viewers, and encode is already pooled and cheap. |
| **Town generation (MP-22)** | Pure function of the seed. | The result is a graph of thousands of `Solid` tables, and deep-copying it back through `SendMessage` costs about as much as generating it. | No. Time-slice it instead (F12). |

**Recommendation:** do not adopt Parallel Luau now. In order:

1. F1 (native), F2 (skip unchanged rebuilds), F3 (downhill memo), F4 (result tables).
2. Wire F6 so `pz_tick_p95_ms` and the per-phase costs are visible.
3. Only if p95 is still over 6 ms with 6 survivors and 150 zombies in a live private server, prototype "sim desynchronised in Actor A, flow field in Actor B, results as buffers through `SendMessage`".
4. Never put per-field hot state in `SharedTable`.

**Budget arithmetic** (Luau CLI, this CPU; field and zombie work only):

| | Field | `heading` | `moveActor` | Rest of the brain (estimate) | Total |
|---|---|---|---|---|---|
| Today, interpreted | 2.6–4.0 ms | 1.9–2.3 ms | 0.3–0.4 ms | 0.8–1.5 ms | **≈5.5–8 ms per tick**: at or over the 6 ms p95 target |
| After F1–F4 | 0–1.7 ms | about 0.3 ms | about 0.1 ms | 0.4–0.8 ms | **≈1–3 ms** |

This comes from single threads, synthetic positions and an unknown server CPU. Confirm it in Studio (§3).

---

## 2. What is already done right

- **Task library only.** There is no deprecated `wait`/`spawn`/`delay` anywhere (75 `task.*` uses). Remote and DataStore work uses `task.spawn` and `task.delay`, and the delayed retries guard `s.closed` ([Scheduler](https://create.roblox.com/docs/scripting/scheduler)).
- **Fixed-step accumulator** with a clipped frame, a catch-up cap, carried debt, counted drops, and pure, tested code (`heartbeat.ts`). Tick cost p95 and average, backlog and dropped ticks are published as attributes (§12.2).
- **Pure simulation modules** (no Instances, time passed in): they run headless in Node and give determinism tests. This is also the precondition for any future Actor split.
- **Allocation discipline where it was measured.**
  - Replication pools `HordeEntry`, `ZombiePick` and `ZombieSnap` (`replication.ts:390-400`, `:878-890`, `:941-969`).
  - The renderer has a sprite pool, a property-write cache and a no-allocation `cam.project`.
  - The AI pools its lights and spatial-hash buckets and keeps flat contact arrays; the flow field pools its tile arrays; history uses a ring with `sampleInto`.
  - `NetWriter` reuses its backing buffer; `table.clear` reuse is everywhere (roblox-ts `.clear()`).
  - There are no `.map`/`.filter`/`.forEach` closures on hot paths. Comparators with no upvalues (`(a,b) => a.dist2 < b.dist2`) are cached by Luau, not reallocated.
- **Amortised and budgeted work:** field cells per tick, LOD decision rates staggered by id, LOS budget and cache, shout cap, round-robin light sweep, cadenced profile, tally and interest sweeps.
- **Binary protocol on `buffer`:** strict decoders that never throw (`codec.ts` bounds-checks before every `buffer.read*`), fixed-width layouts, and strings via `buffer.writestring`/`readstring` ([buffer](https://create.roblox.com/docs/reference/engine/libraries/buffer)). No string building on the tick.
- **Save path:**
  - `pcall` around every DataStore call, with `UpdateAsync` taking the session lock in the same transform;
  - backoff retries, a request-budget floor (`GetRequestBudgetForRequestType`), size checked before the write;
  - JSON decode in `pcall`, and a read error never becomes an overwrite (read-only session);
  - `BindToClose` shares a budget across saves; PlayerRemoving is idempotent with the host's.
  - Only the gaps in F5 remain.
- **Connection hygiene:** host connections are stored and disconnected in `stop()`; UI uses `Destroying`-based cleanup and connection arrays; per-player maps are cleaned on leave; `CharacterAutoLoads = false`.
- **The Heartbeat is guarded by `pcall`** so a sim bug does not kill the loop, and repeats of the same message are deduplicated (improve the traceback per F6).
- **Register-limit awareness:** `check:registers` exists, `zombieBrain.ts:11-21` uses namespace imports on purpose, and `lobbyNav` is folded into one table.
- **Type-check modes** do not matter here, correctly: TypeScript's `strict` checker is the type gate, the emitted Luau has no annotations, and `--!strict` or `Workspace.LuauTypeCheckMode` have no runtime effect ([type checking](https://create.roblox.com/docs/luau/type-checking)).
- **Not adopting `vector` is right.**
  - The sim is 2D scalar code with no allocation in its maths.
  - `vector` is float32; the positions would still fit (about 0.002 u of precision at 22 k u), but it would break f64 parity with the Node determinism tests.
  - roblox-ts has no operator overloading for it ([vector](https://create.roblox.com/docs/reference/engine/libraries/vector)).

**Not recommended, with reasons:** `--!native` on every file (the docs warn about startup, memory and the code-size limit), `SharedTable` in per-tick loops, pooling entities, events or buffers (§1b), and `@native` per function (roblox-ts cannot emit it).

---

## 3. What to measure in Studio

Run everything twice, before and after each change, on the standard scenario: 6 clients plus the server in Studio's multi-client test, night wave, 150 zombies, then survivors spread out.

1. **Server MicroProfiler** (Developer Console, then MicroProfiler, Server) after F6's labels are in.
   - `PZ.horde.field` should read ≈ the field budget every tick.
   - Compare `PZ.horde.zombies` with `PZ.repl.snap`.
   - Look at the **GC** tag's share before and after F4 and F11 ([MicroProfiler](https://create.roblox.com/docs/performance-optimization/microprofiler)).
2. **Script Profiler (Server)** ([doc](https://create.roblox.com/docs/studio/optimization/scriptprofiler)).
   - Top functions expected: `MultiFlowField:step`, `:heading`, `:downhill`, `:resolveFront`, `moveActor`, `resolveCircle`, `querySolids`, `updateOne`.
   - After F1, check that each shows `<native>`. If one does not, look for a breakpoint or a discouraged pattern.
   - Run `debug.dumpcodesize()` in the command bar for native code size.
3. **`pz_tick_avg_ms`, `pz_tick_p95_ms`, `pz_backlog_ms`, `pz_dropped_ticks` and the new per-phase `cost.*` attributes.**
   - Studio runs `-O1`; live runs `-O2` ([comments](https://create.roblox.com/docs/luau/comments)).
   - For fidelity, add `//!optimize 2` temporarily to the hot modules, or read the attributes in a **live private server**.
   - Target: p95 of 6 ms or less.
4. **Server memory**
   - Developer Console, Memory: the `PZ.sim` category (F6) and a Luau Heap snapshot after 10 minutes and after an MP-22 world reset. The old town's `WorldData`, tiles, history and interest pairs must be gone ([memory usage](https://create.roblox.com/docs/studio/optimization/memory-usage)).
   - Tile cache size: `cachedTiles()` after a long run with scattered survivors.
5. **Client MicroProfiler on a real phone.** Frame time and **GC** share with 90 zombies on screen, before and after F8. Measure input-to-display latency for F9 (Heartbeat against render-step drawing) with a high-speed camera or a frame-counter overlay.
6. **Hitches:**
   - `generateMs` in the server log on a world reset;
   - client town generation time on Play and on WorldReset on a phone (F12);
   - the first Heartbeat after boot, when the first field is built in one go (`zombies.ts:234`).
7. **Register headroom:** after refactoring `main.client`, run `luau-compile` with the padding probe (F7). Record the real peak for `main.client`, `widgets` and `netClient` in the PR.
8. **Save robustness:** in Studio with API access, force a throw inside `mpHost.release` (a temporary admin toggle) and confirm that the leave still writes, the lock is released and the session is gone (F5). Watch the **Error Report** on the Creator Dashboard after the next publish for the new `xpcall` tracebacks ([Error Report](https://create.roblox.com/docs/production/analytics/error-report)).
9. **Parallel Luau gate:** only if item 3 still shows p95 over 6 ms after F1–F4. Then prototype the field in its own Actor, with the rest of the sim also desynchronised, and read the parallel phase's width in the MicroProfiler.

---

### Reproduce the Luau numbers

The harness lives in `scratchpad/luaubench/`:

- `bench.luau` runs the compiled physics and flow field against the variants from F3 and F4, with assertions that results are identical;
- `buf.luau` compares tables with buffers;
- `loops.luau` compares while-fallback loops with numeric `for`.

The Luau CLI is in `scratchpad/luau-bin/`. Run for example `luau-bin/luau -O2 --codegen bench.luau`.
