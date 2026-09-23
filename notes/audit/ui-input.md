# Audit: UI, Input & Accessibility — Project Z

Scope: `src/client/ui/*`, `src/client/bootstrap.ts`, `src/shared/engine/input.ts`, checked against the official
Roblox creator docs (via Context7 `/websites/create_roblox`) as of 2026-09-23.

**Important context found while auditing:** two prior research passes already exist —
`docs/research/ui.md` and `docs/research/input.md` — and several of their "Alta/High" findings are **already
fixed** in the current `main` (commits `db46cab` "Iron palette: thirteen contrast failures to zero, and the
system preferences honoured" and `ed6efc7` "Text nobody could read, and six reports on why"). I re-verified every
claim against the code as it stands today rather than trusting either document, and the findings below reflect
the **current** state, not the state those two files describe. Where a prior finding turned out to be already
fixed, or to be a non-issue once traced further, I say so explicitly instead of re-reporting it.

---

## 1. Prioritized findings

### HIGH — One `ScreenGui` mixes non-interactive world content with interactive UI, and neither uses `ScreenInsets`

**Doc:** `ScreenGui.ScreenInsets` — `CoreUISafeInsets` (the default) "keeps all descendant GuiObjects inside the
core UI safe area, clear of the top bar buttons... **recommended if the ScreenGui contains interactive UI
elements**." Setting `IgnoreGuiInset = true` does not mean "no insets" — it switches `ScreenInsets` to
`DeviceSafeInsets`, which protects only against notches/cutouts and reserves nothing for the top bar.
`SafeAreaCompatibility` (`Enum.SafeAreaCompatibility`) is explicit: "avoid fullscreen extensions for new work;
instead use `ScreenInsets`."
<br>https://create.roblox.com/docs/reference/engine/classes/ScreenGui ·
https://create.roblox.com/docs/reference/engine/enums/SafeAreaCompatibility

**Code today:** `src/client/bootstrap.ts:60-106` creates one `ScreenGui` (`GameGui`) with `IgnoreGuiInset = true`
and never sets `ScreenInsets`. `worldLayer` (the 2D sprite world, meant to bleed to the physical screen edge) and
`hudLayer`/`uiLayer` (interactive: HUD, Bag, menus, touch controls) are all children of the same `Root` Frame in
that one container. Two defaults nobody overrides then work against the game: `ClipToDeviceSafeArea` (default
`true`) clips the *world* to the device safe area on a notched phone, and `SafeAreaCompatibility`
(default `FullscreenExtension`) stretches only the **background colour** of `Root` to the physical edge while the
sprites inside stop at the safe area — a visible seam, on exactly the class of device the property exists to
avoid.

Because of this, the top-bar reservation the game needs (DESIGN_RULES UI-02) is hand-rolled twice instead of
read from the engine: `topInset()` in `src/client/ui/skin.ts:41-50` and again in
`src/client/bootstrap.ts:134-144`, both reading `GuiService.GetGuiInset()` on the **Y axis only** — any
horizontal top-bar inset a platform adds is silently dropped by both copies.

**Change:** split into two `ScreenGui`s: one for `worldLayer` with `ScreenInsets = None` and
`ClipToDeviceSafeArea = false` (non-interactive, sanctioned by the doc's own wording), one for
`hudLayer`/`uiLayer` with `ScreenInsets = CoreUISafeInsets` and a higher `DisplayOrder`. Keep the bespoke
"slide down only as far as a button actually overlaps, else narrow instead" logic in `fitScale`/`placeContent`
(`skin.ts:111-149`) — that behaviour (UI-07) has no built-in equivalent — but let the engine supply the raw inset
instead of `GetGuiInset().Y`, which also fixes the horizontal-inset gap for free. The two admin `ScreenGui`s have
the identical pattern and the identical fix (lower priority, dev-only tool): `src/client/admin/patches.ts:111-117`
(`PZAnnouncements`), `src/client/admin/adminClient.ts:57-63` (`PZAdmin`).

---

### MEDIUM — Reduce Motion landed in the two shared helpers, but three direct `TweenService.Create` call sites still ignore it

**Doc:** `GuiService.ReducedMotionEnabled` — "the player wants motion effects through UI animations/tweens to be
reduced or completely removed." The doc's own examples are `TweenInfo` with `Time = 0`, or a fade instead of a
move/scale.
<br>https://create.roblox.com/docs/production/publishing/accessibility#reduced-motion

**Code today:** the fix is real and well-placed — `motionTime()` (`src/client/ui/skin.ts:239-242`) zeroes tween
duration under Reduce Motion, and it is wired into both of the kit's shared animation entry points: `tween()`
(`src/client/ui/widgets.ts:243`) and `fade()` (`src/client/ui/skin.ts:493-494`). The modal entrance
(scrim fade + card zoom, `src/client/ui/widgets.ts:1731-1737`) goes through `tween()` and its own comment says so
("both instant under Reduce Motion, via `tween()`") — this closes the `UIScale`-tween-vs-9-slice-pixel-grid issue
for that specific case.

Three spots still build their own `TweenInfo`/`TweenService.Create` and never call `motionTime()`:

- `src/client/ui/nameplate.ts:274-293` (`pulse()`, the level-up flash): animates `this.plateScale` — a **UIScale**
  — from 1 to 1.12 and back, plus a ring burst, with raw `TweenInfo(PULSE_TIME/2, …)`/`TweenInfo(PULSE_TIME, …)`.
  This is *both* remaining gaps at once: it ignores Reduce Motion, and (independently) it is exactly the
  `UIScale`-during-9-slice-tween case that produces a one-frame pixel-grid tremor on the plate's frame, since
  `SliceScale` does not track a `UIScale` multiplier.
- `src/client/ui/logo.ts:42-45` (title/subtitle fade-in on the lobby logo): hardcoded `TweenInfo(0.9, …)`. Lower
  stakes (one-shot, non-interactive), but still a Reduce-Motion gap.

**Change:** route both through `tween()`/`fade()` (or call `motionTime()` directly in the two `TweenInfo`
constructors); for `nameplate.ts`, animating `UIScale` at all inside the skinned pill needs the same fix already
applied to the modal (skip the scale under Reduce Motion, or move to a non-Scale property like the ring's own
`Transparency`/`Thickness`, which is already the second half of that same pulse).

---

### MEDIUM — The low-HP screen vignette pulses continuously and ignores Reduce Motion, unlike the near-identical effect right next to it

**Doc:** same `ReducedMotionEnabled` guidance as above; also relevant to WCAG-style flashing-content concerns the
accessibility page gestures at generally.

**Code today:** `src/client/ui/hud.ts:727-737` drives a full-screen vignette from a decaying hit-flash **and** a
continuous `math.sin(now * 4)` pulse whenever `hpRatio < 0.3` (line 731) — this runs every frame the survivor is
low on HP, with no gate on `reducedMotion()`. Compare `src/client/ui/dangerFlash.ts:44-46`, the *other* red
vignette (the one drawn above an open menu, DESIGN_RULES UI-06): it explicitly branches on `reducedMotion()` to
snap the flash on/off instead of easing it, and the design rule even documents the intended behaviour
("com Reduzir Movimento o flash acende e apaga em vez de esmaecer"). The low-HP pulse in `hud.ts` is a sibling
effect that never got the same treatment.

**Change:** gate line 731's sine pulse the same way `dangerFlash.ts` gates its own — under Reduce Motion, hold a
fixed elevated transparency (or step between two states) instead of the continuous sine.

---

### MEDIUM — Device-input detection is done three different ways, and none of them use the API built for this

**Doc:** `UserInputService.PreferredInput` (`Enum.PreferredInput`: `KeyboardAndMouse`, `Gamepad`, `Touch`,
`MicroGamepad`) — confirmed present in the current docs (this directly answers the brief's "if it exists now":
**it does**) — is presented as *the* way to decide "what is the player's primary input right now," reacting to
`GetPropertyChangedSignal("PreferredInput")`.
<br>https://create.roblox.com/docs/input · https://create.roblox.com/docs/reference/engine/enums/PreferredInput

**Code today**, three independent heuristics, not always agreeing:
- `src/client/bootstrap.ts:111` — `UserInputService.TouchEnabled && !UserInputService.MouseEnabled` decides the
  *starting* aim mode.
- `src/client/ui/hud.ts:244` — `const mobile = UserInputService.TouchEnabled;` decides whether the HUD draws the
  touch controls, **without** checking `MouseEnabled`.
- `src/client/ui/widgets.ts:139` (`gamepadActive()`) and the repeated `inputObj.UserInputType.Name.sub(1, 7) ===
  "Gamepad"` string check in `src/client/bootstrap.ts:465,499` (three call sites) decide gamepad-vs-not.

On a hybrid device (Surface-type tablet, touch Chromebook, or a touch device with a mouse plugged in) `hud.ts`
will draw the on-screen stick/pad while `bootstrap.ts` still starts in mouse-aim mode — two different answers to
"is this a touch device" in the same frame, until the first touch/click reconciles them.

**Change:** read `UserInputService.PreferredInput` once (with the `GetPropertyChangedSignal` listener the doc
shows) as the single source of truth for the touch/gamepad/mouse question, and have `bootstrap.ts:111` and
`hud.ts:244` both consume it. This does not replace `GetLastInputType()`/`LastInputTypeChanged` where the game
genuinely wants "what was just pressed" (e.g. `gamepadActive()` for the pixel key-hint glyph) — that is a
different, also-correct API for a different question; `PreferredInput` is for "what mode is the UI in right now."

---

### LOW/INFORMATIONAL — Gamepad grid navigation relies entirely on the engine's automatic spatial selection; `NextSelectionUp/Down/Left/Right` and `SelectionGroup` are unused

**Doc:** `GuiObject.NextSelectionUp/Down/Left/Right` let a screen pin exact neighbours for gamepad navigation
instead of the engine's nearest-object heuristic; `GuiBase2d.SelectionGroup` (+ `SelectionBehaviorUp/Down/Left/
Right`, `Enum.SelectionBehavior.Escape`/`Stop`) scopes navigation to a container.
<br>https://create.roblox.com/docs/reference/engine/classes/GuiObject ·
https://create.roblox.com/docs/reference/engine/classes/GuiBase2d

**Code today:** 0 uses of `NextSelection*` or `SelectionGroup` anywhere in `src/`. The kit instead:
- turns on the engine's own spatial navigation (`GuiService.GuiNavigationEnabled = true`,
  `src/client/bootstrap.ts:44`),
- replaces only the *visual* of the default selection with its own focus ring (`registerFocus`,
  `src/client/ui/widgets.ts:108-131`),
- marks tiles selectable only when they hold something (`b.Selectable = m !== undefined`,
  `src/client/ui/bagGrid.ts:417`), and deliberately turns selection **off** on gameplay HUD tiles so the pad
  hotbar can never be mistaken for an open menu (`src/client/ui/hudConsole.ts:689,792`), and
- uses `SelectionBehaviorLeft/Right = Stop` in exactly the one place it matters — the Slider — so Left/Right
  changes the value instead of leaving the control (`src/client/ui/widgets.ts:1785-1786`,
  `src/client/ui/window.ts:626-627`).

That is a reasonable, deliberate design (spatial auto-nav is fine for regular grids and single-column lists,
which is most of this kit), not an error. **What is worth doing before the next visual pass of the Bag grid**
(6 tabs × N rows of icon tiles, `src/client/ui/bagGrid.ts`, `bagPanel.ts`): the engine's nearest-neighbour heuristic
gets noticeably worse the moment a row has gaps (an empty craft slot, a locked/dim tile) or the grid sits next to
an unrelated column of controls (e.g. the detail panel's action button) — exactly the layout `bagPanel.ts`
already has. If a QA sweep with a real gamepad finds the cursor jumping across the panel divider or skipping a
row, `NextSelectionUp/Down` on that specific grid (not the whole kit) is the documented fix, not a rewrite.

---

### VERIFIED NON-ISSUE — the one asymmetry `docs/research/input.md` flagged (#3-C) does not reach gameplay

`docs/research/input.md` (finding #3-C) flags that `menuHasFocus()` is only checked on the gamepad `InputBegan`
branch (`src/client/bootstrap.ts:469-475`), not on the keyboard/mouse branches, and asks whether an open menu
could leak WASD/click input into the world. I traced this through and it cannot: every frame,
`src/client/main.client.ts:800` calls `input.setHeld(menuOpen || !alive)`
(`src/shared/engine/input.ts:101-120`), and the one place raw keys become an actual movement/attack/action command
— `src/client/net/localInput.ts:47,64-66` — checks `!input.held` before translating any of them. A menu open
zeroes the *effective* command regardless of what the raw `keyW`/`attackHeld`/`keyE` booleans say, by a completely
different and more centralized mechanism than `menuHasFocus()`. The original research doc noted this was
unconfirmed and out of its scope ("não confirmamos se há um filtro de fase em outro arquivo") — it is confirmed
here, and it holds. No action needed; downgrading/closing that finding.

---

### LOW — Mouse cursor is the bare OS arrow; touch has its own drawn crosshair

**Doc:** `UserInputService.MouseIconEnabled` / a custom `MouseIcon` are how a game replaces the system cursor.
<br>https://create.roblox.com/docs/reference/engine/classes/UserInputService

**Code today:** 0 uses of `MouseIcon`/`MouseIconEnabled` in `src/`. Mouse aim reads
`UserInputService.GetMouseLocation()` directly (`src/client/bootstrap.ts:329`) and the game draws nothing over
the OS arrow, while touch aim gets its own pixel-art crosshair (`aimCursor`, visible only when
`input.aimMode === "touch"`, `src/client/ui/hud.ts` — see `docs/research/input.md` §4 for exact lines). This is a
visual-consistency gap against the game's own "Pixel Quest" kit, not a doc violation (the doc has no opinion on
whether to hide the system cursor for a top-down mouse-aim game, and `MouseBehavior.Default`, i.e. doing nothing,
is in fact correct here — it is not a first-person camera that would need a lock). Style call for the owner, not
an accessibility or correctness bug.

---

## 2. What is already done right (confirm, do not "fix")

- **Safe-area math for the top bar is correct even though it is hand-rolled** (see HIGH finding above for why it
  should still move to `ScreenInsets`): `GuiService.TopbarInset` is read and re-subscribed on change
  (`src/client/bootstrap.ts:136-144,216-218`; `src/client/ui/skin.ts:78-91`), and `fitScale`/`placeContent`
  implement exactly DESIGN_RULES UI-07's rule ("slide down only exactly as far as a button overlaps, else
  narrow") — a behaviour the built-in `ScreenInsets` enum values do not offer on their own.
- **`GuiService.PreferredTransparency`, `ReducedMotionEnabled` and `PreferredTextSize` are all read, cached, and
  re-subscribed via `GetPropertyChangedSignal`** (`src/client/ui/skin.ts:191-247`), each behind a `pcall` so an
  older client or the Node test harness degrades to "behave as before." `worldTransparency()`/
  `setWorldTransparency()` implement the doc's own recommended multiply-by-preference pattern
  (https://create.roblox.com/docs/production/publishing/accessibility#preferred-transparency).
- **`MinTextSize` floor is 9px** (`src/client/ui/skin.ts:283`), matching the doc's explicit `<Alert
  severity="error">` ("do not use `MinTextSize` values lower than 9") —
  https://create.roblox.com/docs/ui/size-modifiers#text-size. This was a real bug (floor of 5, `caption`/`label`
  bottoming out unreadable on phones) fixed in commit `ed6efc7`; confirmed still in place.
- **Contrast:** the palette was reworked (commit `db46cab`, "thirteen contrast failures to zero") — spot-checked
  `src/client/ui/themeTokens.ts` today: `border` moved from the old `#404040` (1.68:1 against the panel) to
  `#6b6b6b`, `accent` from `#8c8c7d` to `#5a5a5a`, `chart4` (rare/boss) from `#8a2be2` to `#ac57ff`, primary is the
  UI-07 steel-blue `#597388` — consistent with `DESIGN_RULES.md` UI-07's documented palette and with
  `npm run test:contrast` existing in the test suite to keep it that way.
- **`ZIndexBehavior.Sibling`** is set explicitly on every `ScreenGui` (not relying on the Studio-insertion default,
  which is fragile for script-created GUIs) — `src/client/bootstrap.ts:65`.
- **Gamepad focus** follows the documented pattern precisely: `GuiNavigationEnabled = true`
  (`bootstrap.ts:44`) with `AutoSelectGuiEnabled = false` (`bootstrap.ts:49`, deliberately, so Select/Back stays
  free for the match scoreboard, MP-23) plus the kit's own `SelectionImageObject` replacement
  (`widgets.ts:109-114`) and a "wake the pad up on an already-open screen" fallback
  (`focusFirstMenuControl`, `bootstrap.ts:366-379`).
- **Touch targets:** `MIN_TOUCH_PX = 44` (`src/shared/engine/input.ts:210`) applied as a hard floor *after* a
  proportional "fit pass" that shrinks both thumb clusters together on a narrow/short screen rather than letting
  them overlap (`computeTouchLayout`, `input.ts:261-298`) — better than most Roblox mobile control schemes, and
  correctly documented in the code as the Apple HIG/Material floor, not a Roblox-specific number (Roblox's own
  touch-target guidance in the docs I could retrieve cites "9×9 mm," a physical unit the engine gives no direct
  way to query — see "check on real devices" below).
- **Localization** is the right shape for this game: `src/shared/data/lang.ts` deliberately does **not** call
  `LocalizationService` translator APIs per string. It leans on `GuiBase2d.AutoLocalize` (on by default) plus
  a `LocalizationTable` populated from `design/locale/ProjectZ.csv` (via `npm run locale`), which is exactly the
  "match by source text, translate automatically" mechanism the doc describes for `RootLocalizationTable`/
  `AutoLocalize` — https://create.roblox.com/docs/reference/engine/classes/GuiBase2d. The three places that
  explicitly set `AutoLocalize = false` are exactly the right three: player-supplied strings that must never be
  machine-translated — `src/client/view/chatBubbles.ts:333`, `src/client/view/allyPlate.ts:126`,
  `src/client/ui/nameplate.ts:74` (all display names / counts, never game text).
- **`RichText`** defaults off in the kit (`widgets.ts`) and the one dynamic path that turns it on (craft
  ingredient list) escapes user-controllable characters first (`escapeRich()`) — no player-controlled string ever
  reaches a `RichText = true` label.
- **`UserInputService` chosen over `ContextActionService` for the virtual stick/pad is the right call, not a
  gap:** the move stick and aim pad need two simultaneous tracked fingers, a floating-vs-fixed base, a grab
  radius and an aim "grace period" that `ContextActionService`'s auto-generated round touch button cannot
  reproduce; low-level `InputBegan/Changed/Ended` keyed by `InputObject` (`src/client/bootstrap.ts:614-672`) is
  the same pattern Roblox's own default thumbstick control module uses internally.
- **`ContextActionService:BindActionAtPriority`** is genuinely unused (0 imports across `src/`) — confirmed
  still accurate; not needed given the `held`-flag mechanism above already gives menus priority over gameplay
  input at the point commands are built, uniformly across keyboard, mouse and gamepad.

---

## 3. What to check on real devices (Node tests cannot catch this)

- **The `ScreenGui` split (HIGH finding).** Simulated/Studio "mobile emulation" does not reproduce a real notch;
  the seam between a stretched background and a safe-area-clipped world sprite layer needs an actual notched
  phone (or at minimum Studio's device-frame emulation with a cutout profile) to see, and to verify the fix.
- **Hybrid input devices** (Surface-type Windows tablet with touch + mouse, or a touch Chromebook): confirm
  whether the HUD's touch controls and `input.aimMode` agree on device type at boot, before any real touch/click
  reconciles them (the MEDIUM `PreferredInput` finding). This class of device cannot be emulated from Studio.
- **Real gamepad on the Bag grid** (`bagGrid.ts`/`bagPanel.ts`): confirm the engine's automatic spatial
  navigation moves predictably between tabs → grid → detail-panel action button, especially with an empty/locked
  tile in the grid (the LOW/INFORMATIONAL `NextSelection*` note). Node's shims do not model
  `GuiService.SelectedObject`'s real spatial heuristic.
- **Physical touch-target size on the smallest supported phone**, with a real thumb, not just the 44px number:
  the "fit pass" in `computeTouchLayout` (`input.ts:282-298`) can be shrinking both thumb clusters on narrow
  screens, and 44 logical px is a different physical size at different device pixel densities — the ~9×9 mm
  figure cited by touch-accessibility guidance is worth a tape-measure check against whatever the smallest
  supported device reports for its viewport.
- **`GuiService.PreferredTextSize` at its largest setting** on a real phone with the OS accessibility text-size
  cranked up, to see where `applyTextSize`'s cap (`skin.ts:298-302`) makes a string overflow its box instead of
  reflowing — this is the "cost is deliberate" trade the code's own comment calls out, and it needs an eyeball
  pass at the largest text-size setting, not just a units test.
- **Reduce Motion end-to-end**, once the nameplate/logo tweens above are fixed: toggle the OS/Roblox setting and
  play through a level-up (nameplate pulse), the lobby intro (logo fade), a Bag open/close (modal zoom — already
  fixed) and low HP (vignette) in one pass to confirm nothing still eases when it should snap.
- **10-foot / console distance.** `GuiService.ViewportDisplaySize` (`Small`/`Medium`/`Large`) and the console
  publishing guide's TV-safe-area guidance are both unused in `src/` (0 occurrences) — if console/TV is a real
  target for this game, sit at an actual 10-foot distance from a large screen with the current fixed 1120×630
  design space and confirm text and hitboxes are still comfortable; this cannot be judged from a desktop monitor.
