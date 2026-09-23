# Project Z: performance audit (GUI and 2D rendering, desktop and low-end mobile)

**Baseline.** HEAD `365b458` of the session branch. That is `origin/main` (`402fa78`) plus the items merge, which touched the `LightMap` cone, `gameLoop.ts` and `hud.ts`. Line numbers below refer to `365b458`. Another agent was editing the shared checkout during this audit, so all measurements ran on a clean `git archive HEAD` export.

**Method.**
1. I read the official Roblox docs through Context7 (`/roblox/creator-docs` and `/websites/create_roblox`): the performance-optimization pages (identify, improve, design, test on hardware), the MicroProfiler pages (tag table, task scheduler, use, modes), and the class references for LayerCollector, CanvasGroup, Stats, UIStroke, UIGradient, QualityLevel, Instance and ContentProvider.
2. I read the draw paths and the UI kit.
3. I measured with the repo's own Node harness (`tools/luau-shim.mjs` and `tools/fake-gui.mjs`, which counts every property write that changes a value) using six scratch scripts. They sit next to this file (see §6).
4. I read `docs/research/performance.md`, an earlier study, and checked which of its items are now done, still open, or contradicted (§4).

Node counts writes, Instances and allocations. It cannot measure engine time. Everything marked "verify" needs a MicroProfiler session (§5).

---

## 0. The short answer, for this area

The renderer's core idea, a pooled immediate-mode sprite layer with a write cache, is right, and the zero-churn discipline in the HUD, the Bag and the tables is better than most Roblox games. Two structural issues follow from the docs and are not addressed today:

1. **The pool reassigns slots whenever something drawn early appears or disappears.** Every sprite drawn after it then gets a different job, which rewrites its properties, including **ZIndex**. The MicroProfiler tag table says a ZIndex change rebuilds the whole LayerCollector's Z-order list. Measured: one blood decal appearing costs **676 property writes, 257 of them ZIndex**, on a 336-sprite scene. With one pool per ZIndex it costs **1**.
2. **Everything lives in one ScreenGui**: the world, the night map, the HUD (1,125 Instances), and the Bag (up to 3,394 Instances, kept hidden after first open). The LayerCollector docs say its appearance cache is invalidated by *any* descendant property change, and the world changes every frame.

Everything else is medium or low: light-map allocations, per-call option tables, and icons drawn as 10–50 Frames each. A second gap is that nothing adapts to a weak phone. The engine's automatic quality scaling only touches 3D rendering, and this game has none, so it has nothing to scale down for us.

---

## 1. Prioritized findings

### H1 (high): Pool slot shifts rewrite whole sprites, including ZIndex. Fix: one sub-pool per ZIndex

- **Docs.** MicroProfiler tag table, `Render/PreRender/UpdateUILayouts/Rebuild Z-order list`: *"Rebuilds the internal Z-order list … in a LayerCollector on first render or when a new element is added, removed, or had its ZIndex changed … avoid frequently changing the parent and ZIndex of UI elements inside them. The more elements a LayerCollector has, the worse it performs."* (https://create.roblox.com/docs/performance-optimization/microprofiler/tag-table)
- **Code today.**
  - `Renderer` is a single stack pool: slot *i* is "the *i*-th thing drawn this frame" (`src/shared/engine/renderer.ts:121`, `next()` at `:425`). `apply()` writes ZIndex whenever the slot's new job has a different z (`:521-524`). It also flips UICorner, UIStroke and the child ImageLabel on and off (`:526-569`, `:312`).
  - The run draws ground → decals → items → solids → zombies → survivors → bosses → bullets → blasts → tracers → particles, all through that one pool (`src/client/gameLoop.ts:893-928`).
  - Anything whose count changes early in that order shifts every later slot. That covers ground tiles crossing the view edge, blood decals being born or expiring (`drawDecals`, `:757`; particles leave a decal 55% of the time, `src/client/systems/particles.ts:68`), and items being dropped or picked up.
  - The code already works around this in one place. Items always draw their two glint sprites, fully transparent between flashes, "to keep the pool order stable" (`gameLoop.ts:821-827`).
- **Measured** (`buckets.mjs`: the art town at 1280×720 plus 240 actor sprites; `shift.mjs` breaks the writes down by property):

  | Scenario | Single pool (today) | One pool per ZIndex |
  |---|---|---|
  | One decal appears or vanishes (still camera) | **676 writes/frame, 257 of them ZIndex** | **1** (`Visible`) |
  | Walking (2.5 px/frame) | 148 writes/frame, 17 ZIndex | 98, 0 ZIndex (−34%) |
  | Walking + a decal event every 10 frames | 206 writes/frame, 39 ZIndex | 98, 0 ZIndex (−52%) |
  | Instances in the pool for those scenes | 1,080 (3.2 per sprite) | 779 (2.3 per sprite, −28%) |

  The Instance saving comes from slots no longer switching between plain, rounded, stroked and image content, so each slot accumulates fewer child modifiers. In a night fight, decals change count several times a second (hits spawn particles that land as decals, and decals expire after 10 s), so the table's third row is the normal case during combat.
- **Change.** Inside `Renderer` only; call sites stay the same. Lazily create one container Frame per distinct `opts.zIndex`: about 40 of them, parented once, with ZIndex = z. Each container gets its own sprite stack and cursor. Sprites always have ZIndex 1, so remove the ZIndex write from `apply`. `beginFrame`/`endFrame` loop over the buckets and `drawCount` sums them.
  - Draw order is preserved: equal-z sprites were already ordered by slot, which is child order, and they still are inside their bucket.
  - Afterwards, draw the item glint only when `s > 0`, which saves 2 sprites per visible item.
  - `tools/gui-raster.mjs` and `countSprites` must learn to walk one level of containers. The golden digests in `test-world-art` should be unchanged.
- **Expected gain.** ZIndex writes from the world drop to 0 per frame, so no world-caused Z-order rebuilds. Birth and death events become O(1) instead of O(sprites drawn after them). Walking costs about a third fewer writes, and the pool uses about 28% fewer Instances.
- **Verify.** In the MicroProfiler, `Rebuild Z-order list` should stop appearing on ordinary frames during a fight.

### H2 (high): One ScreenGui holds the world, the night map, the HUD and the menus. Split it

- **Docs.** LayerCollector reference: *"the appearance of a LayerCollector is cached. This cache is invalidated … when a descendant is added or removed, when a property of a descendant changes, or when a property of the LayerCollector itself is modified."* (https://create.roblox.com/docs/reference/engine/classes/LayerCollector). The tag table says the same for the Z-order list: *"The more elements a LayerCollector has, the worse it performs."* `LayerCollector.Enabled` *"Determines if the LayerCollector is currently rendering its contents."*
- **Code today.** `GameGui` (`src/client/bootstrap.ts:60-66`) contains `Root`, which contains four layers: `World` (the sprite pool, `:75-81`), `Dark` (the light map plus nameplates, ally plates and chat bubbles at z 85), `Hud` (`:92-98`) and `Ui` (`:100-106`).
  - Measured Instance counts: HUD mount 1,125 (1,157 on touch), from `npm run test:hud`. Bag weapons page 1,174 and Craft 2,419 on first view, from `npm run test:backpack`; the design rule says 3,394 after scrolling. The light map has 131 Instances on a phone, 241 at 720p and 361 at 1080p.
  - The Bag stays alive (hidden, not destroyed) for the rest of the run after it is first opened (`src/client/ui/backpack.ts` `close()`).
  - A night fight at 1080p therefore keeps about 3,000–9,000 Instances in the one collector that the world invalidates every frame.
- **Change.** Keep the same four Frames, so the `GameContext` fields and every caller stay untouched, but parent them to separate ScreenGuis (all `IgnoreGuiInset`, `Sibling`):
  - `WorldGui`, DisplayOrder 100: World.
  - `NightGui`, 101: the light map plus the plates and bubbles above it.
  - `HudGui`, 102: Hud.
  - `UiGui`, 103: menus, the Bag and popups. Set `Enabled = false` when no screen is open, so a closed Bag costs nothing.
  - Also make the opaque `Root` background (`bootstrap.ts:71`) transparent while a run is drawn (see L1).
  - Risks, already listed in the earlier research: `uiAudio` watches one ScreenGui, `focusFirstMenuControl` scans `uiLayer` (unchanged if the Frame is reused), and the plates currently use `darkLayer.Parent` as their host.
- **Expected gain.** The HUD and the Bag stay cached when they don't change. World writes stop dirtying up to about 4,500 HUD and Bag elements every frame, and any leftover Z-order rebuilds only cover the world. H1 and H2 combine well: H1 removes most rebuilds, and H2 bounds the size of whatever remains.
- **Verify.** Studio A/B with the Bag's Craft tab open during a night fight. Compare `UpdateUILayouts` (both sub-labels) and `Perform/fillGuiVertices`.

### M1 (medium): Night light map. 180 gradient strips at 1080p and about 1,000 userdata allocations per frame while walking

- **Docs.** Tag table, `Perform/fillGuiVertices`: *"If the cost is high, reduce the amount, density, and space taken by UI elements. If there are too many Process GuiEffect labels, consider reducing the use of UIGradient and UICorner…"* The `GC` tag: *"Pool tables and other collectable objects or try to reduce creating temporary tables."* The UIGradient reference says it *"can be toggled on or off"* (https://create.roblox.com/docs/reference/engine/classes/UIGradient).
- **Code today.**
  - `STRIP_H = 6` (`renderer.ts:612`) gives `ceil(viewH/6)` full-width strips, each with its own UIGradient (`:743`).
  - `writeStrip` builds a fresh `NumberSequenceKeypoint[]` and a `NumberSequence` for every rewritten strip (`:1044-1059`).
  - Dirty-row resampling and `WRITE_EPS` are already there and work well.
- **Measured** (`light.mjs`: two lamps, a flickering campfire, the survivor walking):
  - 1080p: 50 gradient rewrites, **970 keypoints and 50 NumberSequences allocated per frame**.
  - 720p: 37 rewrites and 680 keypoints.
  - Phone (844×390): 17 rewrites and 265 keypoints.
  - Standing still: 2 to 11 rewrites.
- **Change.**
  - (a) **Uniform strips drop their gradient.** A row that no light reaches has two keys with the same value. For such a row, write `BackgroundTransparency` and set `UIGradient.Enabled = false`, and only re-enable when a light enters. With only the survivor's 250 u light, that is about half the rows at 1080p. The GuiEffect count and the allocations drop together.
  - (b) **`STRIP_H` by height and LOD:** 8 px at `viewH ≥ 900`, 10 px on the low tier (M6). That cuts strips and allocations by 25–40%.
  - (c) **Low tier only: frame-budget the rewrites.** At most N strips per frame, round-robin. A lamp sweeping past then lags one or two frames, which is invisible under the smoothstep falloff.
- **Expected gain.** Roughly half the UIGradients active at night, and 25–60% fewer allocations and gradient writes, depending on scene and tier.
- **Verify.** Count `Process GuiEffect` inside `Perform/fillGuiVertices` at night versus day.

### M2 (medium, verify): Zombie draw order follows Luau hash iteration, so a spawn can reshuffle the whole horde's slots

- **Docs.** Same `Rebuild Z-order list` and write-cost guidance as H1. Luau does not keep insertion order for a table keyed by sparse integers.
- **Code today.** `advanceActors` fills `zOut` with `for (const [netId, track] of this.zombies)` (`src/client/net/snapshotBuffer.ts:720`, Map at `:425`). `ActorsView` draws `refs.zombies` in that order (`src/client/view/actorsView.ts:320-364`). A new netId, or a rehash, can land anywhere in the iteration, and the 7 sprites of every zombie after it change jobs.
- **Measured** (`horde.mjs`, real `drawHumanoid`, Node, which iterates in insertion order): removing one zombie near the front of a still 40-zombie horde costs **691 writes in that frame**, against 357 for the whole horde walking.
- **Change.** Keep a netId-ordered array: append a new id, compact on retire, iterate the array. Alternatively, insertion-sort `zOut` by netId, since it is almost always sorted already. A spawn then appends at the end. After H1, a death only shifts zombies inside the zombie buckets.
- **Expected gain.** No per-spawn rewrite of the whole horde (about 2× the horde's walking writes on those frames).
- **Verify.** In Studio, log `renderer.drawCount()` together with a write proxy, or watch `Heartbeat` spikes when a wave spawns.

### M3 (medium): Item icons are 10–50 Frames each. Consider a generated atlas behind the same drawer

- **Docs.** Improve performance, asset memory: *"consider using sprite sheets to load many smaller UI images as a single image … ImageRectOffset and ImageRectSize"* (https://create.roblox.com/docs/performance-optimization/improve). Tag table: *"Reduce the number of visible UI elements."*
- **Code today.** `src/client/ui/itemIcon.ts` decomposes each 16×16 grid into runs, averaging 25.6 Frames and up to 50 per icon (`npm run test:backpack`).
  - Bag weapons page: 791 of its 1,174 Instances are icon Frames. Craft: 1,166 of 2,419.
  - The hotbar reserves the largest icon in each of its 5 tiles.
  - The world signs already use the pattern this change would follow: data grid → PNG (`npm run art:world`) → one ImageLabel, with the Frame version as fallback (DESIGN_RULES ART-07/EDI-03).
- **Change.** Generate `design/ui-icons/atlas.png` from `shared/data/itemIcons.ts`. The pipeline would mirror `gen-world-art`/`gen-ui-skin` plus `cloud upload`. `drawItemIcon` would set one ImageLabel's `ImageRectOffset/Size` with `ResampleMode.Pixelated`, and keep the Frame runs as the fallback when there is no id. UI-11 ("one drawer, the same picture everywhere") still holds: the atlas is generated from the same data.
- **Expected gain.** About 25× fewer icon Instances. That is about −1,100 on a scrolled Craft page and about −200 on the HUD, and it shrinks the collector in H2.

### M4 (medium): Per-draw-call garbage on the actor paths

- **Docs.** `GC` tag (above). The earlier fix in `Camera.project()` (`camera.ts:42-56`) already applied this advice to the positions.
- **Code today.**
  - `drawHumanoid` allocates 6 option tables and 2–4 `Color3.Lerp` results per zombie per frame (`src/client/view/humanoidView.ts:48-102`). `drawZombies` adds a shadow table (`actorsView.ts:332`).
  - `GameLoop.shadowOffset` returns a new `{x, y}` on every call (`gameLoop.ts:746-755`). `drawKit.shadowOffset` already uses a scratch object (`src/client/view/drawKit.ts:85-106`), and `worldView` uses the reusable `ART` options.
  - Particles and decals allocate one table each (`particles.ts:58`, `:82`, `:99`).
  - Measured: 40 walking zombies make about 280 option tables per frame; 100 make about 700. Add the light-map userdata from M1: a 1080p night fight produces roughly 1,000–2,000 short-lived objects per frame.
- **Change.** Give each view a module-level scratch `SpriteOpts` (the `ART`/`artOpts` pattern from `worldView.ts:108-137`). Memoize `dark`, `rim` and the head colour per zombie type. Make `GameLoop.shadowOffset` write into a scratch object like `drawKit` does. Keep a free list for `Particle` and `Decal` records.
- **Expected gain.** Fewer and shorter `GC` blocks. On mobile the win is frame-time variance, not the average.
- **Verify.** Look at the `GC` label, and use MicroProfiler web-UI X-Ray mode, which colours frames by allocation (https://create.roblox.com/docs/performance-optimization/microprofiler).

### M5 (medium): Nothing is instrumented, so none of this can be confirmed today

- **Docs.** `debug.profilebegin/profileend` (https://create.roblox.com/docs/reference/engine/libraries/debug). The Stats counters `UI2DDrawcallCount`, `UI2DTriangleCount`, `RenderCPUFrameTime`, `RenderGPUFrameTime`, `FrameTime` and `GetMemoryUsageMbForTag` (https://create.roblox.com/docs/reference/engine/classes/Stats).
- **Code today.** Zero `profilebegin` calls and zero use of the Stats service in `src/`. Items 3 and 4 of the earlier "Faça agora" list ("do now") are still open.
- **Change.**
  - Add labels in client-only files, where no Node shim is needed: `pz.update`, `pz.render`, `pz.light` and `pz.hud` around `loop.update`, `loop.render`, `drawLight` and `pushHud` (`src/client/main.client.ts:782-829`, `gameLoop.ts:978`).
  - Add the Stats lines to the admin debug card.
- **Expected gain.** Every other item here becomes a measured decision. The MicroProfiler can also be read through the Studio MCP (see the MicroProfiler page, "Analyze captures").

### M6 (medium, mobile): The client has no quality tier, and the engine's own scaling cannot help a GUI game

- **Docs.**
  - QualityLevel enum: *"As the level increases, the engine enhances rendering distance, shading, geometry, texture resolution, particle limits, trail fidelity, and post-processing effects."* None of that is ScreenGui (https://create.roblox.com/docs/reference/engine/enums/QualityLevel).
  - Design for performance: *"choose at least one 'baseline' device … pay close attention to frame rate and memory"* (https://create.roblox.com/docs/performance-optimization/design).
  - Test on hardware: thermal throttling after 10–15 minutes of play (https://create.roblox.com/docs/performance-optimization/test-on-hardware).
- **Code today.** No read of `UserSettings():GetService("UserGameSettings").SavedQualityLevel` and no frame-time adaptation. The only device-dependent choices are view-size based: the flyover's walker count and speed, and light-map strips that scale with height.
- **Change.** Add a two-tier (or three-tier) client LOD.
  - Input: the saved level when it is manual. When it is `Automatic`, use a frame-time average (for example, drop a tier after 3 s above 20 ms, and come back after 10 s below 14 ms).
  - Knobs: light-map strip height and rewrite budget (M1b and M1c); `MAX_PARTICLES` 320 → 160; `MAX_DECALS` 160 → 80; decal-leaving chance; item glints off; a 30 Hz flyover redraw behind menus.
  - LEG-03 rims and other gameplay-relevant visuals stay untouched.
- **Expected gain.** Headroom on a thermally throttled phone, where today nothing gives.

### L1 (low, verify on GPU): Overdraw

- **Docs.** Improve performance: *"High transparency overdraw — … forces the engine to render the overlapping pixels multiple times."*
- **Measured** (`overdraw.mjs`, the town alone, rect coverage): **2.8–4.8 blended layers per pixel on average** (max 8–12). On top of that come the opaque `Root` underneath, the light map at night, and the scrim plus windows when the Bag is open.
- **Change.** Set `Root.BackgroundTransparency = 1` while the world is drawn; the asphalt sheet already covers the whole screen. Before changing the asphalt-under-lots sheet (`worldView.ts:215`, `:948-962`), measure `RenderGPUFrameTime` on the baseline phone. It trades one sprite for a full-screen layer.

### L2 (low): Unconditional writes left over

- `ctx.darkLayer.BackgroundTransparency = 1` runs every frame (`gameLoop.ts:980`, `:1047`). This was flagged by the earlier research and is still open.
- `hud.ts` `updateTouch` writes `joyBase.Position` and `aimPad.Position` every frame with a new UDim2 (`src/client/ui/hud.ts:755`, `:784`).
- `AudioTrack.update` writes `Sound.Volume` every frame (`src/client/audio/audio.ts:186`).
- `setListener` builds a CFrame plus a `pcall` closure every frame (`:318-323`).
- **Change.** Compare before writing. The engine probably ignores writes of an identical value, but the bridge call and the allocation remain. This is a trivial change.

### L3 (low): RenderStepped for cosmetic loops

- **Docs.** Task scheduler: *"Don't connect/bind functions to the render step unless absolutely necessary. Only tasks that must be done after input but before rendering … like camera movement."* (https://create.roblox.com/docs/performance-optimization/microprofiler/task-scheduler)
- **Code today.** The menu flyover (`src/client/view/townFlyover.ts:270`), credits (`src/client/ui/credits.ts:73`), wardrobe (`src/client/ui/wardrobe.ts:766`) and lobby (`src/client/ui/lobby.ts:698`) use RenderStepped.
- **Change.** Move them to Heartbeat. **Keep the run loop on Heartbeat** (`main.client.ts:782`); it follows the docs. The cost is about one frame of extra aim latency compared with render-step binding. Only revisit that with measurements.

### L4 (low): The pool grows inside one frame

- When a horde first enters, the pool creates hundreds of Frames and modifiers at once. That is a hitch and a Z-order rebuild in the same frame.
- **Change.** Add `renderer.reserve(n, perFrame)` at run mount, creating for example 64 sprites per frame behind the loading or fade, up to the typical night peak.

### L5 (low, verify): Two full-screen clipping layers

- `World` and `Sprites` both have `ClipsDescendants = true` (`bootstrap.ts:80`, `renderer.ts:138`) and both are the full screen. The docs note that clipping of rotated descendants needs `StarterGui.ClipsDescendantsSupportsRotation`, which the project never sets.
- **Change.** Drop one clip, or both, if an A/B shows no visual difference.

### L6 (low): Canopy test is O(trees in view × zombies) every frame

- `updateCanopy` (`gameLoop.ts:696-724`) loops over all zombies for each tree in view+400.
- **Change.** Early-exit with a coarse bucket, or reuse a spatial grid if one appears on the client. At most a few thousand distance checks per frame today.

### L7 (low): One polling coroutine per toast or feed line

- Toasts (`src/client/ui/widgets.ts:1999-2009`) and feed lines (`hud.ts:914-918`) each run a `task.wait(0.2)` or `task.wait(0.25)` loop until expiry. The docs' `WaitingHybridScriptJob` tag advises fewer waiting scripts.
- **Change.** Use `task.delay` plus a generation counter. Trivial.

### L8 (low, future): A world-space container for the static town

- Today every town sprite rewrites Position on every frame the camera moves: about 91–109 writes per frame at 720p. During screen shake, *every* sprite does.
- A container moved by `-camera` (rounded to a pixel), with unclipped static sprites positioned in world pixels, would make walking and shake cost about one write for the town.
- **Only after H1, H2 and measurement.** It requires unclipping the tiles (`drawClipped`/`tileRect` clip to the view today), and draw order inside a bucket is by world list, not by space.

---

## 2. Pooling coverage (the owner's follow-up: "does a pool system make sense, and other systems like it?")

**What the docs say about creating and destroying things.**
- Adding or removing a descendant invalidates the LayerCollector cache and triggers a Z-order rebuild (LayerCollector reference; tag table).
- *"Avoid frequently changing the parent"* (tag table).
- Set properties before `Parent` (https://create.roblox.com/docs/reference/engine/classes/Instance).
- `Destroy()` disconnects connections. Undisconnected connections leak (improve performance, "Script memory usage").
- For Luau objects, the `GC` tag says: *"Pool tables and other collectable objects."*

So a pool is right for anything created at gameplay rates. For rare things (a popup, a toast), create and destroy is fine. The one-off invalidation is invisible.

| Thing | Today | Churn (measured or estimated) | Verdict |
|---|---|---|---|
| World sprites (Frame + UICorner, UIStroke, ImageLabel) | Pooled stack, write cache (`renderer.ts`) | 0 Instances after warm-up (`test:world-art` §3), but slot reassignment churn | **Keep the pool; change the keying** (H1), prewarm it (L4) |
| Blood splats, hit sparks, debris (particles and decals) | Drawn through the sprite pool (no Instances), but **one Luau table per particle and per decal** (`particles.ts:58/82/99`) | About 10 tables per hit, about 5 more as they land; hundreds per second in a fight | **Pool the records** (free list) (M4) |
| Tracers, blasts, puddles, projectiles | One table per event (`src/client/view/fxView.ts` tracers, projectiles, puddles) | Tens per second at most (6 players firing automatics) | No pool needed |
| Damage numbers, footprints | Do not exist (footsteps are audio only) | – | – |
| Sounds | **30 pooled voices**, voice stealing, `PreloadAsync`, no Sound per shot or footstep (`audio.ts:65-67`, `:264`) | 0 | Keep. `docs/research/audio.md` notes the cost is the Sound *existing*, so 30 is a good cap |
| Chat bubbles | About 6 Instances per line, destroyed on expiry or overflow (`src/client/view/chatBubbles.ts:190`, `:247`, `:300-340`) | Player-driven, a few per minute | No pool now. Optional: pool per speaker if chat gets busy |
| HUD feed lines, toasts | A card per message, destroyed after its time (`hud.ts:877`, `widgets.ts:1999`) | A few per minute | No pool; fix the polling (L7) |
| Wave banner | One banner, reused (`hud.ts` `showBanner`) | 0 | Keep |
| Popups | Built on open, destroyed on close | Rare | No pool |
| Tooltip / item card | One card rewritten in place (UI-08) | 0 | Keep |
| Item icons | Per-view pool of runs (`itemIcon.ts`); HUD and Bag with zero churn (`test:backpack`) | 0 after the first draw | Keep; shrink it with an atlas (M3) |
| Nameplates, ally plates | Pooled by userId (`src/client/view/playersView.ts:83`) | 0 | Keep |
| Flyover | Its own Renderer pool; destroyed when a run starts (`releaseFlyover`) | Once per lobby→run | Keep (one-off) |
| Client entity tables | Mirror pooled per netId (`actorsView.ts:80`, snapshot `zPool`) | 0 | Keep |
| Light-map strips | Fixed Instances per viewport height | 0 Instances, but about 1,000 userdata per frame (M1) | See M1 |
| SpriteOpts, shadow results, `Color3.Lerp` | Literal tables on actor paths; scratch in `worldView` | About 300–700 per frame in a fight | Scratch or memoize (M4) |

**Related patterns, and where the gaps are.**
- **Dirty-flag writes.** Present in the renderer cache, the HUD `setText`, nameplates, the flyover fade and the Bag. Gaps are in L2.
- **Culling.** Complete: view-rect culling on every draw path, `drawClipped`, light culling, and a zoom cap on big screens in the flyover. **LOD** is missing on the client (M6).
- **Frame-budgeted work.** Present: the light map resamples only dirty rows, Bag icons are drawn only when their row scrolls into view, the Bag syncs at 4 Hz, and the town is prewarmed behind the logo. Gaps: pool growth (L4) and light-map rewrites on the low tier (M1c).
- **Batching.** Roblox batches GUI by texture, so fewer distinct textures and fewer elements help. World art uses 78 small textures (tiles and 9-slices need their own). Icons are Frames rather than an atlas (M3). Measure `UI2DDrawcallCount` before and after H1 and M3.
- **Spatial hashing.** Present for solids (`querySolids`) and on the server (`spatialHash.ts`). The client's canopy check is linear (L6).

---

## 3. What the code already does right

- **Write cache on every pooled sprite.** Only changed properties reach the engine. A still camera writes **0** properties (`test:world-art` §3), and pixel-rounded positions skip sub-pixel moves.
- **No per-sprite position tables.** `Camera.project()` replaced `worldToScreen`, and `worldView` reuses one `ART` options table (10–24 option tables per town frame at 720p–1080p, measured).
- **Tiny textures.** 78 world textures total 82k texels (0.31 MB as RGBA) and the UI skin 0.07 MB, with `ResampleMode.Pixelated`, tiles and 9-slices. GraphicsTexture memory is not a concern. `PreloadAsync` goes through real ImageLabels (the docs warn that hidden images may be evicted after preloading; the town is drawn right after, so that is fine).
- **Right choices on containers.** No CanvasGroup (the docs warn about texture memory and a blank render on low memory). `ZIndexBehavior.Sibling`. No per-frame reparenting.
- **Zero-churn UI rules enforced by tests.** `test:hud` (600 frames, 0 Instances created, about 9 writes per frame), `test:backpack`, `test:tables`, `test:lobby`.
- **Pooled, budgeted audio.** Voice stealing and `DopplerScale = 0`.
- **Connection hygiene in the kit.** Spot-checked: the slider and switch disconnect (`settings.ts:664-667`), the flyover and the Bag's Heartbeat disconnect, and the scoreboard's d-pad connection is stored for later disconnect.
- **Reduced Motion.** The flyover shows a still frame.
- **Run loop on Heartbeat.** This matches the task-scheduler guidance (L3).

---

## 4. Status of `docs/research/performance.md` (the earlier study)

**Done**
- `worldToScreen` allocations → `project()`.

**Still open**
- "Do now" #1: the `darkLayer` write (L2).
- #3: Stats in the debug card (M5).
- #4: profiler labels (M5).
- The HUD ScreenGui split (H2).
- `STRIP_H` (M1).
- `TextScaled` everywhere through `scaleText` (`src/client/ui/skin.ts:305-306`). There is no doc text on TextScaled cost; measure the `Layout` counts first.
- `AutomaticSize` on plates.

**Contradicted by this audit**
- *"ZIndex constant per layer, not per entity per frame — already right."* The value is constant per layer, but the pool hands slots to different layers, so ZIndex is written 17–257 times per frame (H1).
- *"World = 1,500–3,000+ Frames"* and *"sprite sheet not needed, the world has no textures."* Since the world art landed, a dense 1080p town is **171 sprites, 138 of them ImageLabels**, and one survivor is 8–15 sprites. A full night fight is roughly 600–1,300 sprites (about 1,400–4,200 pool Instances).
- *"The client pays the horde AI at free FPS."* Stale: `MP_PHASE = 2` (`src/shared/net/mpConfig.ts:17`), so the client mirrors the server's horde.

---

## 5. Studio profiling checklist for the owner

**Setup**
- Studio: Play Solo, and a Local Server with 2–6 players. On desktop, also set graphics to manual/max so the frame-rate manager is out of the way (per the identify page).
- On the **baseline phone**: in-game Settings → MicroProfiler **On**, then browse to `IP:1338/90` from the PC on the same network. Play for 10–15 minutes to check thermals.
- Open with `Ctrl+F6` (the walkthrough page gives `Ctrl+Alt+F6` for Studio), pause with `Ctrl+P` (detailed mode), and use **Dump**, which writes HTML to `%LOCALAPPDATA%\Roblox\logs`. In the web UI, **X-Ray** shows allocations and **Combine & Compare** diffs before and after dumps.

**Scenes to capture** (the same 30–90 frames each)
1. Noon, standing downtown.
2. Noon, walking.
3. Night, walking past lamps.
4. Night fight with 40+ zombies and blood.
5. Scene 4 with the Bag's Craft tab open.
6. Lobby flyover.
7. Scene 4 on the phone.

**MicroProfiler tags** (https://create.roblox.com/docs/performance-optimization/microprofiler/tag-table)

| Tag | What to look at | Expectation |
|---|---|---|
| `Render/PreRender/UpdateUILayouts` → **Rebuild Z-order list** | How many frames it appears in during scenes 2–5 | H1 should make it rare |
| `Render/PreRender/UpdateUILayouts` → **Layout** | Relayouts, Updates and Resizes counts | H2 should separate HUD and Bag from the world |
| `Perform/fillGuiVertices` | Gui count and the number of **Process GuiEffect** entries | Night versus day measures M1 |
| `Prepare/Pass2d` | Overall 2D prep | – |
| `Heartbeat/RunService.Heartbeat` | Our run loop; after M5, the `pz.update`, `pz.render`, `pz.light` and `pz.hud` labels inside it | – |
| `Render/PreRender/RunService.RenderStepped` | Menus only (flyover, wardrobe, credits) | L3 |
| `GC` | Duration and frequency in scenes 3–4 | M1 and M4 |
| `WaitingHybridScriptJob`, `Render/PreRender/TweenService` | Menus and fades | Should be small |

**Stats** (Stats service, or `Shift+F5` summary and `Shift+F2` render in the client)
- `FrameTime`
- `RenderCPUFrameTime` versus `RenderGPUFrameTime`. GPU-bound on the phone points to overdraw (L1).
- `UI2DDrawcallCount` and `UI2DTriangleCount`. The design page uses under 1,000 draw calls as an example budget for a baseline device.
- `InstanceCount`

**Developer Console (F9) → Memory → PlaceMemory**
- **Gui**: it should plateau. The pool never shrinks, so a rise that never comes down means a trim is needed.
- **GraphicsTexture**: expected small.
- **Instances**, **LuaHeap** (take Luau heap snapshots before and after a fight) and **Signals**: Signals should stay flat across open/close cycles of the Bag and Settings, which checks for connection leaks.

**A/B experiments, in order**
1. The same scene with `hudLayer` and `uiLayer` moved to their own ScreenGui (H2).
2. The per-ZIndex pool build (H1).
3. `STRIP_H` 6 → 8/10 plus uniform strips without a gradient (M1).

---

## 6. Reproducing the numbers

Scratch scripts are in this folder. They are not in the repo; they load the repo's `tools/luau-shim.mjs` and `tools/fake-gui.mjs`. Run them from the repo root against a clean export:

```bash
S=<this folder>; mkdir -p $S/head && git archive HEAD src design | tar -x -C $S/head
PZ_SRC=$S/head/src node $S/buckets.mjs      # H1: single pool vs one pool per ZIndex
PZ_SRC=$S/head/src node $S/shift.mjs        # H1: writes by property for the single pool
PZ_SRC=$S/head/src node $S/horde.mjs 40     # M2/M4: walking horde, one death, option tables
PZ_SRC=$S/head/src node $S/light.mjs        # M1: light map rewrites and allocations
PZ_SRC=$S/head/src node $S/allocs.mjs       # town option and shadow tables per frame
PZ_SRC=$S/head/src node $S/overdraw.mjs     # L1: blended layers per pixel
PZ_SRC=$S/head/src node $S/survivor.mjs     # sprites per survivor
```

The repo suites cited here are `npm run test:world-art` (§3–4 cost), `test:hud` (Instances and writes) and `test:backpack` (icon Frames and Bag Instances).
