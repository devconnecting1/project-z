You are a QA engineer on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, drawn entirely with ScreenGui Frames. Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first, especially UI-01..UI-11, UI-06 (no menu pauses) and MP-*. Node test suites run the real TypeScript with Luau and UI shims (`npm run test:<name>`, `tools/test-*.mjs`, `tools/ui-shim.mjs`, `tools/fake-gui.mjs`).

## Setup (mandatory)
You are in an isolated git worktree. Run `git merge --ff-only f3c5564` first (current main), then `npm ci --prefer-offline`. Never junction another `node_modules`. Commit on your own branch and do NOT push; the orchestrator reviews and merges.

## Why
The owner asked: "Já testou todas as funcionalidades das configurações? dos itens? equipamentos? etc.." ("have you tested every feature of the settings, items, equipment...?"). The honest answer was no, not end to end. Your job is to test EVERY setting and every menu/control feature for its REAL effect in the game, not just that the save field changes, and to report what is broken.

## Scope
1. **Settings, every row of every tab** (`client/ui/settings.ts`, `SettingsData` in `shared/game/save.ts`). Settings were just redesigned in PR #17: description rows, a Switch, a RadioGroup, Defaults.
   - **SFX and BGM volumes:** the real sound groups or sounds in `client/audio` change volume live, and `previewSfx`/`previewBgm` play.
   - **HUD size:** the HUD console and the other scaled panels really resize, both in the lobby and during a match (closing Settings during a run remounts the HUD).
   - **Touch controls:** stick size and height, aim pad size and height, Floating stick, Left-handed (`mirror`). `computeTouchLayout` really moves and resizes the touch buttons, and the preview matches the real layout.
   - **Controls:** the scheme picker (Keyboard / Touch / Gamepad, `SCHEMES` in `tutorial.ts`) and whatever it changes.
   - **Defaults:** each tab resets exactly its own fields, after the confirmation.
   - **About:** its facts are correct: version, credits.
   - **Persistence:** settings are saved and survive a reload through the server save path, and are sanitised on load (out-of-range values clamped).
   - The read-only Reduce motion row follows the Roblox setting.
2. **Menus and navigation.**
   - Lobby: START, Shop, Wardrobe, Achievements, Records, How to play, Settings, Credits.
   - The Survivor screen: Enter, Continue, the MP-21 three exits, Home.
   - In-run menu (pause menu), Bag (B / LB), Wardrobe, Shop.
   - Each one opens and closes, focus and gamepad navigation work, Back/Escape closes it, and no menu pauses the world (UI-06).
   - No screen leaks Instances or connections after five open/close cycles.
3. **Input bindings.** Every documented key or button does what `CLAUDE.md`, How to play and the tutorial claim:
   - hotbar 1–5, B, P, E interact, fire and aim, reload, sprint if it exists;
   - gamepad equivalents;
   - touch buttons.
   Check `bootstrap.ts`, `shared/engine/input.ts` and the tutorial texts against each other. A tip that promises a key that does nothing is a bug.
4. **Achievements and Records.** Every achievement can actually be earned through its real trigger, and progress counts correctly. Records show real values.
5. **Localisation.** Every player-facing string goes through `lang.ts` (no literals), no key is missing, and `npm run locale` is in sync.

## How
- Write new tests in `tools/test-settings.mjs` (`npm run test:settings`) and, if useful, `tools/test-nav.mjs` (`npm run test:nav`). Reuse the harness patterns of test-menus, test-screens, test-hud, test-lobby and test-backpack. Make them data-driven over every row, so new settings or menus get covered automatically.
- **When you find a bug:**
  - If the fix is small, local and clearly correct, fix it with a test that fails first, one commit per bug.
  - Otherwise, or if it lives in a file another agent is changing, report it with file:line, a repro and a suggested fix.
- **Other agents are working in parallel.** Do not edit these files; for bugs in them, report only:
  - `world.ts`, `worldView.ts` (interiors);
  - building signs;
  - the character views;
  - `nameplate.ts`, `hudConsole.ts` (a new day clock is coming);
  - `src/client/admin/*`, Records, the scoreboard (a Table redesign is in progress; you may still test Records' current values);
  - network timing: `src/server/sim/players.ts`, `heartbeat.ts`, `combat.ts`, `replication.ts`, `src/client/net/*`;
  - the zombie AI;
  - item mechanics (another QA agent covers items, equipment, crafting and skills; don't duplicate it).
- **Before finishing:**
  - `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers`;
  - your new suites plus menus, screens, hud, lobby, contrast, backpack and input, ONE AT A TIME (4 cores);
  - add the new suites to CI (`.github/workflows/ci.yml`) and to the suite list in `CLAUDE.md`.

## Report back
- Branch and commits.
- A coverage table (feature → tested how).
- Every bug found, ranked by severity: fixed (with its commit) or reported (file:line, repro, suggested fix).
- A concrete Studio checklist for what Node can't confirm, e.g. audio really audible, touch on a real phone, gamepad feel.