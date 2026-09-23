You are working on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, drawn entirely with ScreenGui Frames. It has server-authoritative multiplayer (MP_PHASE 2, up to MAX_PLAYERS per server). Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first, especially UI-01..UI-11, MON-05, MP-13, MP-20..22 and admin §9.3; they are binding. Rules and docs are in Portuguese, code comments in English. Use Context7 for any Roblox API question; don't guess.

## Setup (mandatory)
You are in an isolated git worktree. Run `git merge --ff-only 9cffd56` first (current main; the worktree may start from an older commit), then `npm ci --prefer-offline`. Never junction another `node_modules`. Commit on your own branch and do NOT push; the orchestrator reviews and merges.

## The owner's request
He pointed at Supabase's design-system patterns for forms (https://supabase.com/design-system/docs/ui-patterns/forms) and tables (https://supabase.com/design-system/docs/ui-patterns/tables). He chose to apply them, "mas usando o nosso design" (but using OUR design), in three places:
1. **The admin panel (F2):** forms and a players table.
2. **The Records window:** a table.
3. **A NEW in-match scoreboard.**

Take the STRUCTURE of the patterns only. Draw everything in Project Z's own vocabulary: the UI-07 window, iron plates, dark grooves, the steel-blue accent, pixel icons, theme tokens only, no text stroke (UI-04), light labels on plates (UI-05). Nothing may look like a web table.

What the patterns say, adapted for a game:
- **Simple static Table** for display only. A **Data Table** when you need sorting, filtering or row actions.
- **Adaptations:**
  - Numbers in the kit's "numeric" font role, right-aligned.
  - A header row, and sorting by clicking a header with the mouse. A gamepad or touch gets a Segmented "sort by" instead.
  - Scrolling instead of pagination.
  - NO multi-select checkboxes or bulk actions.
  - Row actions: select a row (the steel-blue ring, as in the Wardrobe and Bag), then act with a button beside the table. No "⋮" dropdown menus, which are poor with a gamepad.
  - An empty state that says why it's empty.
  - Zebra or separators in the groove/row vocabulary.
- **Forms:** a row with the label and a one-line description on the left and the control on the right. Inline field errors, and toasts only for completed or non-blocking things. Admin edits get explicit confirmation for destructive ops.

Another agent is working in parallel on the Settings window. It is adding a description variant of `SettingRow` and a `Switch` to the kit (`src/client/ui/window.ts` / `widgets.ts`), and centring the modal windows (`makeScreen`, `skin.ts`).
- Don't implement competing versions. Put YOUR new kit pieces in new files: a Table in `src/client/ui/table.ts`, and a NumberField with inline error in `src/client/ui/numberField.ts`.
- If you need a description row or a switch in the admin panel, use the existing `SettingRow`/`Segmented` for now and leave a clear `TODO(kit)` naming what to swap once the other merge lands. Or build the admin form row in `numberField.ts` in a way that is easy to unify.
- Minimise edits to `widgets.ts`, `window.ts` and `skin.ts`.

## What to build
1. **Kit: the Table** (`client/ui/table.ts`).
   - Columns: key, header label, width or flex, alignment, numeric flag, optional sort.
   - Rows are rewritten in place: a pool of row Frames, so updating or sorting creates no Instance after warm-up (the Bag's rule).
   - Selection: the ring plus gamepad focus. Scrolling. Empty state. An optional sticky header.
   - Readable on a phone (844×390) and at 1120×630.
   - Contrast pairs go into `test:contrast`.
2. **Admin panel** (`src/client/admin/*`: panel.ts, sectionPlayers.ts, sectionProgress.ts, sectionServer.ts, …).
   - Read how it works today: a Card docked at the left, a Sidebar, sections, the AdminOp protocol in `shared/admin/protocol`.
   - **Players section:** a Data Table with the useful columns (name, level, life day, HP, ping, status: alive, dead, lobby, AFK; use whatever the admin protocol really provides). Sorting, a name filter (a TextBox; admin-only, so no player-facing text concerns), and row actions via select-then-buttons (the existing ops: teleport, kick, etc.).
   - **Numeric edits:** use the NumberField, with min/max from the real server limits, an inline error, and the op sent only when valid. The SERVER stays the authority: keep its validation and never loosen it.
   - **Confirmation** on destructive ops (reset, kick, wipe…) through the kit's popup.
   - Nothing here may weaken admin authorisation on the server.
3. **Records window** (lobby menu → Records).
   - Show the records as a simple Table in our style: label and value rows, numbers aligned.
   - Use only records the game really tracks: best day, bosses only if the game has them (CON-03 says the Núcleo 1 has no bosses, so no "Bosses 0" row), zombie kills (`zombieKills` is server-owned since titles; check main), titles earned, and so on.
   - Check `lobby.ts` and `survivor.ts` for what the Records plate shows today.
4. **Match scoreboard (NEW).** Hold Tab on keyboard, or a HUD button and gamepad Select/Back, to see the survivors on this server:
   - name, title (MON-05, in its colour), level, day of this life, zombies put down, and status (alive / dead / waiting for dawn);
   - sorted by life day by default;
   - it never pauses the game (UI-06), and the world stays visible.
   - **Data:**
     - Use what is already replicated: `PlayerJoined`/`PlayerProfile` carry slot, level, outfit, pet and title.
     - Life day and kills of OTHER players are probably not on the wire. If you need them, add them the smallest safe way: server-owned values, range-checked on decode, sent only when they change, rate-limited like `PlayerProfile`. Document the change in `docs/MULTIPLAYER.md` and the protocol header, and add `test:net`/`test:replication` coverage.
     - This is a network change, so the orchestrator will get it independently reviewed. Keep it minimal and clearly separated in its own commit.
   - Add an MP rule or UI rule in DESIGN_RULES describing the scoreboard.
   - Pick the key carefully: check what Tab, Select and Back already do in `bootstrap.ts` and the input maps. The HUD console (UI-09, `hudConsole.ts`) owns the bottom of the screen, so place the HUD button without breaking `test:hud`'s rules (touch never covered, and so on).

## Tests and checks
- **New tests:**
  - the Table: no churn on update, sort, filter or selection; layout at 1120×630, 1360×435 and 844×390;
  - the admin forms: invalid input shows an error and sends nothing; valid input sends the op; destructive ops confirm first;
  - Records shows only real records;
  - the scoreboard: opens and closes without pausing, no churn, correct sort, the replicated values shown.
- **Existing suites, run one at a time:** net, replication, server-sim, body, save, contrast, menus, hud, lobby, backpack, input, chat.
- **Tooling:** `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers` (main.client is at about 171/200, so watch it), `npm run validate:world`, `npm run locale`. Every player-facing string goes through `lang.ts`.
- **Render PNGs** of the admin Players section, Records and the scoreboard at 1365×567 and 844×390, into `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/tables/`. The earlier agents made GUI raster tools: `tools/gui-raster.mjs`, `tools/fake-gui.mjs`.

## Report back
- Branch and commits, keeping the network change in its own commit.
- The Table and NumberField API.
- Per-screen changes.
- The wire change, if any: fields, bytes, rate.
- PNG paths.
- Test results.
- `TODO(kit)` items to unify after the Settings agent merges.
- Studio checklist.

---
## Summary of your previous run (written when your context was compacted)


This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.

Summary:
1. Primary Request and Intent:
   Orchestrator-delegated task (Project Z, roblox-ts Roblox remake of Dead Town, UI in ScreenGui Frames): apply Supabase design-system STRUCTURE for forms and tables "mas usando o nosso design" (UI-07 window, iron plates, dark grooves, steel-blue accent, pixel icons, theme tokens only, no text stroke UI-04, light labels on plates UI-05; nothing like a web table) in three places:
   1. Admin panel (F2): forms (NumberField with real server min/max, inline error, op sent only when valid; server stays authority; destructive ops confirm via kit popup/dialog) and a Players Data Table (name, level, life day, HP, ping, status alive/dead/lobby/AFK; sorting, name filter TextBox, select-then-buttons row actions, no "⋮" menus, no multi-select).
   2. Records window (lobby → Records): simple Table of real records only (no Bosses row per CON-03; zombieKills and titles are real, server-owned).
   3. NEW in-match scoreboard: hold key / HUD button / gamepad Select-Back; name, title (MON-05 colour), level, life day, zombies put down, status (alive/dead/waiting for dawn); sorted by life day; never pauses (UI-06); world visible; data from roster; minimal safe wire addition (server-owned, range-checked, sent on change, rate-limited) in its own commit, documented in MULTIPLAYER.md and protocol header, with test:net/test:replication coverage; add MP or UI rule in DESIGN_RULES.
   Kit pieces in new files: `src/client/ui/table.ts`, `src/client/ui/numberField.ts`; minimize edits to widgets.ts/window.ts/skin.ts; don't compete with the Settings agent (SettingRow description variant, Switch).
   Tests: Table no-churn/layout at 1120×630, 1360×435, 844×390; admin forms; Records real records; scoreboard. Existing suites one at a time: net, replication, server-sim, body, save, contrast, menus, hud, lobby, backpack, input, chat. Tooling: `npx prettier --check <touched> --end-of-line auto`, build, lint, check:registers (main.client ~171/200), validate:world, locale. Player-facing strings via lang.ts. Render PNGs of admin Players, Records, scoreboard at 1365×567 and 844×390 into `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/tables/`. Report: branch/commits (net change separate), Table/NumberField API, per-screen changes, wire change (fields, bytes, rate), PNG paths, test results, TODO(kit) items, Studio checklist.
   Coordinator messages mid-task: (1) merge 8725b0b (titles PR #16) — done; MULTIPLAYER.md fails prettier on main, another branch reformats it: edit only my sections, don't reformat the whole file. (2) Most recent: merge 7f0c35c (Settings/centring PR #17) and replace TODO(kit) stand-ins with the new components, add Records/scoreboard to test:screens centring checks if they're windows, re-run checks.

2. Key Technical Concepts:
   - roblox-ts → Luau; 200-locals per chunk limit (check:registers fails at 190; main.client at 171); roblox-ts reserved identifiers (`next`, `table`) cannot be used; generics need `T extends defined` for array methods; boolean sort comparators.
   - Kit design units (1120×630), Scale-based placement, setDesign/DesignW/DesignH, scaleText with UITextSizeConstraint (MIN_TEXT_PX 9 floor, uiScale), plate.ts paintPlate states (flat/idle/hot/press/outline ring), Groove/Section/Window (window.ts), Segmented/Tabs, makeScrollList/sizeRow, registerFocus/isFocused, setVisible, autoFocus.
   - Row pool (Bag's rule): rows rewritten in place, zero Instance creation after warm-up.
   - Server-authoritative MP: World reliable events, broadcast flushed before directed, PlayerProfile pattern (refresh against save), WORLD_FLUSH_EVERY_TICKS=1, SIM_HZ 60.
   - Roblox reserved inputs: Tab = PlayerList, ButtonSelect toggles UI selection when GuiService.AutoSelectGuiEnabled; Player:GetNetworkPing (seconds).
   - Node test harness: tools/ui-shim.mjs counted fake tree (measure(), flush(), setViewport, setClock), luau-shim TS loader; new tools/ui-layout.mjs layout solver.
   - Contrast pairs in tools/test-contrast.mjs PAIRS.

3. Files and Code Sections:
   - `src/shared/net/protocol.ts` (commit 04c75e9): note 15 in header; `import { SAVE_LIMITS } from "shared/game/save"`; `WorldEv.PlayerTally: 18`; `export const TALLY_DAY_MAX = 65535; export const TALLY_KILLS_MAX = SAVE_LIMITS.COUNTER_MAX;`; `interface WPlayerTally { t; slot; lifeDay; kills }`; write: u8 slot, u16 clampInt(lifeDay,1,TALLY_DAY_MAX), u32 clampInt(kills,0,TALLY_KILLS_MAX); read rejects invalid slot, lifeDay<1, kills>TALLY_KILLS_MAX. 8 B with tag.
   - `src/server/sim/players.ts`: ServerPlayer `lifeDay: number; kills: number;` (last told), init `lifeDay: save.day, kills: save.zombieKills`; `export function refreshTally(sp): boolean` compares save.day/save.zombieKills.
   - `src/server/net/replication.ts`: `TALLY_EVERY_TICKS = 60`, `TALLY_AFTER_JOIN_TICKS = 2`, `private tallyRound`; welcome sets `this.tallyRound = this.sim.tick + TALLY_AFTER_JOIN_TICKS`; afterTick: round → collectTallies(true); else if no pending round and tick%60===0 → collectTallies(false); `collectTallies(all)` queues `tallyEvent(sp)` if `refreshTally(sp) || all`.
   - `src/client/net/netClient.ts`: RosterEntry lifeDay (0 unknown)/kills (-1 unknown); PlayerTally handler; `export interface RosterView {slot,userId,displayName,level,title,lifeDay,kills,life,you}`; `export function netRoster(out: Array<RosterView>): Array<RosterView>` (reuses entries, slot order).
   - `docs/MULTIPLAYER.md`: added PlayerTally bullet in §4.4 and row in §4.5 table (only those lines).
   - `tools/test-net.mjs`, `tools/test-replication.mjs`: tally coverage (section (i) incl. forged report via sanitizeClientReport+PROG.stripClientProgress, worst-case join, rate ≤1/s, no drops).
   - `src/shared/admin/protocol.ts` (commit c5db80c): PlayerRow + `inWorld, dead, hp, hpMax, idleS, pingMs`; `export const ADMIN_AFK_S = 180;`.
   - `src/server/admin/adminServer.ts`: `AdminSessionView.live?: AdminLiveView` ({dead,hp,hpMax,idleS}); playerRow fills fields; `const [pingOk, ping] = pcall(() => p.GetNetworkPing())` → ms or -1.
   - `src/server/main.server.ts`: `function liveViewOf(player): AdminLiveView | undefined` via `mpHost?.playerOf(player)` and `mpHost.simulation.idleSeconds(sp)`; session() adds `live: liveViewOf(player)`.
   - `src/server/sim/simulation.ts`: `idleSeconds(sp: ServerPlayer): number` from presence.activeTick (max with joinTick).
   - `src/client/ui/table.ts` (new, WIP commit): exports TABLE_PAD=6, TABLE_GAP=3, TABLE_BAR=4; types TableColumn {key, header, width?, flex?, align?, numeric?, sortable?, descendingFirst?, sub?}, TableCell {text,color?,sub?,subColor?}, TableSort {column,descending}, TableProps<T> {x,y,w,h,columns,keyOf,cell(item,col,out),sortValue?,sort?,onSort?,rowH? (30),headerH? (26),header?: "sticky"|"inline"|"none",textSize?,selectable?,onSelect?,marked?,rowFace?,empty?,cellPad?,zIndex?}, TableHandle<T> {frame,list,setItems,refresh,setSort,sort,select,selected,selectedItem,setEmpty,order,columnSpans,poolSize,rowButton,headerCell}; `fitText(text, chars)` (trims trailing space before "…"), `charsThatFit`, `columnLayout(columns,rowW)`, `Table<T extends defined>(parent,name,props)`, `TableSortBar<T extends defined>(parent,name,{x,y,w,h,table,options: SortOption[],focusable?,textSize?,zIndex?})` → {bar, sync, step(dir), index}. Row = TextButton with plate "outline" ring (line/secondary hover or marked/ring focus/tabActive selected), setDesign(b, rowW, rowH), `b.Interactable = selectable`; header cells flat SURFACE.cellLabel, sorted = tabActive raised + pixel arrows (ARROW_W 6); VerticalScrollBarInset Always; empty label muted; sub labels font "body" TEXT.xs.
   - `src/client/ui/numberField.ts` (new): `checkNumber(text,min,max): {value?, error?}` ("Enter a number", "Whole numbers only", "At least N", "At most N" with fmtInt); `NumberField(parent,name,{x,y,w,h?,value?,min,max,errorLine?,errorH?,placeholder?,onSubmit?,onChange?,zIndex?})` → {frame, box, errorLabel?, validate(), peek(), set(), text(), error(), clearError()} (well border input/ring/destructive, numeric font right-aligned, error label `${name}Error`); `FormRow(parent,name,{x,y,w,h?(52),label,description?,controlW,zIndex?})` → {frame,label,description?,control} with TODO(kit) to become SettingRow description variant; `confirmAction(layer,{title,body,action,onConfirm,zIndex?})` → DialogHandle (Cancel secondary, Confirm destructive named "Confirm").
   - `src/client/ui/records.ts` (new): `recordRows(save)` keys bestDay, level, zombieKills, titles ("n / TITLES.size()"), lifeDay, lifeNights, rebirths(deathCount), groups allTime/thisLife; `showRecords(ctx): () => void` — makeScreen(ctx.uiLayer,"Records",{color,transparency: TRANSPARENCY.overlay, zIndex:300}), Kit.Window 560 wide centered, two Kit.Sections with Table header "none", value column numeric 140; height via cardHeaderHeight(TEXT.xl3).
   - `src/client/ui/scoreboard.ts` (new, rewritten): ScoreStatus alive/down/dawn/dead; STATUS_TEXT dawn → ["Dead","until dawn"]; `rosterToEntries(roster, hosted, out)`, `scoreSourceOf(ctx)` (netActive → netRoster/netHosted, else save), `SCORE_COLUMNS` (name flex sub; level 36; lifeDay 92; kills 92; status 118 sub), SORTS [Life day, Level, Put down, Name]; layout PANEL_X 16, PANEL_Y 66, PANEL_W 520, PAD 12, ROW_H 38, HEAD_H 24, CELL_PAD 5, SORT_W 330, chip CHIP_W 92 beside day plate; `SCOREBOARD_H`; class Scoreboard(root, dayPlate, tr, {touch, keyLegend, gamepad, source}) with frame (letterboxed, ZIndex 6, no blocker), Kit.Window "Panel" titled "Survivors · n / 6", hint "Click a column to sort" (mouse) vs "Sort by" + TableSortBar (pad/touch), table list ScrollingEnabled=false/Active=false, touchHit (UISizeConstraint MinSize 44) on X, sort triggers, chip; pool warmed to MAX_PLAYERS; methods isOpen, toggle, close, update(held, now) (0.5 s count refresh closed, 0.25 s refresh open), refresh, destroy; D-pad listener while open.
   - `src/client/ui/hud.ts`: import Scoreboard/scoreSourceOf/ScoreSource; `scoreSource` field; board created after HudDay with keyLegend `mobile ? "" : gamepadActive() ? "Back" : "Q"`; update calls `this.board?.update(this.ctx.input.keyScoreboard, now)`; unmount destroys; `toggleScoreboard()`, `scoreboard()`.
   - `src/shared/engine/input.ts`: `scoreboardPressed`, `keyScoreboard`; beginFrame clears scoreboardPressed.
   - `src/client/bootstrap.ts`: `pcall(() => { GuiService.AutoSelectGuiEnabled = false; })`; ButtonSelect → scoreboardPressed; KeyCode.Q down/up → keyScoreboard; WindowFocusReleased resets.
   - `src/client/main.client.ts`: in mountRun heartbeat after backpackPressed: `if (input.scoreboardPressed) hud.toggleScoreboard();` (registers still 171).
   - `src/client/ui/lobby.ts`: removed old showRecords popup; `import { showRecords } from "./records";` onClick `(): void => { showRecords(ctx); }` — NOW IN MERGE CONFLICT.
   - `src/client/ui/tutorial.ts`: SCHEMES rows added ["Q (hold)","Survivors in town"], ["Survivors (top)","Survivors in town"], ["Back","Survivors in town"] (main now also uses Dialog `scrim: 1`).
   - `src/shared/data/lang.ts`: appended "All time","Titles earned","Rebirths","Survivors","Sort by","Lv","Put down","Name","Alive","Down","Dead","until dawn","Click a column to sort","Waiting for the town's list...","Survivors in town".
   - `src/client/admin/sectionPlayers.ts`: rewritten Online tab: filter TextInput, count, Refresh, `Table` "Players" (PLAYER_COLUMNS name/level/day/hp/ping/status, rowFace SURFACE.well, selectable, sort memory), detail lines SelName/SelIds/SelSave/SelReport, Follow live Switch (admin controls.ts), Edit/Kick…/Ban… buttons; exports PlayerStatus, playerStatus, PLAYER_COLUMNS, filterPlayers (uses string.find plain); sortValue unloaded → -1; openKickDialog/openBanDialog kept.
   - `src/client/admin/sectionProgress.ts`: Stats tab FormRow+NumberField per stat (statRange), Apply validates all and sends nothing if any wrong; Refund/Clear/Reset use confirmAction; Items rows NumberField (errorLine false) with Have label showing error in destructive via setLabelColor; old local `confirm` removed.
   - `src/client/admin/sectionWorld.ts`: Kill all zombies / Clear bodies & blood wrapped in confirmAction.
   - `tools/ui-shim.mjs`: utf8.offset, tostring, tonumber, string.char, String.prototype.find, events Focused/FocusLost.
   - `tools/ui-layout.mjs` (new): `layout(ui, root, {w,h}, passes=3)`, `rectOf`, `shown`, `textPx`, `textWidth`, `paintList(root)` (rect/stroke/image/text ops for rendering).
   - `tools/test-tables.mjs` (new): sections 1-6 as described; last run 2 failures (phone touch overlap check; admin 1360 header alignment due to non-aspect test frame).
   - Scratch scripts in `/tmp/claude-0/.../scratchpad/tables/work/` (edit_players.py, edit_progress.py).

4. Errors and fixes:
   - Titles not in 9cffd56 → ff to 01222aa, then coordinator's 8725b0b (ff).
   - TS2684 generic `T` → `T extends defined`.
   - roblox-ts reserved identifiers `next`, `table` → renamed (`list`, `want`, `grid`).
   - Worktree guard refused heredoc+chained commands → use Edit tool or single `python3 /dev/stdin <<'EOF'` commands / script files.
   - Edit-script indentation mismatch → dedent fallback in rep().
   - Void arrow returning value in lobby onClick → block body.
   - Tally broadcast dropped by newcomer at join → periodic pass waits for pending round.
   - Forged day in replication test → run stripClientProgress like main.server.
   - Shim missing tostring/tonumber/string.char/string.find/Focused events → added.
   - Layout test failures: board overlapped day plate, header text too tight at 9 px → PANEL_Y 66, cellPad 5, wider columns, status sub-line "until dawn", ARROW_W 6, body font for sub; admin Lv sort NaN → unloaded sorts -1; fitText trailing space; test level limit (LEVEL_MAX 999) → levelMax+1; board.refresh() before value check.
   - eslint unused disable directive removed.

5. Problem Solving:
   - Key choice: Q hold (Tab = Roblox PlayerList per UI-02 and Bag alias), Back/Select toggle with AutoSelectGuiEnabled=false, chip beside day plate.
   - Wire: PlayerTally 8 B, ≤1/s per survivor, round after join.
   - Remaining: phone touch board overlaps stick visually → documented (touch layer ZIndex 8 above board ZIndex 6; board list/rows don't take input); test must be changed to assert input-sinking elements don't overlap thumb controls and ZIndex ordering. Admin alignment test needs aspect-correct content frame (`UDim2.fromOffset(CONTENT_W*W.uiScale(), CONTENT_H*W.uiScale())`).

6. All user messages:
   - Initial task message (orchestrator) with full requirements above, including: "Run `git merge --ff-only 9cffd56` first..., then `npm ci --prefer-offline`. Never junction another `node_modules`. Commit on your own branch and do NOT push; the orchestrator reviews and merges." Constraints: work only in scope; minimise edits to widgets.ts/window.ts/skin.ts; network change in its own commit; nothing may weaken admin authorisation; server stays authority; use Context7 for Roblox API questions; every player-facing string via lang.ts.
   - Coordinator: "Merge 8725b0b into your branch now (`git merge 8725b0b`), before building the scoreboard and Records. Main moved to it: the titles system (MON-05, PR #16) just merged... For the scoreboard: use `titleStyle.ts` for title colours; for OTHER players, anything beyond the title byte (life day, kills) is still not on the wire, so keep the plan: smallest safe addition, its own commit. For Records, `zombieKills` and titles earned are real, server-owned records now. Also, `docs/MULTIPLAYER.md` fails prettier on main. Another branch reformats it in a separate commit, so edit only your sections and don't reformat the whole file."
   - Coordinator (most recent): "Please merge 7f0c35c (current main) into your branch: `git merge 7f0c35c`. The Settings/centring work just landed in it (PR #17). It adds to the kit in `src/client/ui/window.ts`: `SettingRow(list, name, order, label, { labelW, description })`: a description row. The handle returns `description`; controls sit at `SETTING_CONTROL_X`; the row is `SETTING_DESC_ROW_H` (46) tall. `SettingCell` gets the same `description` option. `SettingAction(list, name, order, label, description, action, onClick, opts)`, returning `{ row, button }`. `Switch(parent, name, { x, y, value, onChange, onText, offText })`, returning `{ button, get, set, setEnabled, disconnect }`. `RadioGroup(parent, name, { x, y, w, options: [{ label, description }], value, onChange })`, plus `radioGroupHeight(n)`. A new theme token `cell-muted-foreground` (`SURFACE.cellCaption`) for descriptions on the label cell. It also changes these, which you may touch: `makeScreen` now takes a `content` rect, and modal windows are centred on the full screen (`skin.ts` `topBar`/`fitScale`/`placeContent`). `test:screens` is a new suite, now in CI. Add Records and the scoreboard to its centring checks if they are windows. Replace your `TODO(kit)` stand-ins with these components now, so the admin forms use the same description row and switch as Settings. Then re-run your checks. Address this before completing your current task."
   - Security/process constraints to preserve: do NOT push; commit only on own branch; worktree-isolated git (no complex chained git commands); never junction node_modules; don't use Aikido; secrets never in git; nothing may weaken admin authorisation on the server; server keeps its validation; stash only with unique tag, apply by SHA, drop by re-finding; commit message attribution: "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" and "Claude-Session: https://claude.ai/code/session_018TvojsTS6mH98V8vfnDAfz".

7. Pending Tasks:
   - Resolve merge conflict in `src/client/ui/lobby.ts` (keep records.ts import/showRecords call, take main's other changes), check other auto-merged files (main.client.ts, tutorial.ts, lang.ts, ui-shim.mjs), commit the merge.
   - Adopt PR #17 kit: replace FormRow/admin Switch TODO(kit) stand-ins with window.ts SettingRow/SettingCell description variant and kit Switch (admin forms), update numberField.ts TODO comments; adapt records.ts to new makeScreen content rect/centring; add Records (and scoreboard if a window — it's a HUD panel, likely excluded with rationale) to test:screens centring checks.
   - Fix the two remaining test-tables failures (touch overlap → input-sinking/ZIndex assertion; admin alignment → aspect-correct content frame); add `"test:tables": "node tools/test-tables.mjs"` to package.json.
   - Contrast pairs in tools/test-contrast.mjs (foreground/SURFACE.cellLabel header, foreground/tabActive sorted header & chip open, foreground/SURFACE.well admin rows, destructive/SURFACE.well, mutedForeground/SURFACE.groove empty state, foreground/SURFACE.window chip, statuses on row/well).
   - DESIGN_RULES: add UI-12 (tables & forms pattern) and MP-23 (scoreboard + PlayerTally), mention Q/Back in UI-02/UI-09/UI-10 as appropriate.
   - Run suites one at a time (net, replication, server-sim, body, save, contrast, menus, hud, lobby, backpack, input, chat, tables, screens), prettier check touched files, build, lint, check:registers, validate:world, locale.
   - Render PNGs (admin Players section, Records, scoreboard at 1365×567 and 844×390) to scratchpad/tables/ via ui-layout paintList + PIL renderer (9-slice skin textures from design/ui-skin mapped by assets.json ids).
   - Final commit(s) (no push) and final report (branch worktree-agent-aa7f5056fad757f3c; commits 04c75e9 net, c5db80c admin server, 75cb762 WIP UI, merge, follow-ups), APIs, wire details (PlayerTally 8 B, ≤1/s/survivor, round 2 ticks after join, ≤48 B/s per client in a fight), PNG paths, test results, TODO(kit) items, Studio checklist (Q hold, Back toggle with AutoSelectGuiEnabled, chip tap on phone, D-pad sort, ping/idle in admin, touch stick under open board).

8. Current Work:
   Immediately before the summary, after checkpoint commit 75cb762, I ran `git merge 7f0c35c`, which reported: "Auto-merging src/client/main.client.ts / Auto-merging src/client/ui/lobby.ts / CONFLICT (content): Merge conflict in src/client/ui/lobby.ts / Auto-merging src/client/ui/tutorial.ts / Auto-merging src/shared/data/lang.ts / Auto-merging tools/ui-shim.mjs / Automatic merge failed; fix conflicts and then commit the result." The merge is in progress with lobby.ts conflicted. System notes show merged tutorial.ts (Dialog now takes `scrim: 1`), popup.ts (Dialog `scrim` option), main.client.ts changes from main.

9. Optional Next Step:
   Resolve the lobby.ts conflict and complete the merge, per the coordinator's latest instruction: "Please merge 7f0c35c (current main) into your branch: `git merge 7f0c35c`... Replace your `TODO(kit)` stand-ins with these components now, so the admin forms use the same description row and switch as Settings. Then re-run your checks." Concretely: open src/client/ui/lobby.ts, keep main's changes while preserving `import { showRecords } from "./records";` and the Records nav item `onClick: (): void => { showRecords(ctx); }` (old in-file showRecords popup removed), `git add` and commit the merge (with attribution lines), then `npm run build`, inspect the new window.ts exports (SettingRow description option, SettingCell description, Switch, SETTING_CONTROL_X, SETTING_DESC_ROW_H) and makeScreen's new `content` signature, and adapt numberField.ts/sectionProgress.ts/sectionPlayers.ts/records.ts accordingly before re-running all checks.

If you need specific details from before compaction (like exact code snippets, error messages, or content you generated), read the full transcript at: /root/.claude/projects/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b.jsonl
Continue the conversation from where it left off without asking the user any further questions. Resume directly — do not acknowledge the summary, do not recap what was happening, do not preface with "I'll continue" or similar. Pick up the last task as if the break never happened.