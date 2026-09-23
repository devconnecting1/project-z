You are working on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, drawn entirely with ScreenGui Frames. Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first, especially UI-01..UI-11 (UI-04 no text stroke, UI-05, UI-07, UI-09 the HUD console and day plate), MON-05 (titles), MP-20 (world day vs life day), MP-13, LEG-03 and LUZ-*; they are binding. Rules and docs are written in Portuguese, code comments in English. Use Context7 for any Roblox API question; don't guess.

## Setup (mandatory)
You are in an isolated git worktree.
1. Run `git merge --ff-only aacdfd0`. That is main 8725b0b plus the just-finished Settings/centring work, which touched `skin.ts`, `widgets.ts`, `window.ts` and a HUD remount; build on it.
2. Run `npm ci --prefer-offline`. Never junction another `node_modules`.
3. Commit on your own branch and do NOT push. The orchestrator reviews and merges.

## The owner's request (verbatim, Portuguese)
He sent an in-match screenshot at 1365×567: the survivor on light pavers, the textured town, the bottom console, and at the top centre the plate "☀ Day 1 | Afternoon". Under the survivor is the nameplate: a dark pill with a blue "Lv 1" badge and "Editor3D_Official".

His words: "não seria melhor mudar a posição ou ser criativo nele nesse do painel de Dia/Noite? e não seria melhor polir essas informações embaixo do personagem do jogador como titulos, username, etc e que faça sentido? e sem colocar algo de fundo atrás pra tornar informações visiveis e tals.."

In English:
1. Wouldn't it be better to move the Day/Night panel, or be creative with it?
2. Wouldn't it be better to polish the info under the player's character (titles, username, etc.) so it makes sense, WITHOUT putting a background behind it to make the info visible?

## Part 1: the day/night panel
Today it is `DayPlate` in `src/client/ui/hudConsole.ts` (~line 1054, `makeAnchored(root, "DayPlate", 0.5, 0, …)`): a floating plate at the top centre that shows little.

Make it creative AND useful for gameplay. The information that matters is:
- **The world's day** (MP-20: the HUD shows the town's day) and the life day where it differs, following today's rules.
- **Time until nightfall, when the horde comes, and at night until dawn (06:00).** Reuse what the game already knows: the clock in `shared/sim/clock.ts`, `daynight.ts`, the wave schedule, and the countdown used by the dawn wait (`countdown`).

A suggested direction; you may pick better and justify it:
- A pixel-art day dial: a small arc the sun travels across, turning into the moon at night.
- The day number, and a compact "night in 2:10" / "dawn in 1:05".
- A subtle pulse as nightfall nears. Keep flashing under 3/s, and respect Reduce Motion.

Position. Evaluate and pick one, with before/after renders:
- **(a) Inside the bottom console**, as a section. UI-09 says the HUD is ONE console, which the owner asked for. It is already wide, so check the phone layouts.
- **(b) Top-right corner.** The Roblox buttons sit at the top-left.

Keep the UI-09 vocabulary and theme tokens. Art colours such as the sun and moon may use GAME/ART tokens as today. `update()` creates no Instance and writes only changed properties. Check the touch layer is never covered (`test:hud`).

## Part 2: the info under the survivor (`src/client/ui/nameplate.ts`)
Today it is a popover pill with a translucent background and a border:
- a level badge in the XP colour;
- the display name;
- "@Name" when it differs;
- the MON-05 title on a second line, in its colour (`titleStyle.ts`).
It hangs by its top, radius + 14 u under the body.

The owner wants NO background behind it. UI-04 (his earlier decision) forbids text stroke: no UIStroke on text and no TextStroke. So legibility must come from something else. Use a **pixel drop shadow**: a dark copy of each text line offset about 1 skin pixel down-right, in a near-black theme or ART token at partial transparency. It is not an outline around the glyph; it "lands" the text on the ground, as classic pixel games do.
- Document this in DESIGN_RULES as a clarification of UI-04: a shadow is not an outline, and it is used only for text drawn straight over the WORLD, where no plate is allowed.
- Update `test:contrast`'s UI-04 scan so it still forbids strokes and accepts only this documented shadow pattern, through one kit helper that the scan recognises.

Design the info so it makes sense:
- The name is the anchor.
- The level is small, beside or before it, in the XP colour, with no badge plate.
- The title sits on its own line, in its colour, only when equipped.
- Show "@username" only when it adds information (it differs from the display name), smaller and muted.

Other decisions (decide and justify):
- The order and spacing.
- Whether the local player's own plate shows everything or less. Allies must always read clearly in co-op.
- Whether it fades when many survivors overlap.
- Night readability: the flashlight cone and the dark tint.

Keep:
- the hanging-by-the-top rule (never covering the body);
- the per-survivor `NameplateProfile` API;
- no creation in `update()`;
- Text/Position/Visible written only on change.
- `test:backpack` part 9b/10 measures the plate height, so update it on purpose.

Legibility must be measured, not assumed: extend `test:contrast` (or `test:world-art`, which already has LEG-03 ground samples) to measure the name, level and title colours with their shadow against the real ground textures' colours. That means light pavers, asphalt, grass and the night tint. Pick colours that pass.

## Other agents working in parallel (don't edit their files)
- building interiors (`world.ts`, `worldView.ts`);
- building signs (`buildingSigns.ts`);
- character art (`survivorView.ts`, `cosmeticsView.ts`, `humanoidView.ts`; it was told not to restyle the nameplate, so the nameplate is yours);
- tables (the admin panel, Records, a new Tab scoreboard);
- network timing.

## Tests and checks
- **Suites, run one at a time:** hud, contrast, backpack, cosmetics, lobby, menus, screens, smoothness, life, clock, waves.
- **Build checks:** `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers` (main.client is at about 173/200; watch it), `npm run validate:world`, and `npm run locale` if you add strings. All player-facing text goes through `lang.ts`.
- **Before/after PNGs.** The earlier agents built GUI raster tools: `tools/gui-raster.mjs`, `tools/fake-gui.mjs`, `tools/render-map.mjs`. Render:
  - the HUD at 1365×567 and 844×390, by day, near nightfall and at night;
  - the nameplate for the local player and an ally with a title, on light pavers, asphalt and grass, day and night, over the textured town (local PNGs if assets can't be fetched).
  Put them in `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/nameplate-clock/`.

## Report back
- Branch and commit.
- The position chosen for the clock, and why.
- What the clock shows, with example strings.
- The nameplate layout and the shadow spec: the offset, the colour and its transparency.
- Contrast numbers on each ground.
- PNG paths.
- Test results.
- A Studio checklist.