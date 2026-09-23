You are working on Project Z, a Roblox remake in roblox-ts of the 2D top-down zombie game Dead Town. Everything is drawn with ScreenGui Frames through a pooled `Renderer`. Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first; they are binding. The rules that matter most here are EDI-03 (roof colour and emblem identify the type), EDI-04, ART-01..06, LEG-03, MOB-03, LUZ-* and CON-03. Rules and docs are in Portuguese; code comments are in English.

## Setup (mandatory)
You are in an isolated git worktree. Run these in order:
1. `git merge --ff-only 8725b0b` (current main).
2. `git merge worktree-agent-aa876c23f8a1dbeda`. It brings in WIP commit `4cf9d63`: the partial work of an earlier agent on this exact task, stopped mid-way by a session interrupt. It is 23 files and about 1,000 lines, including before images in `docs/art/signs/before/`. It is based on 9cffd56 and was never built or tested as a whole. Review it critically, keep what holds up, and finish.
3. `npm ci --prefer-offline`. Never junction another `node_modules`.

Commit on your own branch and do NOT push; the orchestrator reviews and merges. If you add textures, regenerate `src/client/view/worldArtAssets.ts` with the generator (never hand-merge it) and keep the owner's uploaded ids.

## The owner's question (verbatim, Portuguese)
He sent in-game screenshots with the town textures live. A gravel roof shows a big flat dark circle with a red crosshair (the gun shop); a green roof shows a big white rounded square with a green cross (the pharmacy). He asked:

"Que simbolo são esses que ficam encima das construções? faz sentido? se sim, não é melhor ter polimento pra melhor identificação se caso fizer sentido?"

In English: what are these symbols on top of the buildings? Do they make sense? If so, wouldn't it be better to polish them so buildings are easier to identify?

## Today
`src/client/view/worldView.ts` `drawEmblem(r, cam, bt, cx, cy, a)` draws flat vector shapes in UI colours at the roof centre. The lobby flyover uses the same code.

| bt | Building | Emblem |
|---|---|---|
| 4 | hospital | white 150 u plate, red cross |
| 6 | pharmacy | white 110 u plate, green cross |
| 9 | gun shop | dark circle, red crosshair |
| 5 | (find out which type) | red circle, white rectangle |
| 7, 8, 11, 10, 3 | several types | one shared generic plate with a coloured bar |

Map every type id from the data: name, roof colour, loot. These shapes clash with the pixel-art town, and five types identify nothing.

## Answer and build
1. **Does it make sense?** Yes, for gameplay: the roof hides the interior until you enter (EDI-04), so from outside the player needs to know where medicine, ammo and food are. Check what the original Dead Town does (`/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/deadtown/`: building objects, sprites, signs), copy what works, and improve it.
2. **Diegetic pixel-art signage that reads at a glance.**
   - Give every type its own distinct icon, with nothing generic. Examples:
     - hospital: a helipad "H" plus a red cross on the roof;
     - pharmacy: a green-cross lightbox;
     - gun shop: a pistol or target;
     - market: a cart;
     - restaurant: fork and knife;
     - clothing: a shirt;
     - tech or workshop: a gear or chip;
     - gas station: a fuel drop on the canopy;
     - school: a book or bell;
     - police or fire, if they exist: a badge or flame.
   - Place signs where real buildings put them: a storefront sign board on the main facade, over or beside the main entrance, facing the street. Where the type suits it, also add a roof marking readable from the top-down camera.
   - Size signs to the building and keep them legible at game zoom on phone and desktop. No giant stickers.
   - Match the town's pixel-art style: 4 world units per texel, dark outline, 2–4 colours plus a highlight, a little apocalypse wear, nothing cartoonish.
   - Night: are signs dark (the power is out) or do a few flicker? LUZ rules apply; justify any light.
   - Keep roof colour as the second cue, and check the colours still differ once textures tint them.
3. **Implementation.**
   - Put the pixel grids as data in a new module, e.g. `client/view/buildingSigns.ts`, in the style of `src/shared/data/itemIcons.ts` and `client/ui/itemIcon.ts` (a grid decomposed into a few rects).
   - Draw signs flat through the `Renderer`: a few `drawRect` runs, no per-frame allocation, no Instance after warm-up.
   - Optionally add textures through the world-art pipeline. The flat version must look right on its own.
   - Replace `drawEmblem` at its call sites with ONE narrow hook in `worldView.ts`. The hook takes the building's type, main-entrance position and side, and roof rect.
4. **Another agent is rewriting building footprints right now:** compound shapes, rooms, windows, several entrances.
   - It keeps one emblem call site working on the compound roofs and will expose the main entrance, the main wing rect and the entrance list.
   - Build against today's record and keep your hook narrow.
   - Stay out of `world.ts`'s generator and the interiors.
   - Also stay out of `nameplate.ts`, `hudConsole.ts`, the character views and `src/client/admin/*`: other agents own those.

## Tests and checks
- `test:world-art`: its golden hashes change where the emblems were. Regenerate them on purpose and say which scenes changed. Keep the invariants: no id means the flat drawing, no churn, and LEG-03.
- Add checks:
  - every type has its own distinct sign;
  - the sign faces the street at the main entrance;
  - it stays within the footprint or facade band and never covers the doorway;
  - it costs a bounded number of sprites.
- Measure contrast against the roof and the sidewalk, day and night.
- `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers` (main.client is near 173/200) and `npm run validate:world`.
- Suites, run one at a time: world-art, lobby, contrast, world, flinch, smoothness.
- Before/after with `npm run render:map`, over the TEXTURED town (use the local PNGs if assets can't be fetched):
  - each building type from the street;
  - an overview;
  - a night shot.
  Write labelled side-by-side PNGs to `docs/art/signs/{before,after,compare}/`.

## Report back
- Branch and commit.
- Your answer to "does it make sense?" in 2–3 sentences.
- A per-type table: icon, placement, roof marking.
- Paths of the compare PNGs.
- Cost numbers.
- Test results.
- A Studio checklist.