You are working on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, drawn entirely with ScreenGui Frames through a pooled `Renderer` (`src/shared/engine/renderer.ts`). Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first; they are binding. Pay particular attention to:
- LEG-01..05: legibility, the damage colour, zombie vs survivor, bites;
- MON-02 (a cosmetic must read at 32 px) and MON-04 (outfits and pets are drawn and replicated; visuals only), including its documented exceptions: Santa's red coat, poison over outfit, and the Zombie outfit never taking the zombie silhouette;
- ART-01..06, P3, and CON-03 (Núcleo 1, no bosses).
Rules and docs are in Portuguese, code comments in English. Use Context7 for any Roblox API question.

## Setup (mandatory)
You are in an isolated git worktree. Run, in order:
1. `git merge --ff-only 8725b0b` (current main).
2. `git merge worktree-agent-ad8a8fba4cafaed01`. This brings in WIP commit `4c686aa`: the partial work of an earlier agent on this same task, stopped by a session interrupt. It has 4 files and about 1,300 lines, including `tools/character-art.mjs`. It was based on 9cffd56 and has not been built or tested. Review it critically, keep what holds up, and finish.
3. `npm ci --prefer-offline`. Never junction another `node_modules`.

Commit on your own branch and do NOT push; the orchestrator reviews and merges. If you add textures, regenerate `src/client/view/worldArtAssets.ts` with the generator, and keep the owner's 68 uploaded ids.

## The owner's request (verbatim, Portuguese)
"E faz polimento das skins, personagens e inimigos pois tem que combinar com ambientação/design e que faça sentido.."

In English: polish the skins (outfits and pets), the characters (you and allies) and the enemies (zombies) so they match the setting and design and make sense. He later asked "Está fazendo design pra personagens e tals?", so he is waiting for this.

## Context
**The town is pixel art and live in his Studio.** Tiled textures at 4 world units per texel, nearest-neighbour, cars with variants, textured trees, soft shadows, apocalypse props. The art pipeline:
- `tools/gen-world-art.mjs` generates PNGs and the manifest;
- the owner runs `npm run cloud -- upload-art`;
- `worldArt.ts` uses an id when one exists, and otherwise falls back to flat drawing;
- `tools/render-map.mjs` renders scenes.

**The characters are still flat vector circles and rects:**
- `src/client/view/survivorView.ts` + `cosmeticsView.ts`: the survivor, the Santa / Zombie / Cowboy outfits, the weapon in hand;
- `humanoidView.ts`: zombie bodies, which already have a near-black outline for LEG-03;
- `petFollow.ts` + the pet drawings: Pigeon, White pigeon, Eagle, Carolina, Malamute, Doberman;
- `cosmeticPreview.ts` `SurvivorPreview`: the Wardrobe tiles and the lobby and Survivor stages, all through the same code.
Find every zombie variant in the data.

In his screenshots the survivor is a blue circle with a tan hand and a knife, and zombies are green blobs with arm stubs. They look like they come from a different game than the town.

## What to build
1. **Characters, outfits, pets and zombies that match the town.**
   - Same texel scale; the survivor is about 9 texels wide.
   - Dark outline, 2–4 colour ramps and a top-left highlight, and a strong top-down silhouette.
   - Blood and grime on zombies; wear on survivors.
   - Every zombie variant readable at a glance.
   - Survivors never mistaken for zombies (LEG-03 / P3).
   - Outfits and pets still read at 32 px.
   - The hit flash, the red damage outline and the poison and status colours keep working.
   - Subtle, cheap motion if it fits: walk bob, arm swing, zombie lurch. No per-frame allocation.
2. **Technique: decide it with measured cost.** Night hordes put many zombies on screen (`test:waves`). The options:
   - (a) textures: 1–3 ImageLabels per character, tinted, rotated, Pixelated `ResampleMode`, with today's flat drawing as the fallback until upload;
   - (b) flat pixel grids through the Renderer, like `itemIcon.ts`: no upload needed, but 20–50 Frames each, probably too heavy for hordes;
   - (c) a hybrid.
   Check with Context7 how Roblox renders a rotated Pixelated ImageLabel, and how `ImageColor3` and `ImageRectOffset` behave. The pool must create no Instance after warm-up. Measure a 60-zombie horde and 4 survivors with pets, before and after. Say clearly what the owner sees before and after his next `upload-art`.
3. **Visuals only.** No change to hitboxes, speeds, the wire, the save or the server. Outfits and pets replicate as today, and the Wardrobe previews keep working.
4. **Docs.** Add an art rule for characters (ART-07+), and update MON-04's per-item descriptions if the looks change.

## Tests and checks
- `test:cosmetics`, and `test:world-art` (LEG-03 on every ground type; update the goldens on purpose and explain).
- Also contrast, backpack, lobby (its flyover draws cosmetic zombies through `humanoidView`), smoothness, waves, flinch and footsteps, run one at a time.
- `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers` (main.client is near 173/200) and `npm run validate:world`.
- **Before/after renders** over the textured town. Use local PNGs if assets can't be fetched. Render:
  - the survivor in several facings, with each outfit;
  - each pet;
  - each zombie variant;
  - a horde by day, and at night with the flashlight;
  - a fight with the hit flash.
  Write labelled side-by-side PNGs to `docs/art/characters/{before,after,compare}/`.

## Other agents are working in parallel. Don't edit their files:
- interiors: `world.ts`, `worldView.ts`;
- building signs: `buildingSigns.ts`;
- nameplate and HUD clock: `nameplate.ts`, `hudConsole.ts`;
- tables: `src/client/admin/*`, Records, scoreboard;
- zombie motion and net timing: `src/server/sim/*`, `src/client/net/*`.

## Report back
- Branch and commit.
- The technique you chose, and why.
- A table covering the survivor, each outfit, each pet and each zombie variant.
- Before/after costs.
- Paths to the compare PNGs.
- What the owner sees before and after uploading.
- Test results.
- A Studio checklist.